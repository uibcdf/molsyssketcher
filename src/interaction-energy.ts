import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { sameJson, snapshotJson } from "./json.js";
import type { JsonValue } from "./types.js";

const METHOD = "molsysmt.molecular_mechanics.get_non_bonded_potential_energy";
const DEFINITION = "molsyssketcher.openmm_nonbonded.partition@1";

export interface InteractionNonbondedEnergy {
  readonly definition: typeof DEFINITION;
  readonly sourceFrame: number;
  readonly chemicalState: number;
  readonly sourceAtomIndices: readonly [number, number];
  readonly modelSha256: string;
  readonly exclusion: "standard" | "excluded";
  readonly occurrenceIndex: number;
  readonly value: number;
  readonly unit: "kJ/mol";
}

function object(
  value: unknown,
): Readonly<Record<string, JsonValue>> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, JsonValue>>)
    : undefined;
}

function digest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
}

/** Read the admitted pair total and validate its exact native analysis scope.
 * The Python owner boundary validates the physical model and sealed quantities. */
export function inspectNonbondedEnergy(
  document: InteractionDiagram,
): InteractionNonbondedEnergy | null {
  const { page, composition } = document;
  const native = page.native.page;
  const parameters = object(native.parameters);
  if (
    native.method !== METHOD &&
    parameters?.method_definition !== DEFINITION &&
    !native.relation_types.includes("nonbonded_potential")
  )
    return null;

  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply the exact singleton partitions, frame, state and retained model for the nonbonded potential.",
    );
  };
  const model = object(parameters?.model);
  const coordinates = object(parameters?.coordinate_record);
  const manifest = object(coordinates?.manifest);
  const energy = object(page.native.quantityRecords.potential_energy);
  const energyManifest = object(energy?.manifest);
  const scope = object(page.native.evaluationScope);
  const value = native.measurements.potential_energy?.[0];
  const state = parameters?.chemical_state_index;
  const frame = native.structure_source_indices[page.structureIndex]!;
  const exclusion = parameters?.cross_exception;
  if (
    native.method !== METHOD ||
    parameters?.method_definition !== DEFINITION ||
    parameters.method !== "masked_force_difference" ||
    parameters.profile !== "nonperiodic_standard_force" ||
    parameters.engine !== "OpenMM" ||
    parameters.platform !== "Reference" ||
    parameters.force !== "NonbondedForce" ||
    parameters.nonbonded_method !== "NoCutoff" ||
    parameters.model_parameters !== "supplied-formal-charges-zero-epsilon" ||
    (exclusion !== "standard" && exclusion !== "excluded") ||
    typeof state !== "number" ||
    !Number.isSafeInteger(state) ||
    state < 0 ||
    parameters.source_structure_index !== frame ||
    !digest(parameters.source_revision) ||
    native.source_id === null ||
    page.analysis.owner !== "MolSysMT" ||
    !digest(page.analysis.generation) ||
    native.software.molsysmt !== page.reader.version ||
    !native.software.openmm ||
    !sameJson(native.evaluated_structure_indices, [page.structureIndex]) ||
    native.total_count !== 1 ||
    native.offset !== 0 ||
    native.next_offset !== null ||
    native.occurrence_indices.length !== 1 ||
    !sameJson(native.relation_types, ["nonbonded_potential"]) ||
    !sameJson(native.participant_roles, ["region_atom", "partner_atom"]) ||
    !sameJson(native.relation_participant_offsets, [0, 2]) ||
    !sameJson(native.participant_atom_offsets, [0, 1, 2]) ||
    native.image_offsets !== null ||
    native.image_vectors !== null ||
    typeof value !== "number" ||
    (exclusion === "excluded" && value !== 0) ||
    !sameJson(native.measure_units, { potential_energy: "kJ/mol" }) ||
    energyManifest?.unit !== "kilojoule / mole" ||
    !sameJson(energyManifest.shape, [1]) ||
    !sameJson(energy?.values, [value]) ||
    typeof parameters.owner_quantity_text !== "string" ||
    parameters.owner_quantity_text.length > 32_000 ||
    manifest?.format !== "qrec/0.3" ||
    manifest.field !== "nonbonded_coordinates" ||
    manifest.unit !== "nanometer" ||
    !sameJson(manifest.shape, [native.n_atoms, 3]) ||
    model?.format !== "openmm.System XML" ||
    !digest(model.sha256) ||
    typeof model.text !== "string" ||
    !model.text.length ||
    model.text.length > 64_000 ||
    composition.mode !== "interface-centered" ||
    composition.left.length !== 1 ||
    composition.right.length !== 1 ||
    composition.mediators.length ||
    scope?.mode !== "between"
  )
    return fail();
  // Preserve the exact JSON representation used by the Python quantity seals.
  let records: JsonValue;
  try {
    records = snapshotJson(JSON.parse(parameters.owner_quantity_text));
  } catch {
    return fail();
  }
  if (!sameJson(records, { coordinates, energy })) return fail();

  const partition = [composition.left[0]!, composition.right[0]!];
  const [left, right] = partition.map((parentIndex) => {
    const parent = document.parents.find(
      (candidate) => candidate.parentIndex === parentIndex,
    );
    const bindings = page.correspondence.atoms.filter(
      (atom) => atom.parentIndex === parentIndex,
    );
    if (
      !parent ||
      !("molecule" in parent) ||
      bindings.length !== 1 ||
      parent.molecule.context.molecule.generation !==
        parameters.source_revision ||
      parent.molecule.context.chemicalState !==
        `structure-associated-state-${state}`
    )
      return fail();
    return bindings[0]!;
  });
  const sourceAtomIndices = Object.freeze([
    left!.sourceIndex,
    right!.sourceIndex,
  ] as const);
  if (
    !sameJson(parameters.source_atom_indices, sourceAtomIndices) ||
    !sameJson(scope.atom_indices, [left!.index]) ||
    !sameJson(scope.atom_indices_b, [right!.index]) ||
    !sameJson(native.participant_atoms, [left!.index, right!.index])
  )
    return fail();

  return Object.freeze({
    definition: DEFINITION,
    sourceFrame: frame,
    chemicalState: state,
    sourceAtomIndices,
    modelSha256: model.sha256,
    exclusion,
    occurrenceIndex: native.occurrence_indices[0]!,
    value,
    unit: "kJ/mol",
  });
}
