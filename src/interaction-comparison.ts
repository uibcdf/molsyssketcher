import { SketcherError } from "./diagnostics.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import {
  getInteractionRecordConflict,
  inspectInteractionPage,
} from "./interaction-page.js";
import type { InteractionPage } from "./interaction-page.js";
import { sameJson, snapshotJson } from "./json.js";
import type { ResourceReference } from "./types.js";

function frameSource(page: InteractionPage) {
  const native = page.native.page;
  return {
    analysis: page.analysis,
    mode: page.document.mode,
    sourceId: native.source_id,
    atomAxis: native.atom_source_indices,
    frameAxis: native.structure_source_indices,
    sourceExtents: [native.source_n_atoms, native.source_n_structures],
    method: native.method,
    criteria: native.parameters,
    units: native.measure_units,
    producer: native.software,
    evaluationScope: page.native.evaluationScope,
    query: page.query ?? null,
    parentIdentities: page.document.parents.map(
      ({ molecule, chemicalState, preparation }) => ({
        molecule,
        chemicalState,
        preparation,
      }),
    ),
  };
}

function compatibleFrames(
  left: InteractionPage,
  right: InteractionPage,
): boolean {
  return sameJson(frameSource(left), frameSource(right));
}

function target(diagram: InteractionDiagram) {
  const { page } = diagram;
  return {
    diagramId: diagram.id,
    analysis: page.analysis,
    structureIndex: page.structureIndex,
    sourceStructureIndex:
      page.native.page.structure_source_indices[page.structureIndex]!,
    offset: page.native.page.offset,
    occurrenceIndices: page.native.page.occurrence_indices,
    ...(page.query && { query: page.query }),
    parents: page.document.parents,
  };
}

export type InteractionComparisonTarget = Readonly<ReturnType<typeof target>>;

export interface InteractionComparisonCorrespondence {
  readonly schemaVersion: 1;
  readonly authority: ResourceReference;
  readonly left: InteractionComparisonTarget;
  readonly right: InteractionComparisonTarget;
  /** Native analysis-local atom indices from the two declared source frames. */
  readonly atoms: readonly { readonly left: number; readonly right: number }[];
}

/** Validate a host-supplied change of frame within the exact existing analysis. */
export function requireInteractionSiblingFrame(
  current: InteractionPage,
  incoming: InteractionPage,
): void {
  if (
    current.structureIndex === incoming.structureIndex ||
    !compatibleFrames(current, incoming) ||
    getInteractionRecordConflict(incoming, current)
  )
    throw new SketcherError(
      "invalid-input",
      "Supply another frame of the exact current interaction analysis.",
    );
  const previous = new Map(
    current.correspondence.atoms.map((atom) => [atom.index, atom]),
  );
  for (const atom of incoming.correspondence.atoms) {
    const prior = previous.get(atom.index);
    if (prior && !sameJson(prior, atom))
      throw new SketcherError(
        "invalid-input",
        "A shared source atom has changed its exact binding.",
      );
  }
}

function describe(
  diagram: InteractionDiagram,
  inspection: ReturnType<typeof inspectInteractionPage>,
) {
  return Object.freeze({
    target: Object.freeze(target(diagram)),
    method: diagram.page.native.page.method,
    parameters: diagram.page.native.page.parameters,
    producer: diagram.page.native.page.software,
    units: diagram.page.native.page.measure_units,
    evaluationScope: diagram.page.native.evaluationScope,
    coverage: inspection.coverage,
    partial: inspection.partial,
    totalObservations: diagram.page.native.page.total_count,
  });
}

function prepareCorrespondence(
  input: unknown,
  left: InteractionDiagram,
  right: InteractionDiagram,
): InteractionComparisonCorrespondence {
  const owned = snapshotJson(
    input,
  ) as unknown as InteractionComparisonCorrespondence;
  const fail = (message: string): never => {
    throw new SketcherError("invalid-input", message);
  };
  if (
    !owned ||
    typeof owned !== "object" ||
    Array.isArray(owned) ||
    Object.keys(owned).length !== 5 ||
    owned.schemaVersion !== 1 ||
    !sameJson(owned.left, target(left)) ||
    !sameJson(owned.right, target(right))
  )
    return fail(
      "Comparison correspondence must name the two exact native pages.",
    );
  const authority = owned.authority;
  if (
    !authority ||
    typeof authority !== "object" ||
    Array.isArray(authority) ||
    Object.keys(authority).length !== 3 ||
    ![authority.owner, authority.id, authority.generation].every(
      (value) => typeof value === "string" && value.trim(),
    )
  )
    return fail("Supply the exact correspondence authority.");
  if (!Array.isArray(owned.atoms) || owned.atoms.length > 128)
    return fail("Supply a bounded explicit atom map.");
  const l = new Map(
    left.page.correspondence.atoms.map((atom) => [atom.index, atom]),
  );
  const r = new Map(
    right.page.correspondence.atoms.map((atom) => [atom.index, atom]),
  );
  const leftSeen = new Set<number>(),
    rightSeen = new Set<number>();
  for (const pair of owned.atoms) {
    if (
      !pair ||
      typeof pair !== "object" ||
      Array.isArray(pair) ||
      Object.keys(pair).length !== 2 ||
      leftSeen.has(pair.left) ||
      rightSeen.has(pair.right)
    )
      return fail("The atom correspondence must be one-to-one.");
    const a = l.get(pair.left),
      b = r.get(pair.right);
    if (
      !a ||
      !b ||
      a.sourceIndex !== b.sourceIndex ||
      a.parentIndex !== b.parentIndex ||
      a.atomId !== b.atomId
    )
      return fail("An atom pair does not share its exact source binding.");
    leftSeen.add(pair.left);
    rightSeen.add(pair.right);
  }
  return owned;
}

type NativeObservation = ReturnType<
  typeof inspectInteractionPage
>["observations"][number];
function roleGroups(
  observations: readonly NativeObservation[],
  indices: ReadonlyMap<number, number>,
) {
  const groups = new Map<
    string,
    {
      type: string;
      roles: readonly {
        readonly role: string;
        readonly atomIndices: readonly number[];
      }[];
      occurrences: number[];
    }
  >();
  for (const observation of observations) {
    const roles = Object.freeze(
      observation.participants.map(({ role, atoms }) =>
        Object.freeze({
          role,
          atomIndices: Object.freeze(
            atoms.map((atom) => indices.get(atom.index)!).sort((a, b) => a - b),
          ),
        }),
      ),
    );
    const key = JSON.stringify([observation.interactionType, roles]);
    const existing = groups.get(key);
    if (existing) existing.occurrences.push(observation.occurrenceIndex);
    else
      groups.set(key, {
        type: observation.interactionType,
        roles,
        occurrences: [observation.occurrenceIndex],
      });
  }
  return groups;
}

/** Compare displayed contexts and optionally native role presence under an exact supplied map. */
export function compareInteractionDiagrams(
  leftInput: unknown,
  rightInput: unknown,
  correspondenceInput: InteractionComparisonCorrespondence | null = null,
) {
  const left = prepareInteractionDiagram(leftInput),
    right = prepareInteractionDiagram(rightInput);
  const a = inspectInteractionPage(left.page),
    b = inspectInteractionPage(right.page);
  const comparison = { left: describe(left, a), right: describe(right, b) };
  if (correspondenceInput === null)
    return Object.freeze({ ...comparison, status: "independent" as const });
  const binding = prepareCorrespondence(correspondenceInput, left, right);
  const unavailable = (reason: string) =>
    Object.freeze({ ...comparison, status: "unavailable" as const, reason });
  if (!compatibleFrames(left.page, right.page))
    return unavailable(
      "The source, preparation or native analysis criteria differ.",
    );
  const conflict = getInteractionRecordConflict(right.page, left.page);
  if (conflict)
    return unavailable(
      `The pages disagree about native ${conflict.kind} ${conflict.index}.`,
    );
  if (
    [a, b].some(
      ({ coverage, partial }) => coverage === "unevaluated" || partial,
    )
  )
    return unavailable(
      "Both native pages must be fully evaluated and complete.",
    );
  if (
    [left, right].some(
      ({ page }) => page.native.page.n_atoms !== binding.atoms.length,
    )
  )
    return unavailable(
      "The entire native atom scope needs explicit correspondence.",
    );
  const leftGroups = roleGroups(
    a.observations,
    new Map(binding.atoms.map(({ left }) => [left, left])),
  );
  const rightGroups = roleGroups(
    b.observations,
    new Map(binding.atoms.map(({ left, right }) => [right, left])),
  );
  const rows = [...new Set([...leftGroups.keys(), ...rightGroups.keys()])].map(
    (key) => {
      const l = leftGroups.get(key),
        r = rightGroups.get(key);
      const { type, roles } = (l ?? r)!;
      return Object.freeze({
        type,
        roles,
        presence:
          l && r
            ? ("both" as const)
            : l
              ? ("left-only" as const)
              : ("right-only" as const),
        leftOccurrences: Object.freeze(l?.occurrences ?? []),
        rightOccurrences: Object.freeze(r?.occurrences ?? []),
      });
    },
  );
  return Object.freeze({
    ...comparison,
    status: "mapped" as const,
    binding,
    rows: Object.freeze(rows),
  });
}
