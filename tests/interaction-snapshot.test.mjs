import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareSessionReplay } from "../examples/system-session.mjs";
import {
  prepareInteractionDiagramSnapshot,
  prepareSystemSessionSnapshot,
  buildInteractionDiagramScene,
  inspectDiagramTarget,
} from "../dist/index.js";

const cases = JSON.parse(
  readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
).cases;
const measure = (text, size) => ({
  x: 0,
  y: -size,
  width: text.length * size * 0.55,
  height: size,
});
const snapshot = (scene) =>
  prepareInteractionDiagramSnapshot({
    schemaVersion: 1,
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: scene.routing.algorithm,
    document: scene.document,
    pins: scene.pins,
    presentation: scene.presentation,
  });
const baseline = () =>
  buildInteractionDiagramScene(cases[0].input, measure, {
    instanceId: "snapshot-writer",
    generation: 1,
  });

// Synthetic shape only. The separate cross-host receivers use actual
// H5MSM bytes and require freshly prepared documents and quantity checks.
function session() {
  const interaction = structuredClone(snapshot(baseline()));
  const { page } = interaction.document;
  const sha256 = "a".repeat(64);
  page.analysis = { owner: "MolSysMT", id: "sample", generation: sha256 };
  page.document.analyses[0].result = page.analysis;
  page.native.page.limit = 8;
  page.native.quantityRecordsText = JSON.stringify(page.native.quantityRecords);
  return {
    schemaVersion: 1,
    kind: "sketcher-system-session",
    source: { name: "session.h5msm", sha256 },
    frame: {
      analysisIndex: 0,
      sourceIndex: 0,
      structureIndex: 1,
      chemicalStateIndex: 0,
      preparation: {
        owner: "MolSysMT",
        id: "chemical_states/0",
        generation: sha256,
      },
    },
    molecular: null,
    systemDrawing: false,
    interaction,
    summary: { indices: [2, 0, 0], weights: [2, 1, 50] },
    presentation: {
      layout: "auto",
      split: 45,
      active: "interaction",
      compact: false,
      summaryOpen: true,
    },
  };
}

test("system sessions retain an immutable sampling request and compare the exact fresh documents", () => {
  const file = session();
  const original = structuredClone(file);
  const replay = {
    frame: file.frame,
    diagram: file.interaction.document,
    drawing: null,
  };
  const prepared = prepareSystemSessionSnapshot(file, replay);
  file.summary.indices.pop();
  assert.deepEqual(prepared, original);
  assert(Object.isFrozen(prepared.summary.weights));
  replay.frame.structureIndex++;
  assert.throws(() => prepareSystemSessionSnapshot(original, replay), {
    path: "$.replay",
  });
  replay.frame = original.frame;
  replay.diagram.id = "other";
  assert.throws(() => prepareSystemSessionSnapshot(original, replay), {
    path: "$.replay",
  });
});

test("a version change needs a separate candidate and an otherwise exact replay", () => {
  const original = session();
  const saved = prepareSystemSessionSnapshot(original);
  const replay = {
    frame: saved.frame,
    diagram: structuredClone(saved.interaction.document),
    drawing: null,
  };
  const stage = () =>
    prepareSessionReplay(saved, replay, prepareSystemSessionSnapshot);
  assert.deepEqual(stage(), { snapshot: original, changes: [] });
  const reader = replay.diagram.page.reader;
  const previous = reader.version;
  reader.version = "0.26.0";
  assert.throws(() => prepareSystemSessionSnapshot(saved, replay), {
    path: "$.replay",
  });
  const { snapshot: candidate, changes } = stage();
  assert.deepEqual(changes, [
    { provider: "MolSysMT", saved: previous, current: "0.26.0" },
  ]);
  assert.deepEqual(candidate.interaction.document, replay.diagram);
  assert.deepEqual(candidate.summary, original.summary);
  assert.deepEqual(saved, original);
  assert(Object.isFrozen(candidate.interaction.document.page.reader));
  for (const value of ["bad label", "0".repeat(65), "1\n2", 55]) {
    reader.version = value;
    assert.throws(stage, /unsupported-version/);
  }
  reader.version = "0.26.0";
  replay.frame = { ...saved.frame, structureIndex: 2 };
  assert.throws(stage, { path: "$.replay" });
  replay.frame = saved.frame;
  replay.diagram.page.native.quantityRecordsText += " ";
  assert.throws(stage, { path: "$.replay" });
});

test("the current reader cannot replace the recorded producer or measurement", () => {
  const saved = prepareSystemSessionSnapshot(session());
  for (const change of [
    (native) => (native.page.software.molsysmt = "0.26.0"),
    (native) => {
      native.page.measurements.distance[0] = 0.36;
      native.quantityRecords.distance.values[0] = 0.36;
      native.quantityRecordsText = JSON.stringify(native.quantityRecords);
    },
  ]) {
    const diagram = structuredClone(saved.interaction.document);
    diagram.page.reader.version = "0.26.0";
    change(diagram.page.native);
    const replay = { frame: saved.frame, diagram, drawing: null };
    // The mismatch must reach document comparison before any live seal check.
    assert.throws(
      () => prepareSessionReplay(saved, replay, prepareSystemSessionSnapshot),
      { path: "$.replay" },
    );
  }
});

test("system sessions reject stale axes, unsafe names, unverifiable pages and unsupported presentation", () => {
  const original = session();
  for (const mutate of [
    (f) => f.schemaVersion++,
    (f) => (f.source.name = "../other.h5msm"),
    (f) => (f.source.sha256 = "b".repeat(64)),
    (f) => f.frame.sourceIndex++,
    (f) => f.frame.chemicalStateIndex++,
    (f) => (f.systemDrawing = true),
    (f) => f.summary.indices.push(3),
    (f) => (f.summary.weights[0] = -1),
    (f) => (f.presentation.split = 12),
    (f) => (f.pageVerifiedByHost = true),
    (f) => delete f.interaction.document.page.native.quantityRecordsText,
    (f) => (f.interaction.document.page.native.page.limit = 50),
  ]) {
    const file = structuredClone(original);
    mutate(file);
    assert.throws(
      () => prepareSystemSessionSnapshot(file),
      (error) => ["invalid-input", "unsupported-schema"].includes(error.code),
    );
  }
});

test("all native diagram snapshots reopen both modes with exact scientific inputs, pins and reversible chemical detail", () => {
  for (const c of cases) {
    const original = buildInteractionDiagramScene(c.input, measure, {
      instanceId: "snapshot-writer",
      generation: 1,
    });
    const parent = original.fragments.find(
      (p) =>
        c.input.composition.mode !== "ligand-centered" ||
        p.parentIndex !== c.input.composition.focusParentIndex,
    );
    const moved = buildInteractionDiagramScene(
      c.input,
      measure,
      { instanceId: "snapshot-writer", generation: 2 },
      [
        {
          kind: "parent",
          parentIndex: parent.parentIndex,
          position: { x: parent.box.x + 1200, y: parent.box.y - 80 },
        },
      ],
      { collapsedParents: [parent.parentIndex] },
    );
    const saved = snapshot(moved),
      text = JSON.stringify(saved);
    assert.ok(Object.isFrozen(saved));
    assert.ok(Object.isFrozen(saved.document.page.native));
    assert.ok(Object.isFrozen(saved.pins[0].position));
    assert.ok(Object.isFrozen(saved.presentation.collapsedParents));
    assert.equal(text.includes("snapshot-writer"), false);
    const received = prepareInteractionDiagramSnapshot(JSON.parse(text));
    const reopened = buildInteractionDiagramScene(
      received.document,
      measure,
      { instanceId: "snapshot-reader", generation: 7 },
      received.pins,
      received.presentation,
    );
    assert.deepEqual(reopened.document, original.document);
    assert.deepEqual(reopened.document.page.native, c.input.page.native);
    assert.deepEqual(reopened.pins, moved.pins);
    assert.deepEqual(reopened.presentation, moved.presentation);
    assert.deepEqual(
      reopened.fragments.map((p) => p.box),
      moved.fragments.map((p) => p.box),
    );
    for (const fragment of reopened.fragments) {
      const old = original.fragments.find(
        (p) => p.parentIndex === fragment.parentIndex,
      );
      assert.deepEqual(fragment.scene.atoms, old.scene.atoms);
      assert.deepEqual(fragment.scene.bonds, old.scene.bonds);
    }
    for (let i = 0; i < reopened.incidences.length; i++) {
      const old = moved.incidences[i],
        fresh = reopened.incidences[i];
      assert.notEqual(fresh.id, old.id);
      assert.deepEqual(
        inspectDiagramTarget(reopened, fresh.id).native.memberships,
        inspectDiagramTarget(moved, old.id).native.memberships,
      );
      assert.equal(inspectDiagramTarget(reopened, old.id), null);
    }
  }
});

test("saved diagrams refuse unknown schema, routing, physical coordinates, transient fields and executable or oversized data", () => {
  const initial = snapshot(baseline());
  for (const mutate of [
    (s) => {
      s.schemaVersion = 99;
    },
    (s) => {
      s.routingAlgorithm = "future-router@1";
    },
    (s) => {
      s.coordinateSystem = "angstrom";
    },
    (s) => {
      s.kind = "foreign-snapshot";
    },
  ]) {
    const input = structuredClone(initial);
    mutate(input);
    assert.throws(() => prepareInteractionDiagramSnapshot(input), {
      code: "unsupported-schema",
    });
  }
  for (const input of [
    null,
    [],
    {},
    JSON.stringify(initial),
    { ...initial, selection: null },
    { ...initial, instanceId: "retired" },
  ])
    assert.throws(() => prepareInteractionDiagramSnapshot(input), {
      code: "invalid-input",
    });
  let executed = 0;
  const unsafe = { ...initial };
  Object.defineProperty(unsafe, "document", {
    get() {
      executed++;
      return initial.document;
    },
    enumerable: true,
  });
  assert.throws(() => prepareInteractionDiagramSnapshot(unsafe), {
    code: "invalid-input",
  });
  assert.equal(executed, 0);
  assert.throws(
    () =>
      prepareInteractionDiagramSnapshot({
        ...initial,
        extra: "x".repeat(1_000_001),
      }),
    { code: "input-limit" },
  );
  assert.deepEqual(snapshot(baseline()), initial);
});

test("snapshot admission reuses exact native, parent, pin and detail validation while leaving measured conflicts to scene receiving", () => {
  const initial = snapshot(baseline());
  for (const mutate of [
    (s) => {
      s.document.parents[0].molecule.context.structure = "stale";
    },
    (s) => {
      s.document.page.correspondence.atoms[0].atomId = "missing";
    },
    (s) => {
      s.pins = [{ kind: "parent", parentIndex: 99, position: { x: 0, y: 0 } }];
    },
    (s) => {
      s.pins = [
        { kind: "parent", parentIndex: 1, position: { x: 8193, y: 0 } },
      ];
    },
    (s) => {
      s.presentation.collapsedParents = [0];
    },
    (s) => {
      s.presentation.collapsedParents = [1, 1];
    },
  ]) {
    const input = structuredClone(initial);
    mutate(input);
    assert.throws(() => prepareInteractionDiagramSnapshot(input));
    assert.deepEqual(initial.document, cases[0].input);
  }
  const scene = baseline(),
    focus = scene.fragments[0];
  const conflict = prepareInteractionDiagramSnapshot({
    ...initial,
    pins: [
      {
        kind: "parent",
        parentIndex: 1,
        position: { x: focus.box.x, y: focus.box.y },
      },
    ],
  });
  assert.throws(() =>
    buildInteractionDiagramScene(
      conflict.document,
      measure,
      { instanceId: "conflict", generation: 2 },
      conflict.pins,
      conflict.presentation,
    ),
  );
});
