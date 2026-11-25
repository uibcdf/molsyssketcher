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

/** A host-stamped user selection from the accepted 3D model and diagram. */
export interface InteractionViewerPick {
  readonly target: InteractionViewerTarget;
  readonly instanceId: string;
  readonly sceneGeneration: number;
  readonly atomIndices: readonly number[];
}

export interface InteractionViewerRole {
  readonly visualId: string;
  readonly occurrenceIndex: number;
  readonly participantIndex: number;
  readonly role: string;
}

export type InteractionViewerRoleSelection =
  | {
      readonly status: "mapped" | "ambiguous";
      readonly roles: readonly InteractionViewerRole[];
      readonly hiddenCount: number;
    }
  | { readonly status: "hidden"; readonly hiddenCount: number }
  | { readonly status: "unmapped"; readonly viewerIndices: readonly number[] }
  | {
      readonly status:
        | "empty"
        | "outside"
        | "partial"
        | "unavailable"
        | "stale"
        | "unsupported";
    };

function matchesViewerScope(
  scene: InteractionDiagramScene,
  binding: InteractionViewerBinding,
  current: InteractionViewerTarget,
): boolean {
  const { page } = scene.document;
  return (
    sameJson(binding.target, current) &&
    sameJson(binding.analysis, page.analysis) &&
    binding.sourceStructureIndex ===
      page.native.page.structure_source_indices[page.structureIndex]
  );
}

const validIndex = (index: number, count: number) =>
  Number.isSafeInteger(index) && index >= 0 && index < count;

function viewerAtomMaps(
  scene: InteractionDiagramScene,
  binding: InteractionViewerBinding,
  current: InteractionViewerTarget,
) {
  const sourceCount = scene.document.page.native.page.source_n_atoms;
  if (
    !Number.isSafeInteger(current.atomCount) ||
    current.atomCount < 1 ||
    !Array.isArray(binding.atoms) ||
    binding.atoms.length > sourceCount ||
    binding.atoms.length > current.atomCount
  )
    throw new SketcherError(
      "invalid-input",
      "Invalid viewer atom correspondence.",
    );
  const toViewer = new Map<number, number>();
  const toSource = new Map<number, number>();
  for (const { sourceIndex, viewerIndex } of binding.atoms) {
    if (
      !validIndex(sourceIndex, sourceCount) ||
      !validIndex(viewerIndex, current.atomCount) ||
      toViewer.has(sourceIndex) ||
      toSource.has(viewerIndex)
    )
      throw new SketcherError(
        "invalid-input",
        "Viewer atom correspondence must be exact and unambiguous.",
      );
    toViewer.set(sourceIndex, viewerIndex);
    toSource.set(viewerIndex, sourceIndex);
  }
  return { toViewer, toSource };
}

const translated = (image: readonly number[] | null) =>
  image?.some((coordinate) => coordinate !== 0) ?? false;

/** Map one complete native participant from the current scene. The host owns dispatch and retirement. */
export function mapInteractionParticipantToViewer(
  scene: InteractionDiagramScene,
  participantId: string,
  binding: InteractionViewerBinding | null,
  current: InteractionViewerTarget | null,
): InteractionViewerSelection {
  if (!current || !binding) return Object.freeze({ status: "unavailable" });
  if (!matchesViewerScope(scene, binding, current))
    return Object.freeze({ status: "stale" });

  const incidence = scene.incidences.find((row) => row.id === participantId);
  if (!incidence) return Object.freeze({ status: "stale" });

  // An image copy and a frame without source correspondence have no exact
  // locus in this profile. A missing constituent must not select a subset.
  const { atoms, image } = incidence.member;
  if (binding.sourceStructureIndex < 0 || translated(image))
    return Object.freeze({ status: "unsupported" });

  const { toViewer } = viewerAtomMaps(scene, binding, current);
  const sources = [...new Set(atoms.map((atom) => atom.sourceIndex))];
  const missing = sources.filter((source) => !toViewer.has(source));
  if (missing.length)
    return Object.freeze({
      status: "partial",
      missingSourceIndices: Object.freeze(missing),
    });
  return Object.freeze({
    status: "mapped",
    atomIndices: Object.freeze(sources.map((source) => toViewer.get(source)!)),
  });
}

/** Find complete native roles within an exact current 3D user selection. */
export function mapViewerSelectionToInteractionRoles(
  scene: InteractionDiagramScene,
  pick: InteractionViewerPick,
  binding: InteractionViewerBinding | null,
  current: InteractionViewerTarget | null,
): InteractionViewerRoleSelection {
  if (!current || !binding) return Object.freeze({ status: "unavailable" });
  if (
    !matchesViewerScope(scene, binding, current) ||
    !sameJson(pick.target, current) ||
    pick.instanceId !== scene.instanceId ||
    pick.sceneGeneration !== scene.generation
  )
    return Object.freeze({ status: "stale" });
  if (binding.sourceStructureIndex < 0)
    return Object.freeze({ status: "unsupported" });
  const { atomIndices } = pick;
  if (!Array.isArray(atomIndices) || atomIndices.length > current.atomCount)
    throw new SketcherError(
      "invalid-input",
      "Supply exact current viewer atom indices.",
    );
  if (atomIndices.length > 4096)
    throw new SketcherError(
      "input-limit",
      "The linked view admits at most 4096 selected viewer atoms.",
    );
  if (
    atomIndices.some((i) => !validIndex(i, current.atomCount)) ||
    new Set(atomIndices).size !== atomIndices.length
  )
    throw new SketcherError(
      "invalid-input",
      "Viewer atom indices must be exact and unique.",
    );
  if (!atomIndices.length) return Object.freeze({ status: "empty" });

  const { toSource } = viewerAtomMaps(scene, binding, current);
  const missing = atomIndices.filter((index) => !toSource.has(index));
  if (missing.length)
    return Object.freeze({
      status: "unmapped",
      viewerIndices: Object.freeze(missing),
    });

  const sources = new Set(atomIndices.map((index) => toSource.get(index)!));
  const roles: InteractionViewerRole[] = [];
  let hiddenCount = 0,
    partial = false,
    unsupported = false;
  for (const observation of scene.topology.observations) {
    for (const member of observation.participants) {
      const matches = member.atoms.filter((atom) =>
        sources.has(atom.sourceIndex),
      ).length;
      if (!matches) continue;
      if (translated(member.image)) {
        unsupported = true;
        continue;
      }
      if (matches !== member.atoms.length) {
        partial = true;
        continue;
      }
      const { occurrenceIndex, participantIndex, role } = member;
      const row = scene.incidences.find(
        (row) =>
          row.member.occurrenceIndex === occurrenceIndex &&
          row.member.participantIndex === participantIndex,
      );
      if (row)
        roles.push(
          Object.freeze({
            visualId: row.id,
            occurrenceIndex,
            participantIndex,
            role,
          }),
        );
      else hiddenCount++;
    }
  }
  if (roles.length)
    return Object.freeze({
      status: roles.length === 1 ? "mapped" : "ambiguous",
      roles: Object.freeze(roles),
      hiddenCount,
    });
  if (hiddenCount) return Object.freeze({ status: "hidden", hiddenCount });
  return Object.freeze({
    status: partial ? "partial" : unsupported ? "unsupported" : "outside",
  });
}
