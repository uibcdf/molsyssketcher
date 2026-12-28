import { createMolecularController } from "./controller.js";
import type {
  DocumentController,
  PreparationContext,
  ReplacementResult,
} from "./controller.js";
import { SketcherError } from "./diagnostics.js";
import {
  prepareMolecularAnnotations,
  prepareMolecularAtomLayer,
  prepareMolecularSourceRequest,
  prepareMolecularViewSnapshot,
  prepareSuppliedMolecule,
  receiveMolecularPreparation,
  sameMolecularContext,
  systemAtom,
} from "./documents.js";
import {
  buildMolecularScene,
  describeCipDescriptor,
  describeDativeBond,
  describeEnhancedStereo,
  describeRadicalElectrons,
  describeUnknownDoubleStereo,
  describeUnknownTetrahedralStereo,
  enhancedStereoLabel,
  createMolecularScenePick,
  hitTestMolecularScene,
  validateSceneOptions,
} from "./scene.js";
import type { MolecularScene, SceneOptions, ScenePick } from "./scene.js";
import {
  createBrowserTextMeasurer,
  renderAtomOutline,
  renderMolecularSvg,
  setSvgKeyboardTarget,
  showMolecularAtomLayer,
  SVG_COLORS,
} from "./svg.js";
import type { BrowserTextMeasurer } from "./svg.js";
import { showMolecularAnnotations } from "./molecular-annotations.js";
import { renderMolecularFigure } from "./molecular-figure.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";
import type {
  EnhancedStereoGroup,
  PreparedMolecule,
  MolecularAtomLayer,
  MolecularAtomLayerRow,
  MolecularAnnotations,
  MolecularChemicalExports,
  MolecularOwnerExports,
  MolecularCovalentContinuations,
  MolecularPreparationRequest,
  MolecularPreparationResult,
  MolecularViewSnapshot,
  SemanticAtom,
  SemanticBond,
  DepictionAtom,
  DepictionBond,
} from "./types.js";
import { snapshotJson } from "./json.js";
import type { Point } from "./geometry.js";
import { viewportBounds } from "./viewport.js";
import type { ViewportState } from "./viewport.js";
import { SvgNavigation } from "./svg-navigation.js";
import type { PointerNavigationMode } from "./svg-navigation.js";
import { InspectionUpdates, notifyObserver } from "./inspection-updates.js";

export type MolecularSvgViewOptions = Omit<SceneOptions, "generation"> & {
  readonly preparationDeadlineMs?: number;
};
export type MolecularSourcePreparer = (
  request: MolecularPreparationRequest,
  context: PreparationContext,
) => unknown | Promise<unknown>;
export interface AcceptedMolecularView {
  readonly document: PreparedMolecule;
  readonly documentGeneration: number;
  readonly scene: MolecularScene;
  readonly chemicalExports?: MolecularOwnerExports;
}
export interface MolecularAtomMeasurement {
  readonly label: string;
  readonly result: MolecularAtomLayer["result"];
  readonly field: string;
  readonly unit: string;
  readonly row: MolecularAtomLayerRow;
}
/** Current prepared-graph correspondence and original declaration, not a 3D map. */
export type MolecularSelectionInspection = {
  readonly selection: ScenePick;
  readonly documentGeneration: number;
  readonly original: PreparedMolecule["original"];
  readonly provider: PreparedMolecule["provider"];
} & (
  | {
      readonly kind: "atom";
      readonly semantic: SemanticAtom;
      readonly depiction: DepictionAtom;
      readonly stereoGroup?: EnhancedStereoGroup;
      readonly measurement?: MolecularAtomMeasurement;
      readonly covalentContinuations?: Pick<
        MolecularCovalentContinuations,
        "source" | "sourceStructureIndex" | "sourceChemicalStateIndex" | "cuts"
      > & {
        readonly atom: MolecularCovalentContinuations["retainedAtoms"][number];
      };
    }
  | {
      readonly kind: "bond";
      readonly semantic: SemanticBond;
      readonly depiction: DepictionBond;
    }
);
type MolecularInteractionChange =
  | {
      readonly kind: "selection" | "hover" | "focus";
      readonly pick: ScenePick | null;
    }
  | { readonly kind: "scene"; readonly accepted: AcceptedMolecularView }
  | { readonly kind: "atom-layer"; readonly layer: MolecularAtomLayer | null }
  | {
      readonly kind: "annotations";
      readonly annotations: MolecularAnnotations | null;
    };

export type MolecularInteractionEvent = MolecularInteractionChange & {
  readonly instanceId: string;
  readonly documentId: string;
  readonly sceneGeneration: number;
};
export type ViewReplacementResult =
  | {
      readonly status: "accepted";
      readonly requestId: number;
      readonly accepted: AcceptedMolecularView;
    }
  | Exclude<
      ReplacementResult<PreparedMolecule>,
      { readonly status: "accepted" }
    >;

/** Experimental independently mounted read-only surface for supplied depictions. */
export class MolecularSvgView {
  readonly ready: Promise<void>;
  readonly #inspectionUpdates = new InspectionUpdates();
  readonly #container: HTMLElement;
  readonly #options: MolecularSvgViewOptions;
  readonly #measurer: BrowserTextMeasurer;
  readonly #controller: DocumentController<PreparedMolecule>;
  readonly #listeners = new Set<(pick: ScenePick | null) => void>();
  readonly #hoverListeners = new Set<(pick: ScenePick | null) => void>();
  readonly #interactionListeners = new Set<
    (event: MolecularInteractionEvent) => void
  >();
  readonly #eventVersions: Partial<
    Record<MolecularInteractionEvent["kind"], number>
  > = {};
  #candidate: {
    requestId: number;
    scene: MolecularScene;
    svg: SVGSVGElement;
    chemicalExports?: MolecularOwnerExports;
    atomLayer: MolecularAtomLayer | null;
    annotations: MolecularAnnotations | null;
  } | null = null;
  #accepted: AcceptedMolecularView | null = null;
  #svg: SVGSVGElement | null = null;
  #atomLayer: MolecularAtomLayer | null = null;
  #annotations: MolecularAnnotations | null = null;
  #selection: ScenePick | null = null;
  #hover: ScenePick | null = null;
  #navigation: SvgNavigation | null = null;
  #pointerNavigation: PointerNavigationMode = "primary";
  #focus: ScenePick | null = null;
  #intent = 0;
  #disposed = false;
  #viewport: { width: number; height: number } | null = null;
  #operation: {
    readonly status: "idle" | "pending" | "accepted" | "failed" | "disposed";
    readonly error: SketcherError | null;
  } = Object.freeze({ status: "idle", error: null });

  constructor(
    container: HTMLElement,
    options: MolecularSvgViewOptions,
    prepareSource?: MolecularSourcePreparer,
  ) {
    if (!container?.isConnected || !container.ownerDocument)
      throw new SketcherError(
        "invalid-input",
        "Mount the view in a connected HTML container.",
      );
    validateSceneOptions({ ...options, generation: 1 });
    if (prepareSource !== undefined && typeof prepareSource !== "function")
      throw new SketcherError(
        "invalid-input",
        "Supply a callable molecular source preparer.",
      );
    this.#container = container;
    this.#options = Object.freeze({ ...options });
    if (!container.ownerDocument.defaultView?.ResizeObserver)
      throw new SketcherError(
        "unsupported-feature",
        "This browser lacks viewport resize observation.",
      );
    this.#controller = createMolecularController({
      instanceId: options.instanceId,
      ...(options.preparationDeadlineMs !== undefined && {
        preparationDeadlineMs: options.preparationDeadlineMs,
      }),
      prepare: async (input, context) => {
        await this.ready;
        context.signal.throwIfAborted();
        let preparation: MolecularPreparationResult | undefined;
        let snapshot: MolecularViewSnapshot | undefined;
        if (input && typeof input === "object" && "kind" in input) {
          if (input.kind === "molecular-preparation-request") {
            const request = prepareMolecularSourceRequest(input);
            if (!prepareSource)
              throw new SketcherError(
                "unsupported-feature",
                "The host has not supplied a molecular source preparer.",
              );
            const received = await prepareSource(request, context);
            context.signal.throwIfAborted();
            preparation = receiveMolecularPreparation(received, request);
          } else if (input.kind === "molecular-view-snapshot") {
            snapshot = prepareMolecularViewSnapshot(input);
          }
        }
        const document =
          preparation?.document ??
          snapshot?.document ??
          prepareSuppliedMolecule(input);
        const atomLayer = snapshot?.atomLayer ?? null;
        const annotations = snapshot?.annotations ?? null;
        if (this.#measurer.loadText)
          await this.#measurer.loadText(
            document.depiction.atoms.map(({ label }) => label).join("") +
              (document.stereoGroups?.map(enhancedStereoLabel).join("") ?? "") +
              (annotations?.marks
                .map((mark) => (mark.kind === "label" ? mark.text : ""))
                .join("") ?? ""),
          );
        if (context.signal.aborted || this.#disposed)
          throw new SketcherError(
            "disposed",
            "The drawing preparation has retired.",
          );
        const scene = buildMolecularScene(document, this.#measurer.measure, {
          ...this.#options,
          generation: context.requestId,
        });
        const svg = renderMolecularSvg(scene, this.#container.ownerDocument);
        showMolecularAtomLayer(svg, scene, atomLayer);
        showMolecularAnnotations(
          svg,
          scene,
          annotations,
          this.#measurer.measure,
        );
        if (this.#viewport) {
          svg.style.width = `${this.#viewport.width}px`;
          svg.style.height = `${this.#viewport.height}px`;
        }
        this.#candidate = {
          requestId: context.requestId,
          scene,
          svg,
          atomLayer,
          annotations,
          ...(preparation && { chemicalExports: preparation.exports }),
        };
        return document;
      },
    });
    this.#measurer = createBrowserTextMeasurer(
      container.ownerDocument,
      this.#options.fontFamily,
    );
    this.ready = this.#measurer.ready;
  }

  get state() {
    return Object.freeze({
      lifecycle: this.#disposed ? ("disposed" as const) : ("ready" as const),
      accepted: this.#accepted,
      operation: this.#operation,
      selection: this.#selection,
      atomLayer: this.#atomLayer,
      annotations: this.#annotations,
      hover: this.#hover,
      focus: this.#focus,
      viewport: this.#navigation?.state ?? null,
      work: this.#controller.state.work,
    });
  }

  /** Resolve a current event through explicit semantic/display correspondence.
   * Host Card revisions and source navigation remain owned by the caller. */
  inspectSelection(selection: ScenePick): MolecularSelectionInspection {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    const input = snapshotJson(selection) as unknown as ScenePick;
    const fail = (): never => {
      throw new SketcherError(
        "invalid-input",
        "Supply an exact current molecular selection and context.",
      );
    };
    const current = this.#accepted;
    if (
      !current ||
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).length !== 8 ||
      !["atom", "bond"].includes(input.kind) ||
      typeof input.semanticId !== "string" ||
      typeof input.displayId !== "string"
    )
      return fail();
    const { scene, document } = current;
    const context = input.context;
    const reference = (v: unknown): boolean =>
      !!v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.keys(v).sort().join() === "generation,id,owner";
    if (
      input.instanceId !== scene.instanceId ||
      input.documentId !== document.id ||
      input.sceneGeneration !== scene.generation ||
      input.depictionGeneration !== scene.depictionGeneration ||
      !context ||
      typeof context !== "object" ||
      Array.isArray(context) ||
      Object.keys(context).sort().join() !==
        "chemicalState,molecule,preparation,structure" ||
      !reference(context.molecule) ||
      !reference(context.preparation) ||
      !sameMolecularContext(context, document.context)
    )
      return fail();
    const base = {
      selection: input,
      documentGeneration: current.documentGeneration,
      original: document.original,
      provider: document.provider,
    };
    if (input.kind === "atom") {
      const semantic = document.atoms.find((a) => a.id === input.semanticId);
      const depiction = document.depiction.atoms.find(
        (a) => a.id === input.displayId && a.atomId === input.semanticId,
      );
      if (!semantic || !depiction) return fail();
      const layer = this.#atomLayer;
      const row = layer?.atoms.find(
        ({ displayId }) => displayId === depiction.id,
      );
      const measurement =
        row && layer
          ? Object.freeze({
              label: layer.label,
              result: layer.result,
              field: layer.quantity.field,
              unit: layer.quantity.unit,
              row,
            })
          : undefined;
      const continuations = document.depiction.covalentContinuations;
      const stereoGroup = document.stereoGroups?.find(({ atomIds }) =>
        atomIds.includes(semantic.id),
      );
      const cuts = continuations?.cuts.filter(
        ({ atomId }) => atomId === semantic.id,
      );
      return Object.freeze({
        ...base,
        kind: "atom",
        semantic,
        depiction,
        ...(stereoGroup && { stereoGroup }),
        ...(measurement && { measurement }),
        ...(continuations &&
          cuts?.length && {
            covalentContinuations: Object.freeze({
              source: continuations.source,
              sourceStructureIndex: continuations.sourceStructureIndex,
              sourceChemicalStateIndex: continuations.sourceChemicalStateIndex,
              atom: continuations.retainedAtoms.find(
                ({ atomId }) => atomId === semantic.id,
              )!,
              cuts: Object.freeze(cuts),
            }),
          }),
      });
    }
    const semantic = document.bonds.find((b) => b.id === input.semanticId);
    const depiction = document.depiction.bonds.find(
      (b) => b.id === input.displayId && b.bondId === input.semanticId,
    );
    if (!semantic || !depiction) return fail();
    return Object.freeze({ ...base, kind: "bond", semantic, depiction });
  }

  /** Describe the exact current target using prepared attributes and presentation data. */
  describeSelection(selection: ScenePick): string {
    const info = this.inspectSelection(selection);
    if (info.kind === "bond") {
      if (info.semantic.unknownDoubleStereo)
        return `${describeUnknownDoubleStereo(info.semantic.id)}, between ${info.semantic.atoms.join(" and ")}`;
      if (info.semantic.unknownTetrahedralAtoms)
        return describeUnknownTetrahedralStereo(
          info.semantic.id,
          info.semantic.unknownTetrahedralAtoms,
        );
      const donor = info.semantic.dativeFrom;
      if (donor)
        return describeDativeBond(
          info.semantic.id,
          donor,
          info.semantic.atoms.find((id) => id !== donor)!,
        );
      const style = info.depiction.style.replace("-", " ");
      const origin = this.#accepted!.document.depiction.atoms.find(
        ({ id }) => id === info.depiction.from,
      )?.atomId;
      return (
        `bond ${info.semantic.id}, ${style}, between ${info.semantic.atoms.join(" and ")}` +
        (info.semantic.assignedDoubleStereo
          ? `, assigned ${describeCipDescriptor(info.semantic.assignedDoubleStereo)} stereochemistry`
          : "") +
        (origin ? `, directed from ${origin}` : "")
      );
    }
    const atom = info.semantic;
    let label = `atom ${atom.id}, ${atom.element}`;
    if (atom.isotope !== null) label += `, isotope ${atom.isotope}`;
    if (atom.formalCharge) label += `, formal charge ${atom.formalCharge}`;
    if (atom.radicalElectrons)
      label += `, ${describeRadicalElectrons(atom.radicalElectrons)}`;
    if (atom.atomMapNumber) label += `, atom map ${atom.atomMapNumber}`;
    if (atom.assignedTetrahedralStereo)
      label += `, assigned tetrahedral CIP ${describeCipDescriptor(atom.assignedTetrahedralStereo)}`;
    if (info.stereoGroup)
      label += `, ${describeEnhancedStereo(info.stereoGroup)}`;
    if (atom.hydrogenCount !== null)
      label += `, ${atom.hydrogenCount} attached hydrogen${atom.hydrogenCount === 1 ? "" : "s"}`;
    const document = this.#accepted!.document;
    const mapped = systemAtom(document, atom.id);
    if (mapped) {
      label += `, topology atom ${mapped.topologyIndex}, analysis atom ${mapped.analysisIndex}, source atom ${mapped.sourceIndex}`;
      const retained =
        document.depiction.covalentContinuations?.retainedAtoms.find(
          (row) => row.atomId === atom.id,
        );
      if (retained)
        label += `, deposited atom ${retained.sourceIndex}, deposited ID ${retained.sourceAtomId}`;
    }
    if (info.measurement) {
      const { label: quantity, row, unit } = info.measurement;
      label +=
        row.status === "present"
          ? `, ${quantity} ${row.formattedValue} ${unit}`
          : `, ${quantity} unavailable. ${row.reason}`;
    }
    for (const cut of info.covalentContinuations?.cuts ?? [])
      label += `. ${describeCovalentContinuation(cut)}`;
    return label;
  }

  /** Capture this drawing for a temporary visit. Invoking the returned
   * function reopens the exact source in this view with a fresh generation.
   * The camera and selection stay local to the session. */
  createReturnPoint(): () => Promise<ViewReplacementResult> {
    const snapshot = this.exportSnapshot();
    const viewport = this.#liveNavigation().state;
    const selection = this.#selection;
    const chemicalExports = this.#accepted!.chemicalExports;
    return () =>
      this.#replace(snapshot, { viewport, selection, chemicalExports });
  }

  replace(input: unknown): Promise<ViewReplacementResult> {
    return this.#replace(input);
  }

  async #replace(
    input: unknown,
    restore?: {
      viewport: ViewportState;
      selection: ScenePick | null;
      chemicalExports: MolecularOwnerExports | undefined;
    },
  ): Promise<ViewReplacementResult> {
    const intent = ++this.#intent;
    if (!this.#disposed)
      this.#operation = Object.freeze({ status: "pending", error: null });
    const result = await this.#controller.replace(input);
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
          "A coherent drawing candidate is unavailable.",
        );
      const navigation = new SvgNavigation(
        candidate.svg,
        candidate.scene.bounds,
        {
          pointerNavigation: this.#pointerNavigation,
          ...(restore && { initialViewport: restore.viewport }),
          hover: (event) => this.#setHover(event ? this.#pick(event) : null),
          cursor: () => (this.#hover ? "pointer" : undefined),
        },
      );
      const previous = this.#svg;
      const hadHover = this.#hover !== null;
      this.#navigation?.dispose();
      if (previous) this.#wire(previous, false);
      if (previous?.parentNode === this.#container)
        previous.before(candidate.svg);
      else this.#container.append(candidate.svg);
      this.#svg = candidate.svg;
      const chemicalExports =
        restore?.chemicalExports ?? candidate.chemicalExports;
      this.#accepted = Object.freeze({
        document: result.snapshot.document,
        documentGeneration: result.snapshot.generation,
        scene: candidate.scene,
        ...(chemicalExports && { chemicalExports }),
      });
      this.#candidate = null;
      this.#atomLayer = candidate.atomLayer;
      this.#annotations = candidate.annotations;
      this.#selection = restore?.selection
        ? createMolecularScenePick(
            candidate.scene,
            restore.selection.kind,
            restore.selection,
          )
        : null;
      this.#hover = null;
      this.#focus = null;
      this.#navigation = navigation;
      navigation.updateCursor();
      this.#wire(this.#svg, true);
      if (this.#selection) {
        this.#drawIndicator(this.#selection, "selection");
        this.#syncAccessibility();
      }
      this.#operation = Object.freeze({ status: "accepted", error: null });
      this.#inspectionUpdates.notify();
      // Blur handlers can inspect the new drawing or close the view.
      if (previous?.parentNode === this.#container) {
        previous.blur();
        if (previous.parentNode === this.#container) previous.remove();
      }
      if (
        !this.#disposed &&
        intent === this.#intent &&
        hadHover &&
        !this.#hover
      )
        this.#emitInteraction({ kind: "hover", pick: null });
      if (!this.#disposed && intent === this.#intent)
        this.#emitInteraction({ kind: "scene", accepted: this.#accepted! });
      if (this.#disposed)
        return Object.freeze({
          status: "disposed",
          requestId: result.requestId,
        });
      if (intent !== this.#intent)
        return Object.freeze({
          status: "superseded",
          requestId: result.requestId,
        });
      return Object.freeze({
        status: "accepted",
        requestId: result.requestId,
        accepted: this.#accepted,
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

  /** Cancel an unpublished replacement and keep the accepted drawing, selection and camera. */
  cancelPending(): boolean {
    if (this.#controller.state.operation.status !== "pending") return false;
    ++this.#intent;
    this.#candidate = null;
    this.#operation = Object.freeze({
      status: this.#accepted ? "accepted" : "idle",
      error: null,
    });
    return this.#controller.cancelPending();
  }

  subscribeSelection(listener: (pick: ScenePick | null) => void): () => void {
    return this.#subscribe(this.#listeners, listener);
  }

  resize(width: number, height: number): void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (
      ![width, height].every((n) => Number.isFinite(n) && n > 0 && n <= 16384)
    )
      throw new SketcherError("invalid-input", "Invalid SVG viewport size.");
    this.#viewport = { width, height };
    if (this.#svg) {
      this.#svg.style.width = `${width}px`;
      this.#svg.style.height = `${height}px`;
    }
    this.#navigation?.cancel();
  }

  subscribeHover(listener: (pick: ScenePick | null) => void): () => void {
    return this.#subscribe(this.#hoverListeners, listener);
  }

  subscribeInteraction(
    listener: (event: MolecularInteractionEvent) => void,
  ): () => void {
    return this.#subscribe(this.#interactionListeners, listener);
  }

  /** Observe settled scene, selection, measurement and lifecycle changes. */
  subscribeInspection(listener: () => void): () => void {
    return this.#inspectionUpdates.subscribe(listener);
  }

  #subscribe<T>(
    listeners: Set<(event: T) => void>,
    listener: (event: T) => void,
  ): () => void {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (typeof listener !== "function")
      throw new SketcherError(
        "invalid-input",
        "An interaction listener must be a function.",
      );
    if (listeners.size >= 32)
      throw new SketcherError(
        "input-limit",
        "The view supports at most 32 subscriptions per channel.",
      );
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Host-controlled exploration selection; never infer a target across scenes. */
  setSelection(
    target: Pick<ScenePick, "kind" | "semanticId"> | null,
    expectedSceneGeneration: number,
  ): void {
    this.#liveCamera();
    const input = snapshotJson(target);
    const { scene } = this.#liveCamera();
    if (expectedSceneGeneration !== scene.generation)
      throw new SketcherError(
        "invalid-input",
        "The selection targets a retired scene generation.",
      );
    if (input === null) {
      this.#select(null);
      return;
    }
    if (
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).length !== 2
    )
      throw new SketcherError(
        "invalid-input",
        "A semantic selection requires kind and semanticId.",
      );
    const selection = input as {
      readonly kind: unknown;
      readonly semanticId: unknown;
    };
    const objects =
      selection.kind === "atom"
        ? scene.atoms
        : selection.kind === "bond"
          ? scene.bonds
          : [];
    const object = objects.find(
      (item) => item.semanticId === selection.semanticId,
    );
    if (!object)
      throw new SketcherError(
        "invalid-input",
        "The semantic selection target is unavailable.",
      );
    this.#select(
      createMolecularScenePick(
        scene,
        selection.kind as ScenePick["kind"],
        object,
      ),
    );
  }

  /** Set wheel and drag handling for this view's live and future drawings. */
  setPointerNavigation(mode: PointerNavigationMode): void {
    this.#liveNavigation().setPointerNavigation(mode);
    this.#pointerNavigation = mode;
  }

  fit(): void {
    this.#liveNavigation().fit();
  }

  /** Frame the selected atom or both bond endpoints. The one-use return
   * action expires with this scene. No visible selection returns null. */
  locateSelection(): (() => boolean) | null {
    const navigation = this.#liveNavigation();
    if (!this.#selection) return null;
    const marks = this.#svg!.querySelector<SVGGElement>(
      ':scope > [data-layer="selection"]',
    )!;
    return navigation.locate(marks.getBBox());
  }

  /** Positive zoom, optionally anchored at a client CSS-pixel position. */
  zoomBy(factor: number, clientPoint?: Point): void {
    this.#liveNavigation().zoomBy(factor, clientPoint);
  }

  /** Move the drawing by client CSS pixels without changing source coordinates. */
  panBy(dx: number, dy: number): void {
    this.#liveNavigation().panBy(dx, dy);
  }

  /** Replace an overlay on the expected accepted scene without changing the molecule. */
  setAtomLayer(
    input: MolecularAtomLayer | null,
    expectedSceneGeneration: number,
  ): void {
    const { svg, document, scene } = this.#presentationTarget(
      expectedSceneGeneration,
    );
    const layer =
      input === null ? null : prepareMolecularAtomLayer(input, document);
    showMolecularAtomLayer(svg, scene, layer);
    this.#atomLayer = layer;
    this.#syncAccessibility();
    this.#emitInteraction({ kind: "atom-layer", layer });
  }

  /** Replace host annotation marks on the exact current molecular scene. */
  setAnnotations(
    input: MolecularAnnotations | null,
    expectedSceneGeneration: number,
  ): void {
    const { svg, document, scene } = this.#presentationTarget(
      expectedSceneGeneration,
    );
    const annotations =
      input === null ? null : prepareMolecularAnnotations(input, document);
    showMolecularAnnotations(svg, scene, annotations, this.#measurer.measure);
    this.#annotations = annotations;
    this.#emitInteraction({ kind: "annotations", annotations });
  }

  #presentationTarget(expectedSceneGeneration: number) {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (
      !this.#accepted ||
      !this.#svg ||
      this.#accepted.scene.generation !== expectedSceneGeneration
    )
      throw new SketcherError(
        "invalid-input",
        "Supply the current scene generation for a molecular overlay.",
      );
    const { document, scene } = this.#accepted;
    return { svg: this.#svg, document, scene };
  }

  /** Return the retained original text or an owner-supplied chemical serialization. */
  exportChemical(format: "original" | keyof MolecularChemicalExports): string {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (!this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "Accept a molecule before exporting chemistry.",
      );
    if (format === "original") return this.#accepted.document.original.data;
    const data =
      (format === "smiles" || format === "mol") &&
      this.#accepted.chemicalExports?.[format];
    if (!data)
      throw new SketcherError(
        "unsupported-feature",
        data === null
          ? "SMILES would lose the declared stereochemistry."
          : "The accepted source has no owner export in this format.",
      );
    return data;
  }

  exportSvg(): string {
    if (this.#disposed || !this.#accepted || !this.#svg)
      throw new SketcherError(
        "invalid-input",
        "An accepted live drawing is required for export.",
      );
    const svg = renderMolecularSvg(
      this.#accepted.scene,
      this.#container.ownerDocument,
    );
    showMolecularAtomLayer(svg, this.#accepted.scene, this.#atomLayer);
    showMolecularAnnotations(
      svg,
      this.#accepted.scene,
      this.#annotations,
      this.#measurer.measure,
    );
    const bounds = this.#svg.getBoundingClientRect();
    svg.setAttribute("width", String(Math.max(1, bounds.width)));
    svg.setAttribute("height", String(Math.max(1, bounds.height)));
    const camera = this.#navigation?.state;
    if (camera) {
      const cameraBounds = viewportBounds(this.#accepted.scene.bounds, camera);
      svg.setAttribute(
        "viewBox",
        `${cameraBounds.x} ${cameraBounds.y} ${cameraBounds.width} ${cameraBounds.height}`,
      );
      const metadata = svg.querySelector("metadata")!;
      metadata.textContent = JSON.stringify({
        ...JSON.parse(metadata.textContent!),
        ...(this.#atomLayer && { atomLayer: this.#atomLayer }),
        ...(this.#annotations && { annotations: this.#annotations }),
        viewport: {
          camera,
          viewBox: cameraBounds,
          width: Math.max(1, bounds.width),
          height: Math.max(1, bounds.height),
        },
      });
    }
    svg.removeAttribute("tabindex");
    return new XMLSerializer().serializeToString(svg);
  }

  exportSnapshot(): MolecularViewSnapshot {
    if (this.#disposed || !this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "An accepted live molecule is required to save a view.",
      );
    return prepareMolecularViewSnapshot({
      schemaVersion: 1,
      kind: "molecular-view-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      document: this.#accepted.document,
      atomLayer: this.#atomLayer,
      annotations: this.#annotations,
    });
  }

  /** Export the whole accepted scene and its visible source and science legend. */
  exportFigureSvg(): string {
    if (this.#disposed || !this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "An accepted live drawing is required for export.",
      );
    const figure = renderMolecularFigure(
      this.#accepted.scene,
      this.#container.ownerDocument,
      this.#measurer.measure,
      this.#atomLayer,
      this.#annotations,
    );
    return new XMLSerializer().serializeToString(figure);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    ++this.#intent;
    this.#controller.dispose();
    this.#measurer.dispose();
    this.#navigation?.dispose();
    this.#navigation = null;
    if (this.#svg) this.#wire(this.#svg, false);
    this.#svg?.remove();
    this.#svg = null;
    this.#atomLayer = null;
    this.#annotations = null;
    this.#accepted = null;
    this.#candidate = null;
    this.#selection = null;
    this.#hover = null;
    this.#focus = null;
    this.#listeners.clear();
    this.#hoverListeners.clear();
    this.#interactionListeners.clear();
    this.#operation = Object.freeze({ status: "disposed", error: null });
    this.#inspectionUpdates.close();
  }

  #select(pick: ScenePick | null): void {
    this.#selection = pick;
    this.#drawIndicator(pick, "selection");
    this.#syncAccessibility();
    this.#emitInteraction({ kind: "selection", pick });
  }

  #setFocus(pick: ScenePick | null): void {
    if (this.#focus === pick) return;
    this.#focus = pick;
    this.#drawIndicator(pick, "focus");
    this.#syncAccessibility();
    this.#emitInteraction({ kind: "focus", pick });
  }

  #syncAccessibility(): void {
    if (!this.#svg) return;
    setSvgKeyboardTarget(
      this.#svg,
      this.#focus && this.describeSelection(this.#focus),
      this.#selection && this.describeSelection(this.#selection),
    );
  }

  #emitInteraction(change: MolecularInteractionChange): void {
    const accepted = this.#accepted;
    if (!accepted || this.#disposed) return;
    const { kind } = change,
      intent = this.#intent;
    if (kind === "selection" || kind === "atom-layer")
      this.#inspectionUpdates.notify();
    const version = (this.#eventVersions[kind] ?? 0) + 1;
    this.#eventVersions[kind] = version;
    const observers = [...this.#interactionListeners];
    const current = () =>
      !this.#disposed &&
      this.#accepted === accepted &&
      this.#intent === intent &&
      this.#eventVersions[kind] === version;
    if (kind === "selection" || kind === "hover") {
      const listeners =
        kind === "selection" ? this.#listeners : this.#hoverListeners;
      for (const listener of [...listeners]) {
        if (!current()) return;
        if (listeners.has(listener)) notifyObserver(listener, change.pick);
      }
    }
    const event = Object.freeze({
      ...change,
      instanceId: accepted.scene.instanceId,
      documentId: accepted.scene.documentId,
      sceneGeneration: accepted.scene.generation,
    });
    for (const listener of observers) {
      if (!current()) return;
      if (this.#interactionListeners.has(listener))
        notifyObserver(listener, event);
    }
  }

  #drawIndicator(
    pick: ScenePick | null,
    role: "selection" | "focus" | "hover",
  ): void {
    const layer = this.#svg?.querySelector(`[data-layer="${role}"]`);
    if (!layer || !this.#accepted) return;
    layer.replaceChildren();
    if (!pick) return;
    const scene = this.#accepted.scene,
      color = SVG_COLORS[scene.theme].selection;
    const atom =
      pick.kind === "atom"
        ? scene.atoms.find((a) => a.semanticId === pick.semanticId)
        : null;
    const bond =
      pick.kind === "bond"
        ? scene.bonds.find((b) => b.semanticId === pick.semanticId)
        : null;
    const atoms = atom
      ? [atom]
      : bond
        ? bond.atoms.map((id) => scene.atoms.find((a) => a.displayId === id)!)
        : [];
    const style = {
      radius: role === "focus" ? 11 : role === "hover" ? 6 : 8,
      padding: role === "focus" ? 6 : role === "hover" ? 2 : 4,
      stroke: color,
      strokeWidth: role === "hover" ? 1 : 2,
      dash: role === "focus" ? "2 2" : role === "hover" ? "1 2" : "none",
    };
    for (const atom of atoms)
      layer.append(renderAtomOutline(layer.ownerDocument, scene, atom, style));
  }

  #liveNavigation(): SvgNavigation {
    if (this.#disposed)
      throw new SketcherError("disposed", "The view has been disposed.");
    if (!this.#navigation || !this.#accepted)
      throw new SketcherError(
        "invalid-input",
        "An accepted drawing is required for navigation.",
      );
    return this.#navigation;
  }
  #liveCamera() {
    const navigation = this.#liveNavigation();
    return { scene: this.#accepted!.scene, camera: navigation.state };
  }

  #setHover(pick: ScenePick | null): void {
    if (
      this.#hover === pick ||
      (this.#hover &&
        pick &&
        this.#hover.kind === pick.kind &&
        this.#hover.semanticId === pick.semanticId &&
        this.#hover.sceneGeneration === pick.sceneGeneration)
    )
      return;
    this.#hover = pick;
    this.#drawIndicator(pick, "hover");
    this.#navigation?.updateCursor();
    this.#emitInteraction({ kind: "hover", pick });
  }

  #pick(event: MouseEvent): ScenePick | null {
    const box = this.#svg?.getBoundingClientRect();
    if (
      !box ||
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      return null;
    const matrix = this.#svg?.getScreenCTM();
    if (!matrix || !this.#accepted) return null;
    return hitTestMolecularScene(
      this.#accepted.scene,
      { x: event.clientX, y: event.clientY },
      matrix,
    );
  }

  #wire(svg: SVGSVGElement, attach: boolean): void {
    for (const [name, listener] of [
      ["click", this.#onClick],
      ["keydown", this.#onKeyDown],
    ] as const)
      if (attach) svg.addEventListener(name, listener as EventListener);
      else svg.removeEventListener(name, listener as EventListener);
  }

  readonly #onClick = (event: MouseEvent): void => {
    const svg = this.#svg;
    if (
      this.#disposed ||
      !svg ||
      event.currentTarget !== svg ||
      !this.#accepted
    )
      return;
    if (this.#navigation?.consumeClick()) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    this.#select(this.#pick(event));
  };

  readonly #onKeyDown = (event: KeyboardEvent): void => {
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
    const accepted = this.#accepted;
    const scene = accepted.scene;
    if (
      ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)
    ) {
      const targets = [
        ...scene.atoms.map((a) => ({ kind: "atom" as const, ...a })),
        ...scene.bonds.map((b) => ({ kind: "bond" as const, ...b })),
      ];
      if (!targets.length) return;
      event.preventDefault();
      const direction =
        event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const current = targets.findIndex(
        ({ kind, semanticId }) =>
          kind === this.#focus?.kind && semanticId === this.#focus?.semanticId,
      );
      const next =
        current < 0
          ? direction > 0
            ? 0
            : targets.length - 1
          : (current + direction + targets.length) % targets.length;
      const target = targets[next]!;
      this.#setFocus(
        Object.freeze({
          kind: target.kind,
          semanticId: target.semanticId,
          displayId: target.displayId,
          instanceId: scene.instanceId,
          documentId: scene.documentId,
          sceneGeneration: scene.generation,
          depictionGeneration: scene.depictionGeneration,
          context: scene.context,
        }),
      );
    } else if ((event.key === "Enter" || event.key === " ") && this.#focus) {
      event.preventDefault();
      this.#select(this.#focus);
    } else if (event.key === "Escape") {
      event.preventDefault();
      const previousSelection = this.#selection;
      this.#setFocus(null);
      if (
        this.#accepted === accepted &&
        this.#focus === null &&
        this.#selection === previousSelection
      )
        this.#select(null);
    }
  };
}

export function createMolecularSvgView(
  container: HTMLElement,
  options: MolecularSvgViewOptions,
  prepareSource?: MolecularSourcePreparer,
): MolecularSvgView {
  return new MolecularSvgView(container, options, prepareSource);
}
