import type { InteractionMembership } from "./interaction-topology.js";
import type {
  InteractionDiagramPick,
  InteractionDiagramScene,
} from "./interaction-scene.js";
import { interactionTypeLabel } from "./interaction-scene.js";
import { getInteractionSystemFrame } from "./interaction-diagram.js";
import { describeSystemFrame } from "./system-frame.js";
import {
  describeInteractionChemicalStates,
  getInteractionObservationMeasurements,
  getInteractionPageStatus,
} from "./interaction-page.js";
import { snapshotJson } from "./json.js";
import type { InteractionAtomLayers } from "./interaction-atom-layers.js";

import { describePeptideAtom } from "./interaction-peptide.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";
import {
  describeCipDescriptor,
  describeDativeBond,
  describeEnhancedStereo,
  describeRadicalElectrons,
  describeUnknownDoubleStereo,
  describeUnknownTetrahedralStereo,
} from "./scene.js";

/** Read the structured source once for both the inspector and its search. */
export function interactionAtomSource(
  scene: InteractionDiagramScene,
  nativeIndex: number,
):
  | {
      description: string;
      topology?: number;
      deposited?: number;
      depositedId?: string;
      isotope?: number;
      name?: string;
      element?: string;
    }
  | undefined {
  const deposited = scene.document.covalentSourceMap?.atoms.find(
    (row) => row.nativeIndex === nativeIndex,
  );
  if (deposited)
    return {
      description: `carrier atom ${nativeIndex} → deposited atom ${deposited.sourceIndex}, ID ${deposited.sourceAtomId}`,
      deposited: deposited.sourceIndex,
      depositedId: deposited.sourceAtomId,
    };
  for (const parent of scene.document.parents) {
    if (!("summary" in parent)) continue;
    const rows = parent.summary.provenance.h5msmAtoms;
    if (!Array.isArray(rows)) continue;
    const row = rows.find((item) => item.index === nativeIndex);
    if (!row) continue;
    const details = [`prepared atom ${row.topologyIndex}`];
    if (row.name) details.push(row.name);
    if (row.element) details.push(`element ${row.element}`);
    if (row.isotope !== null) details.push(`isotope ${row.isotope}`);
    if (row.depositedIndex !== null)
      details.push(`deposited atom ${row.depositedIndex}`);
    return {
      description: details.join(", "),
      topology: row.topologyIndex,
      ...(row.name && { name: row.name }),
      ...(row.element && { element: row.element }),
      ...(row.isotope !== null && { isotope: row.isotope }),
      ...(row.depositedIndex !== null && { deposited: row.depositedIndex }),
    };
  }
  return undefined;
}

/** Keep parent identity and native atom mapping together across the
 * inspector and the printed key, including repeated atoms in different roles. */
export function participantLabels(
  scene: InteractionDiagramScene,
  atoms: InteractionMembership["atoms"],
) {
  const parent = (index: number) =>
    scene.document.parents.find((p) => p.parentIndex === index)!;
  const labels = atoms.map(({ parentIndex, atomId, index }) => {
    const fragment = parent(parentIndex);
    const atom =
      "molecule" in fragment
        ? fragment.molecule.atoms.find(({ id }) => id === atomId)
        : undefined;
    let label = `${fragment.label} ${atomId}`;
    if (atom && atom.isotope !== null)
      label += `, element ${atom.element}, isotope ${atom.isotope}`;
    const mapping = interactionAtomSource(scene, index)?.description;
    return mapping ? `${label} (${mapping})` : label;
  });
  return labels;
}

/** Accessible description of a target already resolved in this scene. */
export function describeInteractionTarget(
  scene: InteractionDiagramScene,
  pick: InteractionDiagramPick,
  atomLayers?: InteractionAtomLayers | null,
): string {
  const parent = (index: number) =>
    scene.document.parents.find((p) => p.parentIndex === index)!;
  if (pick.kind === "molecular") {
    const parentLabel = parent(pick.parentIndex).label;
    const fragment = scene.fragments.find(
      (f) => f.parentIndex === pick.parentIndex,
    );
    const detail =
      pick.molecular.kind === "atom"
        ? describePeptideAtom(
            scene.document,
            pick.parentIndex,
            pick.molecular.semanticId,
          )
        : undefined;
    let label = `${parentLabel}, ${pick.molecular.kind} ${detail ?? pick.molecular.semanticId}, ${pick.visibleMemberships.length} visible native roles`;
    if (pick.molecular.kind === "bond") {
      const bond = fragment?.scene?.bonds.find(
        (bond) => bond.semanticId === pick.molecular.semanticId,
      );
      if (bond?.dative)
        return `${parentLabel}, ${describeDativeBond(bond.semanticId, bond.dative.donor, bond.dative.acceptor)}, ${pick.visibleMemberships.length} visible native roles`;
      if (bond?.style === "crossed-double")
        return `${parentLabel}, ${describeUnknownDoubleStereo(bond.semanticId)}, ${pick.visibleMemberships.length} visible native roles`;
      if (bond?.unknownTetrahedralAtoms)
        return `${parentLabel}, ${describeUnknownTetrahedralStereo(bond.semanticId, bond.unknownTetrahedralAtoms)}, ${pick.visibleMemberships.length} visible native roles`;
      if (bond?.assignedDoubleStereo)
        label += `, assigned ${describeCipDescriptor(bond.assignedDoubleStereo)} stereochemistry`;
      return label;
    }
    const atom = fragment?.scene?.atoms.find(
      (atom) => atom.semanticId === pick.molecular.semanticId,
    );
    if (atom?.isotope !== undefined) label += `, isotope ${atom.isotope}`;
    if (atom?.radicalElectrons)
      label += `, ${describeRadicalElectrons(atom.radicalElectrons)}`;
    if (atom?.atomMapNumber) label += `, atom map ${atom.atomMapNumber}`;
    if (atom?.assignedTetrahedralStereo)
      label += `, assigned tetrahedral CIP ${describeCipDescriptor(atom.assignedTetrahedralStereo)}`;
    const stereoGroup = fragment?.scene?.stereoGroups?.find(({ atomIds }) =>
      atomIds.includes(pick.molecular.semanticId),
    );
    if (stereoGroup) label += `, ${describeEnhancedStereo(stereoGroup)}`;
    if (scene.document.covalentSourceMap) {
      const binding = scene.document.page.correspondence.atoms.find(
        ({ parentIndex, atomId }) =>
          parentIndex === pick.parentIndex &&
          atomId === pick.molecular.semanticId,
      );
      if (binding) {
        const mapping = interactionAtomSource(
          scene,
          binding.index,
        )?.description;
        if (mapping) label += `. ${mapping}`;
      }
    }
    for (const cut of fragment?.scene?.covalentContinuations?.declaration
      .cuts ?? [])
      if (cut.atomId === pick.molecular.semanticId)
        label += `. ${describeCovalentContinuation(cut)}`;
    const layer = atomLayers?.layers.find(
      ({ parentIndex }) => parentIndex === pick.parentIndex,
    )?.layer;
    const row = layer?.atoms.find(
      ({ atomId }) => atomId === pick.molecular.semanticId,
    );
    if (!layer || !row) return label;
    return row.status === "present"
      ? `${label}, ${layer.label} ${row.formattedValue} ${layer.quantity.unit}`
      : `${label}, ${layer.label} unavailable. ${row.reason}`;
  }
  if (pick.kind === "parent-summary") {
    const document = parent(pick.parentIndex);
    const fragment = scene.fragments.find(
      (f) => f.parentIndex === pick.parentIndex,
    )!;
    const label = `${fragment.title.text}, ${fragment.summary!.title.text}`;
    return "summary" in document
      ? `${label}. ${document.summary.reason}`
      : label;
  }
  if (pick.kind === "group") {
    const node = scene.topology.nodes.find((n) => n.id === pick.visualId)!;
    return `${node.label}, ${pick.visibleMemberships.length} visible of ${node.memberships.length} retained roles`;
  }
  if (pick.member) {
    const { atoms, role, occurrenceIndex } = pick.member;
    const labels = participantLabels(scene, atoms);
    return `${role.replaceAll("_", " ")}, occurrence ${occurrenceIndex}, ${labels.join(", ")}`;
  }
  const observation = scene.topology.observations.find(
    (o) => o.id === pick.visualId,
  )!;
  const values = getInteractionObservationMeasurements(
    scene.document.page,
    observation.occurrenceIndex,
  )!;
  return [
    `${interactionTypeLabel(observation.interactionType)}, occurrence ${observation.occurrenceIndex}, ${observation.participants.length} roles`,
    ...values.map(
      ({ field, value, unit }) =>
        `${field.replaceAll("_", " ")} ${value} ${unit}`,
    ),
  ].join(", ");
}

/** Figure context, without molecular declarations or browser interpretation of quantities.
 * Retained-page coverage and pagination never describe the visual subset. */
export function inspectInteractionDiagram(scene: InteractionDiagramScene) {
  const page = scene.document.page;
  const native = page.native.page;
  const systemFrame = getInteractionSystemFrame(scene.document);
  const sourceStructureIndex =
    native.structure_source_indices[page.structureIndex]!;
  const count = native.occurrence_indices.length;
  const scope = [
    ...(systemFrame
      ? [`Analysis · ${page.analysis.id}`, describeSystemFrame(systemFrame)]
      : [`Structure ${page.structureIndex} · Source ${sourceStructureIndex}`]),
    ...(scene.topology.partial && native.total_count > 0
      ? [
          count
            ? `Retained query rows ${native.offset + 1}–${native.offset + count} of ${native.total_count}`
            : `No rows retained at offset ${native.offset} of ${native.total_count}`,
        ]
      : []),
  ];
  const visibleIndices = scene.observations.map((o) => o.occurrenceIndex);
  const context = {
    schemaVersion: 1 as const,
    kind: "interaction-diagram-inspection" as const,
    documentId: scene.document.id,
    sceneGeneration: scene.generation,
    analysis: page.analysis,
    parents: page.document.parents,
    structureIndex: page.structureIndex,
    sourceStructureIndex,
    systemFrame,
    scope,
    composition: scene.document.composition,
    groups: scene.document.groups,
    ...(scene.document.peptideDetails && {
      peptideDetails: scene.document.peptideDetails,
    }),
    method: native.method,
    parameters: native.parameters,
    producer: native.software,
    reader: page.reader,
    evaluationScope: page.native.evaluationScope,
    query: page.query ?? null,
    coverage: scene.topology.coverage,
    partial: scene.topology.partial,
    pagination: {
      offset: native.offset,
      limit: native.limit,
      total: native.total_count,
      nextOffset: native.next_offset,
      status: getInteractionPageStatus(page),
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
      measurements: getInteractionObservationMeasurements(
        page,
        o.occurrenceIndex,
      )!,
    })),
    quantities: {
      interpretation: "opaque" as const,
      measureUnits: native.measure_units,
      records: page.native.quantityRecords,
      ...(page.native.quantityRecordsText !== undefined && {
        recordsText: page.native.quantityRecordsText,
      }),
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
            ...(p.molecule.stereoGroups && {
              stereoGroups: p.molecule.stereoGroups,
            }),
            ...(p.molecule.depiction.covalentContinuations && {
              covalentContinuations: p.molecule.depiction.covalentContinuations,
            }),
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
    ...(scene.document.covalentSourceMap && {
      covalentSourceMap: scene.document.covalentSourceMap,
    }),
    legend: [
      `Showing ${visibleIndices.length} of ${scene.topology.observations.length} retained native observations; display filtering does not change source coverage.`,
      `Source: ${scene.topology.coverage}${scene.topology.partial ? "; partial page" : ""}; frame ${page.structureIndex}; method ${native.method}.`,
      ...scope,
      describeInteractionChemicalStates(page),
      "Each observation retains its complete ordered native participants; rows identify roles and constituent atom counts.",
      "Fragment summaries and participant groups are visual presentations; original atom bindings remain retained. Source summaries declare unavailable chemical detail and cannot be expanded without an actual prepared depiction.",
      "Connection lengths are nonphysical. Numeric columns use the native units. Sealed physical records are retained opaquely.",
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
