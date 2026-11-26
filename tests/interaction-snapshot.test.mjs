import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  prepareInteractionDiagramSnapshot,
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
