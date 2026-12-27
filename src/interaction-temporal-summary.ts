import { SketcherError } from "./diagnostics.js";
import { sameJson, snapshotJson } from "./json.js";
import type { JsonValue, ResourceReference } from "./types.js";

interface TemporalStructure {
  readonly structure_index: number;
  readonly source_structure_index: number;
  readonly status: "unevaluated" | "evaluated_empty" | "with_occurrences";
  readonly weight: number;
  readonly occurrence_indices: readonly number[];
}
interface PresenceFraction {
  readonly numerator: number;
  readonly denominator: number;
  readonly fraction: number | null;
}
interface TemporalRelation {
  readonly relation_index: number;
  readonly interaction_type: string;
  readonly participants: readonly {
    readonly role: string;
    readonly atom_indices: readonly number[];
    readonly source_atom_indices: readonly number[];
  }[];
  readonly presence_structure_indices: readonly number[];
  readonly uniform: PresenceFraction;
  readonly weighted: PresenceFraction;
}

/** Separate presentation of the owner-supplied three-structure reference contract. */
export interface InteractionTemporalSummary {
  readonly schemaVersion: 1;
  readonly kind: "interaction-temporal-summary";
  readonly source: ResourceReference;
  readonly report: {
    readonly analysis: string;
    readonly source_id: string;
    readonly method: string;
    readonly parameters: Readonly<Record<string, JsonValue>>;
    readonly software: Readonly<Record<string, string>>;
    readonly units: Readonly<Record<string, string>>;
    readonly requested_structure_indices: readonly number[];
    readonly evaluated_structure_indices: readonly number[];
    readonly evaluation_mode: "internal";
    readonly evaluated_atom_indices: readonly number[];
    readonly structures: readonly TemporalStructure[];
    readonly relations: readonly TemporalRelation[];
  };
}

function fail(message: string): never {
  throw new SketcherError("invalid-input", message);
}
function record(
  value: unknown,
  fields?: readonly string[],
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("Expected a temporal reference object.");
  const item = value as Record<string, unknown>;
  if (
    fields &&
    (Object.keys(item).length !== fields.length ||
      fields.some((key) => !Object.hasOwn(item, key)))
  )
    fail("Unsupported temporal reference fields.");
  return item;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 256)
    fail("Expected a bounded temporal reference label.");
  return value;
}
function index(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    fail("Expected a nonnegative temporal reference index.");
  return value;
}
function list(value: unknown, max: number): readonly unknown[] {
  if (!Array.isArray(value) || value.length > max)
    fail("Expected a bounded temporal reference list.");
  return value;
}
function indices(value: unknown, max: number): number[] {
  const values = list(value, max).map(index);
  if (new Set(values).size !== values.length)
    fail("Temporal indices must be distinct.");
  return values;
}
function nonnegative(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    fail("Expected a finite nonnegative presence value.");
  return value;
}

// MolSysMT uses math.fsum. Check its nonnegative binary64 totals without
// depending on row order, e.g. a large weight followed by two small ones.
// Accumulate the at most 64 supplied weights in units of Number.MIN_VALUE
// and round once to the nearest representable value, ties to even.
function weightTotal(
  rows: readonly number[],
  weights: ReadonlyMap<number, number>,
) {
  const bits = new DataView(new ArrayBuffer(8));
  const hidden = 1n << 52n;
  let total = 0n;
  for (const i of rows) {
    const weight = weights.get(i);
    if (weight === undefined) fail("Missing sampled structure weight.");
    if (weight === 0) continue;
    bits.setFloat64(0, weight);
    const raw = bits.getBigUint64(0);
    const exponent = raw >> 52n;
    total +=
      exponent === 0n ? raw : ((raw % hidden) + hidden) << (exponent - 1n);
  }
  const shift = Math.max(0, total.toString(2).length - 53);
  const step = 1n << BigInt(shift);
  let significand = total / step;
  const twiceRemainder = 2n * (total % step);
  if (
    twiceRemainder > step ||
    (twiceRemainder === step && significand % 2n !== 0n)
  )
    significand++;
  return Number(significand) * 2 ** (shift - 1074);
}

function fraction(input: unknown): PresenceFraction {
  const row = record(input, ["numerator", "denominator", "fraction"]);
  const numerator = nonnegative(row.numerator),
    denominator = nonnegative(row.denominator);
  if (
    numerator > denominator ||
    row.fraction !== (denominator === 0 ? null : numerator / denominator)
  )
    fail("Inconsistent supplied presence counts.");
  return row as unknown as PresenceFraction;
}

export function prepareInteractionTemporalSummary(
  input: unknown,
): InteractionTemporalSummary {
  return inspectInteractionTemporalSummary(input).summary;
}

/** Check the supplied report, including coverage totals for a sample with no rows. */
export function inspectInteractionTemporalSummary(input: unknown) {
  const root = record(snapshotJson(input), [
    "schemaVersion",
    "kind",
    "source",
    "report",
  ]);
  if (root.schemaVersion !== 1 || root.kind !== "interaction-temporal-summary")
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported temporal reference profile.",
    );
  const source = record(root.source, ["owner", "id", "generation"]);
  Object.values(source).forEach(text);
  const report = record(root.report, [
    "analysis",
    "source_id",
    "method",
    "parameters",
    "units",
    "software",
    "requested_structure_indices",
    "evaluated_structure_indices",
    "evaluation_mode",
    "evaluated_atom_indices",
    "structures",
    "relations",
  ]);
  text(report.analysis);
  if (source.id !== report.analysis)
    fail("The temporal report must name its supplied analysis identity.");
  text(report.source_id);
  text(report.method);
  record(report.parameters);
  Object.values(record(report.software)).forEach(text);
  Object.values(record(report.units)).forEach(text);
  if (report.evaluation_mode !== "internal")
    fail("The admitted reference requires one internal evaluation scope.");
  const requested = list(report.requested_structure_indices, 128).map(index);
  const sampled = [...new Set(requested)];
  const evaluated = indices(report.evaluated_structure_indices, 64);
  const atomScope = new Set(indices(report.evaluated_atom_indices, 4096));
  const observed = new Set<number>();
  const weights = new Map<number, number>();
  const occurrenceIds = new Set<number>();
  const rows = list(report.structures, 64).map((value) => {
    const row = record(value, [
      "structure_index",
      "source_structure_index",
      "status",
      "weight",
      "occurrence_indices",
    ]);
    const local = index(row.structure_index);
    index(row.source_structure_index);
    const occurrences = indices(row.occurrence_indices, 256);
    weights.set(local, nonnegative(row.weight));
    if (
      row.status !==
        (evaluated.includes(local)
          ? occurrences.length
            ? "with_occurrences"
            : "evaluated_empty"
          : "unevaluated") ||
      (occurrences.length && !evaluated.includes(local))
    )
      fail("Inconsistent sampled structure coverage.");
    for (const occurrence of occurrences) {
      if (occurrenceIds.has(occurrence))
        fail("An occurrence belongs to one sampled structure.");
      occurrenceIds.add(occurrence);
    }
    if (occurrences.length) observed.add(local);
    return local;
  });
  if (
    !rows.length ||
    !sameJson(rows, sampled) ||
    evaluated.some((i) => !sampled.includes(i))
  )
    fail("Sampled and evaluated structures must match the reference scope.");
  const atomMap = new Map<number, number>();
  const sourceMap = new Map<number, number>();
  const relationIds = new Set<number>();
  const denominator = weightTotal(evaluated, weights);
  if (!Number.isFinite(denominator))
    fail("Evaluated weights exceed the finite range.");
  const represented = new Set<number>();
  for (const value of list(report.relations, 256)) {
    const row = record(value, [
      "relation_index",
      "interaction_type",
      "participants",
      "presence_structure_indices",
      "uniform",
      "weighted",
    ]);
    const id = index(row.relation_index);
    if (relationIds.has(id))
      fail("A temporal relation identity must be unique.");
    relationIds.add(id);
    text(row.interaction_type);
    const presence = indices(row.presence_structure_indices, 64);
    if (presence.some((i) => !observed.has(i)))
      fail("Relation presence requires an observed sampled structure.");
    const uniform = fraction(row.uniform);
    if (
      uniform.numerator !== presence.length ||
      uniform.denominator !== evaluated.length
    )
      fail(
        "Uniform presence must match the observed and evaluated structure counts.",
      );
    const weighted = fraction(row.weighted);
    if (
      weighted.denominator !== denominator ||
      weighted.numerator !== weightTotal(presence, weights)
    )
      fail(
        "Weighted presence must match the observed and evaluated structure weights.",
      );
    for (const i of presence) represented.add(i);
    const participants = list(row.participants, 48);
    if (!participants.length)
      fail("A temporal relation requires participant roles.");
    for (const entry of participants) {
      const part = record(entry, [
        "role",
        "atom_indices",
        "source_atom_indices",
      ]);
      text(part.role);
      const local = indices(part.atom_indices, 256),
        source = indices(part.source_atom_indices, 256);
      if (!local.length || local.length !== source.length)
        fail("A temporal role requires an exact atom map.");
      local.forEach((atom, i) => {
        const original = source[i]!;
        if (
          !atomScope.has(atom) ||
          (atomMap.has(atom) && atomMap.get(atom) !== original) ||
          (sourceMap.has(original) && sourceMap.get(original) !== atom)
        )
          fail(
            "Temporal participants must agree on the native and source atom axes.",
          );
        atomMap.set(atom, original);
        sourceMap.set(original, atom);
      });
    }
  }
  if (represented.size !== observed.size)
    fail("Each observed structure requires a supplied relation.");
  return Object.freeze({
    summary: root as unknown as InteractionTemporalSummary,
    uniformDenominator: evaluated.length,
    weightedDenominator: denominator,
  });
}

/** Render owner-supplied presence values without a current pose or measured geometry. */
export function renderInteractionTemporalSummary(
  input: unknown,
  document: Document,
): HTMLElement {
  const { source, report } = prepareInteractionTemporalSummary(input);
  const section = document.createElement("section");
  const append = (tag: "h2" | "p", value: string) => {
    const element = document.createElement(tag);
    element.textContent = value;
    section.append(element);
  };
  append("h2", "Temporal interaction presence");
  append("p", "Aggregated across structures. No simultaneous pose is shown.");
  append(
    "p",
    `${report.analysis} · ${source.owner} · ${report.method} · ${report.structures.length} sampled, ${report.evaluated_structure_indices.length} evaluated`,
  );
  function table(caption: string, columns: string[], rows: string[][]) {
    const table = document.createElement("table");
    table.createCaption().textContent = caption;
    const header = table.createTHead().insertRow();
    for (const column of columns) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = column;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const row of rows) {
      const line = body.insertRow();
      for (const value of row) line.insertCell().textContent = value;
    }
    section.append(table);
    return body;
  }
  const ratios = ({ numerator, denominator, fraction }: PresenceFraction) =>
    fraction === null
      ? "Undefined (zero denominator)"
      : `${numerator} / ${denominator}`;
  const sample = table(
    "Sampled structures",
    ["Structure", "Source structure", "Coverage", "Weight", "Occurrences"],
    report.structures.map((row) => [
      String(row.structure_index),
      String(row.source_structure_index),
      row.status.replaceAll("_", " "),
      String(row.weight),
      row.occurrence_indices.join(", ") || "None",
    ]),
  );
  report.structures.forEach((row, i) => {
    const cells = sample.rows[i]!.cells;
    cells[0]!.dataset.structureIndex = String(row.structure_index);
    cells[4]!.dataset.occurrencesFor = String(row.structure_index);
  });
  table(
    "Presence by native relation",
    [
      "Relation",
      "Source roles and atoms",
      "Observed structures",
      "Uniform presence",
      "Weighted presence",
    ],
    report.relations.map((row) => [
      `${row.relation_index} · ${row.interaction_type}`,
      row.participants
        .map((part) => `${part.role} [${part.source_atom_indices.join(", ")}]`)
        .join(" · "),
      row.presence_structure_indices.join(", "),
      ratios(row.uniform),
      ratios(row.weighted),
    ]),
  );
  return section;
}
