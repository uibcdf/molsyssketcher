import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { snapshotJson } from "./json.js";

/** Explicit visual detail only; no residue inference or observation filtering. */
export interface InteractionDiagramPresentation {
  readonly collapsedParents: readonly number[];
}

export function prepareDiagramPresentation(
  input: unknown,
  document: InteractionDiagram,
): InteractionDiagramPresentation {
  const owned = snapshotJson(input);
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply unique current parent indices for reversible detail summaries; keep the central ligand detailed.",
    );
  };
  if (!owned || typeof owned !== "object" || Array.isArray(owned))
    return fail();
  const root = owned as Record<string, unknown>;
  if (Object.keys(root).length !== 1 || !Array.isArray(root.collapsedParents))
    return fail();
  const indices = root.collapsedParents;
  if (indices.length > document.parents.length) return fail();
  const seen = new Set<number>();
  for (const i of indices) {
    if (
      !Number.isSafeInteger(i) ||
      !document.parents.some((p) => p.parentIndex === i && "molecule" in p) ||
      seen.has(i as number) ||
      (document.composition.mode === "ligand-centered" &&
        i === document.composition.focusParentIndex)
    )
      return fail();
    seen.add(i as number);
  }
  return Object.freeze({
    collapsedParents: Object.freeze([...seen].sort((a, b) => a - b)),
  });
}
