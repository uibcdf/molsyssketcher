import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareInteractionTemporalSummary } from "../dist/index.js";

const reference = JSON.parse(
  readFileSync(new URL("./data/temporal-presence.json", import.meta.url)),
);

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
