import type { InteractionDiagramScene } from "./interaction-scene.js";
import { snapshotJson } from "./json.js";

/** Figure context, without molecular declarations or browser interpretation of quantities.
 * Retained-page coverage and pagination never describe the visual subset. */
export function inspectInteractionDiagram(scene: InteractionDiagramScene) {
  const page = scene.document.page;
  const native = page.native.page;
  const visibleIndices = scene.observations.map((o) => o.occurrenceIndex);
  const context = {
    schemaVersion: 1 as const,
    kind: "interaction-diagram-inspection" as const,
    documentId: scene.document.id,
    sceneGeneration: scene.generation,
    analysis: page.analysis,
    parents: page.document.parents,
    structureIndex: page.structureIndex,
    composition: scene.document.composition,
    groups: scene.document.groups,
    method: native.method,
    parameters: native.parameters,
    producer: native.software,
    reader: page.reader,
    evaluationScope: page.native.evaluationScope,
    coverage: scene.topology.coverage,
    partial: scene.topology.partial,
    pagination: {
      offset: native.offset,
      limit: native.limit,
      total: native.total_count,
      nextOffset: native.next_offset,
    },
    display: {
      filter: scene.filter,
      retainedCount: scene.topology.observations.length,
      visibleCount: visibleIndices.length,
      visibleOccurrenceIndices: visibleIndices,
      hiddenOccurrenceIndices: native.occurrence_indices.filter(
        (i) => !visibleIndices.includes(i),
      ),
      status:
        scene.filter.occurrenceIndices === null
          ? ("all-retained" as const)
          : visibleIndices.length
            ? ("filtered" as const)
            : ("filtered-empty" as const),
    },
    observations: scene.topology.observations.map((o) => ({
      occurrenceIndex: o.occurrenceIndex,
      relationIndex: o.relationIndex,
      interactionType: o.interactionType,
      evidence: o.evidence,
      visible: visibleIndices.includes(o.occurrenceIndex),
      participants: o.participants.map(({ nodeId: _nodeId, ...m }) => m),
    })),
    quantities: {
      interpretation: "opaque" as const,
      measureUnits: native.measure_units,
      records: page.native.quantityRecords,
      fields: Object.keys(page.native.quantityRecords),
    },
    coordinates: "nonphysical-drawing" as const,
    layout: scene.layout,
    pins: scene.pins,
    presentation: scene.presentation,
    routing: scene.routing,
    routeQuality: scene.routeQuality,
    theme: scene.theme,
    depictions: scene.document.parents.map((p) =>
      "molecule" in p
        ? {
            parentIndex: p.parentIndex,
            provider: p.molecule.provider,
            generation: p.molecule.depiction.generation,
          }
        : {
            parentIndex: p.parentIndex,
            representation: "source-summary" as const,
            chemicalDetail: "unavailable" as const,
            reason: p.summary.reason,
            atomIds: p.summary.atomIds,
            provenance: p.summary.provenance,
          },
    ),
    legend: [
      `Showing ${visibleIndices.length} of ${scene.topology.observations.length} retained native observations; display filtering does not change source coverage.`,
      `Source: ${scene.topology.coverage}${scene.topology.partial ? "; partial page" : ""}; frame ${page.structureIndex}; method ${native.method}.`,
      "Each observation retains its complete ordered native participants; rows identify roles and constituent atom counts.",
      "Fragment summaries and participant groups are visual presentations; original atom bindings remain retained. Source summaries declare unavailable chemical detail and cannot be expanded without an actual prepared depiction.",
      "Connection lengths are nonphysical; physical records and units are retained without browser interpretation.",
      "No displayed observations does not establish absence of interactions outside the retained/evaluated source page.",
    ],
  };
  // Own every nested object and array, including newly assembled display fields.
  return snapshotJson(context) as unknown as DeepReadonly<typeof context>;
}

type DeepReadonly<T> = T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;
export type InteractionDiagramInspection = ReturnType<
  typeof inspectInteractionDiagram
>;
