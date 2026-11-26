import { SketcherError } from "./diagnostics.js";
import { matchesOwnerJsonText, sameJson, snapshotJson } from "./json.js";
import type { JsonValue } from "./types.js";
import type { ObservedInteractionPharmacophore } from "./interaction-pharmacophore.js";

type RecordValue = Readonly<Record<string, JsonValue>>;

export interface InteractionHypothesisSite {
  readonly shape: "sphere" | "sphere and vector" | "disk";
  readonly radiusNm: number;
  readonly orientation: readonly [number, number, number] | null;
  readonly essential: boolean;
  readonly weight: number;
}

/** A native cached reference-ligand model and a separate owner angle policy.
 * Sites are ordered by the exact source inventory's feature ordinals. */
export interface InteractionPharmacophoreHypothesis {
  readonly nativeText: string;
  readonly sourcePayloadSha256: string;
  readonly sites: readonly InteractionHypothesisSite[];
  readonly directionTolerance: {
    readonly value: number;
    readonly unit: "degree";
    readonly record: RecordValue;
    readonly recordText?: string;
  };
}

function record(value: unknown): RecordValue | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : undefined;
}

function finiteVector(value: JsonValue | undefined): boolean {
  return (
    Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
  );
}

/** Preserve native bytes and verify the reference-model scope and display fields.
 * The provider remains responsible for reading and validating the physical model. */
export function requireReferenceHypothesis(
  hypothesis: InteractionPharmacophoreHypothesis,
  layer: ObservedInteractionPharmacophore,
): void {
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply a native reference-ligand hypothesis and angle policy for the exact observed inventory.",
    );
  };
  const { inventory } = layer.native.payload;
  if (
    !record(hypothesis) ||
    Object.keys(hypothesis).length !== 4 ||
    hypothesis.sourcePayloadSha256 !== layer.native.payload_sha256 ||
    typeof hypothesis.nativeText !== "string" ||
    hypothesis.nativeText.length > 256_000 ||
    !Array.isArray(hypothesis.sites) ||
    !inventory.features.length ||
    hypothesis.sites.length !== inventory.features.length
  )
    return fail();

  let model: RecordValue | undefined;
  try {
    model = record(snapshotJson(JSON.parse(hypothesis.nativeText)));
  } catch {
    return fail();
  }
  const metadata = record(model?.metadata);
  const source = record(metadata?.source_inventory);
  const sites = model?.interaction_sites;
  if (
    model?.schema !== "pharmacophoremt.native@1" ||
    model.software !== "pharmacophoremt" ||
    typeof model.version !== "string" ||
    !model.version ||
    !sameJson(model.units, { length: "nm", direction: "dimensionless" }) ||
    model.ref_struct !== inventory.structure_index ||
    metadata?.method !== "feature_inventory_query@1" ||
    metadata.definition !== inventory.definition ||
    metadata.structure_index !== inventory.structure_index ||
    metadata.chemical_state !== inventory.chemical_state ||
    !sameJson(
      metadata.selected_atom_indices,
      inventory.selected_atom_indices,
    ) ||
    source?.definition !== inventory.definition ||
    source?.structure_index !== inventory.structure_index ||
    source?.chemical_state !== inventory.chemical_state ||
    !sameJson(source?.selected_atom_indices, inventory.selected_atom_indices) ||
    !Array.isArray(source?.features) ||
    !Array.isArray(sites) ||
    source.features.length !== inventory.features.length ||
    sites.length !== inventory.features.length
  )
    return fail();

  const angle = hypothesis.directionTolerance;
  const manifest = record(angle?.record?.manifest);
  if (
    !record(angle) ||
    Object.keys(angle).length !==
      (Object.hasOwn(angle, "recordText") ? 4 : 3) ||
    angle.unit !== "degree" ||
    !Number.isFinite(angle.value) ||
    angle.value < 0 ||
    angle.value > 180 ||
    angle.record?.values !== angle.value ||
    manifest?.format !== "qrec/0.3" ||
    manifest.field !== "direction_tolerance" ||
    manifest.unit !== angle.unit ||
    !sameJson(manifest.shape, [])
  )
    return fail();
  if (
    Object.hasOwn(angle, "recordText") &&
    !matchesOwnerJsonText(angle.recordText, angle.record)
  )
    return fail();

  for (const [index, feature] of inventory.features.entries()) {
    const site = record(sites[index]);
    const shape = record(site?.shape);
    const binding = record(site?.metadata);
    const original = record(source.features[index]);
    const type =
      feature.kind === "hb donor"
        ? "sphere and vector"
        : feature.kind === "aromatic ring"
          ? "disk"
          : "sphere";
    const orientation =
      type === "sphere and vector"
        ? shape?.direction
        : type === "disk"
          ? shape?.normal
          : null;
    if (
      shape?.type !== type ||
      Object.keys(shape).length !== (type === "sphere" ? 3 : 4) ||
      !finiteVector(shape.center) ||
      (type !== "sphere" &&
        (!Array.isArray(orientation) ||
          !finiteVector(orientation) ||
          !orientation.some((value) => value !== 0))) ||
      typeof shape.radius !== "number" ||
      shape.radius < 0 ||
      typeof site?.essential !== "boolean" ||
      typeof site.weight !== "number" ||
      site.weight < 0 ||
      !sameJson(hypothesis.sites[index], {
        shape: type,
        radiusNm: shape.radius,
        orientation,
        essential: site.essential,
        weight: site.weight,
      }) ||
      !sameJson(site.features, [feature.kind]) ||
      binding?.structure_index !== inventory.structure_index ||
      !sameJson(binding.atom_indices, feature.atom_indices) ||
      !sameJson(binding.geometry_atom_indices, feature.geometry_atom_indices) ||
      original?.kind !== feature.kind ||
      !sameJson(original.atom_indices, feature.atom_indices) ||
      !sameJson(
        original.geometry_atom_indices,
        feature.geometry_atom_indices,
      ) ||
      record(record(original.center)?.manifest)?.unit !== "nanometer" ||
      !sameJson(shape.center, record(original.center)?.values)
    )
      return fail();

    // The owner serializes the same feature quantities with independent field labels.
    for (const field of ["center", "direction", "normal", "charge"] as const) {
      const observed = feature[field];
      const parent = record(original[field]);
      if (observed === null) {
        if (original[field] !== null) return fail();
      } else if (
        !parent ||
        !sameJson(parent.values, observed.values) ||
        !sameJson(parent.block_digests, observed.block_digests) ||
        record(parent.manifest)?.unit !== record(observed.manifest)?.unit
      )
        return fail();
    }
  }
}
