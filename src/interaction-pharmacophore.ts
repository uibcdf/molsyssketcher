import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { interactionPageTarget } from "./interaction-page.js";
import { sameJson, snapshotJson } from "./json.js";
import type { JsonValue, MolecularContext } from "./types.js";
import { requireReferenceHypothesis } from "./interaction-hypothesis.js";
import type { InteractionPharmacophoreHypothesis } from "./interaction-hypothesis.js";

const FAMILIES = [
  "hydrophobicity",
  "hb donor",
  "hb acceptor",
  "aromatic ring",
  "positive charge",
  "negative charge",
] as const;

export type ObservedFeatureFamily = (typeof FAMILIES)[number];
type OwnerRecord = Readonly<Record<string, JsonValue>>;

export interface ObservedFeature {
  readonly kind: ObservedFeatureFamily;
  readonly atom_indices: readonly number[];
  readonly geometry_atom_indices: readonly number[];
  readonly center: OwnerRecord;
  readonly direction: OwnerRecord | null;
  readonly normal: OwnerRecord | null;
  readonly charge: OwnerRecord | null;
}

/** One observed classical inventory on the exact prepared ligand and page. */
export interface ObservedInteractionPharmacophore {
  readonly kind: "interaction-pharmacophore";
  /** Original canonical PharmacophoreMT UTF-8 JSON, retained for its native reader. */
  readonly nativeText: string;
  readonly target: ReturnType<typeof interactionPageTarget> & {
    readonly parentIndex: number;
    readonly context: MolecularContext;
  };
  readonly native: {
    readonly schema: "pharmacophoremt.native-feature-payload@1";
    readonly payload_sha256: string;
    readonly payload: {
      readonly profile: "classical-single-frame@1";
      readonly parent: OwnerRecord;
      readonly evaluated_families: readonly ObservedFeatureFamily[];
      readonly coverage: Readonly<
        Partial<
          Record<
            ObservedFeatureFamily,
            {
              readonly count: number;
              readonly status: "completed" | "evaluated_empty";
            }
          >
        >
      >;
      readonly inventory: {
        readonly definition: "classical_atomic_formal@1";
        readonly selected_atom_indices: readonly number[];
        readonly structure_index: number;
        readonly chemical_state: JsonValue;
        readonly recognition: OwnerRecord;
        readonly features: readonly ObservedFeature[];
      };
      readonly extraction_producer: OwnerRecord;
      readonly serialization: OwnerRecord;
    };
  };
}

export type InteractionPharmacophore = ObservedInteractionPharmacophore &
  (
    | { readonly schemaVersion: 1 }
    | {
        readonly schemaVersion: 2;
        readonly display: "observed" | "hypothesis";
        readonly hypothesis: InteractionPharmacophoreHypothesis;
      }
  );

function object(value: unknown): value is OwnerRecord {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function atomIndices(value: unknown, size: number): value is readonly number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= size &&
    new Set(value).size === value.length &&
    value.every(
      (index) => Number.isSafeInteger(index) && index >= 0 && index < size,
    )
  );
}

function digest(value: unknown): boolean {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
}

function validQuantities(feature: ObservedFeature, index: number): boolean {
  const fields = {
    center: true,
    direction: feature.kind === "hb donor",
    normal: feature.kind === "aromatic ring",
    charge:
      feature.kind === "positive charge" || feature.kind === "negative charge",
  } as const;
  return (Object.keys(fields) as (keyof typeof fields)[]).every((field) => {
    const record = feature[field];
    if (!fields[field]) return record === null;
    return (
      object(record) &&
      object(record.manifest) &&
      record.manifest.format === "qrec/0.3" &&
      record.manifest.field === `features[${index}].${field}` &&
      typeof record.manifest.unit === "string" &&
      sameJson(record.manifest.shape, field === "charge" ? [] : [3]) &&
      (field === "charge"
        ? typeof record.values === "number"
        : Array.isArray(record.values) &&
          record.values.length === 3 &&
          record.values.every(Number.isFinite))
    );
  });
}

/** Check the diagram binding and native inventory structure. Quantity interpretation
 * and integrity verification belong to the native producer and reader. */
export function prepareInteractionPharmacophore(
  input: unknown,
  diagram: InteractionDiagram,
): InteractionPharmacophore {
  const layer = snapshotJson(input) as unknown as InteractionPharmacophore;
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply a PharmacophoreMT classical inventory for the exact current prepared ligand and page.",
    );
  };
  const index = layer?.target?.parentIndex;
  const parent = diagram.parents[index];
  const page = diagram.page;
  if (
    !object(layer) ||
    (layer.schemaVersion !== 1 && layer.schemaVersion !== 2) ||
    Object.keys(layer).length !== (layer.schemaVersion === 2 ? 7 : 5) ||
    layer.kind !== "interaction-pharmacophore" ||
    diagram.composition.mode !== "ligand-centered" ||
    index !== diagram.composition.focusParentIndex ||
    !parent ||
    !("molecule" in parent) ||
    !sameJson(layer.target, {
      ...interactionPageTarget(diagram),
      parentIndex: index,
      context: parent.molecule.context,
    })
  )
    return fail();

  if (typeof layer.nativeText !== "string" || layer.nativeText.length > 256_000)
    return fail();
  let stored: unknown;
  try {
    stored = snapshotJson(JSON.parse(layer.nativeText));
  } catch {
    return fail();
  }
  if (!sameJson(layer.native, stored)) return fail();

  const native = layer.native;
  const payload = native?.payload;
  const ownerParent = payload?.parent;
  const inventory = payload?.inventory;
  const extraction = payload?.extraction_producer;
  const evaluation = extraction?.evaluation;
  const size = ownerParent?.n_atoms;
  const scope = parent.molecule.context.molecule;
  if (
    !object(native) ||
    Object.keys(native).length !== 3 ||
    native.schema !== "pharmacophoremt.native-feature-payload@1" ||
    !digest(native.payload_sha256) ||
    !object(payload) ||
    payload.profile !== "classical-single-frame@1" ||
    !object(ownerParent) ||
    !digest(ownerParent.artifact_sha256) ||
    ownerParent.artifact_sha256 !== scope.generation ||
    ownerParent.mapping_policy !== "caller-declared-local-atom-axis@1" ||
    typeof ownerParent.source_key !== "string" ||
    !ownerParent.source_key ||
    typeof ownerParent.occurrence_key !== "string" ||
    !ownerParent.occurrence_key ||
    typeof ownerParent.artifact_bytes !== "number" ||
    !Number.isSafeInteger(ownerParent.artifact_bytes) ||
    ownerParent.artifact_bytes <= 0 ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > 256 ||
    !object(inventory) ||
    inventory.definition !== "classical_atomic_formal@1" ||
    !object(inventory.recognition) ||
    inventory.structure_index !==
      page.native.page.structure_source_indices[page.structureIndex] ||
    !atomIndices(inventory.selected_atom_indices, size) ||
    !Array.isArray(inventory.features) ||
    inventory.features.length > 64 ||
    !object(extraction) ||
    extraction.schema !== "pharmacophoremt.feature-capture-provenance@1" ||
    !digest(extraction.capture_sha256) ||
    !object(extraction.producer) ||
    !object(evaluation) ||
    evaluation.status !== "completed" ||
    evaluation.definition !== inventory.definition ||
    evaluation.n_atoms !== size ||
    evaluation.structure_index !== inventory.structure_index ||
    evaluation.chemical_state !== inventory.chemical_state ||
    !sameJson(
      evaluation.selected_atom_indices,
      inventory.selected_atom_indices,
    ) ||
    !sameJson(evaluation.families, payload.evaluated_families) ||
    !sameJson(evaluation.coverage, payload.coverage) ||
    !object(payload.serialization) ||
    payload.serialization.distribution !== "pharmacophoremt" ||
    !Array.isArray(payload.evaluated_families) ||
    !payload.evaluated_families.length ||
    new Set(payload.evaluated_families).size !==
      payload.evaluated_families.length ||
    payload.evaluated_families.some((family) => !FAMILIES.includes(family)) ||
    !object(payload.coverage)
  )
    return fail();

  const selected = new Set(inventory.selected_atom_indices);
  const bindings = page.correspondence.atoms.filter(
    (atom) => atom.parentIndex === index,
  );
  const sourceIndices = new Set(bindings.map((atom) => atom.sourceIndex));
  if (
    !bindings.length ||
    sourceIndices.size !== bindings.length ||
    bindings.length !== parent.molecule.atoms.length ||
    bindings.some((atom) => !selected.has(atom.sourceIndex))
  )
    return fail();

  const counts = new Map(
    payload.evaluated_families.map((family) => [family, 0]),
  );
  for (const [ordinal, feature] of (
    inventory.features as readonly ObservedFeature[]
  ).entries()) {
    const count = counts.get(feature?.kind);
    if (
      !object(feature) ||
      Object.keys(feature).length !== 7 ||
      count === undefined ||
      !atomIndices(feature.atom_indices, size) ||
      !atomIndices(feature.geometry_atom_indices, size) ||
      [...feature.atom_indices, ...feature.geometry_atom_indices].some(
        (atom) => !selected.has(atom),
      ) ||
      !validQuantities(feature, ordinal)
    )
      return fail();
    counts.set(feature.kind, count + 1);
  }
  if (
    !sameJson(
      payload.coverage,
      Object.fromEntries(
        [...counts].map(([family, count]) => [
          family,
          { count, status: count ? "completed" : "evaluated_empty" },
        ]),
      ),
    )
  )
    return fail();
  if (layer.schemaVersion === 2) {
    if (layer.display !== "observed" && layer.display !== "hypothesis")
      return fail();
    requireReferenceHypothesis(layer.hypothesis, layer);
  }
  return layer;
}
