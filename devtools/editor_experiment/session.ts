/** Unshipped P2.5 model. It issues receipt tickets, never starts provider work. */
import {
  prepareInteractionPage,
  prepareSuppliedMolecule,
  sameMolecularContext,
  SketcherError,
} from "../../dist/index.js";
import type { InteractionPage, PreparedMolecule } from "../../dist/index.js";

export interface DraftGraph {
  readonly atoms: readonly {
    readonly id: string;
    readonly element: string;
    readonly isotope: number | null;
    readonly formalCharge: number;
  }[];
  readonly bonds: readonly {
    readonly id: string;
    readonly atoms: readonly [string, string];
    readonly order: 1 | 2 | 3;
  }[];
}
export type EditOperation =
  | {
      readonly kind: "set-bond-order";
      readonly bondId: string;
      readonly order: 1 | 2 | 3;
    }
  | {
      readonly kind: "remove-terminal-carbon";
      readonly atomId: string;
    };
export interface ReceiptTicket {
  readonly instanceId: string;
  readonly generation: number;
  readonly requestId: number;
  readonly destination: "validation" | "layout";
}
export interface ValidationReport {
  readonly status: "valid" | "invalid" | "unsupported" | "failed";
  readonly graph: DraftGraph;
  readonly provider: {
    readonly name: string;
    readonly version: string;
    readonly operation: string;
  };
  readonly reason?: string;
  readonly isomericSmiles?: string;
}
type Selection = { readonly kind: "atom" | "bond"; readonly id: string } | null;
interface Layout {
  readonly document: PreparedMolecule;
  readonly generation: number;
  readonly basisGeneration: number;
  readonly origin: "source" | "provider" | "history";
}
interface Content {
  readonly graph: DraftGraph;
  readonly layout: Layout | null;
  readonly selection: Selection;
}
type Validation =
  | { readonly status: "unvalidated" | "pending" }
  | ValidationReport;

export const DRAFT_FILE_LIMIT = 256 * 1024;
const HISTORY_LIMIT = 8;
function owned<T>(input: T): T {
  const clone = structuredClone(input);
  const freeze = (item: unknown): void => {
    if (item && typeof item === "object") {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
  };
  freeze(clone);
  return clone;
}
const key = (graph: DraftGraph) => JSON.stringify(graph);

function admitsSelection(selection: Selection, graph: DraftGraph): boolean {
  if (selection === null) return true;
  if (!selection || Object.keys(selection).length !== 2) return false;
  if (selection.kind === "atom")
    return graph.atoms.some(({ id }) => id === selection.id);
  if (selection.kind === "bond")
    return graph.bonds.some(({ id }) => id === selection.id);
  return false;
}

function checkGraph(
  graph: DraftGraph,
  document: {
    readonly atoms: DraftGraph["atoms"];
    readonly bonds: readonly Omit<DraftGraph["bonds"][number], "order">[];
  },
): void {
  if (
    !graph ||
    Object.keys(graph).length !== 2 ||
    !Array.isArray(graph.atoms) ||
    !Array.isArray(graph.bonds) ||
    graph.atoms.length !== document.atoms.length ||
    graph.bonds.length !== document.bonds.length ||
    graph.atoms.length > 16 ||
    graph.bonds.length > 16
  )
    throw new SketcherError(
      "invalid-input",
      "Invalid experiment graph extent.",
    );
  for (const [index, atom] of graph.atoms.entries()) {
    const source = document.atoms[index]!;
    if (
      !atom ||
      Object.keys(atom).length !== 4 ||
      atom.id !== source.id ||
      atom.element !== source.element ||
      atom.isotope !== source.isotope ||
      atom.formalCharge !== source.formalCharge
    )
      throw new SketcherError(
        "invalid-input",
        "Native atom correspondence differs.",
      );
  }
  for (const [index, bond] of graph.bonds.entries()) {
    const source = document.bonds[index]!;
    if (
      !bond ||
      Object.keys(bond).length !== 3 ||
      bond.id !== source.id ||
      JSON.stringify(bond.atoms) !== JSON.stringify(source.atoms) ||
      ![1, 2, 3].includes(bond.order)
    )
      throw new SketcherError(
        "invalid-input",
        "Native bond correspondence differs.",
      );
  }
}

function checkLayout(graph: DraftGraph, document: PreparedMolecule): void {
  checkGraph(graph, document);
  for (const bond of graph.bonds) {
    const display = document.depiction.bonds.find(
      (item) => item.bondId === bond.id,
    );
    if (
      display?.style !==
      ({ 1: "single", 2: "double", 3: "triple" } as const)[bond.order]
    )
      throw new SketcherError(
        "invalid-input",
        "Prepared bond strokes differ from the declared native draft.",
      );
  }
}

function removeTerminalCarbon(graph: DraftGraph, atomId: string): DraftGraph {
  const atom = graph.atoms.find(({ id }) => id === atomId);
  const incident = graph.bonds.filter(({ atoms }) => atoms.includes(atomId));
  if (
    graph.atoms.length !== 3 ||
    atom?.element !== "C" ||
    incident.length !== 1
  )
    throw new SketcherError(
      "unsupported-feature",
      "The experiment can remove one terminal carbon from the ethanol draft.",
    );
  return {
    atoms: graph.atoms.filter(({ id }) => id !== atomId),
    bonds: graph.bonds.filter((bond) => bond !== incident[0]),
  };
}

export class EditExperiment {
  readonly #source: PreparedMolecule;
  readonly #sourceGraph: DraftGraph;
  readonly #interactionPages: readonly {
    readonly page: InteractionPage;
    readonly dependsOnDraft: boolean;
    readonly matchesSourceContext: boolean;
  }[];
  readonly #instanceId: string;
  readonly #editable: boolean;
  #generation = 1;
  #content: Content;
  #validation: Validation = Object.freeze({ status: "unvalidated" });
  #undo: Content[] = [];
  #redo: Content[] = [];
  #intent = { validation: 0, layout: 0 };
  #tickets = new Map<ReceiptTicket, string>();
  #disposed = false;

  constructor(options: {
    instanceId: string;
    editable: boolean;
    source: unknown;
    graph: DraftGraph;
    interactionPages?: readonly unknown[];
  }) {
    if (!options.instanceId?.trim() || typeof options.editable !== "boolean")
      throw new SketcherError(
        "invalid-input",
        "Explicit experiment identity/capability required.",
      );
    this.#instanceId = options.instanceId;
    this.#editable = options.editable;
    this.#source = prepareSuppliedMolecule(options.source);
    checkLayout(options.graph, this.source);
    if (
      this.source.atoms.map((a) => a.element).join() !== "C,C,O" ||
      this.source.atoms.some((a) => a.isotope !== null || a.formalCharge !== 0)
    )
      throw new SketcherError(
        "unsupported-feature",
        "This experiment receives only the declared implicit-H ethanol controls.",
      );
    const context = this.#source.context;
    this.#interactionPages = (options.interactionPages ?? []).map((input) => {
      const page = prepareInteractionPage(input);
      const parents = page.document.parents.filter(
        ({ molecule }) =>
          molecule.owner === context.molecule.owner &&
          molecule.id === context.molecule.id,
      );
      return {
        page,
        dependsOnDraft: parents.length > 0,
        matchesSourceContext: parents.every((parent) =>
          sameMolecularContext(parent, context),
        ),
      };
    });
    this.#sourceGraph = owned(options.graph);
    this.#content = owned({
      graph: this.#sourceGraph,
      selection: null,
      layout: {
        document: this.source,
        generation: 1,
        basisGeneration: 1,
        origin: "source",
      },
    });
  }

  get source(): PreparedMolecule {
    return this.#source;
  }

  get state() {
    return Object.freeze({
      lifecycle: this.#disposed ? "disposed" : "ready",
      generation: this.#generation,
      editable: this.#editable,
      graph: this.#content.graph,
      layout: this.#content.layout,
      selection: this.#content.selection,
      validation: this.#validation,
      undo: this.#undo.length,
      redo: this.#redo.length,
      outstanding: this.#tickets.size,
      interactionPages: Object.freeze(
        this.#interactionPages.map(
          ({ page, dependsOnDraft, matchesSourceContext }) =>
            Object.freeze({
              page,
              current:
                !this.#disposed &&
                (!dependsOnDraft ||
                  (matchesSourceContext && this.#generation === 1)),
            }),
        ),
      ),
      // The synthetic reference used by the original bond-order controls.
      attachedObservation: Object.freeze({
        label: "synthetic-reference-only",
        basisGeneration: 1,
        current: !this.#disposed && this.#generation === 1,
      }),
    });
  }

  #live(): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The experiment is disposed.");
  }
  #write(): void {
    this.#live();
    if (!this.#editable)
      throw new SketcherError(
        "unsupported-feature",
        "Chemical edits are disabled in read-only mode.",
      );
  }
  #advance(content: Content): void {
    ++this.#generation;
    ++this.#intent.validation;
    ++this.#intent.layout;
    this.#validation = Object.freeze({ status: "unvalidated" });
    this.#content = owned({
      ...content,
      layout: content.layout
        ? { ...content.layout, generation: this.#generation, origin: "history" }
        : null,
    });
  }

  #applyGraph(graph: DraftGraph): void {
    this.#undo.push(this.#content);
    if (this.#undo.length > HISTORY_LIMIT) this.#undo.shift();
    this.#redo = [];
    const selection = this.#content.selection;
    this.#advance({
      graph,
      layout: null,
      selection: admitsSelection(selection, graph) ? selection : null,
    });
  }

  apply(operation: EditOperation): boolean {
    this.#write();
    const { graph } = this.#content;
    if (operation?.kind === "remove-terminal-carbon") {
      this.#applyGraph(removeTerminalCarbon(graph, operation.atomId));
      return true;
    }
    if (
      operation?.kind !== "set-bond-order" ||
      ![1, 2, 3].includes(operation.order)
    )
      throw new SketcherError(
        "invalid-input",
        "Unsupported typed draft operation.",
      );
    const bond = graph.bonds.find((b) => b.id === operation.bondId);
    if (!bond)
      throw new SketcherError("invalid-input", "Unknown semantic bond.");
    if (bond.order === operation.order) return false;
    this.#applyGraph({
      ...graph,
      bonds: graph.bonds.map((b) =>
        b.id === bond.id ? { ...b, order: operation.order } : b,
      ),
    });
    return true;
  }

  undo(): boolean {
    this.#write();
    const previous = this.#undo.pop();
    if (!previous) return false;
    this.#redo.push(this.#content);
    this.#advance(previous);
    return true;
  }
  redo(): boolean {
    this.#write();
    const next = this.#redo.pop();
    if (!next) return false;
    this.#undo.push(this.#content);
    this.#advance(next);
    return true;
  }
  select(selection: Selection): void {
    this.#live();
    if (!admitsSelection(selection, this.#content.graph))
      throw new SketcherError("invalid-input", "Unknown semantic selection.");
    this.#content = owned({ ...this.#content, selection });
  }

  /** Save only source and draft declarations. Live receipts belong to this session. */
  saveDraft(): string {
    this.#live();
    const text = JSON.stringify({
      schemaVersion:
        this.#content.graph.atoms.length === this.#sourceGraph.atoms.length
          ? 1
          : 2,
      kind: "ethanol-draft-experiment",
      sourceText: JSON.stringify(this.#source),
      graph: this.#content.graph,
      selection: this.#content.selection,
    });
    if (new TextEncoder().encode(text).byteLength > DRAFT_FILE_LIMIT)
      throw new SketcherError("input-limit", "The draft file is too large.");
    return text;
  }

  exportValidatedDraft() {
    this.#live();
    const validation = this.#validation;
    if (
      validation.status !== "valid" ||
      validation.provider.name !== "RDKit" ||
      validation.provider.operation !== "SanitizeMol" ||
      !validation.provider.version.trim() ||
      !validation.isomericSmiles?.trim()
    )
      throw new SketcherError(
        "invalid-input",
        "Receive a valid native report for the current draft before exporting.",
      );
    return owned({
      schemaVersion: 1,
      kind: "validated-ethanol-draft-experiment",
      revision: { instanceId: this.#instanceId, generation: this.#generation },
      source: {
        original: this.#source.original,
        context: this.#source.context,
      },
      validation,
    } as const);
  }

  /** Start from a received draft at a fresh revision against the exact source. */
  openDraft(text: string): void {
    this.#write();
    if (
      typeof text !== "string" ||
      text.length > DRAFT_FILE_LIMIT ||
      new TextEncoder().encode(text).byteLength > DRAFT_FILE_LIMIT
    )
      throw new SketcherError("input-limit", "The draft file is too large.");
    let saved;
    try {
      saved = JSON.parse(text);
    } catch {
      throw new SketcherError("invalid-input", "Expected a JSON draft file.");
    }
    if (!saved || saved.kind !== "ethanol-draft-experiment")
      throw new SketcherError(
        "invalid-input",
        "Expected an ethanol draft file.",
      );
    if (saved.schemaVersion !== 1 && saved.schemaVersion !== 2)
      throw new SketcherError(
        "unsupported-feature",
        "Unsupported draft file version.",
      );
    if (
      Object.keys(saved).length !== 5 ||
      saved.sourceText !== JSON.stringify(this.#source)
    )
      throw new SketcherError(
        "invalid-input",
        "The draft does not match the exact source.",
      );
    const { graph, selection } = saved;
    let reference = this.#sourceGraph;
    if (saved.schemaVersion === 2) {
      if (!Array.isArray(graph?.atoms))
        throw new SketcherError("invalid-input", "Expected a reduced draft.");
      const removed = reference.atoms.find(
        ({ id }) =>
          !graph.atoms.some((atom: { id?: unknown } | null) => atom?.id === id),
      );
      if (!removed)
        throw new SketcherError("invalid-input", "Expected a reduced draft.");
      reference = removeTerminalCarbon(reference, removed.id);
    }
    checkGraph(graph, reference);
    if (!admitsSelection(selection, graph))
      throw new SketcherError(
        "invalid-input",
        "Unknown saved semantic selection.",
      );

    const draft = {
      atoms: reference.atoms,
      bonds: reference.bonds.map((bond, index) => ({
        ...bond,
        order: graph.bonds[index]!.order,
      })),
    };
    this.#advance({ graph: draft, selection, layout: null });
    this.#undo = [];
    this.#redo = [];
  }

  request(destination: ReceiptTicket["destination"]): ReceiptTicket {
    this.#live();
    if (!["validation", "layout"].includes(destination))
      throw new SketcherError("invalid-input", "Unknown receipt destination.");
    if (
      [...this.#tickets.keys()].filter((t) => t.destination === destination)
        .length >= 2
    )
      throw new SketcherError(
        "input-limit",
        "Two outstanding receipts per destination are admitted; retired work still occupies its slot.",
      );
    const ticket = Object.freeze({
      instanceId: this.#instanceId,
      generation: this.#generation,
      requestId: ++this.#intent[destination],
      destination,
    });
    this.#tickets.set(ticket, key(this.#content.graph));
    if (destination === "validation")
      this.#validation = Object.freeze({ status: "pending" });
    return ticket;
  }

  #receive(
    ticket: ReceiptTicket,
    destination: ReceiptTicket["destination"],
  ): "current" | "stale" | "disposed" {
    if (this.#disposed) return "disposed";
    if (!this.#tickets.has(ticket) || ticket.destination !== destination)
      return "stale";
    const graph = this.#tickets.get(ticket);
    this.#tickets.delete(ticket);
    return ticket.instanceId === this.#instanceId &&
      ticket.generation === this.#generation &&
      ticket.requestId === this.#intent[destination] &&
      graph === key(this.#content.graph)
      ? "current"
      : "stale";
  }

  receiveValidation(
    ticket: ReceiptTicket,
    report: ValidationReport,
  ): "accepted" | "stale" | "disposed" | "rejected" {
    const status = this.#receive(ticket, "validation");
    if (status !== "current") return status;
    try {
      const received = owned(report);
      const { status, graph, provider, reason, isomericSmiles } = received;
      if (
        ["valid", "invalid", "unsupported", "failed"].includes(status) &&
        key(graph) === key(this.#content.graph) &&
        [provider.name, provider.version, provider.operation].every(
          (part) => typeof part === "string" && part.trim().length > 0,
        ) &&
        (reason === undefined || typeof reason === "string") &&
        (isomericSmiles === undefined || typeof isomericSmiles === "string")
      ) {
        this.#validation = received;
        return "accepted";
      }
    } catch {
      // Malformed provider data uses the same explicit failure as a mismatch.
    }
    this.#validation = owned({
      status: "failed",
      graph: this.#content.graph,
      provider: {
        name: "receipt-guard",
        version: "1",
        operation: "correspondence",
      },
      reason: "Mismatched native validation response",
    });
    return "rejected";
  }

  receiveLayout(
    ticket: ReceiptTicket,
    report: { graph: DraftGraph; document: unknown },
  ): "accepted" | "stale" | "disposed" | "rejected" {
    const status = this.#receive(ticket, "layout");
    if (status !== "current") return status;
    try {
      if (key(report.graph) !== key(this.#content.graph)) return "rejected";
      const document = prepareSuppliedMolecule(report.document);
      checkLayout(report.graph, document);
      this.#content = owned({
        ...this.#content,
        layout: {
          document,
          generation: this.#generation,
          basisGeneration: this.#generation,
          origin: "provider",
        },
      });
      return "accepted";
    } catch {
      return "rejected";
    }
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    ++this.#generation;
    this.#tickets.clear();
    this.#undo = [];
    this.#redo = [];
    this.#content = owned({ ...this.#content, layout: null, selection: null });
    this.#validation = Object.freeze({ status: "unvalidated" });
  }
}
