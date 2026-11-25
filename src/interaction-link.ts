import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagramScene } from "./interaction-scene.js";
import { sameJson } from "./json.js";
import type { ResourceReference } from "./types.js";

/** The model and structure currently accepted by the host's 3D view. */
export interface InteractionViewerTarget {
  readonly model: ResourceReference;
  readonly structureIndex: number;
  readonly atomCount: number;
}

/** Host-supplied correspondence between the original analysis and the live viewer. */
export interface InteractionViewerBinding {
  readonly analysis: ResourceReference;
  readonly sourceStructureIndex: number;
  readonly target: InteractionViewerTarget;
  readonly atoms: readonly {
    readonly sourceIndex: number;
    readonly viewerIndex: number;
  }[];
}

export type InteractionViewerSelection =
  | { readonly status: "mapped"; readonly atomIndices: readonly number[] }
  | {
      readonly status: "partial";
      readonly missingSourceIndices: readonly number[];
    }
  | { readonly status: "unavailable" | "stale" | "unsupported" };

/** Map one complete native participant from the current scene. The host owns dispatch and retirement. */
export function mapInteractionParticipantToViewer(
  scene: InteractionDiagramScene,
  participantId: string,
  binding: InteractionViewerBinding | null,
  current: InteractionViewerTarget | null,
): InteractionViewerSelection {
  if (!current || !binding) return Object.freeze({ status: "unavailable" });
  const page = scene.document.page;
  const native = page.native.page;
  const sourceStructure = native.structure_source_indices[page.structureIndex]!;
  if (
    !sameJson(binding.target, current) ||
    !sameJson(binding.analysis, page.analysis) ||
    binding.sourceStructureIndex !== sourceStructure
  )
    return Object.freeze({ status: "stale" });

  const incidence = scene.incidences.find((row) => row.id === participantId);
  if (!incidence) return Object.freeze({ status: "stale" });

  // An image copy and an atom without source correspondence have no exact
  // locus in this profile. A missing constituent must not select a subset.
  const { atoms, image } = incidence.member;
  if (sourceStructure < 0 || image?.some((coordinate) => coordinate !== 0))
    return Object.freeze({ status: "unsupported" });

  const lookup = new Map<number, number>();
  const viewerIndices = new Set<number>();
  const validIndex = (index: number, count: number) =>
    Number.isSafeInteger(index) && index >= 0 && index < count;
  if (
    !Number.isSafeInteger(current.atomCount) ||
    current.atomCount < 1 ||
    binding.atoms.length > native.source_n_atoms ||
    binding.atoms.length > current.atomCount
  )
    throw new SketcherError(
      "invalid-input",
      "Invalid viewer atom correspondence.",
    );
  for (const { sourceIndex, viewerIndex } of binding.atoms) {
    if (
      !validIndex(sourceIndex, native.source_n_atoms) ||
      !validIndex(viewerIndex, current.atomCount) ||
      lookup.has(sourceIndex) ||
      viewerIndices.has(viewerIndex)
    )
      throw new SketcherError(
        "invalid-input",
        "Viewer atom correspondence must be exact and unambiguous.",
      );
    lookup.set(sourceIndex, viewerIndex);
    viewerIndices.add(viewerIndex);
  }
  const sources = [...new Set(atoms.map((atom) => atom.sourceIndex))];
  const missing = sources.filter((source) => !lookup.has(source));
  if (missing.length)
    return Object.freeze({
      status: "partial",
      missingSourceIndices: Object.freeze(missing),
    });
  return Object.freeze({
    status: "mapped",
    atomIndices: Object.freeze(sources.map((source) => lookup.get(source)!)),
  });
}
