import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  inspectWorkspaceRelationship,
  prepareSketcherWorkspaceSnapshot,
  SketcherError,
} from "../dist/index.js";
import { molecule } from "./fixtures.mjs";

const caseData = (name, id) =>
  JSON.parse(
    readFileSync(new URL(`./data/${name}.json`, import.meta.url)),
  ).cases.find((entry) => id === undefined || entry.id === id).input;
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

test("workspace membership follows the native parent axis across presentation order, JSON key order and filters", () => {
  const input = workspace();
  const diagram = input.interaction.document;
  const parent = diagram.parents[0];
  diagram.parents.reverse();
  input.molecular.document = Object.fromEntries(
    Object.entries(parent.molecule).reverse(),
  );
  const { molecular, interaction } = prepareSketcherWorkspaceSnapshot(input);
  assert.deepEqual(interaction.filter.occurrenceIndices, []);
  const match = inspectWorkspaceRelationship(
    molecular.document,
    interaction.document,
  );
  assert.ok(Object.isFrozen(match));
  assert.deepEqual(match, {
    kind: "participant",
    parentIndex: 0,
    label: parent.label,
  });
  diagram.page.correspondence.atoms.pop();
  assert.throws(
    () => inspectWorkspaceRelationship(molecular.document, diagram),
    {
      code: "invalid-input",
    },
  );
});

test("a shared molecule ID cannot link different owners, generations, states, structures or preparations", () => {
  const diagram = caseData("interaction-diagrams");
  assert.deepEqual(inspectWorkspaceRelationship(molecule(), diagram), {
    kind: "independent",
  });
  for (const change of [
    (context) => (context.molecule.owner = "foreign"),
    (context) => (context.molecule.generation = "older"),
    (context) => (context.chemicalState = "different"),
    (context) => (context.structure = "other-frame"),
    (context) => (context.preparation.generation = "older"),
  ]) {
    const source = structuredClone(diagram.parents[0].molecule);
    change(source.context);
    assert.deepEqual(inspectWorkspaceRelationship(source, diagram), {
      kind: "different-context",
    });
  }
});

test("even identical contexts cannot join different declarations or atom maps", () => {
  const diagram = caseData("interaction-diagrams");
  for (const change of [
    (source) => (source.original.data += " other"),
    (source) => (source.atoms[0].providerIndex = 42),
  ]) {
    const source = structuredClone(diagram.parents[0].molecule);
    change(source);
    assert.deepEqual(inspectWorkspaceRelationship(source, diagram), {
      kind: "conflict",
    });
  }
});

test("source summaries and evaluated-empty pages never imply a retained participant", () => {
  const summary = caseData("real-interface");
  const source = molecule();
  source.context = summary.page.document.parents[0];
  assert.deepEqual(inspectWorkspaceRelationship(source, summary), {
    kind: "summary-only",
  });
  const empty = caseData(
    "interaction-diagrams",
    "rings-empty-interface-centered",
  );
  const { molecule: prepared, label, parentIndex } = empty.parents[1];
  // Catalog entries can exist without a retained occurrence on the page.
  const catalog = caseData("interaction-diagrams").page.native.page;
  for (const key of [
    "relation_catalog_indices",
    "relation_types",
    "relation_participant_offsets",
    "participant_roles",
    "participant_atom_offsets",
    "participant_atoms",
  ])
    empty.page.native.page[key] = catalog[key];
  assert.deepEqual(inspectWorkspaceRelationship(prepared, empty), {
    kind: "source",
    parentIndex,
    label,
  });
});
