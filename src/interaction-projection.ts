import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { interactionPageTarget } from "./interaction-page.js";
import { parseSketcherJson, sameJson, snapshotJson } from "./json.js";

type Vector = readonly [number, number, number];

export interface InteractionCartesianProjection {
  readonly schemaVersion: 1;
  readonly definition: "molsysmt.rigid-cartesian-xy@1";
  readonly target: ReturnType<typeof interactionPageTarget>;
  readonly sourceId: string;
  readonly sourceRevision: string;
  readonly sourceFrame: number;
  readonly chemicalStateIndex: number;
  readonly unit: "nm";
  readonly originNm: Vector;
  readonly rotation: readonly [Vector, Vector, Vector];
  readonly angleDegrees: number;
  readonly points: readonly {
    readonly parentIndex: number;
    readonly sourceIndex: number;
    readonly atomId: string;
    readonly coordinatesNm: Vector;
  }[];
  /** Owner-serialized original inputs and transformed coordinates. */
  readonly recordsText: string;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function vector(value: unknown): value is Vector {
  return (
    Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
  );
}

function quantityValue(
  records: unknown,
  field: string,
  unit: string,
  shape: number[],
) {
  const record = object(object(records)?.[field]);
  const manifest = object(record?.manifest);
  if (
    manifest?.format !== "qrec/0.3" ||
    manifest.field !== field ||
    manifest.unit !== unit ||
    !sameJson(manifest.shape, shape)
  )
    return undefined;
  return record?.values;
}

/** Validate the source references and drawing projection against retained owner data.
 * The Python provider verifies the physical quantities and performs the rigid transform. */
export function prepareInteractionCartesianProjection(
  input: unknown,
  diagram: InteractionDiagram,
): InteractionCartesianProjection {
  const projection = snapshotJson(
    input,
  ) as unknown as InteractionCartesianProjection;
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply the exact native source and frame for this Cartesian projection.",
    );
  };
  const { page } = diagram;
  const native = page.native.page;
  const state = object(native.parameters)?.chemical_state_index;
  if (
    !object(projection) ||
    Object.keys(projection).length !== 13 ||
    projection.schemaVersion !== 1 ||
    projection.definition !== "molsysmt.rigid-cartesian-xy@1" ||
    !sameJson(projection.target, interactionPageTarget(diagram)) ||
    !projection.sourceId ||
    projection.sourceId !== native.source_id ||
    typeof projection.sourceRevision !== "string" ||
    !/^[a-f0-9]{64}$/u.test(projection.sourceRevision) ||
    projection.sourceFrame !==
      native.structure_source_indices[page.structureIndex] ||
    typeof state !== "number" ||
    !Number.isSafeInteger(state) ||
    state < 0 ||
    state !== projection.chemicalStateIndex ||
    projection.unit !== "nm" ||
    !vector(projection.originNm) ||
    !Array.isArray(projection.rotation) ||
    projection.rotation.length !== 3 ||
    !projection.rotation.every(vector) ||
    !Number.isFinite(projection.angleDegrees) ||
    !Array.isArray(projection.points) ||
    !projection.points.length ||
    projection.points.length > 32 ||
    projection.points.length !== page.correspondence.atoms.length ||
    typeof projection.recordsText !== "string" ||
    projection.recordsText.length > 64_000
  )
    return fail();

  for (const [ordinal, atom] of page.correspondence.atoms.entries()) {
    const point: InteractionCartesianProjection["points"][number] | undefined =
      projection.points[ordinal];
    const parent = page.document.parents[atom.parentIndex];
    if (
      !point ||
      !object(point) ||
      Object.keys(point).length !== 4 ||
      point.parentIndex !== atom.parentIndex ||
      point.sourceIndex !== atom.sourceIndex ||
      point.atomId !== atom.atomId ||
      parent?.molecule.generation !== projection.sourceRevision ||
      !vector(point.coordinatesNm) ||
      point.coordinatesNm.some((value) => Math.abs(value) > 1_000)
    )
      return fail();
  }
  let records: unknown;
  try {
    records = parseSketcherJson(projection.recordsText);
  } catch {
    return fail();
  }
  const size = [projection.points.length, 3];
  const source = quantityValue(
    records,
    "source_coordinates",
    "nanometer",
    size,
  );
  if (
    !Array.isArray(source) ||
    source.length !== size[0] ||
    !source.every(vector) ||
    !sameJson(
      quantityValue(records, "origin", "nanometer", [3]),
      projection.originNm,
    ) ||
    !sameJson(
      quantityValue(records, "rotation", "dimensionless", [3, 3]),
      projection.rotation,
    ) ||
    quantityValue(records, "angle", "degree", []) !== projection.angleDegrees ||
    !sameJson(
      quantityValue(records, "projected_coordinates", "nanometer", size),
      projection.points.map(({ coordinatesNm }) => coordinatesNm),
    )
  )
    return fail();
  return projection;
}
