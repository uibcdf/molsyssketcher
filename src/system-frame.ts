import { sameJson } from "./json.js";
import type { MolecularContext, ResourceReference } from "./types.js";

/** Separate the analysis row, its original index and the stored structure.
 * Only a fresh read of the H5MSM can verify the underlying associations. */
export interface SystemFrame {
  readonly analysisIndex: number;
  readonly sourceIndex: number;
  readonly structureIndex: number;
  readonly chemicalStateIndex: number;
  readonly preparation: ResourceReference;
}

const index = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** Check the declaration on an immutable JSON snapshot. */
export function isSystemFrame(
  input: unknown,
  analysis: ResourceReference,
): input is SystemFrame {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const frame = input as Partial<SystemFrame>;
  return (
    Object.keys(frame).length === 5 &&
    index(frame.analysisIndex) &&
    index(frame.sourceIndex) &&
    index(frame.structureIndex) &&
    index(frame.chemicalStateIndex) &&
    analysis.owner === "MolSysMT" &&
    /^[a-f0-9]{64}$/.test(analysis.generation) &&
    sameJson(frame.preparation, {
      owner: analysis.owner,
      id: "chemical_states/" + frame.chemicalStateIndex,
      generation: analysis.generation,
    })
  );
}

export function matchesSystemContext(
  frame: SystemFrame,
  context: MolecularContext,
): boolean {
  return (
    context.molecule.generation === frame.preparation.generation &&
    sameJson(context.preparation, frame.preparation) &&
    context.chemicalState === frame.preparation.id &&
    context.structure ===
      `structure ${frame.analysisIndex} · source ${frame.sourceIndex} · stored ${frame.structureIndex}`
  );
}

export function describeSystemFrame(frame: SystemFrame): string {
  return `Structure ${frame.analysisIndex} · Source ${frame.sourceIndex} · Stored structure ${frame.structureIndex} · Chemical state ${frame.chemicalStateIndex}`;
}
