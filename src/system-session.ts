import { SketcherError } from "./diagnostics.js";
import {
  prepareMolecularViewSnapshot,
  prepareSuppliedMolecule,
} from "./documents.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import { prepareInteractionDiagramSnapshot } from "./interaction-snapshot.js";
import type { InteractionDiagramSnapshot } from "./interaction-snapshot.js";
import { sameJson, snapshotJson } from "./json.js";
import type { MolecularViewSnapshot, ResourceReference } from "./types.js";

/** The accepted page carries the exact analysis, native query, offset and limit.
 * The source name is a hint for a file picker, never a path to open. */
export interface SystemSessionSnapshot {
  readonly kind: "sketcher-system-session";
  readonly schemaVersion: 1;
  readonly source: { readonly name: string; readonly sha256: string };
  readonly frame: {
    readonly analysisIndex: number;
    readonly sourceIndex: number;
    readonly structureIndex: number;
    readonly chemicalStateIndex: number;
    readonly preparation: ResourceReference;
  };
  readonly interaction: InteractionDiagramSnapshot;
  readonly molecular: MolecularViewSnapshot | null;
  /** Re-prepare this drawing from its own H5MSM selection before binding it. */
  readonly systemDrawing: boolean;
  readonly summary: {
    readonly indices: readonly number[];
    readonly weights: readonly number[] | null;
  } | null;
  readonly presentation: {
    readonly layout: "auto" | "split" | "stacked" | "interaction" | "molecular";
    readonly split: number;
    readonly compact: boolean;
    readonly active: "interaction" | "molecular";
    readonly summaryOpen: boolean;
  };
}

function requireSession(ok: unknown, path: string): asserts ok {
  if (!ok)
    throw new SketcherError(
      "invalid-input",
      "The saved system session is inconsistent.",
      path,
    );
}

function fields(value: unknown, names: string[], path: string) {
  requireSession(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === names.length &&
      names.every((name) => Object.hasOwn(value, name)),
    path,
  );
}
const index = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Validate saved intent. Optional host replay compares the complete fresh
 * documents. Only a live verifier can approve measurements for display. */
export function prepareSystemSessionSnapshot(
  input: unknown,
  replay?: { frame: unknown; diagram: unknown; drawing: unknown | null },
): SystemSessionSnapshot {
  const file = snapshotJson(input) as unknown as SystemSessionSnapshot;
  if (file?.kind !== "sketcher-system-session" || file.schemaVersion !== 1)
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported system session format.",
    );
  fields(
    file,
    [
      "kind",
      "schemaVersion",
      "source",
      "frame",
      "molecular",
      "interaction",
      "systemDrawing",
      "summary",
      "presentation",
    ],
    "$",
  );
  const { source, frame, presentation: display, summary, systemDrawing } = file;
  fields(source, ["name", "sha256"], "$.source");
  requireSession(
    typeof source.name === "string" &&
      source.name.length > 0 &&
      source.name.length <= 255 &&
      !/[\\/\u0000-\u001f]/.test(source.name) &&
      typeof source.sha256 === "string" &&
      /^[0-9a-f]{64}$/.test(source.sha256),
    "$.source",
  );
  const interaction = prepareInteractionDiagramSnapshot(file.interaction);
  const { page } = interaction.document;
  const { analysis, structureIndex } = page;
  const native = page.native.page;
  requireSession(
    analysis.owner === "MolSysMT" &&
      analysis.generation === source.sha256 &&
      page.query === undefined &&
      !!page.native.quantityRecordsText &&
      native.limit === 8 &&
      native.offset % native.limit === 0,
    "$.interaction",
  );
  fields(
    frame,
    [
      "analysisIndex",
      "sourceIndex",
      "structureIndex",
      "chemicalStateIndex",
      "preparation",
    ],
    "$.frame",
  );
  requireSession(
    frame.analysisIndex === structureIndex &&
      frame.sourceIndex === native.structure_source_indices[structureIndex] &&
      index(frame.sourceIndex) &&
      index(frame.structureIndex) &&
      index(frame.chemicalStateIndex) &&
      sameJson(frame.preparation, {
        owner: "MolSysMT",
        id: "chemical_states/" + frame.chemicalStateIndex,
        generation: source.sha256,
      }),
    "$.frame",
  );
  const molecular =
    file.molecular === null
      ? null
      : prepareMolecularViewSnapshot(file.molecular);
  requireSession(typeof systemDrawing === "boolean", "$.systemDrawing");
  if (systemDrawing) {
    const info = molecular?.document.provider.options.h5msm;
    requireSession(
      info &&
        typeof info === "object" &&
        "schemaVersion" in info &&
        info.schemaVersion === 1 &&
        "analysis" in info &&
        sameJson(info.analysis, analysis) &&
        "kind" in info &&
        (info.kind === "group" ||
          info.kind === "chain" ||
          info.kind === "molecule") &&
        "index" in info &&
        index(info.index) &&
        "frame" in info &&
        info.frame &&
        typeof info.frame === "object" &&
        "analysisIndex" in info.frame &&
        index(info.frame.analysisIndex) &&
        info.frame.analysisIndex < native.n_structures,
      "$.systemDrawing",
    );
  }
  if (summary !== null) {
    fields(summary, ["indices", "weights"], "$.summary");
    const { indices, weights } = summary;
    requireSession(
      native.n_structures > 1 &&
        Array.isArray(indices) &&
        indices.length > 0 &&
        indices.length <= 128 &&
        new Set(indices).size <= 64 &&
        indices.every((i) => index(i) && i < native.n_structures) &&
        (weights === null ||
          (Array.isArray(weights) &&
            weights.length === native.n_structures &&
            weights.every(
              (w) =>
                typeof w === "number" &&
                w >= 0 &&
                (!Number.isInteger(w) || Number.isSafeInteger(w)),
            ))),
      "$.summary",
    );
  }
  fields(
    display,
    ["layout", "split", "compact", "active", "summaryOpen"],
    "$.presentation",
  );
  requireSession(
    ["auto", "split", "stacked", "interaction", "molecular"].includes(
      display.layout,
    ) &&
      index(display.split) &&
      display.split >= 32 &&
      display.split <= 68 &&
      typeof display.compact === "boolean" &&
      ["interaction", "molecular"].includes(display.active) &&
      typeof display.summaryOpen === "boolean" &&
      (!display.summaryOpen || native.n_structures > 1),
    "$.presentation",
  );
  if (replay) {
    requireSession(
      sameJson(frame, snapshotJson(replay.frame)) &&
        sameJson(
          interaction.document,
          prepareInteractionDiagram(replay.diagram),
        ) &&
        (systemDrawing
          ? sameJson(
              molecular?.document,
              prepareSuppliedMolecule(replay.drawing),
            )
          : replay.drawing === null),
      "$.replay",
    );
  }
  return Object.freeze({ ...file, interaction, molecular });
}
