import {
  createInteractionDiagramController,
  prepareInteractionDiagram,
} from "./interaction-diagram.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import type {
  DocumentController,
  PreparationContext,
  ReplacementResult,
} from "./controller.js";
import { SketcherError } from "./diagnostics.js";
import {
  buildInteractionSceneWithRouting,
  hitTestInteractionDiagramScene,
  inspectDiagramAtom,
  inspectDiagramTarget,
} from "./interaction-scene.js";
import type {
  InteractionDiagramScene,
  InteractionDiagramAtomTarget,
  InteractionDiagramPick,
} from "./interaction-scene.js";
import {
  renderInteractionDiagramSvg,
  renderInteractionFigure,
  drawDiagramIndicator,
  showInteractionAtomLayers,
  showInteractionPharmacophore,
} from "./interaction-svg.js";
import { prepareInteractionAtomLayers } from "./interaction-atom-layers.js";
import type {
  InteractionAtomLayers,
  InteractionSurfaceEvidence,
} from "./interaction-atom-layers.js";
import { prepareInteractionPharmacophore } from "./interaction-pharmacophore.js";
import type { InteractionPharmacophore } from "./interaction-pharmacophore.js";
import { inspectNonbondedEnergy } from "./interaction-energy.js";
import type { InteractionNonbondedEnergy } from "./interaction-energy.js";
import { requireInteractionSiblingFrame } from "./interaction-comparison.js";
import { createBrowserTextMeasurer, setSvgKeyboardTarget } from "./svg.js";
import type { BrowserTextMeasurer } from "./svg.js";
import { validateSceneOptions } from "./scene.js";
import type { Theme } from "./scene.js";
import { snapshotJson } from "./json.js";
import { sameDiagramLayoutContext } from "./interaction-layout.js";
import type { InteractionDiagramPin } from "./interaction-layout.js";
import { createDiagramRouteCache } from "./interaction-routing.js";
import { supportsSummaryLaneLayout } from "./interaction-presentation.js";
import type { InteractionDiagramPresentation } from "./interaction-presentation.js";
import { prepareInteractionNotes } from "./interaction-notes.js";
import type { InteractionNotes } from "./interaction-notes.js";
import { prepareInteractionDiagramSnapshot } from "./interaction-snapshot.js";
import type { InteractionDiagramFilter } from "./interaction-filter.js";
import {
  describeInteractionTarget,
  inspectInteractionDiagram,
} from "./interaction-inspection.js";
import type { InteractionDiagramInspection } from "./interaction-inspection.js";
import type { InteractionDiagramSnapshot } from "./interaction-snapshot.js";

import { SvgNavigation } from "./svg-navigation.js";
import type { PointerNavigationMode } from "./svg-navigation.js";
import { InspectionUpdates, notifyObserver } from "./inspection-updates.js";
import type { Point } from "./geometry.js";
import { requireAdjacentInteractionPage } from "./interaction-page.js";
import type {
  InteractionPage,
  InteractionPageDirection,
} from "./interaction-page.js";

export interface InteractionSvgViewOptions {
  readonly instanceId: string;
  readonly theme?: Theme;
  readonly fontSize?: number;
  readonly preparationDeadlineMs?: number;
}
/** Verify the exact candidate page in a trusted host before its scene is published. */
export type InteractionPageVerifier = (
  page: InteractionPage,
  context: PreparationContext,
) => boolean | Promise<boolean>;
export interface AcceptedInteractionView {
  readonly document: InteractionDiagram;
  readonly documentGeneration: number;
  readonly scene: InteractionDiagramScene;
  readonly pageVerifiedByHost?: true;
}
export type InteractionInvalidation = {
  readonly instanceId: string;
  readonly sceneGeneration: number;
} & (
  | { readonly kind: "frame" }
  | { readonly kind: "parent" | "edit"; readonly parentIndex: number }
);

export interface HistoricalInteractionView {
  readonly cause: InteractionInvalidation;
  readonly snapshot: InteractionDiagramSnapshot;
  readonly inspection: InteractionDiagramInspection;
  readonly atomLayers: InteractionAtomLayers | null;
}
export type InteractionViewReplacementResult =
  | {
      readonly status: "accepted";
      readonly requestId: number;
      readonly accepted: AcceptedInteractionView;
    }
  | Exclude<
      ReplacementResult<InteractionDiagram>,
      { readonly status: "accepted" }
    >;

/** First bounded supplied two-mode surface; no engine, physical decoder or host transport. */
export class InteractionSvgView {
  readonly ready: Promise<void>;
  readonly #inspectionUpdates = new InspectionUpdates();
  readonly #container: HTMLElement;
  readonly #options: InteractionSvgViewOptions;
  readonly #verifyPage: InteractionPageVerifier | undefined;
  #requestedVerifier: InteractionPageVerifier | undefined;
  readonly #measurer: BrowserTextMeasurer;
  readonly #controller: DocumentController<InteractionDiagram>;
  readonly #routes = createDiagramRouteCache();
  readonly #listeners = new Set<
    (pick: InteractionDiagramPick | null) => void
  >();
  #candidate: {
    requestId: number;
    verified: boolean;
    scene: InteractionDiagramScene;
    svg: SVGSVGElement;
    atomLayers: InteractionAtomLayers | null;
    pharmacophore: InteractionPharmacophore | null;
    notes: InteractionNotes | null;
  } | null = null;
  #accepted: AcceptedInteractionView | null = null;
  #historical: HistoricalInteractionView | null = null;
  #svg: SVGSVGElement | null = null;
  #atomLayers: InteractionAtomLayers | null = null;
  #pharmacophore: InteractionPharmacophore | null = null;
  #notes: InteractionNotes | null = null;
  #selection: InteractionDiagramPick | null = null;
  #navigation: SvgNavigation | null = null;
  #pointerNavigation: PointerNavigationMode = "primary";
  #focus: string | null = null;
  #intent = 0;
  #sceneGeneration = 0;
  #disposed = false;
  #viewport: { width: number; height: number } | null = null;
  #operation: {
    readonly status: "idle" | "pending" | "accepted" | "failed" | "disposed";
    readonly error: SketcherError | null;
  } = Object.freeze({ status: "idle", error: null });
  constructor(
    container: HTMLElement,
    options: InteractionSvgViewOptions,
    verifyPage?: InteractionPageVerifier,
  ) {
    if (!container?.isConnected || !container.ownerDocument)
      throw new SketcherError(
        "invalid-input",
        "Mount the interaction view in a connected HTML container.",
      );
    this.#options = snapshotJson(
      options,
    ) as unknown as InteractionSvgViewOptions;
    validateSceneOptions({ ...this.#options, generation: 1 });
    if (verifyPage !== undefined && typeof verifyPage !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply a callable interaction page verifier.",
      );
    this.#verifyPage = verifyPage;
    this.#container = container;
    if (!container.ownerDocument.defaultView?.ResizeObserver)
      throw new SketcherError(
        "unsupported-feature",
        "This browser lacks viewport resize observation.",
      );
    this.#measurer = createBrowserTextMeasurer(container.ownerDocument);
    this.ready = this.#measurer.ready;
    this.#controller = createInteractionDiagramController({
      instanceId: this.#options.instanceId,
      ...(this.#options.preparationDeadlineMs !== undefined && {
        preparationDeadlineMs: this.#options.preparationDeadlineMs,
      }),
      prepare: async (input, context) => {
        // The controller runs one candidate and queues only the latest request.
        // Capture its policy before yielding to a superseding replacement.
        const verifier = this.#verifyPage ?? this.#requestedVerifier;
        await this.ready;
        if (this.#disposed || context.signal.aborted)
          throw new SketcherError(
            "disposed",
            "The diagram candidate has retired.",
          );
        const saved =
          input &&
          typeof input === "object" &&
          !Array.isArray(input) &&
          "kind" in input &&
          input.kind === "interaction-diagram-snapshot"
            ? prepareInteractionDiagramSnapshot(input)
            : null;
        const document = saved?.document ?? prepareInteractionDiagram(input);
        if (verifier) {
          const verified = await verifier(document.page, context);
          context.signal.throwIfAborted();
          if (verified !== true)
            throw new SketcherError(
              "invalid-input",
              "The host refused to verify the native interaction page.",
              "$.native.quantityRecordsText",
            );
        }
        const scene = buildInteractionSceneWithRouting(
          document,
          this.#measurer.measure,
          { ...this.#options, generation: ++this.#sceneGeneration },
          saved
            ? saved.pins
            : this.#accepted &&
                sameDiagramLayoutContext(this.#accepted.document, document)
              ? this.#accepted.scene.pins
              : [],
          saved
            ? saved.presentation
            : this.#accepted &&
                sameDiagramLayoutContext(this.#accepted.document, document)
              ? this.#accepted.scene.presentation
              : { collapsedParents: [] },
          saved
            ? saved.schemaVersion !== 1
              ? saved.filter
              : { occurrenceIndices: null }
            : this.#accepted &&
                sameDiagramLayoutContext(this.#accepted.document, document)
              ? this.#accepted.scene.filter
              : { occurrenceIndices: null },
          this.#routes.route,
        );
        const svg = renderInteractionDiagramSvg(
          scene,
          this.#container.ownerDocument,
        );
        if (this.#viewport) {
          svg.style.width = `${this.#viewport.width}px`;
          svg.style.height = `${this.#viewport.height}px`;
        }
        this.#candidate = {
          requestId: context.requestId,
          verified: !!verifier,
          scene,
          svg,
          atomLayers: saved && "atomLayers" in saved ? saved.atomLayers : null,
          pharmacophore:
            saved && "pharmacophore" in saved ? saved.pharmacophore : null,
          notes: saved?.schemaVersion === 7 ? saved.notes : null,
        };
        return document;
      },
    });
  }
  get state() {
    return Object.freeze({
      lifecycle: this.#disposed ? ("disposed" as const) : ("ready" as const),
      accepted: this.#accepted,
      historical: this.#historical,
      operation: this.#operation,
      selection: this.#selection,
      atomLayers: this.#atomLayers,
      viewport: this.#navigation?.state ?? null,
    });
  }
  /** A host may require verification for just this input. A verifier installed
   * at construction always takes precedence. Neither policy travels in JSON. */
  async replace(
    input: unknown,
    options?: { verifyPage: InteractionPageVerifier },
  ): Promise<InteractionViewReplacementResult> {
    const requested = options?.verifyPage;
    if (options !== undefined && typeof requested !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply a callable interaction page verifier.",
      );
    const intent = ++this.#intent;
    this.#requestedVerifier = requested;
    if (!this.#disposed)
      this.#operation = Object.freeze({ status: "pending", error: null });
    const result = await this.#controller.replace(input);
    if (intent === this.#intent) this.#requestedVerifier = undefined;
    if (this.#disposed)
      return Object.freeze({ status: "disposed", requestId: result.requestId });
    if (intent !== this.#intent)
      return Object.freeze({
        status: "superseded",
        requestId: result.requestId,
      });
    if (result.status === "accepted") {
      const candidate = this.#candidate;
      if (!candidate || candidate.requestId !== result.requestId)
        throw new SketcherError(
          "preparation-failed",
          "A coherent diagram candidate is unavailable.",
        );
      this.#candidate = null;
      this.#publish(
        candidate.scene,
        candidate.svg,
        result.snapshot.document,
        result.snapshot.generation,
        candidate.verified,
        candidate.atomLayers,
        candidate.pharmacophore,
        candidate.notes,
      );
      // Focusing the new SVG can synchronously run host handlers.
      if (this.#disposed || intent !== this.#intent)
        return Object.freeze({
          status: this.#disposed ? "disposed" : "superseded",
          requestId: result.requestId,
        });
      return Object.freeze({
        status: "accepted",
        requestId: result.requestId,
        accepted: this.#accepted!,
      });
    }
    if (this.#candidate?.requestId === result.requestId) this.#candidate = null;
    if (result.status === "failed")
      this.#operation = Object.freeze({
        status: "failed",
        error: result.error,
      });
    return result;
  }
  /** Retire an in-flight verification without removing the accepted diagram. */
  cancelPending(): boolean {
    if (this.#controller.state.operation.status !== "pending") return false;
    ++this.#intent;
    this.#requestedVerifier = undefined;
    this.#candidate = null;
    this.#operation = Object.freeze({
      status: this.#accepted ? "accepted" : "idle",
      error: null,
    });
    return this.#controller.cancelPending();
  }

  /** Accept a host-supplied adjacent diagram for the previously observed document generation. */
  async replacePage(
    direction: InteractionPageDirection,
    expectedDocumentGeneration: number,
    input: unknown,
  ): Promise<InteractionViewReplacementResult> {
    const current = this.#accepted,
      intent = this.#intent;
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (
      !current ||
      this.#operation.status === "pending" ||
      current.documentGeneration !== expectedDocumentGeneration ||
      (direction !== "previous" && direction !== "next")
    )
      throw new SketcherError(
        "invalid-input",
        "Supply a page for the current accepted diagram generation.",
      );
    const candidate = prepareInteractionDiagram(input);
    requireAdjacentInteractionPage(
      current.document.page,
      candidate.page,
      direction,
    );
    if (this.#intent !== intent)
      throw new SketcherError("invalid-input", "The page request has retired.");
    if (
      current.scene.presentation.observationLayout &&
      supportsSummaryLaneLayout(candidate)
    )
      return this.replace({
        schemaVersion: 3,
        kind: "interaction-diagram-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        routingAlgorithm: current.scene.routing.algorithm,
        document: candidate,
        pins: [],
        presentation: current.scene.presentation,
        filter: { occurrenceIndices: null },
      });
    return this.replace(candidate);
  }

  /** Navigate the same native analysis, preserving the prior frame if the next is accepted. */
  async replaceFrame(
    expectedDocumentGeneration: number,
    input: unknown,
  ): Promise<InteractionViewReplacementResult> {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    const current = this.#accepted;
    if (
      !current ||
      current.documentGeneration !== expectedDocumentGeneration ||
      this.#operation.status === "pending"
    )
      throw new SketcherError(
        "invalid-input",
        "Supply a frame for the current accepted diagram generation.",
      );
    const candidate = prepareInteractionDiagram(input);
    requireInteractionSiblingFrame(current.document.page, candidate.page);
    const previous = this.#captureHistory({
      kind: "frame",
      instanceId: current.scene.instanceId,
      sceneGeneration: current.scene.generation,
    });
    const result = await this.replace(candidate);
    if (result.status === "accepted" && this.#accepted === result.accepted)
      this.#historical = previous;
    return result;
  }

  /** Retire one exact live dependency after a host frame, parent or chemical revision. */
  invalidate(input: InteractionInvalidation): HistoricalInteractionView {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    const cause = snapshotJson(input) as unknown as InteractionInvalidation;
    const current = this.#accepted;
    if (
      !current ||
      !cause ||
      typeof cause !== "object" ||
      Array.isArray(cause) ||
      cause.instanceId !== current.scene.instanceId ||
      cause.sceneGeneration !== current.scene.generation ||
      !(cause.kind === "frame"
        ? Object.keys(cause).length === 3
        : (cause.kind === "parent" || cause.kind === "edit") &&
          Object.keys(cause).length === 4 &&
          current.document.parents.some(
            ({ parentIndex }) => parentIndex === cause.parentIndex,
          ))
    )
      throw new SketcherError(
        "invalid-input",
        "Supply a change notification for the exact current diagram.",
      );
    const historical = this.#captureHistory(cause);
    ++this.#intent;
    this.#historical = historical;
    this.#operation = Object.freeze({ status: "idle", error: null });
    this.#controller.retire();
    this.#releaseDrawing();
    this.#inspectionUpdates.notify();
    return historical;
  }
  /** Observe settled scene, selection, measurement and lifecycle changes. */
  subscribeInspection(listener: () => void): () => void {
    return this.#inspectionUpdates.subscribe(listener);
  }

  subscribeSelection(
    listener: (pick: InteractionDiagramPick | null) => void,
  ): () => void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (typeof listener !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply a diagram selection listener.",
      );
    if (this.#listeners.size >= 32)
      throw new SketcherError(
        "input-limit",
        "The diagram supports at most 32 selection subscriptions.",
      );
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  resize(width: number, height: number): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (
      ![width, height].every((n) => Number.isFinite(n) && n > 0 && n <= 16384)
    )
      throw new SketcherError(
        "invalid-input",
        "Invalid diagram viewport size.",
      );
    this.#viewport = { width, height };
    if (this.#svg) {
      this.#svg.style.width = `${width}px`;
      this.#svg.style.height = `${height}px`;
    }
    this.#navigation?.cancel();
  }
  /** Set wheel and drag handling for this view's live and future drawings. */
  setPointerNavigation(mode: PointerNavigationMode): void {
    this.#liveNavigation().setPointerNavigation(mode);
    this.#pointerNavigation = mode;
  }
  fit(): void {
    this.#liveNavigation().fit();
  }
  /** Locate the selected card, group, summary or molecular mark. The one-use
   * return action expires with this scene. No visible selection returns null. */
  locateSelection(): (() => boolean) | null {
    const navigation = this.#liveNavigation();
    const pick = this.#selection;
    if (!pick) return null;
    const scene = this.#accepted!.scene;
    // Keep the observation title and sibling roles in view, even when
    // the selected connector crosses the whole drawing.
    if (pick.kind === "participant" || pick.kind === "observation") {
      const card = scene.observations.find((row) =>
        pick.kind === "participant"
          ? row.occurrenceIndex === pick.member!.occurrenceIndex
          : row.id === pick.visualId,
      );
      return card ? navigation.locate(card.box) : null;
    }
    if (pick.kind === "group")
      return navigation.locate(
        scene.groups.find((g) => g.id === pick.visualId)!.box,
      );
    if (pick.kind === "parent-summary")
      return navigation.locate(
        scene.fragments.find((f) => f.parentIndex === pick.parentIndex)!.box,
      );
    const marks = this.#svg!.querySelector<SVGGElement>(
      ':scope > [data-layer="diagram-selection"]',
    )!;
    return navigation.locate(marks.getBBox());
  }
  /** Positive zoom, optionally anchored at a client CSS-pixel position. */
  zoomBy(factor: number, clientPoint?: Point): void {
    this.#liveNavigation().zoomBy(factor, clientPoint);
  }
  /** Move the drawing by client CSS pixels; scientific positions are immutable. */
  panBy(dx: number, dy: number): void {
    this.#liveNavigation().panBy(dx, dy);
  }
  #liveNavigation(): SvgNavigation {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (!this.#navigation)
      throw new SketcherError(
        "invalid-input",
        "Accept a diagram before navigating.",
      );
    return this.#navigation;
  }
  /** Select a visual target or an atom in an exact visible chemical parent. */
  setSelection(
    target: string | InteractionDiagramAtomTarget | null,
    expectedSceneGeneration: number,
  ): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (
      !this.#accepted ||
      expectedSceneGeneration !== this.#accepted.scene.generation
    )
      throw new SketcherError(
        "invalid-input",
        "Supply the exact current diagram generation and target.",
      );
    if (target === null) {
      this.#select(null);
      return;
    }
    const { scene } = this.#accepted;
    const input = typeof target === "string" ? target : snapshotJson(target);
    let pick: InteractionDiagramPick | null = null;
    if (typeof input === "string") {
      pick = inspectDiagramTarget(scene, input);
    } else if (
      input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).length === 2 &&
      "parentIndex" in input &&
      "atomId" in input &&
      typeof input.parentIndex === "number" &&
      Number.isSafeInteger(input.parentIndex) &&
      input.parentIndex >= 0 &&
      typeof input.atomId === "string"
    ) {
      pick = inspectDiagramAtom(scene, {
        parentIndex: input.parentIndex,
        atomId: input.atomId,
      });
    }
    if (!pick)
      throw new SketcherError(
        "invalid-input",
        "Unknown current diagram target.",
      );
    this.#select(pick);
  }
  /** Replace all visual pins atomically; empty pins deliberately restore lanes.
   * Refuses pending replacement, retired generations and conflicting positions. */
  setLayoutPins(
    pins: readonly InteractionDiagramPin[],
    expectedSceneGeneration: number,
  ): AcceptedInteractionView {
    return this.#relayout(
      pins,
      this.#accepted?.scene.presentation ?? { collapsedParents: [] },
      expectedSceneGeneration,
      this.#accepted?.scene.filter ?? { occurrenceIndices: null },
    );
  }
  /** Change visual detail without replacing scientific inputs or filtering roles. */
  setPresentation(
    presentation: InteractionDiagramPresentation,
    expectedSceneGeneration: number,
  ): AcceptedInteractionView {
    return this.#relayout(
      this.#accepted?.scene.pins ?? [],
      presentation,
      expectedSceneGeneration,
      this.#accepted?.scene.filter ?? { occurrenceIndices: null },
    );
  }
  /** Change only whole-observation visibility; retains the complete native page. */
  setFilter(
    filter: InteractionDiagramFilter,
    expectedSceneGeneration: number,
  ): AcceptedInteractionView {
    return this.#relayout(
      this.#accepted?.scene.pins ?? [],
      this.#accepted?.scene.presentation ?? { collapsedParents: [] },
      expectedSceneGeneration,
      filter,
    );
  }
  /** Install comparable owner-prepared layers across the current prepared participants. */
  setAtomLayers(
    input: InteractionAtomLayers | null,
    expectedSceneGeneration: number,
  ): void {
    const { document, scene } = this.#requireCurrent(expectedSceneGeneration);
    const layers =
      input === null ? null : prepareInteractionAtomLayers(input, document);
    showInteractionAtomLayers(this.#svg!, scene, layers);
    this.#atomLayers = layers;
    this.#syncAccessibility();
    this.#inspectionUpdates.notify();
  }
  /** Install or clear the observed feature inventory on the current ligand. */
  setPharmacophore(
    input: InteractionPharmacophore | null,
    expectedSceneGeneration: number,
  ): void {
    const { document, scene } = this.#requireCurrent(expectedSceneGeneration);
    const layer =
      input === null ? null : prepareInteractionPharmacophore(input, document);
    showInteractionPharmacophore(this.#svg!, scene, layer);
    this.#pharmacophore = layer;
  }
  get notes(): InteractionNotes | null {
    return this.#notes;
  }
  /** Notes change neither the drawing geometry nor its scientific inputs. */
  setNotes(
    input: InteractionNotes | null,
    expectedSceneGeneration: number,
  ): void {
    const { document } = this.#requireCurrent(expectedSceneGeneration);
    this.#notes =
      input === null ? null : prepareInteractionNotes(input, document);
    this.#inspectionUpdates.notify();
  }
  #requireCurrent(expectedSceneGeneration: number): AcceptedInteractionView {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (
      !this.#accepted ||
      expectedSceneGeneration !== this.#accepted.scene.generation ||
      this.#operation.status === "pending"
    )
      throw new SketcherError(
        "invalid-input",
        "Supply the exact current diagram generation after replacement settles.",
      );
    return this.#accepted;
  }
  #relayout(
    pins: readonly InteractionDiagramPin[],
    presentation: InteractionDiagramPresentation,
    expectedSceneGeneration: number,
    filter: InteractionDiagramFilter,
  ): AcceptedInteractionView {
    const current = this.#requireCurrent(expectedSceneGeneration);
    const scene = buildInteractionSceneWithRouting(
      current.document,
      this.#measurer.measure,
      { ...this.#options, generation: ++this.#sceneGeneration },
      pins,
      presentation,
      filter,
      this.#routes.route,
    );
    const svg = renderInteractionDiagramSvg(
      scene,
      this.#container.ownerDocument,
    );
    const hadSelection = this.#selection !== null;
    const accepted = this.#publish(
      scene,
      svg,
      current.document,
      current.documentGeneration,
      current.pageVerifiedByHost === true,
      this.#atomLayers,
      this.#pharmacophore,
      this.#notes,
    );
    if (hadSelection && this.#accepted === accepted && !this.#selection)
      this.#select(null);
    return accepted;
  }
  inspect(): InteractionDiagramInspection {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (!this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "Accept a diagram before inspecting it.",
      );
    return inspectInteractionDiagram(this.#accepted.scene);
  }
  /** Inspect the exact active BindingMT surface record when present. */
  inspectSurface(): InteractionSurfaceEvidence | null {
    return this.#atomLayers?.schemaVersion === 2
      ? this.#atomLayers.surface
      : null;
  }
  /** Inspect the exact retained OpenMM cross-set potential when present. */
  inspectNonbondedEnergy(): InteractionNonbondedEnergy | null {
    return this.#accepted
      ? inspectNonbondedEnergy(this.#accepted.document)
      : null;
  }
  /** Return the retained native feature inventory when present. */
  inspectPharmacophore(): InteractionPharmacophore | null {
    return this.#pharmacophore;
  }
  exportSvg(): string {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (!this.#svg)
      throw new SketcherError(
        "invalid-input",
        "Accept a diagram before exporting.",
      );
    const copy = this.#svg.cloneNode(true) as SVGSVGElement;
    const viewport = this.#svg.getBoundingClientRect();
    copy.setAttribute("width", String(viewport.width));
    copy.setAttribute("height", String(viewport.height));
    copy.style.width = `${viewport.width}px`;
    copy.style.height = `${viewport.height}px`;
    const metadata = copy.querySelector("metadata")!;
    metadata.textContent = JSON.stringify({
      ...JSON.parse(metadata.textContent!),
      ...(this.#atomLayers && { atomLayers: this.#atomLayers }),
      ...(this.#pharmacophore && { pharmacophore: this.#pharmacophore }),
      viewport: {
        width: viewport.width,
        height: viewport.height,
        units: "CSS pixels",
        viewBox: copy.getAttribute("viewBox"),
        camera: this.#navigation!.state,
      },
    });
    for (const role of ["selection", "focus"])
      copy.querySelector(`[data-layer="diagram-${role}"]`)!.replaceChildren();
    setSvgKeyboardTarget(copy, null);
    copy.removeAttribute("tabindex");
    for (const property of ["cursor", "touch-action", "user-select"])
      copy.style.removeProperty(property);
    return new XMLSerializer().serializeToString(copy);
  }
  /** Export the complete visible diagram with a printed source legend. */
  exportFigureSvg(options?: { readonly draftContext?: "historical" }): string {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (!this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "Accept a diagram before exporting it.",
      );
    const figure = renderInteractionFigure(
      this.#accepted.scene,
      this.#container.ownerDocument,
      this.#measurer.measure,
      this.#atomLayers,
      this.#pharmacophore,
      this.#accepted.pageVerifiedByHost === true,
      options?.draftContext,
      this.#notes,
    );
    return new XMLSerializer().serializeToString(figure);
  }
  /** Capture the accepted scientific bundle and visual intent, including during
   * pending/failed replacement. Live IDs, selection, DOM and host files are not persisted. */
  exportSnapshot(): InteractionDiagramSnapshot {
    if (this.#disposed)
      throw new SketcherError("disposed", "The diagram has been disposed.");
    if (!this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "Accept a diagram before saving it.",
      );
    const { document, scene } = this.#accepted;
    return prepareInteractionDiagramSnapshot({
      ...(this.#notes
        ? {
            schemaVersion: 7,
            filter: scene.filter,
            atomLayers: this.#atomLayers,
            pharmacophore: this.#pharmacophore,
            notes: this.#notes,
          }
        : this.#pharmacophore
          ? {
              schemaVersion: 5,
              filter: scene.filter,
              atomLayers: this.#atomLayers,
              pharmacophore: this.#pharmacophore,
            }
          : this.#atomLayers
            ? {
                schemaVersion: 4,
                filter: scene.filter,
                atomLayers: this.#atomLayers,
              }
            : document.schemaVersion === 2
              ? { schemaVersion: 3, filter: scene.filter }
              : scene.filter.occurrenceIndices === null
                ? { schemaVersion: 1 }
                : { schemaVersion: 2, filter: scene.filter }),
      kind: "interaction-diagram-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      routingAlgorithm: scene.routing.algorithm,
      document,
      pins: scene.pins,
      presentation: scene.presentation,
    });
  }
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    ++this.#intent;
    this.#controller.dispose();
    this.#listeners.clear();
    this.#releaseDrawing();
    this.#historical = null;
    this.#measurer.dispose();
    this.#operation = Object.freeze({ status: "disposed", error: null });
    this.#inspectionUpdates.close();
  }
  #captureHistory(cause: InteractionInvalidation): HistoricalInteractionView {
    return Object.freeze({
      cause: Object.freeze(cause),
      snapshot: this.exportSnapshot(),
      inspection: this.inspect(),
      atomLayers: this.#atomLayers,
    });
  }
  #releaseDrawing(): void {
    this.#requestedVerifier = undefined;
    this.#routes.clear();
    const svg = this.#svg;
    this.#navigation?.dispose();
    this.#navigation = null;
    this.#candidate = null;
    this.#selection = null;
    this.#accepted = null;
    this.#svg = null;
    this.#atomLayers = null;
    this.#pharmacophore = null;
    this.#notes = null;
    this.#focus = null;
    if (svg) {
      this.#wire(svg, false);
      if (svg.parentNode === this.#container) svg.remove();
    }
  }
  #publish(
    scene: InteractionDiagramScene,
    svg: SVGSVGElement,
    document: InteractionDiagram,
    documentGeneration: number,
    verified: boolean,
    atomLayers: InteractionAtomLayers | null = null,
    pharmacophore: InteractionPharmacophore | null = null,
    notes: InteractionNotes | null = null,
  ): AcceptedInteractionView {
    if (atomLayers) showInteractionAtomLayers(svg, scene, atomLayers);
    if (pharmacophore) showInteractionPharmacophore(svg, scene, pharmacophore);
    if (this.#viewport) {
      svg.style.width = `${this.#viewport.width}px`;
      svg.style.height = `${this.#viewport.height}px`;
    }
    const navigation = new SvgNavigation(svg, scene.bounds, {
      pointerNavigation: this.#pointerNavigation,
    });
    const old = this.#svg;
    const owner = svg.ownerDocument;
    const hadFocus = old !== null && owner.activeElement === old;
    this.#navigation?.dispose();
    if (old) this.#wire(old, false);
    if (old?.parentNode === this.#container) old.before(svg);
    else this.#container.append(svg);
    this.#svg = svg;
    this.#atomLayers = atomLayers;
    this.#pharmacophore = pharmacophore;
    this.#notes = notes;
    this.#navigation = navigation;
    this.#selection = null;
    this.#focus = null;
    const accepted = Object.freeze({
      document,
      documentGeneration,
      scene,
      ...(verified && { pageVerifiedByHost: true as const }),
    });
    this.#accepted = accepted;
    this.#wire(svg, true);
    this.#operation = Object.freeze({ status: "accepted", error: null });
    this.#inspectionUpdates.notify();
    // Blur handlers can inspect the new drawing or choose where focus goes.
    if (old?.parentNode === this.#container) {
      old.blur();
      if (old.parentNode === this.#container) old.remove();
    }
    if (
      hadFocus &&
      this.#accepted === accepted &&
      owner.activeElement === owner.body
    )
      svg.focus({ preventScroll: true });
    return accepted;
  }
  #select(pick: InteractionDiagramPick | null): void {
    const accepted = this.#accepted;
    this.#selection = pick;
    drawDiagramIndicator(this.#svg!, this.#accepted!.scene, pick, "selection");
    this.#syncAccessibility();
    this.#inspectionUpdates.notify();
    for (const listener of [...this.#listeners]) {
      if (
        this.#disposed ||
        this.#selection !== pick ||
        this.#accepted !== accepted
      )
        break;
      if (this.#listeners.has(listener)) notifyObserver(listener, pick);
    }
  }
  #syncAccessibility(): void {
    const scene = this.#accepted!.scene;
    const focused = this.#focus && inspectDiagramTarget(scene, this.#focus);
    setSvgKeyboardTarget(
      this.#svg!,
      focused
        ? describeInteractionTarget(scene, focused, this.#atomLayers)
        : null,
      this.#selection &&
        describeInteractionTarget(scene, this.#selection, this.#atomLayers),
    );
  }
  #wire(svg: SVGSVGElement, attach: boolean): void {
    for (const [name, listener] of [
      ["click", this.#click],
      ["keydown", this.#key],
    ] as const)
      if (attach) svg.addEventListener(name, listener as EventListener);
      else svg.removeEventListener(name, listener as EventListener);
  }
  readonly #click = (event: MouseEvent): void => {
    if (this.#disposed || event.currentTarget !== this.#svg || !this.#accepted)
      return;
    if (this.#navigation?.consumeClick()) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const matrix = this.#svg!.getScreenCTM();
    if (!matrix) return;
    const box = this.#svg!.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      return;
    this.#select(
      hitTestInteractionDiagramScene(
        this.#accepted.scene,
        { x: event.clientX, y: event.clientY },
        matrix,
      ),
    );
  };
  readonly #key = (event: KeyboardEvent): void => {
    if (
      this.#disposed ||
      event.currentTarget !== this.#svg ||
      !this.#accepted ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (event.shiftKey && event.key !== "+")
    )
      return;
    if (this.#navigation?.handleKey(event)) return;
    const scene = this.#accepted.scene;
    if (
      ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)
    ) {
      const targets = [
        ...scene.observations.map((o) => o.id),
        ...scene.incidences.map((i) => i.id),
        ...scene.groups.map((g) => g.id),
        ...scene.fragments.flatMap((f) => (f.summary ? [f.summary.id] : [])),
      ];
      if (!targets.length) return;
      event.preventDefault();
      const direction = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
      const current = this.#focus === null ? -1 : targets.indexOf(this.#focus);
      const next =
        current < 0
          ? direction > 0
            ? 0
            : targets.length - 1
          : (current + direction + targets.length) % targets.length;
      this.#focus = targets[next]!;
      drawDiagramIndicator(
        this.#svg!,
        scene,
        inspectDiagramTarget(scene, this.#focus),
        "focus",
      );
      this.#syncAccessibility();
    } else if ((event.key === "Enter" || event.key === " ") && this.#focus) {
      event.preventDefault();
      this.#select(inspectDiagramTarget(scene, this.#focus));
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.#focus = null;
      drawDiagramIndicator(this.#svg!, scene, null, "focus");
      this.#select(null);
    }
  };
}
export function createInteractionSvgView(
  container: HTMLElement,
  options: InteractionSvgViewOptions,
  verifyPage?: InteractionPageVerifier,
): InteractionSvgView {
  return new InteractionSvgView(container, options, verifyPage);
}
