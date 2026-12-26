import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareInteractionTemporalSummary } from "../dist/index.js";

const reference = JSON.parse(
  readFileSync(new URL("./data/temporal-presence.json", import.meta.url)),
);

test("weighted totals count each evaluated frame once, excluding weight 50", () => {
  for (const [numerator, denominator] of [
    [2, 53],
    [0, 3],
    [4, 5],
    [0, 0],
    [1, 1.5],
  ]) {
    const input = structuredClone(reference);
    input.report.relations[0].weighted = {
      numerator,
      denominator,
      fraction: denominator ? numerator / denominator : null,
    };
    assert.throws(
      () => prepareInteractionTemporalSummary(input),
      /Weighted presence/,
    );
  }
  const missing = structuredClone(reference);
  missing.report.relations = [];
  assert.throws(
    () => prepareInteractionTemporalSummary(missing),
    /observed structure/,
  );
});

test("validates zero and fractional weights and correctly rounded totals in different orders", () => {
  const input = structuredClone(reference);
  const {
    structures,
    relations,
    evaluated_structure_indices: evaluated,
  } = input.report;
  const relation = relations[0];
  const check = (numerator, denominator) => {
    relation.weighted = {
      numerator,
      denominator,
      fraction: denominator ? numerator / denominator : null,
    };
    assert.deepEqual(prepareInteractionTemporalSummary(input), input);
  };
  structures[1].weight = structures[2].weight = 0;
  check(0, 0);
  structures[1].weight = 0.1;
  structures[2].weight = 0.2;
  check(0.1, 0.1 + 0.2);
  structures[1].weight = Number.MIN_VALUE;
  structures[2].weight = 0;
  check(Number.MIN_VALUE, Number.MIN_VALUE);
  evaluated.push(2);
  relation.uniform = { numerator: 1, denominator: 3, fraction: 1 / 3 };
  structures[0].status = "evaluated_empty";
  structures[0].weight = structures[2].weight = 1;
  structures[1].weight = 1e16;
  check(1e16, 1e16 + 2);
  evaluated.reverse();
  check(1e16, 1e16 + 2);
  structures[0].weight = structures[2].weight = Number.MAX_VALUE;
  assert.throws(() => prepareInteractionTemporalSummary(input), /finite range/);
});

test("an owner aggregate retains duplicate occurrence IDs, weights and separate coverage", () => {
  const input = structuredClone(reference);
  const accepted = prepareInteractionTemporalSummary(input);
  assert.deepEqual(accepted.report, reference.report);
  input.report.structures[1].occurrence_indices.length = 0;
  assert.deepEqual(accepted.report.structures[1].occurrence_indices, [0, 1]);
  assert.deepEqual(accepted.report.relations[0].presence_structure_indices, [
    0,
  ]);
  assert.deepEqual(accepted.report.relations[0].weighted, {
    numerator: 2,
    denominator: 3,
    fraction: 2 / 3,
  });
});

test("an aggregate refuses the wrong analysis, duplicate samples or inconsistent native axes", () => {
  for (const [damage, diagnostic] of [
    [
      (d) => {
        d.source.id = "different-analysis";
      },
      /analysis identity/,
    ],
    [
      (d) => {
        d.report.structures.push(d.report.structures[1]);
      },
      /occurrence belongs/,
    ],
    [
      (d) => {
        d.report.relations[0].presence_structure_indices.push(2);
      },
      /observed sampled structure/,
    ],
    [
      (d) => {
        d.report.relations[0].uniform = {
          numerator: 1,
          denominator: 3,
          fraction: 1 / 3,
        };
      },
      /evaluated structure counts/,
    ],
    [
      (d) => {
        d.report.relations[0].participants[1].source_atom_indices = [7];
      },
      /native and source atom axes/,
    ],
  ]) {
    const input = structuredClone(reference);
    damage(input);
    assert.throws(() => prepareInteractionTemporalSummary(input), diagnostic);
  }
});
