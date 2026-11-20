import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  hitTestInteractionDiagramScene,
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
const options = { instanceId: "layout", generation: 1 };
const build = (input, pins = []) =>
  buildInteractionDiagramScene(input, measure, options, pins);

// Independent continuous line/rectangle clipping, including non-axis-aligned input.
function enters(a, b, box) {
  let lo = 0,
    hi = 1;
  for (const axis of ["x", "y"]) {
    const size = axis === "x" ? "width" : "height",
      min = box[axis] + 1e-6,
      max = box[axis] + box[size] - 1e-6,
      d = b[axis] - a[axis];
    if (d === 0) {
      if (a[axis] < min || a[axis] > max) return false;
      continue;
    }
    const t = [(min - a[axis]) / d, (max - a[axis]) / d].sort((x, y) => x - y);
    lo = Math.max(lo, t[0]);
    hi = Math.min(hi, t[1]);
    if (lo > hi) return false;
  }
  return true;
}
function receiveRoutes(scene) {
  for (const incidence of scene.incidences) {
    const panels = [
      ...scene.fragments.map((f) => ({ box: f.box, parent: f.parentIndex })),
      ...scene.observations.map((o) => ({ box: o.box, observation: o.id })),
      ...scene.groups.map((g) => ({ box: g.box })),
    ];
    assert.deepEqual(incidence.route.at(-1), incidence.anchor);
    for (let i = 1; i < incidence.route.length; i++) {
      const a = incidence.route[i - 1],
        b = incidence.route[i];
      assert.ok(a.x === b.x || a.y === b.y, "rectilinear segment");
      for (const panel of panels) {
        if (i === 1 && panel.observation === incidence.observationId) continue;
        if (
          i === incidence.route.length - 1 &&
          panel.parent !== undefined &&
          incidence.member.atoms.some((m) => m.parentIndex === panel.parent)
        )
          continue;
        assert.equal(
          enters(a, b, panel.box),
          false,
          `crossed foreign panel: ${incidence.id}`,
        );
      }
    }
  }
}

test("all nine native diagrams route around foreign chemical/card panels deterministically", () => {
  for (const c of cases) {
    const first = build(c.input);
    receiveRoutes(first);
    assert.deepEqual(build(c.input), first);
    assert.equal(first.routing.algorithm, "rectilinear-obstacles@1");
  }
});

test("pins translate complete fragments and native cards without changing accepted chemistry or occurrences", () => {
  for (const c of cases.filter(
    (c) => c.input.page.native.page.total_count > 0,
  )) {
    const initial = build(c.input),
      parent = initial.fragments.find(
        (f) =>
          c.input.composition.mode !== "ligand-centered" ||
          f.parentIndex !== c.input.composition.focusParentIndex,
      );
    const observation = initial.observations[0];
    const pins = [
      {
        kind: "parent",
        parentIndex: parent.parentIndex,
        position: { x: parent.box.x + 1200, y: parent.box.y - 80 },
      },
      {
        kind: "observation",
        occurrenceIndex: observation.occurrenceIndex,
        position: { x: observation.box.x - 600, y: observation.box.y + 400 },
      },
    ];
    const scene = build(c.input, pins),
      moved = scene.fragments.find((f) => f.parentIndex === parent.parentIndex);
    assert.deepEqual(moved.box, { ...parent.box, ...pins[0].position });
    assert.deepEqual(moved.offset, {
      x: parent.offset.x + 1200,
      y: parent.offset.y - 80,
    });
    assert.deepEqual(moved.scene, parent.scene);
    assert.deepEqual(scene.document, c.input);
    assert.deepEqual(scene.topology, initial.topology);
    if (c.input.composition.mode === "ligand-centered")
      assert.deepEqual(
        scene.fragments.find(
          (f) => f.parentIndex === c.input.composition.focusParentIndex,
        ).offset,
        { x: 0, y: 0 },
      );
    receiveRoutes(scene);
    const reversed = build(c.input, [...pins].reverse());
    assert.deepEqual(reversed.fragments, scene.fragments);
    assert.deepEqual(reversed.incidences, scene.incidences);
    pins[0].position.x = 9000;
    assert.notEqual(scene.pins[0].position.x, 9000);
    assert.ok(Object.isFrozen(scene.pins[0].position));
  }
});

test("ambiguous, stale-target, unsafe, fixed-focus and colliding pins refuse explicitly", () => {
  const c = cases[0],
    initial = build(c.input),
    f = initial.fragments.find(
      (f) => f.parentIndex !== c.input.composition.focusParentIndex,
    ),
    base = {
      kind: "parent",
      parentIndex: f.parentIndex,
      position: { x: f.box.x + 1000, y: f.box.y },
    };
  const bad = [
    null,
    {},
    [base, base],
    [{ ...base, extra: 1 }],
    [{ ...base, parentIndex: 99 }],
    [{ ...base, parentIndex: c.input.composition.focusParentIndex }],
    [{ kind: "observation", occurrenceIndex: 99, position: base.position }],
    [{ ...base, position: { x: NaN, y: 0 } }],
    [{ ...base, position: { x: 8193, y: 0 } }],
    [{ ...base, position: { x: 0, y: 0, z: 0 } }],
    [
      {
        ...base,
        position: {
          x: initial.fragments[0].box.x,
          y: initial.fragments[0].box.y,
        },
      },
    ],
  ];
  for (const pins of bad)
    assert.throws(
      () => build(c.input, pins),
      (e) => e.code === "invalid-input",
    );
  let executed = 0;
  const unsafe = {};
  Object.defineProperty(unsafe, "kind", {
    get() {
      executed++;
      return "parent";
    },
    enumerable: true,
  });
  assert.throws(() => build(c.input, [unsafe]));
  assert.equal(executed, 0);
  assert.deepEqual(build(c.input), initial);
});

test("CSS-pixel picks still reach a translated chemical atom and a rerouted native incidence", () => {
  const c = cases.find((c) => c.id === "one-water-interface-centered"),
    original = build(c.input),
    f = original.fragments[0];
  const scene = build(c.input, [
    {
      kind: "parent",
      parentIndex: f.parentIndex,
      position: { x: f.box.x - 800, y: f.box.y - 100 },
    },
  ]);
  const transform = { a: 0.6, b: 0, c: 0, d: 0.6, e: 20, f: 50 },
    moved = scene.fragments[0],
    atom = moved.scene.atoms[0];
  const pick = hitTestInteractionDiagramScene(
    scene,
    {
      x: (atom.position.x + moved.offset.x) * 0.6 + 20,
      y: (atom.position.y + moved.offset.y) * 0.6 + 50,
    },
    transform,
  );
  assert.equal(pick.kind, "molecular");
  assert.equal(pick.parentIndex, f.parentIndex);
  let received = false;
  for (const incidence of scene.incidences)
    for (let i = 2; i < incidence.route.length - 1; i++) {
      const a = incidence.route[i - 1],
        b = incidence.route[i],
        point = { x: (a.x + b.x) * 0.3 + 20, y: (a.y + b.y) * 0.3 + 50 };
      const hit = hitTestInteractionDiagramScene(scene, point, transform);
      if (hit?.kind === "participant") {
        assert.ok(hit.native.memberships.length);
        received = true;
      }
    }
  assert.ok(received);
  receiveRoutes(scene);
});

test("the finite eight-occurrence/48-role synthetic extent routes without dropping a native role", () => {
  const input = structuredClone(
      cases.find((c) => c.id === "one-water-interface-centered").input,
    ),
    page = input.page.native.page;
  page.method = "synthetic.diagram.extent";
  page.parameters = { scope: "contract-only extent; not a detector result" };
  page.software = { "synthetic-control": "1" };
  page.total_count = 8;
  page.occurrence_indices = Array.from({ length: 8 }, (_, i) => i);
  page.structure_indices = Array(8).fill(0);
  page.relation_indices = Array(8).fill(0);
  page.evidence = Array(8).fill("synthetic");
  for (const field of Object.keys(page.measurements))
    page.measurements[field] = Array(8).fill(page.measurements[field][0]);
  if (page.image_vectors !== null) {
    const vectors = page.image_vectors;
    page.image_vectors = Array.from({ length: 8 }, () => vectors).flat();
    page.image_offsets = Array.from(
      { length: 9 },
      (_, i) => i * vectors.length,
    );
  }
  const scene = build(input);
  assert.equal(scene.observations.length, 8);
  assert.equal(scene.incidences.length, 48);
  receiveRoutes(scene);
});
