import { DocumentController } from "./controller.js";
import type { ReplacementResult } from "./controller.js";
import { SketcherError } from "./diagnostics.js";
import {
  prepareMolecularViewSnapshot,
  prepareSuppliedMolecule,
  sameMolecularContext,
} from "./documents.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import type {
  ChemicalDiagramParent,
  SourceSummaryDiagramParent,
} from "./interaction-diagram.js";
import type { InteractionMembership } from "./interaction-topology.js";
import { inspectInteractionPage } from "./interaction-page.js";
import { prepareInteractionDiagramSnapshot } from "./interaction-snapshot.js";
import type { InteractionDiagramSnapshot } from "./interaction-snapshot.js";
import { createInteractionSvgView } from "./interaction-view.js";
import type {
  InteractionPageVerifier,
  InteractionSvgView,
  InteractionSvgViewOptions,
} from "./interaction-view.js";
import { sameJson, snapshotJson } from "./json.js";
import type { MolecularViewSnapshot, SemanticAtom } from "./types.js";
import { createMolecularSvgView } from "./view.js";
import type {
  MolecularSvgView,
  MolecularSvgViewOptions,
  MolecularSourcePreparer,
} from "./view.js";

/** Two supplied snapshots. Their source identities remain independent. */
export interface SketcherWorkspaceSnapshot {
  readonly schemaVersion: 1;
  readonly kind: "sketcher-workspace-snapshot";
  readonly molecular: MolecularViewSnapshot;
  readonly interaction: InteractionDiagramSnapshot;
}

export interface SketcherWorkspaceOptions {
  readonly instanceId: string;
  readonly molecular?: Omit<MolecularSvgViewOptions, "instanceId">;
  readonly interaction?: Omit<InteractionSvgViewOptions, "instanceId">;
  /** Keep one prior accepted workspace for undoing a joint replacement. */
  readonly rememberPrevious?: boolean;
}

export interface SketcherWorkspaceViews {
  readonly molecular: MolecularSvgView;
  readonly interaction: InteractionSvgView;
}

export interface SketcherWorkspaceFigures {
  readonly snapshot: SketcherWorkspaceSnapshot;
  readonly molecularSvg: string;
  readonly interactionSvg: string;
}

/** The selected native role, in binding order. A role can span parents. */
export type WorkspaceRole =
  | {
      readonly kind: "multiple-parents";
      readonly member: InteractionMembership;
    }
  | {
      readonly kind: "summary";
      readonly member: InteractionMembership;
      readonly parent: SourceSummaryDiagramParent;
    }
  | {
      readonly kind: "prepared";
      readonly member: InteractionMembership;
      readonly parent: ChemicalDiagramParent;
      readonly atoms: readonly SemanticAtom[];
    };

/** A molecular atom may have multiple roles, including hidden occurrences. */
export interface WorkspaceRoleMatch {
  readonly member: InteractionMembership;
  readonly visualId: string | null;
}

function singleParentIndex({ atoms }: InteractionMembership) {
  const index = atoms[0]?.parentIndex;
  return atoms.every((atom) => atom.parentIndex === index) ? index : undefined;
}

/** Only an exact prepared document can expose a corresponding diagram parent. */
export type WorkspaceRelationship =
  | {
      readonly kind:
        | "independent"
        | "different-context"
        | "summary-only"
        | "conflict";
    }
  | {
      readonly kind: "participant" | "source";
      readonly parentIndex: number;
      readonly label: string;
    };

/** Compare the two source documents, independent of current display filters.
 * Participation requires an atom in a retained native observation. */
export function inspectWorkspaceRelationship(
  molecularDocument: unknown,
  interactionDocument: unknown,
): WorkspaceRelationship {
  const molecule = prepareSuppliedMolecule(molecularDocument);
  const { page, parents } = prepareInteractionDiagram(interactionDocument);
  // The diagram validator requires unique contexts and a complete atom map.
  // Its presentation order may differ from the native parent axis.
  const contexts = page.document.parents;
  const index = contexts.findIndex((context) =>
    sameMolecularContext(molecule.context, context),
  );
  if (index < 0) {
    const sameId = contexts.some(
      (context) => context.molecule.id === molecule.context.molecule.id,
    );
    return Object.freeze({
      kind: sameId ? "different-context" : "independent",
    });
  }
  const parent = parents.find(({ parentIndex }) => parentIndex === index)!;
  if ("summary" in parent) return Object.freeze({ kind: "summary-only" });
  if (!sameJson(molecule, parent.molecule))
    return Object.freeze({ kind: "conflict" });

  const involved = inspectInteractionPage(page).observations.some(
    (observation) =>
      observation.participants.some((participant) =>
        participant.atoms.some((atom) => atom.parentIndex === index),
      ),
  );
  return Object.freeze({
    kind: involved ? "participant" : "source",
    parentIndex: index,
    label: parent.label,
  });
}

export function prepareSketcherWorkspaceSnapshot(
  input: unknown,
): SketcherWorkspaceSnapshot {
  const value = snapshotJson(input);
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !("kind" in value)
  )
    throw new SketcherError(
      "invalid-input",
      "Supply a saved MolSysSketcher workspace.",
    );
  if (value.kind !== "sketcher-workspace-snapshot" || value.schemaVersion !== 1)
    throw new SketcherError(
      "unsupported-schema",
      "The workspace file kind or version is unsupported.",
    );
  if (
    Object.keys(value).length !== 4 ||
    !Object.hasOwn(value, "molecular") ||
    !Object.hasOwn(value, "interaction")
  )
    throw new SketcherError(
      "invalid-input",
      "A workspace file requires exactly two view snapshots.",
    );
  return Object.freeze({
    schemaVersion: 1,
    kind: "sketcher-workspace-snapshot",
    molecular: prepareMolecularViewSnapshot(value.molecular),
    interaction: prepareInteractionDiagramSnapshot(value.interaction),
  });
}

interface MountedViews {
  readonly element: HTMLElement;
  readonly views: SketcherWorkspaceViews;
  dispose(): void;
}

/** Mount two independently operable views and reopen their saved state in one publication. */
export class SketcherWorkspace {
  readonly #container: HTMLElement;
  readonly #options: SketcherWorkspaceOptions;
  readonly #verifyPage: InteractionPageVerifier | undefined;
  readonly #prepareSource: MolecularSourcePreparer | undefined;
  readonly #controller: DocumentController<SketcherWorkspaceSnapshot>;
  #current: MountedViews;
  #candidate: MountedViews | null = null;
  #stagedVerification: Promise<void> | null = null;
  #requestedVerifier: InteractionPageVerifier | undefined;
  #previous: SketcherWorkspaceSnapshot | null = null;
  #intent = 0;
  #disposed = false;

  constructor(
    container: HTMLElement,
    options: SketcherWorkspaceOptions,
    verifyPage?: InteractionPageVerifier,
    prepareSource?: MolecularSourcePreparer,
  ) {
    if (
      !container?.isConnected ||
      typeof options?.instanceId !== "string" ||
      !options.instanceId.trim() ||
      (options.rememberPrevious !== undefined &&
        typeof options.rememberPrevious !== "boolean")
    )
      throw new SketcherError(
        "invalid-input",
        "Supply a connected workspace and live instance identity.",
      );
    this.#container = container;
    this.#options = snapshotJson(
      options,
    ) as unknown as SketcherWorkspaceOptions;
    this.#verifyPage = verifyPage;
    this.#prepareSource = prepareSource;
    this.#current = this.#mount(0, false);
    this.#controller = new DocumentController(
      {
        instanceId: options.instanceId,
        prepare: (input, { requestId, signal }) =>
          this.#prepare(input, requestId, signal),
      },
      prepareSketcherWorkspaceSnapshot,
    );
  }

  /** Reference these again after an accepted workspace replacement. */
  get views(): SketcherWorkspaceViews {
    return this.#current.views;
  }

  get work() {
    const work = this.#controller.state.work;
    if (this.#stagedVerification && !work.running)
      return Object.freeze({ ...work, running: 1 });
    return work;
  }

  get canUndo(): boolean {
    return this.#previous !== null;
  }

  /** Prepared parents of visible, single-parent roles. The accepted diagram
   * has already checked the native context and full atom correspondence. */
  get visibleParticipants(): readonly ChemicalDiagramParent[] {
    this.#requireLive();
    const diagram = this.views.interaction.state.accepted;
    if (!diagram) return Object.freeze([]);
    const visible = new Set<number>();
    for (const { member } of diagram.scene.incidences) {
      const index = singleParentIndex(member);
      if (index !== undefined) visible.add(index);
    }
    return Object.freeze(
      diagram.document.parents.filter(
        (parent): parent is ChemicalDiagramParent =>
          "molecule" in parent && visible.has(parent.parentIndex),
      ),
    );
  }

  /** Resolve only a selected role in the current visible scene. The validated
   * diagram binds every native atom to its parent and semantic atom ID. */
  get selectedRole(): WorkspaceRole | null {
    this.#requireLive();
    const { accepted, selection } = this.views.interaction.state;
    if (
      !accepted ||
      selection?.kind !== "participant" ||
      !selection.member ||
      selection.sceneGeneration !== accepted.scene.generation
    )
      return null;
    const { member } = selection;
    const index = singleParentIndex(member);
    if (index === undefined)
      return Object.freeze({ kind: "multiple-parents", member });
    const parent = accepted.document.parents.find(
      ({ parentIndex }) => parentIndex === index,
    )!;
    if ("summary" in parent)
      return Object.freeze({ kind: "summary", member, parent });
    const byId = new Map(parent.molecule.atoms.map((atom) => [atom.id, atom]));
    return Object.freeze({
      kind: "prepared",
      member,
      parent,
      atoms: Object.freeze(member.atoms.map(({ atomId }) => byId.get(atomId)!)),
    });
  }

  /** Retain native order and multiplicity. A filtered role has no live target. */
  get matchingRoles(): readonly WorkspaceRoleMatch[] {
    this.#requireLive();
    const { accepted, selection } = this.views.molecular.state;
    const diagram = this.views.interaction.state.accepted;
    if (
      !accepted ||
      !diagram ||
      selection?.kind !== "atom" ||
      selection.sceneGeneration !== accepted.scene.generation
    )
      return Object.freeze([]);
    const parent = diagram.document.parents.find(
      (entry) =>
        "molecule" in entry &&
        sameMolecularContext(
          accepted.document.context,
          entry.molecule.context,
        ) &&
        sameJson(accepted.document, entry.molecule),
    );
    if (!parent) return Object.freeze([]);
    const { topology, incidences } = diagram.scene;
    const visible = new Map(
      incidences.map(({ member, id }) => [
        `${member.occurrenceIndex}/${member.participantIndex}`,
        id,
      ]),
    );
    return Object.freeze(
      topology.observations.flatMap(({ participants }) =>
        participants
          .filter(({ atoms }) =>
            atoms.some(
              (atom) =>
                atom.parentIndex === parent.parentIndex &&
                atom.atomId === selection.semanticId,
            ),
          )
          .map((member) =>
            Object.freeze({
              member,
              visualId:
                visible.get(
                  `${member.occurrenceIndex}/${member.participantIndex}`,
                ) ?? null,
            }),
          ),
      ),
    );
  }

  /** A verifier requested here applies only to this opening. A verifier
   * installed at construction still takes precedence. */
  replace(
    input: unknown,
    options?: { verifyPage: InteractionPageVerifier },
  ): Promise<ReplacementResult<SketcherWorkspaceSnapshot>> {
    const verify = options?.verifyPage;
    if (options !== undefined && typeof verify !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply a callable workspace page verifier.",
      );
    return this.#replace(
      input,
      this.#options.rememberPrevious === true,
      verify,
    );
  }

  /** Reopen the prior accepted snapshot with new view identities. */
  async undo(): Promise<ReplacementResult<SketcherWorkspaceSnapshot>> {
    this.#requireLive();
    if (!this.#previous)
      throw new SketcherError(
        "invalid-input",
        "There is no prior workspace opening to undo.",
      );
    return this.#replace(this.#previous, false);
  }

  async #replace(
    input: unknown,
    remember: boolean,
    verify?: InteractionPageVerifier,
  ): Promise<ReplacementResult<SketcherWorkspaceSnapshot>> {
    const intent = ++this.#intent;
    // Publish the newer request before removing DOM that can reenter the host.
    const retired = this.#takeCandidate();
    this.#requestedVerifier = verify;
    const pending = this.#controller.replace(input);
    retired?.dispose();
    const result = await pending;
    if (intent === this.#intent) this.#requestedVerifier = undefined;
    if (intent !== this.#intent || this.#disposed)
      return Object.freeze({
        status: this.#disposed ? "disposed" : "superseded",
        requestId: result.requestId,
      });
    if (result.status !== "accepted") {
      this.#takeCandidate()?.dispose();
      return result;
    }
    const candidate = this.#takeCandidate()!;
    const previous = this.#current;
    if (
      !this.#container.isConnected ||
      previous.element.parentNode !== this.#container ||
      candidate.element.parentNode !== this.#container
    ) {
      candidate.dispose();
      return Object.freeze({
        status: "failed",
        requestId: result.requestId,
        error: new SketcherError(
          "invalid-input",
          "The workspace mount changed before publication.",
        ),
      });
    }
    const doc = previous.element.ownerDocument;
    const transferFocus = previous.element.contains(doc.activeElement);
    let history: SketcherWorkspaceSnapshot | null = null;
    if (
      remember &&
      previous.views.molecular.state.accepted &&
      previous.views.interaction.state.accepted
    ) {
      try {
        history = this.exportSnapshot();
      } catch (error) {
        // A current pair may exceed the aggregate file budget after independent changes.
        if (!(error instanceof SketcherError) || error.code !== "input-limit") {
          candidate.dispose();
          throw error;
        }
      }
    }
    candidate.element.hidden = false;
    candidate.element.inert = false;
    candidate.element.style.removeProperty("display");
    // Removing the old mount can synchronously run host focus and disconnect callbacks.
    this.#current = candidate;
    this.#previous = history;
    previous.dispose();
    if (!this.#disposed && transferFocus && doc.activeElement === doc.body)
      candidate.element.focus({ preventScroll: true });
    return this.#disposed
      ? Object.freeze({ status: "disposed", requestId: result.requestId })
      : result;
  }

  /** Retire current opening work and preserve the mounted views. */
  cancel(): void {
    if (this.#disposed) return;
    ++this.#intent;
    this.#requestedVerifier = undefined;
    const retired = this.#takeCandidate();
    this.#controller.retire();
    retired?.dispose();
  }

  exportSnapshot(): SketcherWorkspaceSnapshot {
    this.#requireLive();
    return prepareSketcherWorkspaceSnapshot({
      schemaVersion: 1,
      kind: "sketcher-workspace-snapshot",
      molecular: this.views.molecular.exportSnapshot(),
      interaction: this.views.interaction.exportSnapshot(),
    });
  }

  /** Capture equivalent figures and the corresponding reproducible scientific inputs. */
  exportFigures(): SketcherWorkspaceFigures {
    const snapshot = this.exportSnapshot();
    return Object.freeze({
      snapshot,
      molecularSvg: this.views.molecular.exportFigureSvg(),
      interactionSvg: this.views.interaction.exportFigureSvg(),
    });
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#requestedVerifier = undefined;
    this.#controller.dispose();
    this.#takeCandidate()?.dispose();
    this.#current.dispose();
    this.#previous = null;
  }

  #requireLive(): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The workspace has been disposed.");
  }

  #takeCandidate(): MountedViews | null {
    const candidate = this.#candidate;
    this.#candidate = null;
    return candidate;
  }

  #mount(requestId: number, staged: boolean): MountedViews {
    const doc = this.#container.ownerDocument;
    const element = doc.createElement("div");
    element.setAttribute("data-molsyssketcher-workspace", "");
    element.setAttribute("aria-label", "MolSysSketcher workspace");
    element.setAttribute("role", "group");
    element.tabIndex = -1;
    element.hidden = staged;
    if (staged) {
      element.inert = true;
      element.style.setProperty("display", "none", "important");
    }
    const molecularRoot = doc.createElement("div");
    const interactionRoot = doc.createElement("div");
    molecularRoot.dataset.workspacePanel = "molecular";
    interactionRoot.dataset.workspacePanel = "interaction";
    element.append(molecularRoot, interactionRoot);
    const current = staged ? this.#current.element : null;
    if (current?.parentNode === this.#container) current.after(element);
    else this.#container.append(element);
    const id = `${this.#options.instanceId}/${requestId}`;
    let molecular: MolecularSvgView | undefined;
    try {
      molecular = createMolecularSvgView(
        molecularRoot,
        {
          ...this.#options.molecular,
          instanceId: `${id}/molecular`,
        },
        this.#prepareSource,
      );
      const interaction = createInteractionSvgView(
        interactionRoot,
        { ...this.#options.interaction, instanceId: `${id}/interaction` },
        this.#verifierFor(element, staged),
      );
      const views = Object.freeze({ molecular, interaction });
      return {
        element,
        views,
        dispose() {
          try {
            views.molecular.dispose();
            views.interaction.dispose();
          } finally {
            element.remove();
          }
        },
      };
    } catch (error) {
      molecular?.dispose();
      element.remove();
      throw error;
    }
  }

  #verifierFor(
    element: HTMLElement,
    staged: boolean,
    verify = this.#verifyPage,
  ): InteractionPageVerifier | undefined {
    if (!verify || !staged) return verify;
    return (page, context) => {
      if (this.#current.element === element) return verify(page, context);
      const answer = Promise.resolve(verify(page, context));
      const clear = () => {
        if (this.#stagedVerification === finished)
          this.#stagedVerification = null;
      };
      const finished = answer.then(clear, clear);
      this.#stagedVerification = finished;
      return answer;
    };
  }

  async #prepare(
    input: unknown,
    requestId: number,
    signal: AbortSignal,
  ): Promise<SketcherWorkspaceSnapshot> {
    // Capture the running request before waiting for any retired verifier.
    const requested = this.#requestedVerifier;
    // A pane can report cancellation or timeout before its host verifier exits.
    if (this.#stagedVerification) {
      await this.#stagedVerification;
      signal.throwIfAborted();
    }
    const snapshot = prepareSketcherWorkspaceSnapshot(input);
    const candidate = this.#mount(requestId, true);
    const cancel = () => candidate.dispose();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const molecule = await candidate.views.molecular.replace(
        snapshot.molecular,
      );
      signal.throwIfAborted();
      if (molecule.status !== "accepted")
        throw molecule.status === "failed"
          ? molecule.error
          : new SketcherError(
              "preparation-failed",
              "Molecular workspace preparation retired.",
            );
      const diagram = await candidate.views.interaction.replace(
        snapshot.interaction,
        requested && !this.#verifyPage
          ? {
              verifyPage: this.#verifierFor(
                candidate.element,
                true,
                requested,
              )!,
            }
          : undefined,
      );
      signal.throwIfAborted();
      if (diagram.status !== "accepted")
        throw diagram.status === "failed"
          ? diagram.error
          : new SketcherError(
              "preparation-failed",
              "Interaction workspace preparation retired.",
            );
      this.#candidate = candidate;
      return snapshot;
    } finally {
      signal.removeEventListener("abort", cancel);
      if (this.#candidate !== candidate) candidate.dispose();
    }
  }
}

export function createSketcherWorkspace(
  container: HTMLElement,
  options: SketcherWorkspaceOptions,
  verifyPage?: InteractionPageVerifier,
  prepareSource?: MolecularSourcePreparer,
): SketcherWorkspace {
  return new SketcherWorkspace(container, options, verifyPage, prepareSource);
}
