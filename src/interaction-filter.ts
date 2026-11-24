import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { snapshotJson } from "./json.js";

/** Whole retained observations only; null displays all, [] deliberately displays none. */
export interface InteractionDiagramFilter {
  readonly occurrenceIndices: readonly number[] | null;
}

export function prepareDiagramFilter(
  input: unknown,
  document: InteractionDiagram,
): InteractionDiagramFilter {
  const owned = snapshotJson(input);
  if (owned && typeof owned === "object" && !Array.isArray(owned)) {
    const root = owned as Record<string, unknown>;
    const indices = root.occurrenceIndices;
    if (
      Object.keys(root).length === 1 &&
      (indices === null ||
        (Array.isArray(indices) &&
          new Set(indices).size === indices.length &&
          indices.every(
            (i) =>
              Number.isSafeInteger(i) &&
              document.page.native.page.occurrence_indices.includes(i),
          )))
    )
      return Object.freeze({
        occurrenceIndices:
          indices === null
            ? null
            : Object.freeze([...indices].sort((a, b) => a - b)),
      });
  }
  throw new SketcherError(
    "invalid-input",
    "Supply unique retained native occurrence indices, or null for all observations.",
  );
}
