import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  prepareSketcherWorkspaceSnapshot,
  SketcherError,
} from "../dist/index.js";
import { molecule } from "./fixtures.mjs";

const caseData = (name) =>
  JSON.parse(readFileSync(new URL(`./data/${name}.json`, import.meta.url)))
    .cases[0].input;
const workspace = (diagram = caseData("interaction-diagrams")) => ({
  schemaVersion: 1,
  kind: "sketcher-workspace-snapshot",
  molecular: {
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document: molecule("independent-source"),
    atomLayer: null,
    annotations: null,
  },
  interaction: {
    schemaVersion: diagram.schemaVersion === 2 ? 3 : 2,
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: "rectilinear-congestion@2",
    document: diagram,
    pins: [],
    presentation: { collapsedParents: [] },
    filter: { occurrenceIndices: [] },
  },
});

test("a workspace retains complete original snapshots with independent scientific sources", () => {
  for (const data of ["interaction-diagrams", "real-interface"]) {
    const input = workspace(caseData(data));
    const expected = structuredClone(input);
    const result = prepareSketcherWorkspaceSnapshot(input);
    assert.ok(Object.isFrozen(result));
    assert.deepEqual(result, expected);
    assert.notEqual(
      result.molecular.document.id,
      result.interaction.document.id,
    );
    input.molecular.document.original.data = "mutated";
    input.interaction.document.parents[0].label = "mutated";
    assert.deepEqual(result, expected);
    assert.deepEqual(
      prepareSketcherWorkspaceSnapshot(JSON.parse(JSON.stringify(result))),
      result,
    );
  }
});

test("a workspace refuses foreign versions, missing panes, live state and invalid child references", () => {
  for (const [mutate, code] of [
    [(input) => (input.schemaVersion = 2), "unsupported-schema"],
    [(input) => delete input.molecular, "invalid-input"],
    [(input) => (input.selection = null), "invalid-input"],
    [
      (input) =>
        (input.interaction.document.page.analysis.generation = "foreign"),
      "invalid-input",
    ],
    [
      (input) => (input.molecular.document.atoms[0].id = "foreign"),
      "invalid-input",
    ],
    [
      (input) =>
        (input.molecular.document.original.data = "a".repeat(1_000_000)),
      "input-limit",
    ],
  ]) {
    const input = workspace();
    mutate(input);
    assert.throws(
      () => prepareSketcherWorkspaceSnapshot(input),
      (error) => error instanceof SketcherError && error.code === code,
    );
  }
});

test("a workspace refuses accessors without invoking them", () => {
  const input = workspace();
  let accessed = false;
  Object.defineProperty(input, "molecular", {
    enumerable: true,
    get() {
      accessed = true;
      throw Error("Accessor was invoked.");
    },
  });
  assert.throws(() => prepareSketcherWorkspaceSnapshot(input), {
    code: "invalid-input",
  });
  assert.equal(accessed, false);
});
