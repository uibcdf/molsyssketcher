import { SketcherError } from "./diagnostics.js";
import { prepareMolecularAtomLayer } from "./documents.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { interactionPageTarget } from "./interaction-page.js";
import { matchesOwnerJsonText, sameJson, snapshotJson } from "./json.js";
import type {
  JsonValue,
  MolecularAtomLayer,
  ResourceReference,
} from "./types.js";

interface InteractionAtomLayerBundle {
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

/** Explicit producer result for a pair of complete, prepared surface participants. */
export interface InteractionSurfaceEvidence {
  readonly definition: "bindingmt.cartesian_sasa_burial@1";
  readonly sourceId: string;
  readonly sourceStructureIndex: number;
  readonly chemicalStateIndex: number;
  readonly result: ResourceReference;
  readonly probeRadiusNm: number;
  readonly spherePoints: number;
  readonly sides: readonly {
    readonly parentIndex: number;
    readonly sourceAtomIndices: readonly number[];
    readonly areaNm2: number;
  }[];
  readonly record: Readonly<Record<string, JsonValue>>;
  readonly recordText?: string;
}

export type InteractionAtomLayers = InteractionAtomLayerBundle &
  (
    | { readonly schemaVersion: 1 }
    | {
        readonly schemaVersion: 2;
        readonly surface: InteractionSurfaceEvidence;
      }
  );

function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : undefined;
}

function requireSurfaceEvidence(
  surface: InteractionSurfaceEvidence,
  layers: InteractionAtomLayerBundle["layers"],
  diagram: InteractionDiagram,
): void {
  const fail = () => {
    throw new SketcherError(
      "invalid-input",
      "Surface evidence must describe both exact prepared participants and their source state.",
    );
  };
  const { page, composition } = diagram;
  const native = page.native.page;
  const parameters: unknown = native.parameters;
  const analyses = record(surface?.record?.analyses);
  const calculation = record(record(analyses?.surface)?.calculation);
  const context = record(calculation?.context);
  const numerical = record(calculation?.numerical);
  const members = record(calculation?.participants);
  if (
    !surface ||
    typeof surface !== "object" ||
    Array.isArray(surface) ||
    Object.keys(surface).length !==
      (Object.hasOwn(surface, "recordText") ? 10 : 9) ||
    surface.definition !== "bindingmt.cartesian_sasa_burial@1" ||
    typeof surface.sourceId !== "string" ||
    !surface.sourceId.trim() ||
    surface.sourceId !== native.source_id ||
    surface.sourceStructureIndex !==
      native.structure_source_indices[page.structureIndex] ||
    !Number.isSafeInteger(surface.chemicalStateIndex) ||
    surface.chemicalStateIndex < 0 ||
    !parameters ||
    typeof parameters !== "object" ||
    !("chemical_state_index" in parameters) ||
    parameters.chemical_state_index !== surface.chemicalStateIndex ||
    !Number.isFinite(surface.probeRadiusNm) ||
    surface.probeRadiusNm < 0 ||
    !Number.isSafeInteger(surface.spherePoints) ||
    surface.spherePoints <= 0 ||
    !surface.record ||
    typeof surface.record !== "object" ||
    Array.isArray(surface.record) ||
    surface.record.format !== "bindingmt.binding_interface" ||
    surface.record.record_id !== surface.result?.id ||
    surface.record.content_sha256 !== surface.result?.generation ||
    calculation?.definition !== surface.definition ||
    calculation.hydrogen_policy !== "as_supplied" ||
    calculation.n_sphere_points !== surface.spherePoints ||
    numerical?.burial_usable !== true ||
    numerical.clamped !== false ||
    context?.source_id !== surface.sourceId ||
    context.source_structure_index !== surface.sourceStructureIndex ||
    context.structure_chemical_state_index !== surface.chemicalStateIndex ||
    !members ||
    Object.keys(members).length !== 2 ||
    composition.mode !== "interface-centered" ||
    composition.left.length !== 1 ||
    composition.right.length !== 1 ||
    diagram.parents.length !== 2 ||
    layers.length !== 2 ||
    !Array.isArray(surface.sides) ||
    surface.sides.length !== 2
  )
    return fail();
  if (
    Object.hasOwn(surface, "recordText") &&
    !matchesOwnerJsonText(surface.recordText, surface.record)
  )
    return fail();
  const byParent = new Map(
    layers.map(({ parentIndex, layer }) => [parentIndex, layer]),
  );
  for (const [index, parentIndex] of [
    composition.left[0]!,
    composition.right[0]!,
  ].entries()) {
    const side = surface.sides[index];
    const layer = byParent.get(parentIndex);
    const source = page.correspondence.atoms
      .filter((atom) => atom.parentIndex === parentIndex)
      .map(({ sourceIndex }) => sourceIndex);
    const nativeSide = Object.values(members)
      .map(record)
      .find((candidate) => sameJson(candidate?.source_atom_indices, source));
    if (
      !side ||
      typeof side !== "object" ||
      Object.keys(side).length !== 3 ||
      side.parentIndex !== parentIndex ||
      !sameJson(side.sourceAtomIndices, source) ||
      !Number.isFinite(side.areaNm2) ||
      side.areaNm2 < 0 ||
      !layer ||
      !sameJson(surface.result, layer.result) ||
      layer.result.owner !== "BindingMT" ||
      layer.quantity.field !== "bindingmt.burial.area" ||
      layer.quantity.unit !== "nm²" ||
      !nativeSide ||
      !sameJson(nativeSide.atomic_loss, layer.quantity.record) ||
      !layer.scale ||
      layer.scale.domain[0] !== 0
    )
      return fail();
  }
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
  if (
    !owned ||
    typeof owned !== "object" ||
    Array.isArray(owned) ||
    (owned.schemaVersion !== 1 && owned.schemaVersion !== 2) ||
    Object.keys(owned).length !== (owned.schemaVersion === 2 ? 5 : 4) ||
    owned.kind !== "interaction-atom-layers" ||
    !sameJson(owned.target, interactionPageTarget(diagram))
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
  if (owned.schemaVersion === 2)
    requireSurfaceEvidence(owned.surface, layers, diagram);
  return Object.freeze({ ...owned, layers: Object.freeze(layers) });
}
