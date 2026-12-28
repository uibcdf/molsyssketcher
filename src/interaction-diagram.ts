import { DocumentController } from "./controller.js";
import type { ControllerOptions } from "./controller.js";
import { SketcherError } from "./diagnostics.js";
import { prepareSuppliedMolecule, sameMolecularContext } from "./documents.js";
import { prepareInteractionPage } from "./interaction-page.js";
import type {
  InteractionAtomBinding,
  InteractionPage,
} from "./interaction-page.js";
import { buildInteractionTopology } from "./interaction-topology.js";
import type { InteractionPresentationGroup } from "./interaction-topology.js";
import { sameJson, snapshotJson } from "./json.js";
import { isSystemFrame, matchesSystemContext } from "./system-frame.js";
import type { SystemFrame } from "./system-frame.js";
import type {
  JsonValue,
  PreparedMolecule,
  ResourceReference,
} from "./types.js";
import { inspectNonbondedEnergy } from "./interaction-energy.js";
import { prepareInteractionCartesianProjection } from "./interaction-projection.js";
import type { InteractionCartesianProjection } from "./interaction-projection.js";

import { validateInteractionPeptideDetails } from "./interaction-peptide.js";
import type { InteractionPeptideDetails } from "./interaction-peptide.js";

export interface ChemicalDiagramParent {
  readonly parentIndex: number;
  readonly label: string;
  readonly molecule: PreparedMolecule;
}
/** A declared source subset with no prepared chemical interpretation. */
export interface SourceSummaryDiagramParent {
  readonly parentIndex: number;
  readonly label: string;
  readonly summary: {
    readonly kind: "source-summary";
    readonly atomIds: readonly string[];
    readonly reason: string;
    readonly provenance: { readonly [key: string]: JsonValue };
  };
}
export type InteractionDiagramParent =
  | ChemicalDiagramParent
  | SourceSummaryDiagramParent;
export type InteractionComposition =
  | { readonly mode: "ligand-centered"; readonly focusParentIndex: number }
  | {
      readonly mode: "interface-centered";
      readonly left: readonly number[];
      readonly right: readonly number[];
      readonly mediators: readonly number[];
    };
/** Correspondence from the analysis-local carrier to the deposited covalent source. */
export interface InteractionCovalentSourceMap {
  readonly analysis: ResourceReference;
  readonly nativeStructureIndex: number;
  readonly nativeChemicalStateIndex: number;
  readonly source: ResourceReference;
  readonly sourceStructureIndex: number;
  readonly sourceChemicalStateIndex: number;
  readonly sourceAtomCount: number;
  readonly atoms: readonly {
    readonly nativeIndex: number;
    readonly sourceIndex: number;
    readonly sourceAtomId: string;
  }[];
}
/** One atomically supplied visual bundle; scientific results remain owner-native. */
export interface InteractionDiagram {
  readonly schemaVersion: 1 | 2;
  readonly kind: "interaction-diagram";
  readonly id: string;
  readonly page: InteractionPage;
  readonly parents: readonly InteractionDiagramParent[];
  readonly composition: InteractionComposition;
  readonly groups: readonly InteractionPresentationGroup[];
  readonly cartesianProjection?: InteractionCartesianProjection;
  readonly peptideDetails?: InteractionPeptideDetails;
  readonly covalentSourceMap?: InteractionCovalentSourceMap;
}
export const INTERACTION_DIAGRAM_LIMITS = Object.freeze({
  maxParents: 8,
  maxAtoms: 128,
  maxObservations: 8,
  maxParticipants: 48,
});

function fail(message: string): never {
  throw new SketcherError("invalid-input", message);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail("Expected a supplied diagram object.");
  return value as Record<string, unknown>;
}
function keys(
  value: Record<string, unknown>,
  expected: readonly string[],
): void {
  if (
    Object.keys(value).length !== expected.length ||
    expected.some((k) => !(k in value))
  )
    fail("Unsupported supplied diagram fields.");
}
function index(value: unknown, n: number): number {
  if (
    !Number.isSafeInteger(value) ||
    (value as number) < 0 ||
    (value as number) >= n
  )
    return fail("Unknown diagram parent index.");
  return value as number;
}

const validIndex = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

// Only this extension of free-form provenance feeds inspector identities.
// Existing summary documents without indexed details remain readable.
function checkIndexedAtoms(
  origin: Record<string, unknown>,
  binding: readonly InteractionAtomBinding[],
  deposited: Set<number>,
) {
  const {
    h5msmAtoms: rows,
    topologyIndices,
    depositedSource,
    preparationNote,
  } = origin;
  if (
    !Array.isArray(rows) ||
    rows.length !== binding.length ||
    !Array.isArray(topologyIndices) ||
    topologyIndices.length !== rows.length ||
    (preparationNote !== undefined &&
      (typeof preparationNote !== "string" ||
        !preparationNote.trim() ||
        preparationNote.length > 512))
  )
    fail("Incomplete indexed source summary.");
  if (depositedSource !== undefined) {
    const source = object(depositedSource);
    keys(source, ["uri", "sha256"]);
    if (
      typeof source.uri !== "string" ||
      !source.uri.trim() ||
      typeof source.sha256 !== "string" ||
      !/^[0-9a-f]{64}$/.test(source.sha256)
    )
      fail("Missing the deposited revision for indexed atoms.");
  }
  const optionalLabel = (value: unknown) =>
    value === null ||
    (typeof value === "string" && !!value.trim() && value.length <= 256);
  for (const [i, atom] of binding.entries()) {
    const row = object(rows[i]);
    keys(row, [
      "index",
      "sourceIndex",
      "topologyIndex",
      "name",
      "element",
      "isotope",
      "depositedIndex",
    ]);
    if (
      row.index !== atom.index ||
      row.sourceIndex !== atom.sourceIndex ||
      !validIndex(row.topologyIndex) ||
      row.topologyIndex !== topologyIndices[i] ||
      !optionalLabel(row.name) ||
      !optionalLabel(row.element) ||
      (row.isotope !== null && (!validIndex(row.isotope) || row.isotope === 0))
    )
      fail("Indexed atom details differ from the source summary.");
    const id = row.depositedIndex;
    if (depositedSource === undefined) {
      if (id !== null) fail("Missing deposited atom source.");
    } else {
      if (!validIndex(id) || deposited.has(id))
        fail("Ambiguous deposited atom index.");
      deposited.add(id);
    }
  }
}

function prepareCovalentSourceMap(input: unknown, page: InteractionPage) {
  const map = object(input);
  keys(map, [
    "analysis",
    "nativeStructureIndex",
    "nativeChemicalStateIndex",
    "source",
    "sourceStructureIndex",
    "sourceChemicalStateIndex",
    "sourceAtomCount",
    "atoms",
  ]);
  const source = object(map.source);
  keys(source, ["owner", "id", "generation"]);
  if (
    Object.values(source).some(
      (value) =>
        typeof value !== "string" || !value.trim() || value.length > 256,
    )
  )
    fail("Supply the exact deposited covalent source revision.");
  const native = page.native.page;
  const parameters = native.parameters as Readonly<Record<string, JsonValue>>;
  if (
    !sameJson(map.analysis, page.analysis) ||
    !validIndex(map.nativeStructureIndex) ||
    map.nativeStructureIndex !== page.structureIndex ||
    !validIndex(map.nativeChemicalStateIndex) ||
    map.nativeChemicalStateIndex !== parameters.chemical_state_index ||
    !validIndex(map.sourceStructureIndex) ||
    !validIndex(map.sourceChemicalStateIndex) ||
    !validIndex(map.sourceAtomCount) ||
    map.sourceAtomCount === 0
  )
    fail(
      "Covalent source mapping requires exact analysis, structure and chemical state references.",
    );
  if (
    !Array.isArray(map.atoms) ||
    !map.atoms.length ||
    map.atoms.length > INTERACTION_DIAGRAM_LIMITS.maxAtoms
  )
    fail("Supply a bounded covalent source atom map.");
  const atoms = new Map<
    number,
    { sourceIndex: number; sourceAtomId: string }
  >();
  const indices = new Set<number>();
  const ids = new Set<string>();
  const nativeAtoms = new Set(
    page.correspondence.atoms.map(({ index }) => index),
  );
  for (const inputRow of map.atoms) {
    const row = object(inputRow);
    keys(row, ["nativeIndex", "sourceIndex", "sourceAtomId"]);
    const { nativeIndex, sourceIndex, sourceAtomId } = row;
    if (
      !validIndex(nativeIndex) ||
      !nativeAtoms.has(nativeIndex) ||
      atoms.has(nativeIndex) ||
      !validIndex(sourceIndex) ||
      sourceIndex >= map.sourceAtomCount ||
      indices.has(sourceIndex) ||
      typeof sourceAtomId !== "string" ||
      !sourceAtomId.trim() ||
      sourceAtomId.length > 256 ||
      ids.has(sourceAtomId)
    )
      fail(
        "The covalent source map must pair distinct current native atoms with deposited identities.",
      );
    atoms.set(nativeIndex, { sourceIndex, sourceAtomId });
    indices.add(sourceIndex);
    ids.add(sourceAtomId);
  }
  return {
    source,
    sourceStructureIndex: map.sourceStructureIndex,
    sourceChemicalStateIndex: map.sourceChemicalStateIndex,
    sourceAtomCount: map.sourceAtomCount,
    atoms,
  };
}

// The first H5MSM summaries already carried a frame, before indexed atom
// details were added. Leave unrelated, free-form summary provenance alone.
function checkSystemFrame(diagram: InteractionDiagram): SystemFrame | null {
  const { page, parents } = diagram;
  const contexts = page.document.parents;
  if (
    !contexts.some(
      ({ molecule }) =>
        molecule.owner === "MolSysSketcher" && molecule.id.startsWith("h5msm/"),
    ) &&
    !parents.some((parent) => {
      if (!("summary" in parent)) return false;
      const p = parent.summary.provenance;
      return "h5msmAtoms" in p && ("frame" in p || "stateEvidence" in p);
    })
  )
    return null;
  const native = page.native.page;
  const parameters = native.parameters;
  const declaredState =
    parameters &&
    typeof parameters === "object" &&
    "chemical_state_index" in parameters
      ? parameters.chemical_state_index
      : null;
  let current: SystemFrame | null = null;
  let evidence: string | undefined;
  for (const parent of parents) {
    const origin = "summary" in parent ? parent.summary.provenance : undefined;
    const frame = origin?.frame;
    const state = origin?.stateEvidence;
    if (
      !isSystemFrame(frame, page.analysis) ||
      frame.analysisIndex !== page.structureIndex ||
      frame.sourceIndex !==
        native.structure_source_indices[page.structureIndex] ||
      !matchesSystemContext(frame, contexts[parent.parentIndex]!) ||
      (state !== "explicit" && state !== "implicit-single-state") ||
      (state === "implicit-single-state" && frame.chemicalStateIndex !== 0) ||
      (declaredState !== null && declaredState !== frame.chemicalStateIndex) ||
      (current && (!sameJson(current, frame) || evidence !== state))
    )
      throw new SketcherError(
        "invalid-input",
        "The saved structure or chemical state conflicts with the interaction page.",
        "$.systemFrame",
      );
    current = frame;
    evidence = state;
  }
  return current;
}

const preparedDiagrams = new WeakMap<object, SystemFrame | null>();

/** The consistent H5MSM declaration, or null for an independent diagram.
 * This does not authenticate the original source file. */
export function getInteractionSystemFrame(
  diagram: InteractionDiagram,
): SystemFrame | null {
  return preparedDiagrams.get(prepareInteractionDiagram(diagram))!;
}

export function prepareInteractionDiagram(input: unknown): InteractionDiagram {
  const root = object(snapshotJson(input));
  if (preparedDiagrams.has(root)) return root as unknown as InteractionDiagram;
  keys(root, [
    "schemaVersion",
    "kind",
    "id",
    "page",
    "parents",
    "composition",
    "groups",
    ...(Object.hasOwn(root, "cartesianProjection")
      ? ["cartesianProjection"]
      : []),
    ...(Object.hasOwn(root, "peptideDetails") ? ["peptideDetails"] : []),
    ...(Object.hasOwn(root, "covalentSourceMap") ? ["covalentSourceMap"] : []),
  ]);
  if (
    (root.schemaVersion !== 1 && root.schemaVersion !== 2) ||
    root.kind !== "interaction-diagram"
  )
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported interaction diagram schema.",
    );
  if (typeof root.id !== "string" || !root.id.trim() || root.id.length > 256)
    fail("Invalid diagram identity.");
  const page = prepareInteractionPage(root.page),
    count = page.document.parents.length;
  const covalentSourceMap = Object.hasOwn(root, "covalentSourceMap")
    ? prepareCovalentSourceMap(root.covalentSourceMap, page)
    : null;
  if (covalentSourceMap && root.schemaVersion !== 2)
    fail("Covalent source maps require interaction diagram schema 2.");
  const mappedContinuations = new Set<number>();
  if (
    count > INTERACTION_DIAGRAM_LIMITS.maxParents ||
    !Array.isArray(root.parents) ||
    root.parents.length !== count
  )
    fail("Supply every exact diagram parent once.");
  const seen = new Set<number>();
  const deposited = new Set<number>();
  let indexedCount = 0;
  let indexedContext: unknown;
  let atoms = 0;
  for (const value of root.parents) {
    const parent = object(value);
    const detailed = Object.hasOwn(parent, "molecule");
    if (!detailed && root.schemaVersion !== 2)
      throw new SketcherError(
        "unsupported-schema",
        "Source summaries require interaction diagram schema 2.",
      );
    keys(parent, ["parentIndex", "label", detailed ? "molecule" : "summary"]);
    const i = index(parent.parentIndex, count);
    if (
      seen.has(i) ||
      typeof parent.label !== "string" ||
      !parent.label.trim() ||
      parent.label.length > 128
    )
      fail("Ambiguous or unsupported diagram parent label.");
    seen.add(i);
    const binding = page.correspondence.atoms.filter(
      (a) => a.parentIndex === i,
    );
    if (detailed) {
      const molecule = prepareSuppliedMolecule(parent.molecule);
      if (!sameMolecularContext(molecule.context, page.document.parents[i]!))
        fail("Prepared parent and native analysis contexts differ.");
      if (
        binding.length !== molecule.atoms.length ||
        binding.some((b) => !molecule.atoms.some((a) => a.id === b.atomId))
      )
        fail("Every depicted parent atom needs its exact native binding.");
      const continuations = molecule.depiction.covalentContinuations;
      if (continuations) {
        const native = page.native.page;
        const parameters = native.parameters;
        const byAtom = new Map(binding.map((atom) => [atom.atomId, atom]));
        const mapping = covalentSourceMap;
        const sameSource = mapping
          ? sameJson(mapping.source, continuations.source) &&
            mapping.sourceStructureIndex ===
              continuations.sourceStructureIndex &&
            mapping.sourceChemicalStateIndex ===
              continuations.sourceChemicalStateIndex
          : native.source_id === continuations.source.id &&
            native.structure_source_indices[page.structureIndex] ===
              continuations.sourceStructureIndex &&
            !!parameters &&
            typeof parameters === "object" &&
            "source_revision" in parameters &&
            "chemical_state_index" in parameters &&
            parameters.source_revision === continuations.source.generation &&
            parameters.chemical_state_index ===
              continuations.sourceChemicalStateIndex;
        if (
          !sameSource ||
          continuations.cuts.some(
            ({ external }) =>
              external.sourceIndex >=
              (mapping?.sourceAtomCount ?? native.source_n_atoms),
          ) ||
          continuations.retainedAtoms.some(
            ({ atomId, sourceIndex, sourceAtomId }) => {
              const atom = byAtom.get(atomId)!;
              if (!mapping) return atom.sourceIndex !== sourceIndex;
              const mapped = mapping.atoms.get(atom.index);
              if (
                !mapped ||
                mapped.sourceIndex !== sourceIndex ||
                mapped.sourceAtomId !== sourceAtomId
              )
                return true;
              mappedContinuations.add(atom.index);
              return false;
            },
          )
        )
          fail(
            "Covalent continuations require the exact native source, frame, state and atom map.",
          );
      }
      atoms += molecule.atoms.length;
    } else {
      const summary = object(parent.summary);
      keys(summary, ["kind", "atomIds", "reason", "provenance"]);
      const ids = summary.atomIds;
      if (
        summary.kind !== "source-summary" ||
        !Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > INTERACTION_DIAGRAM_LIMITS.maxAtoms ||
        new Set(ids).size !== ids.length ||
        ids.some(
          (id) => typeof id !== "string" || !id.trim() || id.length > 256,
        ) ||
        typeof summary.reason !== "string" ||
        !summary.reason.trim() ||
        summary.reason.length > 1024 ||
        binding.length !== ids.length ||
        binding.some((b) => !ids.includes(b.atomId))
      )
        fail(
          "Supply a complete declared source atom subset and an explicit unavailable-detail reason.",
        );
      const origin = object(summary.provenance);
      if (Object.hasOwn(origin, "h5msmAtoms")) {
        checkIndexedAtoms(origin, binding, deposited);
        const context = [origin.preparationNote, origin.depositedSource];
        if (indexedCount && !sameJson(indexedContext, context))
          fail(
            "Indexed summaries must describe the same frame and preparation.",
          );
        indexedContext = context;
        indexedCount++;
      }
      atoms += ids.length;
    }
  }
  if (indexedCount && indexedCount !== count)
    fail("Supply indexed source details for every parent on this page.");
  if (
    covalentSourceMap &&
    mappedContinuations.size !== covalentSourceMap.atoms.size
  )
    fail(
      "Every covalent source map entry must belong to an exact continued fragment.",
    );
  const composition = object(root.composition);
  if (composition.mode !== page.document.mode)
    fail("Diagram mode and reference document differ.");
  if (composition.mode === "ligand-centered") {
    keys(composition, ["mode", "focusParentIndex"]);
    const focus = index(composition.focusParentIndex, count);
    if (
      !Object.hasOwn(
        root.parents.find(
          (p) => (p as Record<string, unknown>).parentIndex === focus,
        )!,
        "molecule",
      )
    )
      fail(
        "The central ligand requires an actual prepared chemical depiction.",
      );
  } else if (composition.mode === "interface-centered") {
    keys(composition, ["mode", "left", "right", "mediators"]);
    const partition: number[] = [];
    for (const side of ["left", "right", "mediators"]) {
      const rows = composition[side];
      if (!Array.isArray(rows) || (side !== "mediators" && rows.length === 0))
        fail("Declare nonempty interface sides and explicit mediators.");
      for (const row of rows) partition.push(index(row, count));
    }
    if (partition.length !== count || new Set(partition).size !== count)
      fail("Interface sides/mediators must partition every parent exactly.");
  } else fail("Unknown interaction composition mode.");
  const topology = buildInteractionTopology(page, {
    instanceId: "diagram-validation",
    generation: 1,
    groups: root.groups as unknown as readonly InteractionPresentationGroup[],
  });
  const participants = topology.observations.reduce(
    (sum, o) => sum + o.participants.length,
    0,
  );
  if (
    atoms > INTERACTION_DIAGRAM_LIMITS.maxAtoms ||
    topology.observations.length > INTERACTION_DIAGRAM_LIMITS.maxObservations ||
    participants > INTERACTION_DIAGRAM_LIMITS.maxParticipants
  )
    throw new SketcherError(
      "input-limit",
      "This first diagram exceeds its finite drawing budget; query a smaller native page explicitly.",
    );
  const diagram = root as unknown as InteractionDiagram;
  inspectNonbondedEnergy(diagram);
  if (Object.hasOwn(root, "cartesianProjection"))
    prepareInteractionCartesianProjection(root.cartesianProjection, diagram);
  if (Object.hasOwn(root, "peptideDetails"))
    validateInteractionPeptideDetails(root.peptideDetails, diagram);
  preparedDiagrams.set(root, checkSystemFrame(diagram));
  return diagram;
}

export function createInteractionDiagramController(
  options: ControllerOptions,
): DocumentController<InteractionDiagram> {
  return new DocumentController(options, prepareInteractionDiagram);
}
