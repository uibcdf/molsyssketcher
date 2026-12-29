import { DocumentController } from "./controller.js";
import type { ControllerOptions } from "./controller.js";
import { SketcherError } from "./diagnostics.js";
import {
  prepareSuppliedInteractionDocument,
  sameMolecularContext,
} from "./documents.js";
import { matchesOwnerJsonText, sameJson, snapshotJson } from "./json.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import type { InteractionTemporalSummary } from "./interaction-temporal-summary.js";
import type {
  InteractionDocument,
  JsonValue,
  ResourceReference,
} from "./types.js";

/** Exact scope shared by independent overlays on a retained native page. */
export function interactionPageTarget({ id, page }: InteractionDiagram) {
  return {
    documentId: id,
    analysis: page.analysis,
    structureIndex: page.structureIndex,
    pageOffset: page.native.page.offset,
    occurrenceIndices: page.native.page.occurrence_indices,
  } as const;
}

export interface InteractionAtomBinding {
  readonly index: number;
  readonly sourceIndex: number;
  readonly parentIndex: number;
  readonly atomId: string;
}
export interface NativeInteractionPage {
  readonly schema: "molsysmt.interactions.page@1";
  readonly n_atoms: number;
  readonly n_structures: number;
  readonly source_n_atoms: number;
  readonly source_n_structures: number;
  readonly source_id: string | null;
  readonly software: Readonly<Record<string, string>>;
  readonly method: string;
  readonly parameters: JsonValue;
  readonly execution_records: readonly JsonValue[];
  readonly evaluated_structure_indices: readonly number[];
  readonly atom_source_indices: readonly number[];
  readonly structure_source_indices: readonly number[];
  readonly occurrence_indices: readonly number[];
  readonly structure_indices: readonly number[];
  readonly relation_indices: readonly number[];
  readonly evidence: readonly string[];
  readonly measurements: Readonly<Record<string, readonly number[]>>;
  readonly measure_units: Readonly<Record<string, string>>;
  readonly image_offsets: readonly number[] | null;
  readonly image_vectors: readonly (readonly number[])[] | null;
  readonly relation_catalog_indices: readonly number[];
  readonly relation_types: readonly string[];
  readonly relation_participant_offsets: readonly number[];
  readonly participant_roles: readonly string[];
  readonly participant_atom_offsets: readonly number[];
  readonly participant_atoms: readonly number[];
  readonly total_count: number;
  readonly offset: number;
  readonly limit: number;
  readonly next_offset: number | null;
}
export interface InteractionNativeQuery {
  readonly mode:
    | "involving_selection"
    | "within_selection"
    | "across_selection_boundary";
  /** Exact supplied native atom indices, independent of display filtering. */
  readonly atomIndices: readonly number[];
}
/** Inspection envelope around an unchanged owner-native page, not persistence. */
export interface InteractionPage {
  readonly schemaVersion: 1;
  readonly kind: "interaction-page";
  readonly document: InteractionDocument;
  readonly analysis: ResourceReference;
  readonly structureIndex: number;
  readonly query?: InteractionNativeQuery;
  readonly correspondence: {
    readonly authority: "caller-declared@1";
    readonly atoms: readonly InteractionAtomBinding[];
    readonly frames: readonly {
      readonly parentIndex: number;
      readonly index: number;
      readonly sourceIndex: number;
      readonly structure: string;
    }[];
  };
  readonly native: {
    readonly page: NativeInteractionPage;
    readonly evaluationScope: JsonValue;
    readonly quantityRecords: Readonly<Record<string, JsonValue>>;
    /** Exact provider-side JSON of the complete quantity-record map. */
    readonly quantityRecordsText?: string;
  };
  readonly reader: {
    readonly name: "MolSysMT";
    readonly version: string;
    readonly quantityVerification: "python-only";
  };
}

export type InteractionPageDirection = "previous" | "next";

/** Status of the retained native window, independent of any display filter. */
export function getInteractionPageStatus(page: InteractionPage) {
  const native = page.native.page;
  if (!native.evaluated_structure_indices.includes(page.structureIndex))
    return "unevaluated" as const;
  if (native.total_count === 0) return "evaluated-empty" as const;
  if (native.occurrence_indices.length === 0) return "window-empty" as const;
  return "observations" as const;
}

/** Distinguish the visible subset, retained window and full native query. */
export function describeInteractionWindowCounts(
  { native }: InteractionPage,
  visibleCount: number,
): string {
  const page = native.page;
  return `${visibleCount} visible of ${page.occurrence_indices.length} retained observations · ${page.total_count} in the original query.`;
}

/** List the declared chemical states of the native analysis parents. */
export function describeInteractionChemicalStates(
  page: InteractionPage,
): string {
  const states = new Set(
    page.document.parents.map(({ chemicalState }) => chemicalState),
  );
  return `Declared chemical ${states.size === 1 ? "state" : "states"} · ${[...states].join(" · ")}`;
}

type Threshold = { value?: number; unit?: string };
type HydrogenBondParameters = {
  method?: string;
  profile?: string;
  method_definition?: string;
  geometry_rule_version?: string;
  comparisons?: string;
  distance_reference?: string;
  angle_reference?: string;
  distance_threshold?: Threshold;
  angle_threshold?: Threshold;
  assume_complete_connectivity?: boolean;
};

function lengthLimit(distance?: Threshold): number | null {
  return distance?.unit === "nm" &&
    typeof distance.value === "number" &&
    Number.isFinite(distance.value) &&
    distance.value > 0
    ? distance.value
    : null;
}

/** Describe the declared Baker–Hubbard limits for a bond or each leg of a bridge. */
export function describeBakerHubbardCriteria(
  page: InteractionPage,
): string | null {
  const native = page.native.page;
  const bridge =
    native.method === "molsysmt.interactions.water_bridges.get_water_bridges";
  if (!bridge && native.method !== "molsysmt.interactions.hbonds.get_hbonds")
    return null;
  const outer = native.parameters as HydrogenBondParameters & {
    mediator_order?: number;
    hbond_method?: string;
    hbond_profile?: string;
    hbond_parameters?: HydrogenBondParameters;
  };
  if (
    bridge &&
    (outer?.method !== "hbond_water_path" ||
      outer.profile !== "indexed_water" ||
      outer.method_definition !==
        "molsysmt.water_bridges.hbond_water_path.indexed_water@1" ||
      (outer.mediator_order !== 1 && outer.mediator_order !== 2) ||
      outer.hbond_method !== "baker_hubbard" ||
      outer.hbond_profile !== "nitrogen_oxygen")
  )
    return null;
  const parameters = bridge ? outer.hbond_parameters : outer;
  const distance = lengthLimit(parameters?.distance_threshold);
  const angle = parameters?.angle_threshold;
  if (
    parameters?.method !== "baker_hubbard" ||
    parameters.profile !== "nitrogen_oxygen" ||
    parameters.method_definition !==
      "molsysmt.hbonds.baker_hubbard.nitrogen_oxygen@1" ||
    parameters.geometry_rule_version !== "baker_hubbard_hbond@1" ||
    parameters.distance_reference !== "hydrogen_acceptor" ||
    parameters.angle_reference !== "donor_hydrogen_acceptor" ||
    parameters.comparisons !== "strict" ||
    distance === null ||
    angle?.unit !== "radians" ||
    typeof angle.value !== "number" ||
    !Number.isFinite(angle.value) ||
    angle.value < 0 ||
    angle.value > Math.PI
  )
    return null;
  const premise =
    parameters.assume_complete_connectivity === true
      ? " · supplied connectivity assumed complete"
      : "";
  const scope = bridge ? " on each bridge leg" : "";
  return `Baker–Hubbard${scope} · H–A < ${distance} nm · D–H–A > ${angle.value} rad${premise}`;
}

/** Describe the thresholds printed in the inspector and figure. No verification is implied. */
export function describeInteractionLimits(
  page: InteractionPage,
): string | null {
  const native = page.native.page;
  if (native.method !== "molsysmt.interactions.ionic.get_ionic_interactions")
    return describeBakerHubbardCriteria(page);
  const parameters = native.parameters as {
    method?: string;
    profile?: string;
    method_definition?: string;
    distance_comparison?: string;
    cutoff_roundoff?: string;
    distance_threshold?: Threshold;
  };
  const maximum = lengthLimit(parameters?.distance_threshold);
  if (
    parameters?.method !== "minimum_distance" ||
    parameters.profile !== "native" ||
    parameters.method_definition !==
      "molsysmt.ionic.minimum_distance.native@1" ||
    parameters.distance_comparison !== "less_than_or_equal" ||
    parameters.cutoff_roundoff !== "one_float64_ulp" ||
    maximum === null
  )
    return null;
  return `Ionic contact · Minimum distance ≤ ${maximum} nm · One float64 step allowed for rounding`;
}

/** Describe the native least-squares ring profile and its declared premise. */
export function describeAromaticContactCriteria(
  page: InteractionPage,
): string | null {
  const native = page.native.page;
  if (native.method !== "molsysmt.interactions.pi_pi.get_pi_pi_interactions")
    return null;
  const parameters = native.parameters as {
    method_definition?: string;
    distance_comparison?: string;
    geometry?: string;
    distance_threshold?: { value?: number; unit?: string };
    angle_threshold?: { value?: number; unit?: string };
    offset_threshold?: { value?: number; unit?: string };
    planarity_threshold?: { value?: number; unit?: string };
    aromatic_evidence?: { assume_complete_connectivity?: boolean };
  };
  const {
    geometry,
    distance_threshold: distance,
    angle_threshold: angle,
    offset_threshold: offset,
    planarity_threshold: planarity,
  } = parameters;
  if (
    parameters.method_definition !==
      "molsysmt.pi_pi.centroid_angle_offset.least_squares@1" ||
    parameters.distance_comparison !== "positive_and_less_than_or_equal" ||
    distance?.unit !== "nm" ||
    angle?.unit !== "radians" ||
    offset?.unit !== "nm" ||
    planarity?.unit !== "nm" ||
    typeof distance.value !== "number" ||
    typeof angle.value !== "number" ||
    typeof offset.value !== "number" ||
    typeof planarity.value !== "number"
  )
    return null;
  const modes = {
    both: "parallel or edge-to-face",
    parallel: "parallel",
    edge_to_face: "edge-to-face",
  };
  if (typeof geometry !== "string" || !Object.hasOwn(modes, geometry))
    return null;
  const premise =
    parameters.aromatic_evidence?.assume_complete_connectivity === true
      ? " · supplied connectivity assumed complete"
      : "";
  return `π–π · ${modes[geometry as keyof typeof modes]} · centroid distance ≤ ${distance.value} nm · angle tolerance ${angle.value.toPrecision(6)} rad · offset limit ${offset.value} nm · planarity limit ${planarity.value} nm${premise}`;
}

/** Keep the angle vertex and any bridge leg in the printed and on-screen labels. */
export function describeInteractionMeasurementField(field: string): string {
  return field
    .replaceAll("_", " ")
    .replace(/\bdha angle$/, "D–H–A angle")
    .replace(/\bhda angle$/, "H–D–A angle");
}

/** Values supplied directly in the native page. Sealed records stay opaque. */
export function getInteractionObservationMeasurements(
  page: InteractionPage,
  occurrenceIndex: number,
) {
  const native = page.native.page;
  const row = native.occurrence_indices.indexOf(occurrenceIndex);
  if (row < 0) return null;
  return Object.freeze(
    Object.entries(native.measurements).map(([field, values]) =>
      Object.freeze({
        field,
        value: values[row]!,
        unit: native.measure_units[field]!,
      }),
    ),
  );
}

/** Row positions in the provider's current query, independent of occurrence IDs. */
export function getInteractionPageWindow(page: InteractionPage) {
  const native = page.native.page;
  const count = native.occurrence_indices.length;
  // A fixed-size preceding window can only abut the current offset if it fits.
  return Object.freeze({
    offset: native.offset,
    limit: native.limit,
    total: native.total_count,
    count,
    previousOffset:
      count > 0 && native.offset >= native.limit
        ? native.offset - native.limit
        : null,
    nextOffset: native.next_offset,
  });
}

// The offset vectors address a compact, page-local catalogue. Only its
// native relation indices can be joined to another window or a summary.
function relationDefinition(page: NativeInteractionPage, slot: number) {
  const start = page.relation_participant_offsets[slot]!;
  const roles = page.participant_roles.slice(
    start,
    page.relation_participant_offsets[slot + 1],
  );
  return [
    page.relation_types[slot],
    roles.map((role, i) => [
      role,
      page.participant_atoms.slice(
        page.participant_atom_offsets[start + i],
        page.participant_atom_offsets[start + i + 1],
      ),
    ]),
  ];
}

type InteractionRecords = InteractionPage | InteractionTemporalSummary;

function recordIndex(input: InteractionRecords) {
  const rows = new Map<
    number,
    {
      structure: number;
      position: number;
      relation?: number;
    }
  >();
  const relations = new Map<number, unknown>();
  if ("report" in input) {
    for (const row of input.report.structures) {
      row.occurrence_indices.forEach((id, position) =>
        rows.set(id, { structure: row.structure_index, position }),
      );
    }
    for (const item of input.report.relations) {
      relations.set(item.relation_index, [
        item.interaction_type,
        item.participants.map((p) => [p.role, p.atom_indices]),
      ]);
    }
    return { rows, relations, query: undefined };
  }
  const raw = input.native.page;
  raw.occurrence_indices.forEach((id, i) => {
    rows.set(id, {
      structure: input.structureIndex,
      position: raw.offset + i,
      relation: raw.relation_indices[i]!,
    });
  });
  raw.relation_catalog_indices.forEach((id, i) =>
    relations.set(id, relationDefinition(raw, i)),
  );
  return { rows, relations, query: input.query };
}

/** Check shared native IDs in admitted pages or temporal summaries of one analysis.
 * An occurrence belongs to one structure. A relation can recur, with the
 * same ordered roles and atoms. An unseen ID carries no evidence of absence.
 * The caller checks coverage, preparation, axes and measurement records. */
export function getInteractionRecordConflict(
  left: InteractionRecords,
  right: InteractionRecords,
) {
  const source = (v: InteractionRecords) =>
    "report" in v ? v.source : v.analysis;
  if (!sameJson(source(left), source(right)))
    fail("Record identities require the same analysis.");
  const a = recordIndex(left),
    b = recordIndex(right);
  const sameQuery = sameJson(a.query, b.query);
  for (const [id, row] of b.rows) {
    const prior = a.rows.get(id);
    if (
      prior &&
      (row.structure !== prior.structure ||
        (sameQuery && row.position !== prior.position) ||
        (row.relation !== undefined &&
          prior.relation !== undefined &&
          row.relation !== prior.relation))
    )
      return Object.freeze({ kind: "occurrence" as const, index: id });
  }
  for (const [id, definition] of b.relations) {
    if (a.relations.has(id) && !sameJson(a.relations.get(id), definition))
      return Object.freeze({ kind: "relation" as const, index: id });
  }
  return null;
}

/** References name the exact host query generation. Parent subsets may vary by page. */
export function requireAdjacentInteractionPage(
  current: InteractionPage,
  incoming: InteractionPage,
  direction: InteractionPageDirection,
): void {
  const window = getInteractionPageWindow(current);
  const offset =
    direction === "next" ? window.nextOffset : window.previousOffset;
  const native = incoming.native.page;
  const scope = (page: InteractionPage) => {
    const native = page.native.page;
    return {
      analysis: page.analysis,
      mode: page.document.mode,
      structureIndex: page.structureIndex,
      query: page.query ?? null,
      evaluationScope: page.native.evaluationScope,
      coverage: native.evaluated_structure_indices,
      atomSourceIndices: native.atom_source_indices,
      structureSourceIndices: native.structure_source_indices,
      source: [
        native.source_id,
        native.source_n_atoms,
        native.source_n_structures,
      ],
      method: native.method,
      parameters: native.parameters,
      producer: native.software,
      units: native.measure_units,
      limit: native.limit,
      total: native.total_count,
    };
  };
  if (
    offset === null ||
    native.offset !== offset ||
    (direction === "previous" && native.next_offset !== window.offset) ||
    !sameJson(scope(current), scope(incoming)) ||
    getInteractionRecordConflict(incoming, current)
  )
    fail(
      "The supplied page is not adjacent within the same interaction query.",
    );

  const previousBindings = new Map(
    current.correspondence.atoms.map((atom) => [atom.index, atom]),
  );
  for (const atom of incoming.correspondence.atoms) {
    const previous = previousBindings.get(atom.index);
    if (
      previous &&
      (previous.atomId !== atom.atomId ||
        !sameMolecularContext(
          current.document.parents[previous.parentIndex]!,
          incoming.document.parents[atom.parentIndex]!,
        ))
    )
      fail(
        "A shared source atom has a different parent or atom identity on this page.",
      );
  }
}

const fail = (message: string, path?: string): never => {
  throw new SketcherError("invalid-input", message, path);
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail("Expected an interaction-page object.");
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
    fail("Unsupported interaction-page fields.");
}
function number(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (
    !Number.isSafeInteger(value) ||
    (value as number) < min ||
    (value as number) > max
  )
    return fail("Invalid interaction index or extent.");
  return value as number;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 4096)
    return fail("Invalid native interaction label.");
  return value;
}
function array(value: unknown, max = 4096): readonly unknown[] {
  if (!Array.isArray(value) || value.length > max)
    return fail("Interaction array exceeds the admitted extent.");
  return value;
}
function indices(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  extent?: number,
): readonly number[] {
  return array(value, extent).map((v) => number(v, min, max));
}
function unique(values: readonly unknown[], path?: string): void {
  if (new Set(values).size !== values.length)
    fail("Duplicate native interaction identities.", path);
}

/** Check MolSysMT's declared search sets independently of the display query.
 * A mediator may lie outside both sides, but never outside the universe. */
function evaluationScope(input: unknown, nAtoms: number) {
  const path = "$.native.evaluationScope";
  const scope = object(input);
  keys(scope, ["mode", "atom_indices", "atom_indices_b", "universe_indices"]);
  const { mode } = scope;
  if (mode !== "internal" && mode !== "incident" && mode !== "between")
    fail("Unknown native evaluation scope.", path);
  const axis = (value: unknown) => {
    if (value === null) return null;
    const rows = indices(value, 0, nAtoms - 1, nAtoms);
    unique(rows, path);
    return new Set(rows);
  };
  const universe = axis(scope.universe_indices);
  const selected = axis(scope.atom_indices);
  const other = axis(scope.atom_indices_b);
  const inside = (i: number) => universe === null || universe.has(i);
  if (
    (mode !== "internal" && !selected) ||
    (mode === "between") !== (other !== null) ||
    (selected && ![...selected].every(inside)) ||
    (other && [...other].some((i) => !inside(i) || selected?.has(i)))
  )
    fail("Inconsistent atom sets in the native evaluation scope.", path);

  return (members: readonly number[]) => {
    if (
      !members.every(inside) ||
      (selected &&
        !(mode === "internal"
          ? members.every((i) => selected.has(i))
          : members.some((i) => selected.has(i)))) ||
      (other && !members.some((i) => other.has(i)))
    )
      fail("Native relation contradicts its evaluation scope.", path);
  };
}

function offsets(value: unknown, size: number, end: number): readonly number[] {
  const values = indices(value);
  if (
    values.length !== size + 1 ||
    values[0] !== 0 ||
    values.at(-1) !== end ||
    values.some((v, i) => i > 0 && v < values[i - 1]!)
  )
    fail("Invalid native participant/image offsets.");
  return values;
}
const referenceKey = (value: ResourceReference) =>
  JSON.stringify([value.owner, value.id, value.generation]);

const preparedPages = new WeakSet<object>();

export function prepareInteractionPage(input: unknown): InteractionPage {
  const root = object(snapshotJson(input));
  if (preparedPages.has(root)) return root as unknown as InteractionPage;
  keys(root, [
    "schemaVersion",
    "kind",
    "document",
    "analysis",
    "structureIndex",
    "correspondence",
    "native",
    "reader",
    ...(Object.hasOwn(root, "query") ? ["query"] : []),
  ]);
  if (root.schemaVersion !== 1 || root.kind !== "interaction-page")
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported interaction inspection envelope.",
    );
  const document = prepareSuppliedInteractionDocument(root.document);
  const analysis = object(root.analysis);
  keys(analysis, ["owner", "id", "generation"]);
  Object.values(analysis).forEach(text);
  const dependency = document.analyses.find(
    (a) =>
      referenceKey(a.result) ===
      referenceKey(analysis as unknown as ResourceReference),
  );
  if (
    !dependency ||
    dependency.parents.length !== document.parents.length ||
    dependency.parents.some(
      (parent, index) =>
        !sameMolecularContext(parent, document.parents[index]!),
    )
  )
    fail("The page analysis does not bind every exact parent context.");
  if (document.parents.length > 8)
    fail("The first interaction page admits at most eight parents.");
  const native = object(root.native);
  const hasOriginalQuantities = Object.hasOwn(native, "quantityRecordsText");
  keys(native, [
    "page",
    "evaluationScope",
    "quantityRecords",
    ...(hasOriginalQuantities ? ["quantityRecordsText"] : []),
  ]);
  const page = object(native.page);
  keys(page, [
    "schema",
    "n_atoms",
    "n_structures",
    "source_n_atoms",
    "source_n_structures",
    "source_id",
    "software",
    "method",
    "parameters",
    "execution_records",
    "evaluated_structure_indices",
    "atom_source_indices",
    "structure_source_indices",
    "occurrence_indices",
    "structure_indices",
    "relation_indices",
    "evidence",
    "measurements",
    "measure_units",
    "image_offsets",
    "image_vectors",
    "relation_catalog_indices",
    "relation_types",
    "relation_participant_offsets",
    "participant_roles",
    "participant_atom_offsets",
    "participant_atoms",
    "total_count",
    "offset",
    "limit",
    "next_offset",
  ]);
  if (page.schema !== "molsysmt.interactions.page@1")
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported native interaction page schema.",
    );
  // The native source axis includes undrawn atoms. Geometry, queries and
  // explicit bindings retain their separate bounded budgets.
  const nAtoms = number(page.n_atoms, 1, 8192),
    nFrames = number(page.n_structures, 1, 4096);
  const sourceAtoms = number(page.source_n_atoms, 1),
    sourceFrames = number(page.source_n_structures, 1);
  const frame = number(root.structureIndex, 0, nFrames - 1);
  const atomMap = indices(
      page.atom_source_indices,
      -1,
      sourceAtoms - 1,
      nAtoms,
    ),
    frameMap = indices(page.structure_source_indices, -1, sourceFrames - 1);
  let queryAtoms: Set<number> | undefined;
  let queryMode: unknown;
  if (Object.hasOwn(root, "query")) {
    const query = object(root.query);
    keys(query, ["mode", "atomIndices"]);
    queryMode = query.mode;
    if (
      queryMode !== "involving_selection" &&
      queryMode !== "within_selection" &&
      queryMode !== "across_selection_boundary"
    )
      fail("Unsupported native atom-query mode.");
    const selected = indices(query.atomIndices, 0, nAtoms - 1);
    unique(selected);
    queryAtoms = new Set(selected);
  }
  if (atomMap.length !== nAtoms || frameMap.length !== nFrames)
    fail("Native source-map dimensions differ.");
  // Only unknown atom positions may repeat. Frame sampling is independent.
  unique(
    atomMap.filter((i) => i >= 0),
    "$.native.page.atom_source_indices",
  );
  if (page.source_id !== null) text(page.source_id);
  text(page.method);
  Object.values(object(page.software)).forEach(text);
  object(page.parameters);
  const checkRelation = evaluationScope(native.evaluationScope, nAtoms);
  array(page.execution_records).forEach((record) => {
    const r = object(record);
    keys(r, ["structure_indices", "details"]);
    indices(r.structure_indices, 0, nFrames - 1);
    object(r.details);
  });
  const coverage = indices(page.evaluated_structure_indices, 0, nFrames - 1);
  unique(coverage);
  if (coverage.some((f) => f !== frame))
    fail("The first profile receives exactly one queried frame.");
  const occurrences = indices(page.occurrence_indices),
    structures = indices(page.structure_indices, 0, nFrames - 1),
    relations = indices(page.relation_indices);
  unique(occurrences);
  const count = occurrences.length,
    total = number(page.total_count),
    offset = number(page.offset),
    limit = number(page.limit, 0, 256);
  if (
    count > limit ||
    count > 256 ||
    count !== Math.min(limit, Math.max(0, total - offset)) ||
    structures.length !== count ||
    relations.length !== count ||
    structures.some((f) => f !== frame)
  )
    fail("Native occurrence columns or pagination disagree.");
  const next = count > 0 && offset + count < total ? offset + count : null;
  if (page.next_offset !== next) fail("Native next-page offset disagrees.");
  if (!coverage.includes(frame) && (count !== 0 || total !== 0))
    fail("Unevaluated scope contains observations.");
  if (array(page.evidence).length !== count)
    fail("Native evidence is unaligned.");
  array(page.evidence).forEach(text);
  const catalog = indices(page.relation_catalog_indices);
  unique(catalog);
  const types = array(page.relation_types);
  types.forEach(text);
  if (
    types.length !== catalog.length ||
    relations.some((r) => !catalog.includes(r))
  )
    fail("Native relation catalog correspondence differs.");
  const roles = array(page.participant_roles);
  roles.forEach(text);
  const atoms = indices(page.participant_atoms, 0, nAtoms - 1);
  const relationOffsets = offsets(
    page.relation_participant_offsets,
    catalog.length,
    roles.length,
  );
  const atomOffsets = offsets(
    page.participant_atom_offsets,
    roles.length,
    atoms.length,
  );
  if (
    relationOffsets.some((v, i) => i > 0 && v === relationOffsets[i - 1]) ||
    atomOffsets.some((v, i) => i > 0 && v === atomOffsets[i - 1])
  )
    fail("Empty native participant definitions are not admitted.");
  for (let i = 0; i < catalog.length; i++) {
    checkRelation(
      atoms.slice(
        atomOffsets[relationOffsets[i]!]!,
        atomOffsets[relationOffsets[i + 1]!]!,
      ),
    );
  }
  let memberships = 0;
  for (const relation of relations) {
    const i = catalog.indexOf(relation);
    const start = atomOffsets[relationOffsets[i]!]!;
    const end = atomOffsets[relationOffsets[i + 1]!]!;
    memberships += end - start;
    if (queryAtoms) {
      const members = atoms.slice(start, end);
      const includes = members.some((index) => queryAtoms.has(index));
      const excludes = members.some((index) => !queryAtoms.has(index));
      if (
        !includes ||
        (queryMode === "within_selection" && excludes) ||
        (queryMode === "across_selection_boundary" && !excludes)
      )
        fail(
          "A retained relation disagrees with the declared native atom query.",
        );
    }
  }
  if (memberships > 2048)
    fail("Native participant membership exceeds the page budget.");
  if (page.image_offsets === null || page.image_vectors === null) {
    if (page.image_offsets !== null || page.image_vectors !== null)
      fail("Partial PBC image columns.");
  } else {
    const vectors = array(page.image_vectors);
    vectors.forEach((v) => {
      const xyz = indices(v, -2147483648, 2147483647);
      if (xyz.length !== 3) fail("Invalid PBC vector.");
    });
    const images = offsets(page.image_offsets, count, vectors.length);
    relations.forEach((r, row) => {
      const i = catalog.indexOf(r);
      if (
        images[row + 1]! - images[row]! !==
        relationOffsets[i + 1]! - relationOffsets[i]!
      )
        fail("PBC participant images are unaligned.");
    });
  }
  const measurements = object(page.measurements),
    units = object(page.measure_units),
    records = object(native.quantityRecords);
  if (
    JSON.stringify(Object.keys(measurements).sort()) !==
      JSON.stringify(Object.keys(units).sort()) ||
    JSON.stringify(Object.keys(units).sort()) !==
      JSON.stringify(Object.keys(records).sort())
  )
    fail("Native quantities lack explicit units or retained records.");
  for (const name of Object.keys(measurements)) {
    const values = array(measurements[name]);
    if (
      values.length !== count ||
      values.some((v) => typeof v !== "number" || !Number.isFinite(v))
    )
      fail("Invalid native quantity values.");
    if (
      values.some(
        (v) => typeof v === "number" && Math.abs(v) > Number.MAX_SAFE_INTEGER,
      )
    )
      fail(
        "A measurement exceeds the safe integer range. Check its original value and unit.",
        "$.native.page.measurements",
      );
    text(units[name]);
    const record = object(records[name]),
      manifest = object(record.manifest);
    if (manifest.format !== "qrec/0.3" || manifest.field !== name)
      fail("Wrong retained quantity-record field or format.");
    // Opaque retention only: the Python adapter owns seal/unit handshakes. No
    // browser decoder, unit conversion or independent seal verification is claimed.
  }
  if (
    hasOriginalQuantities &&
    !matchesOwnerJsonText(native.quantityRecordsText, records)
  )
    fail(
      "The original JSON must match every retained native quantity column.",
      "$.native.quantityRecordsText",
    );
  const binding = object(root.correspondence);
  keys(binding, ["authority", "atoms", "frames"]);
  if (binding.authority !== "caller-declared@1")
    fail("Explicit caller correspondence authority is required.");
  const bindings = array(binding.atoms),
    seen: number[] = [],
    semantic: string[] = [];
  bindings.forEach((value) => {
    const b = object(value);
    keys(b, ["index", "sourceIndex", "parentIndex", "atomId"]);
    const index = number(b.index, 0, nAtoms - 1),
      parent = number(b.parentIndex, 0, document.parents.length - 1);
    if (number(b.sourceIndex) !== atomMap[index])
      fail("Declared native atom source correspondence differs.");
    seen.push(index);
    semantic.push(JSON.stringify([parent, text(b.atomId)]));
  });
  unique(seen);
  unique(semantic);
  if (atoms.some((a) => !seen.includes(a)))
    fail("An observed constituent atom has no exact parent binding.");
  const frames = array(binding.frames, 8),
    parents: number[] = [];
  frames.forEach((value) => {
    const f = object(value);
    keys(f, ["parentIndex", "index", "sourceIndex", "structure"]);
    const parent = number(f.parentIndex, 0, document.parents.length - 1);
    parents.push(parent);
    if (
      f.index !== frame ||
      number(f.sourceIndex) !== frameMap[frame] ||
      f.structure !== document.parents[parent]!.structure
    )
      fail("Declared native frame/parent context differs.");
  });
  unique(parents);
  if (parents.length !== document.parents.length)
    fail("Every parent needs an explicit frame binding.");
  const reader = object(root.reader);
  keys(reader, ["name", "version", "quantityVerification"]);
  if (
    reader.name !== "MolSysMT" ||
    reader.quantityVerification !== "python-only"
  )
    fail("Unsupported native reader verification profile.");
  text(reader.version);
  preparedPages.add(root);
  return root as unknown as InteractionPage;
}

export function inspectInteractionPage(input: unknown) {
  const projection = prepareInteractionPage(input),
    page = projection.native.page;
  const observations = page.occurrence_indices.map((occurrence, row) => {
    const relation = page.relation_indices[row]!,
      catalog = page.relation_catalog_indices.indexOf(relation);
    const participants = [];
    for (
      let p = page.relation_participant_offsets[catalog]!;
      p < page.relation_participant_offsets[catalog + 1]!;
      p++
    ) {
      const atoms = page.participant_atoms.slice(
        page.participant_atom_offsets[p],
        page.participant_atom_offsets[p + 1],
      );
      participants.push(
        Object.freeze({
          role: page.participant_roles[p]!,
          atoms: Object.freeze(
            atoms.map(
              (index) =>
                projection.correspondence.atoms.find((a) => a.index === index)!,
            ),
          ),
        }),
      );
    }
    return Object.freeze({
      analysis: projection.analysis,
      occurrenceIndex: occurrence,
      relationIndex: relation,
      structureIndex: projection.structureIndex,
      interactionType: page.relation_types[catalog]!,
      evidence: page.evidence[row]!,
      participants: Object.freeze(participants),
      quantityFields: Object.freeze(
        Object.keys(projection.native.quantityRecords),
      ),
    });
  });
  return Object.freeze({
    projection,
    observations: Object.freeze(observations),
    coverage: page.evaluated_structure_indices.includes(
      projection.structureIndex,
    )
      ? page.total_count === 0
        ? "evaluated-empty"
        : "evaluated"
      : "unevaluated",
    partial:
      page.offset > 0 || page.occurrence_indices.length < page.total_count,
    quantities: "opaque" as const,
  });
}

export function createInteractionPageController(
  options: ControllerOptions,
): DocumentController<InteractionPage> {
  return new DocumentController(options, prepareInteractionPage);
}
