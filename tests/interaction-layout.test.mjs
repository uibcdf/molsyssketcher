import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSyntheticInteractionExtent } from "./helpers/interaction-extent.mjs";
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
      if (i !== incidence.route.length - 1)
        assert.ok(a.x === b.x || a.y === b.y, "rectilinear external segment");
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
    assert.equal(first.routing.algorithm, "rectilinear-congestion@1");
  }
});

test("coordinated native routes separate external trunks and allocate distinct parent ports", () => {
  for (const c of cases) {
    const scene = build(c.input),
      q = scene.routeQuality;
    assert.equal(q.scope, "external-incidence-paths");
    assert.ok(Object.isFrozen(q.received));
    assert.ok(q.received.score <= q.baseline.score);
    assert.equal(q.searchesLimited, 0);
    assert.equal(q.received.sharedLength, 0);
    assert.ok(q.received.crossings <= q.baseline.crossings);
    assert.equal(q.candidates, scene.incidences.length ? 3 : 1);
    const external = [];
    for (const parent of scene.fragments) {
      const owned = scene.incidences.filter(
        (i) =>
          i.anchor.x >= parent.box.x &&
          i.anchor.x <= parent.box.x + parent.box.width &&
          i.anchor.y >= parent.box.y &&
          i.anchor.y <= parent.box.y + parent.box.height,
      );
      const ports = owned.map((i) => i.route.at(-2));
      assert.equal(new Set(ports.map((p) => p.x)).size, ports.length);
      for (const p of ports)
        assert.equal(p.y, parent.box.y + parent.box.height);
      for (const incidence of owned) {
        const core = incidence.route.slice(1, -2);
        for (let j = 1; j < core.length; j++)
          external.push({ id: incidence.id, a: core[j - 1], b: core[j] });
      }
    }
    // Receive actual path intervals independently of the reported quality score.
    for (let i = 0; i < external.length; i++)
      for (let j = i + 1; j < external.length; j++) {
        const a = external[i],
          b = external[j];
        if (a.id === b.id) continue;
        const h = a.a.y === a.b.y;
        if (h !== (b.a.y === b.b.y)) continue;
        const fixed = h ? "y" : "x",
          varying = h ? "x" : "y";
        if (Math.abs(a.a[fixed] - b.a[fixed]) > 1e-6) continue;
        const left = Math.max(
          Math.min(a.a[varying], a.b[varying]),
          Math.min(b.a[varying], b.b[varying]),
        );
        const right = Math.min(
          Math.max(a.a[varying], a.b[varying]),
          Math.max(b.a[varying], b.b[varying]),
        );
        assert.ok(right - left < 1e-6, `shared external trunk in ${c.id}`);
      }
    assert.equal(scene.header.length, q.status === "clear" ? 2 : 3);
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

const extentInput = () =>
  createSyntheticInteractionExtent(
    cases.find((c) => c.id === "one-water-interface-centered").input,
  );

test("the finite eight-occurrence/48-role synthetic extent routes without dropping a native role", () => {
  const scene = build(extentInput());
  assert.equal(scene.observations.length, 8);
  assert.equal(scene.incidences.length, 48);
  receiveRoutes(scene);
});

test("a bounded search keeps complete valid routes and exposes limited receiving for scattered synthetic cards", () => {
  const input = extentInput(),
    pins = Array.from({ length: 8 }, (_, i) => ({
      kind: "observation",
      occurrenceIndex: i,
      position: { x: (i % 4) * 1800 - 4000, y: i < 4 ? -1800 : 3000 },
    })),
    scene = build(input, pins);
  assert.equal(scene.routeQuality.status, "limited");
  assert.ok(scene.routeQuality.searchesLimited > 0);
  assert.ok(scene.routeQuality.searchesLimited <= 2 * 48);
  assert.ok(
    scene.routeQuality.received.score <= scene.routeQuality.baseline.score,
  );
  assert.equal(scene.incidences.length, 48);
  assert.equal(scene.observations.length, 8);
  assert.deepEqual(scene.document, input);
  assert.deepEqual(build(input, pins).incidences, scene.incidences);
  assert.match(scene.header.at(-1).text, /Routing limit reached/);
  receiveRoutes(scene);
});

test("route picking chooses the nearest CSS centerline and resolves exact ties in paint order", () => {
  const original = build(cases[0].input);
  // Isolate public hit-testing from labels/panels with controlled scene geometry.
  const scene = {
      ...original,
      fragments: [],
      groups: [],
      observations: [],
      incidences: original.incidences.map((i, index) => ({
        ...i,
        row: { x: -1000, y: -1000, width: 1, height: 1 },
        route: [
          { x: 0, y: index * 4 },
          { x: 100, y: index * 4 },
        ],
      })),
    },
    transform = { a: 2, b: 0, c: 0, d: 2, e: 20, f: 40 };
  const hit = (y) =>
    hitTestInteractionDiagramScene(scene, { x: 100, y: 40 + y * 2 }, transform);
  assert.equal(hit(3).visualId, scene.incidences[1].id);
  assert.equal(hit(1).visualId, scene.incidences[0].id);
  assert.equal(hit(2).visualId, scene.incidences[1].id);
  assert.equal(hit(7).visualId, scene.incidences[1].id); // Exactly six CSS pixels.
  assert.equal(hit(7.01), null);
});
