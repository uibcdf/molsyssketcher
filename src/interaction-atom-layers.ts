import { SketcherError } from "./diagnostics.js";
import { prepareMolecularAtomLayer } from "./documents.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { sameJson, snapshotJson } from "./json.js";
import type { MolecularAtomLayer, ResourceReference } from "./types.js";

export interface InteractionAtomLayers {
  readonly schemaVersion: 1;
  readonly kind: "interaction-atom-layers";
  readonly target: {
    readonly documentId: string;
    readonly analysis: ResourceReference;
    readonly structureIndex: number;
    readonly pageOffset: number;
    readonly occurrenceIndices: readonly number[];
  };
  readonly layers: readonly {
    readonly parentIndex: number;
    readonly layer: MolecularAtomLayer;
  }[];
}

/** Admit one comparable quantity across explicit prepared participants. */
export function prepareInteractionAtomLayers(
  input: unknown,
  diagram: InteractionDiagram,
): InteractionAtomLayers {
  const owned = snapshotJson(input) as unknown as InteractionAtomLayers;
  const fail = (message: string): never => {
    throw new SketcherError("invalid-input", message);
  };
  const { page } = diagram;
  if (
    !owned ||
    typeof owned !== "object" ||
    Array.isArray(owned) ||
    Object.keys(owned).length !== 4 ||
    owned.schemaVersion !== 1 ||
    owned.kind !== "interaction-atom-layers" ||
    !sameJson(owned.target, {
      documentId: diagram.id,
      analysis: page.analysis,
      structureIndex: page.structureIndex,
      pageOffset: page.native.page.offset,
      occurrenceIndices: page.native.page.occurrence_indices,
    })
  )
    return fail("Atom layers must target the exact current interaction page.");
  if (
    !Array.isArray(owned.layers) ||
    !owned.layers.length ||
    owned.layers.length > diagram.parents.length
  )
    return fail("Supply one atom layer per targeted participant.");
  const parents = new Map(
    diagram.parents.map((parent) => [parent.parentIndex, parent]),
  );
  const seen = new Set<number>();
  const layers: InteractionAtomLayers["layers"][number][] = [];
  const comparable = (layer: MolecularAtomLayer) => ({
    producer: [layer.result.owner, layer.result.id],
    field: layer.quantity.field,
    unit: layer.quantity.unit,
    legend: layer.legend,
    scale: layer.scale,
  });
  for (const item of owned.layers) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).length !== 2 ||
      seen.has(item.parentIndex)
    )
      return fail("Each exact participant can receive only one atom layer.");
    const parent = parents.get(item.parentIndex);
    if (!parent || !("molecule" in parent))
      return fail("An atom layer needs exact prepared participant geometry.");
    const layer = prepareMolecularAtomLayer(item.layer, parent.molecule);
    if (
      layers.length &&
      !sameJson(comparable(layers[0]!.layer), comparable(layer))
    )
      return fail(
        "Participant atom layers must share their method, field, unit and scale.",
      );
    seen.add(item.parentIndex);
    layers.push(Object.freeze({ parentIndex: item.parentIndex, layer }));
  }
  return Object.freeze({ ...owned, layers: Object.freeze(layers) });
}
