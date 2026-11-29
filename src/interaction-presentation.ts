import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { inspectInteractionPage } from "./interaction-page.js";
import { snapshotJson } from "./json.js";

/** Explicit visual detail only; no residue inference or observation filtering. */
export interface InteractionDiagramPresentation {
  readonly collapsedParents: readonly number[];
  readonly observationLayout?: "between-source-summaries";
}

/** A two-sided column has one source panel per side and each role ends on one side. */
export function supportsSummaryLaneLayout(
  document: InteractionDiagram,
): boolean {
  const { composition, groups, parents } = document;
  return (
    composition.mode === "interface-centered" &&
    composition.left.length === 1 &&
    composition.right.length === 1 &&
    composition.mediators.length === 0 &&
    groups.length === 0 &&
    parents.every((parent) => "summary" in parent) &&
    inspectInteractionPage(document.page).observations.every((observation) =>
      observation.participants.every(({ atoms }) =>
        atoms.every(({ parentIndex }) => parentIndex === atoms[0]!.parentIndex),
      ),
    )
  );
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
  const hasLayout = Object.hasOwn(root, "observationLayout");
  if (
    Object.keys(root).length !== (hasLayout ? 2 : 1) ||
    !Array.isArray(root.collapsedParents)
  )
    return fail();
  if (
    hasLayout &&
    (root.observationLayout !== "between-source-summaries" ||
      !supportsSummaryLaneLayout(document))
  )
    throw new SketcherError(
      "unsupported-feature",
      "The observation column requires two source summaries with one parent per role.",
    );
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
    ...(hasLayout && {
      observationLayout: "between-source-summaries" as const,
    }),
  });
}
