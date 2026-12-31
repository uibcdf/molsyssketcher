import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { temporalCsv } from "../examples/workspace-exports.mjs";
import { inspectInteractionTemporalSummary as inspect } from "../dist/index.js";
import {
  checkPresence,
  checkResample,
  checkSourcePage,
  samplePosition,
  sampleRequest,
  samplePreview,
} from "../examples/system-presence.mjs";

const supplied = JSON.parse(
  readFileSync(new URL("./data/temporal-presence.json", import.meta.url)),
);
const sample = { indices: [2, 0, 1, 0], weights: [2, 1, 50] };

test("denominator membership distinguishes empty, zero weight, unevaluated and unsampled structures", () => {
  const report = structuredClone(supplied.report);
  assert.match(samplePosition(report, 0), /both denominators \(weight 2\)/);
  assert.match(samplePosition(report, 1), /both denominators \(weight 1\)/);
  assert.match(samplePosition(report, 2), /excluded.*not evaluated/);
  report.structures[2].weight = 0;
  assert.match(samplePosition(report, 1), /only in the uniform denominator/);
  report.structures.shift();
  assert.match(samplePosition(report, 2), /outside the sample/);
});

test("a temporal request preserves order, duplicates and local weight indexing", () => {
  assert.deepEqual(sampleRequest("2, 0, 1, 0", "2.0, 1, 5e1", 3), sample);
  assert.deepEqual(sampleRequest("", "", 3), {
    indices: [0, 1, 2],
    weights: null,
  });
  assert.deepEqual(sampleRequest("3, 1", "", 65), {
    indices: [3, 1],
    weights: null,
  });
  for (const values of [
    "-1",
    "3",
    "0,,1",
    "0,",
    "2.1",
    "2e0",
    Array(129).fill(0).join(","),
  ])
    assert.throws(() => sampleRequest(values, "", 3), /sample/);
  assert.throws(() => sampleRequest("", "", 65), /sample/);
  for (const weights of [
    "-1,1,1",
    "0,0",
    "1,1,1,1",
    "0x1,2,3",
    "0,1,",
    "0,NaN,1",
    "1e309,0,0",
    "1e-999,2,3",
  ])
    assert.throws(() => sampleRequest("0", weights, 3), /weights/);
});

function windowData() {
  const summary = structuredClone(supplied);
  const { report } = summary;
  return {
    analysis: structuredClone(summary.source),
    sourceId: report.source_id,
    software: report.software,
    method: report.method,
    parameters: report.parameters,
    measureUnits: report.units,
    evaluationScope: {
      mode: "internal",
      atom_indices: [0, 1, 2],
      atom_indices_b: null,
      universe_indices: [0, 1, 2],
    },
    nextOffset: null,
    structures: report.structures.map((s) => ({
      index: s.structure_index,
      sourceIndex: s.source_structure_index,
      coverage: ["evaluated", "evaluated-empty", "unevaluated"][
        s.structure_index
      ],
      occurrenceCount: s.occurrence_indices.length,
      occurrenceIndices: s.occurrence_indices.slice(),
      relationIndices: s.occurrence_indices.map(() => 0),
    })),
    attachment: {
      atoms: { sourceIndices: [7, 8, 12] },
      frames: [2, 0, 1].map((analysisIndex) => ({
        analysisIndex,
        structureIndex: analysisIndex + 10,
        chemicalStateIndex: 0,
      })),
    },
    presence: { summary, uniformDenominator: 2, weightedDenominator: 3 },
  };
}

test("the owner report must match the sample, native occurrence joins, scope, atom maps and state", () => {
  const data = windowData();
  assert.deepEqual(checkPresence(data, sample, inspect), supplied);
  for (const edit of [
    (d) => (d.analysis.generation = "other"),
    (d) => d.presence.uniformDenominator++,
    (d) => d.presence.weightedDenominator++,
    (d) => d.presence.summary.report.requested_structure_indices.pop(),
    (d) => d.structures.reverse(),
    (d) => (d.structures[0].coverage = "evaluated-empty"),
    (d) => d.structures[1].occurrenceIndices.reverse(),
    (d) => (d.structures[1].relationIndices[1] = 1),
    (d) => d.structures[0].sourceIndex++,
    (d) => d.attachment.frames[2].chemicalStateIndex++,
    (d) => d.attachment.atoms.sourceIndices.reverse(),
    (d) => d.evaluationScope.universe_indices.shift(),
    (d) => (d.method = "other"),
    (d) => (d.measureUnits = {}),
    (d) => (d.nextOffset = 1),
  ]) {
    const altered = windowData();
    edit(altered);
    assert.throws(() => checkPresence(altered, sample, inspect));
  }
  assert.throws(() =>
    checkPresence(data, { ...sample, weights: [50, 2, 1] }, inspect),
  );
});

test("resampling compares the same source rows, independent of order and weights", () => {
  const old = windowData();
  const next = windowData();
  next.structures.reverse();
  next.attachment.frames.reverse();
  const report = next.presence.summary.report;
  report.structures.reverse();
  report.requested_structure_indices = [1, 0, 2];
  report.evaluated_structure_indices = [1, 0];
  report.structures[2].weight = 0;
  checkPresence(next, { indices: [1, 0, 2], weights: [2, 1, 0] }, inspect);
  checkResample(old, next);
  for (const change of [
    (w) => w.attachment.frames[0].chemicalStateIndex++,
    (w) => w.attachment.atoms.sourceIndices.reverse(),
    (w) => w.structures[1].relationIndices[0]++,
    (w) => w.structures[1].occurrenceIndices[0]++,
    (w) => w.presence.summary.report.relations[0].participants.reverse(),
    (w) => w.presence.summary.report.structures[1].occurrence_indices.reverse(),
  ]) {
    const changed = structuredClone(next);
    change(changed);
    assert.throws(() => checkResample(old, changed), /invalid-presence/);
  }
});

test("empty and unevaluated samples retain their own denominators without inventing a relation", () => {
  for (const [id, count] of [
    [1, 1],
    [2, 0],
  ]) {
    const summary = structuredClone(supplied);
    const report = summary.report;
    report.structures = report.structures.filter(
      (s) => s.structure_index === id,
    );
    report.evaluated_structure_indices = count ? [id] : [];
    report.requested_structure_indices = [id];
    report.relations = [];
    const result = inspect(summary);
    assert.equal(result.weightedDenominator, count);
    assert.equal(result.uniformDenominator, count);
    assert(Object.isFrozen(result) && Object.isFrozen(result.summary.report));
  }
});

test("revisiting a summary checks original occurrence identity, preparation and ordered roles", () => {
  const w = windowData();
  const data = {
    page: {
      structureIndex: 0,
      analysis: w.analysis,
      native: {
        evaluationScope: w.evaluationScope,
        page: {
          method: w.method,
          source_id: w.sourceId,
          software: w.software,
          parameters: w.parameters,
          measure_units: w.measureUnits,
          structure_source_indices: [4, 9, 18],
          evaluated_structure_indices: [0],
          offset: 0,
          total_count: 2,
          occurrence_indices: [0, 1],
          relation_indices: [0, 0],
          relation_catalog_indices: [0],
          relation_types: ["hbond"],
          relation_participant_offsets: [0, 3],
          participant_roles: ["donor", "hydrogen", "acceptor"],
          participant_atom_offsets: [0, 1, 2, 3],
          participant_atoms: [0, 1, 2],
        },
      },
    },
  };
  const { atoms, frames } = w.attachment;
  checkSourcePage(w, data, atoms, frames[1]);
  const unsampled = structuredClone(data);
  unsampled.page.structureIndex = 1;
  const raw = unsampled.page.native.page;
  raw.evaluated_structure_indices = [1];
  raw.occurrence_indices = [2, 3];
  const one = structuredClone(w);
  one.structures = [one.structures[1]];
  one.attachment.frames = [one.attachment.frames[1]];
  const single = one.presence.summary.report;
  single.structures = [single.structures[1]];
  single.evaluated_structure_indices = single.requested_structure_indices = [0];
  for (const field of ["uniform", "weighted"]) {
    const counts = single.relations[0][field];
    counts.denominator = counts.numerator;
    counts.fraction = 1;
  }
  one.presence.uniformDenominator = 1;
  one.presence.weightedDenominator = 2;
  checkPresence(one, { ...sample, indices: [0] }, inspect);
  const outsidePage = () => checkSourcePage(one, unsampled, atoms, frames[2]);
  outsidePage();
  raw.occurrence_indices[1] = 0;
  assert.throws(outsidePage, /invalid-presence-occurrence/);
  raw.occurrence_indices[1] = 3;
  raw.participant_atoms.reverse();
  assert.throws(outsidePage, /invalid-presence-relation/);
  raw.relation_catalog_indices = [9];
  raw.relation_indices = [9, 9];
  outsidePage();
  data.page.analysis = Object.fromEntries(Object.entries(w.analysis).reverse());
  data.page.native.evaluationScope = Object.fromEntries(
    Object.entries(w.evaluationScope).reverse(),
  );
  checkSourcePage(w, data, atoms, frames[1]);
  assert.throws(() => checkSourcePage(w, data, atoms, frames[2]));
  // Sample only the empty frame. Frame 0 still belongs to the same
  // analysis, but its own occurrences and chemical state are independent.
  const subset = structuredClone(w);
  subset.structures = [subset.structures[2]];
  subset.attachment.frames = [subset.attachment.frames[2]];
  const report = subset.presence.summary.report;
  report.structures = [report.structures[2]];
  report.relations = [];
  report.requested_structure_indices = report.evaluated_structure_indices = [1];
  subset.presence.uniformDenominator = subset.presence.weightedDenominator = 1;
  checkPresence(subset, { ...sample, indices: [1] }, inspect);
  const outside = { ...frames[1], chemicalStateIndex: 1 };
  checkSourcePage(subset, data, atoms, outside);
  for (const edit of [
    (d) => d.native.page.structure_source_indices[1]++,
    (d) => (d.analysis.id = "other"),
    (d) => (d.native.page.method = "different"),
    (d) => d.native.evaluationScope.atom_indices.reverse(),
  ]) {
    const incoming = structuredClone(data);
    edit(incoming.page);
    assert.throws(
      () => checkSourcePage(subset, incoming, atoms, outside),
      /invalid-presence/,
    );
  }
  assert.throws(
    () => checkSourcePage(subset, data, { sourceIndices: [8, 7, 12] }, outside),
    /invalid-presence/,
  );
  for (const edit of [
    (p) => p.occurrence_indices.reverse(),
    (p) => (p.relation_indices[1] = 1),
    (p) => (p.relation_types[0] = "other"),
    (p) => p.participant_roles.reverse(),
    (p) => p.participant_atoms.reverse(),
    (p) => p.structure_source_indices[2]++,
    (p) => p.evaluated_structure_indices.pop(),
  ]) {
    const incoming = structuredClone(data);
    edit(incoming.page.native.page);
    assert.throws(() => checkSourcePage(w, incoming, atoms, frames[1]));
  }
});

test("weight preview and tables keep the requested order, source axes and owner fractions", () => {
  assert.equal(
    samplePreview(sample),
    "Preview · local index → weight · 2 → 50 · 0 → 2 · 1 → 1. Repeated indices count once.",
  );
  assert.equal(
    samplePreview(sampleRequest("2,0", "", 3)),
    "Preview · local index → weight · 2 → 1 · 0 → 1",
  );
  const data = windowData();
  checkPresence(data, sample, inspect);
  const rows = temporalCsv(data, sample, "coverage").trimEnd().split("\r\n");
  assert.equal(rows.length, 4);
  assert.ok(rows[1].endsWith('2,18,12,0,"unevaluated",50,"[]","[]"'));
  assert.ok(rows[2].endsWith('0,4,10,0,"with_occurrences",2,"[0,1]","[0,0]"'));
  data.presence.summary.source.id = "=unsafe";
  const relations = temporalCsv(data, sample, "relations");
  assert.ok(relations.includes(`"'=unsafe"`));
  assert.ok(relations.includes('"[2,0,1,0]","[2,1,50]"'));
  assert.ok(relations.endsWith('"[0]",1,0.5,2,0.6666666666666666\r\n'));
  assert.throws(() => temporalCsv(data, sample, "unknown"));
});
