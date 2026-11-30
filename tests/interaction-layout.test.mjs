import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSyntheticInteractionExtent } from "./helpers/interaction-extent.mjs";
import {
  buildInteractionDiagramScene,
  hitTestInteractionDiagramScene,
  prepareInteractionDiagramSnapshot,
  supportsSummaryLaneLayout,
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

test("connector picks preserve the six-pixel boundary and route paint order", () => {
  const scene = build(cases[0].input);
  const start = { x: scene.bounds.x + 2, y: scene.bounds.y + 4 };
  const end = { x: start.x + 12, y: start.y };
  const [behind, front] = scene.incidences;
  const shared = {
    ...scene,
    incidences: [
      { ...behind, route: [start, end] },
      { ...front, route: [end, start] },
    ],
  };
  const matrix = { a: 2, b: 0, c: 0.5, d: 1.5, e: 12, f: -4 };
  const x = matrix.a * (start.x + 6) + matrix.c * start.y + matrix.e;
  const y = matrix.d * start.y + matrix.f;
  for (const offset of [-6, 0, 6]) {
    const pick = hitTestInteractionDiagramScene(
      shared,
      { x, y: y + offset },
      matrix,
    );
    assert.equal(pick?.visualId, front.id);
  }
  for (const offset of [-6.0001, 6.0001])
    assert.equal(
      hitTestInteractionDiagramScene(shared, { x, y: y + offset }, matrix),
      null,
    );
});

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

function parentPortIndex(route, box) {
  const bottom = box.y + box.height;
  return route.findIndex(
    ({ x, y }) => y === bottom && x > box.x && x < box.x + box.width,
  );
}

function incidencePortIndex(scene, incidence) {
  return scene.fragments
    .map((f) => parentPortIndex(incidence.route, f.box))
    .find((index) => index !== -1);
}

function receiveRoutes(scene) {
  for (const incidence of scene.incidences) {
    const parent = scene.fragments.find(
      (f) => parentPortIndex(incidence.route, f.box) !== -1,
    );
    const portIndex = parent
      ? parentPortIndex(incidence.route, parent.box)
      : incidence.route.length - 1;
    const panels = [
      ...scene.fragments.map((f) => ({ box: f.box, parent: f.parentIndex })),
      ...scene.observations.map((o) => ({ box: o.box, observation: o.id })),
      ...scene.groups.map((g) => ({ box: g.box })),
    ];
    assert.deepEqual(incidence.route.at(-1), incidence.anchor);
    for (let i = 1; i < incidence.route.length; i++) {
      const a = incidence.route[i - 1],
        b = incidence.route[i];
      if (i <= portIndex)
        assert.ok(a.x === b.x || a.y === b.y, "rectilinear external segment");
      for (const panel of panels) {
        if (i === 1 && panel.observation === incidence.observationId) continue;
        if (
          i > portIndex &&
          parent?.parentIndex === panel.parent &&
          parent !== undefined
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

test("separates both source-summary lanes and saves the chosen observation layout", () => {
  const native = JSON.parse(
    readFileSync(new URL("./data/real-interface.json", import.meta.url)),
  ).cases;
  const presentation = {
    collapsedParents: [],
    observationLayout: "between-source-summaries",
  };
  const eligible = native.filter(({ input }) =>
    supportsSummaryLaneLayout(input),
  );
  assert.equal(eligible.length, 2);
  for (const { input } of eligible) {
    const scene = buildInteractionDiagramScene(
      input,
      measure,
      options,
      [],
      presentation,
    );
    assert.deepEqual(scene.document, input);
    assert.equal(scene.layout, "between-source-summaries@1");
    assert.equal(scene.incidences.length, 6);
    assert.equal(scene.routeQuality.received.crossings, 0);
    assert.equal(scene.routeQuality.received.sharedLength, 0);
    for (const incidence of scene.incidences) {
      const parent = scene.fragments.find(
        (fragment) =>
          fragment.parentIndex === incidence.member.atoms[0].parentIndex,
      );
      const side = scene.document.composition.left.includes(parent.parentIndex);
      assert.equal(
        incidence.anchor.x,
        parent.box.x + (side ? parent.box.width : 0),
      );
      assert.deepEqual(incidence.route.at(-1), incidence.anchor);
      for (let i = 2; i < incidence.route.length; i++) {
        const panels = [...scene.fragments, ...scene.observations];
        assert.ok(
          panels.every(
            ({ box }) =>
              !enters(incidence.route[i - 1], incidence.route[i], box),
          ),
        );
      }
    }
    const file = prepareInteractionDiagramSnapshot({
      schemaVersion: 3,
      kind: "interaction-diagram-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      routingAlgorithm: scene.routing.algorithm,
      document: scene.document,
      pins: scene.pins,
      filter: scene.filter,
      presentation,
    });
    assert.deepEqual(file.presentation, presentation);
    assert.deepEqual(
      buildInteractionDiagramScene(
        file.document,
        measure,
        options,
        file.pins,
        file.presentation,
        file.filter,
      ),
      scene,
    );
  }
  assert.throws(
    () =>
      buildInteractionDiagramScene(
        native[0].input,
        measure,
        options,
        [],
        presentation,
      ),
    {
      code: "unsupported-feature",
    },
  );
});

test("all nine native diagrams route around foreign chemical/card panels deterministically", () => {
  for (const c of cases) {
    const first = build(c.input);
    receiveRoutes(first);
    assert.deepEqual(build(c.input), first);
    assert.equal(first.routing.algorithm, "rectilinear-congestion@2");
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
      const ports = owned.map(
        (i) => i.route[parentPortIndex(i.route, parent.box)],
      );
      assert.equal(new Set(ports.map((p) => p.x)).size, ports.length);
      for (const p of ports)
        assert.equal(p.y, parent.box.y + parent.box.height);
      for (const incidence of owned) {
        const core = incidence.route.slice(
          1,
          parentPortIndex(incidence.route, parent.box),
        );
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
const scatteredExtentPins = Array.from({ length: 8 }, (_, i) => ({
  kind: "observation",
  occurrenceIndex: i,
  position: { x: (i % 4) * 1800 - 4000, y: i < 4 ? -1800 : 3000 },
}));

test("external refinement preserves the selected paths and diagnostics of the previous scoring order", () => {
  const extent = extentInput();
  const inputs = [
    ...cases.map(({ id, input }) => [id, input, []]),
    ["dense", extent, []],
    ["limited", extent, scatteredExtentPins],
  ];
  const received = inputs.map(([id, input, pins]) => {
    const scene = build(input, pins);
    return [
      id,
      {
        quality: scene.routeQuality,
        routes: scene.incidences.map((incidence) => {
          const { route, anchor } = incidence;
          const port = incidencePortIndex(scene, incidence);
          return port === undefined
            ? route
            : [...route.slice(0, port + 1), anchor];
        }),
      },
    ];
  });
  // Frozen from commit 244a8ae using the deterministic metrics above.
  assert.equal(
    createHash("sha256").update(JSON.stringify(received)).digest("hex"),
    "cbceacc57c90352d061e9dcf0d796a74bcfb4c683de1cf97db932917d3a0a1f8",
  );
});

test("donor terminals clear a painted bond without moving anchors or chemical strokes", () => {
  const { input } = cases.find(
    ({ id }) => id === "hydrogen-bonds-interface-centered",
  );
  const scene = build(input);
  const roles = scene.incidences.filter(
    ({ member }) => member.role === "donor",
  );
  assert.equal(roles.length, 2);
  for (const incidence of roles) {
    const parent = scene.fragments.find(
      (f) => f.parentIndex === incidence.member.atoms[0].parentIndex,
    );
    const port = parentPortIndex(incidence.route, parent.box);
    const terminal = incidence.route.slice(port);
    assert.equal(terminal.length, 3);
    const [a, b] = parent.scene.bonds.find(
      (bond) => bond.semanticId === "bond:2",
    ).primitives[0].points;
    // Sample the route outside the endpoint circle against the actual bond stroke.
    const clearance = (path) => {
      let closest = Infinity;
      for (let i = 1; i < path.length; i++) {
        const first = path[i - 1],
          last = path[i];
        const n = Math.ceil(4 * Math.hypot(last.x - first.x, last.y - first.y));
        for (let j = 0; j <= n; j++) {
          const x = first.x + ((last.x - first.x) * j) / n;
          const y = first.y + ((last.y - first.y) * j) / n;
          if (Math.hypot(x - incidence.anchor.x, y - incidence.anchor.y) < 7)
            continue;
          const dx = b.x - a.x,
            dy = b.y - a.y;
          const px = x - parent.offset.x - a.x,
            py = y - parent.offset.y - a.y;
          const t = Math.max(
            0,
            Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)),
          );
          closest = Math.min(closest, Math.hypot(px - dx * t, py - dy * t));
        }
      }
      return closest;
    };
    assert.ok(clearance([terminal[0], incidence.anchor]) < 3);
    assert.ok(clearance(terminal) >= 3);
    assert.deepEqual(terminal.at(-1), incidence.visibleAtoms[0]);
  }
});

test("the finite eight-occurrence/48-role synthetic extent routes without dropping a native role", () => {
  const scene = build(extentInput());
  assert.equal(scene.observations.length, 8);
  assert.equal(scene.incidences.length, 48);
  receiveRoutes(scene);
});

test("a bounded search keeps complete valid routes and exposes limited receiving for scattered synthetic cards", () => {
  const input = extentInput(),
    scene = build(input, scatteredExtentPins);
  assert.equal(scene.routeQuality.status, "limited");
  assert.ok(scene.routeQuality.searchesLimited > 0);
  assert.ok(
    scene.routeQuality.searchesLimited <=
      2 * 48 + scene.routing.refinementLimit,
  );
  assert.ok(
    scene.routeQuality.received.score <= scene.routeQuality.baseline.score,
  );
  assert.equal(scene.incidences.length, 48);
  assert.equal(scene.observations.length, 8);
  assert.deepEqual(scene.document, input);
  assert.deepEqual(
    build(input, scatteredExtentPins).incidences,
    scene.incidences,
  );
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

test("bounded refinement reduces native water/hydrogen crossings without hiding roles or worsening congestion", () => {
  let improved = 0;
  for (const c of cases) {
    const scene = build(c.input),
      q = scene.routeQuality;
    receiveRoutes(scene);
    assert.ok(q.refinementAttempts <= scene.routing.refinementLimit);
    assert.ok(q.refinementsAccepted <= q.refinementAttempts);
    assert.ok(q.received.score <= q.coordinated.score);
    assert.ok(q.received.crossings <= q.coordinated.crossings);
    assert.ok(q.received.sharedLength <= q.coordinated.sharedLength + 1e-8);
    if (q.received.crossings < q.coordinated.crossings) improved++;
    const contacts = new Set();
    for (let i = 0; i < scene.incidences.length; i++)
      for (let j = i + 1; j < scene.incidences.length; j++) {
        const core = (incidence) =>
          incidence.route.slice(1, incidencePortIndex(scene, incidence));
        const first = core(scene.incidences[i]),
          second = core(scene.incidences[j]);
        for (let a = 1; a < first.length; a++)
          for (let b = 1; b < second.length; b++) {
            let h = [first[a - 1], first[a]],
              v = [second[b - 1], second[b]];
            if ((h[0].y === h[1].y) === (v[0].y === v[1].y)) continue;
            if (h[0].y !== h[1].y) [h, v] = [v, h];
            const x = v[0].x,
              y = h[0].y;
            if (
              x >= Math.min(h[0].x, h[1].x) &&
              x <= Math.max(h[0].x, h[1].x) &&
              y >= Math.min(v[0].y, v[1].y) &&
              y <= Math.max(v[0].y, v[1].y)
            )
              contacts.add(`${i}:${j}:${x}:${y}`);
          }
      }
    assert.equal(contacts.size, q.received.crossings, c.id);
  }
  assert.ok(
    improved >= 3,
    "multiple real native role arrangements receive fewer crossings",
  );
});

test("explicit parent summaries preserve complete native roles and exactly restore chemical detail in both modes", () => {
  for (const c of cases) {
    const initial = build(c.input);
    const collapsedParents = c.input.parents
      .map((p) => p.parentIndex)
      .filter(
        (i) =>
          c.input.composition.mode !== "ligand-centered" ||
          i !== c.input.composition.focusParentIndex,
      );
    const small = buildInteractionDiagramScene(c.input, measure, options, [], {
      collapsedParents,
    });
    receiveRoutes(small);
    assert.deepEqual(small.document, initial.document);
    assert.deepEqual(small.topology, initial.topology);
    assert.deepEqual(
      small.incidences.map((i) => i.member),
      initial.incidences.map((i) => i.member),
    );
    for (const i of small.incidences) {
      const parent = small.fragments.find(
        (f) =>
          f.summary &&
          i.member.atoms.every((a) => a.parentIndex === f.parentIndex),
      );
      if (parent) {
        assert.equal(
          i.anchor.y,
          parent.box.y + parent.box.height,
          "summary leader avoids its label",
        );
        assert.equal(i.visibleAtoms.length, 0);
      }
    }
    assert.equal(
      small.fragments.filter((f) => f.summary).length,
      collapsedParents.length,
    );
    assert.deepEqual(
      small.fragments.map((f) => f.scene),
      initial.fragments.map((f) => f.scene),
    );
    for (const f of small.fragments.filter((f) => f.summary)) {
      const transform = { a: 0.8, b: 0, c: 0, d: 0.8, e: 20, f: 30 };
      const hit = hitTestInteractionDiagramScene(
        small,
        {
          x: (f.box.x + f.box.width / 2) * 0.8 + 20,
          y: (f.box.y + f.box.height / 2) * 0.8 + 30,
        },
        transform,
      );
      assert.equal(hit.kind, "parent-summary");
      assert.equal(hit.instanceId, options.instanceId);
      assert.equal(hit.documentId, c.input.id);
      assert.equal(hit.parentIndex, f.parentIndex);
      assert.deepEqual(hit.analysis, c.input.page.analysis);
      assert.deepEqual(hit.context, c.input.page.document.parents);
      assert.deepEqual(
        hit.memberships,
        small.incidences
          .filter((i) =>
            i.member.atoms.some((a) => a.parentIndex === f.parentIndex),
          )
          .map((i) => i.member),
      );
    }
    if (c.input.composition.mode === "ligand-centered")
      assert.deepEqual(
        small.fragments.find(
          (f) => f.parentIndex === c.input.composition.focusParentIndex,
        ).offset,
        { x: 0, y: 0 },
      );
    const restored = buildInteractionDiagramScene(
      c.input,
      measure,
      options,
      [],
      { collapsedParents: [] },
    );
    assert.deepEqual(restored, initial);
    collapsedParents.push(999);
    assert.ok(!small.presentation.collapsedParents.includes(999));
    assert.ok(Object.isFrozen(small.presentation.collapsedParents));
  }
});

test("summary validation refuses ambiguous indices, hidden fixed ligands, extra fields and getters", () => {
  const c = cases[0],
    initial = build(c.input);
  const index = c.input.parents.find(
    (p) => p.parentIndex !== c.input.composition.focusParentIndex,
  ).parentIndex;
  let called = 0;
  const unsafe = {};
  Object.defineProperty(unsafe, "collapsedParents", {
    get() {
      called++;
      return [index];
    },
    enumerable: true,
  });
  for (const input of [
    null,
    [],
    {},
    { collapsedParents: [index, index] },
    { collapsedParents: [99] },
    { collapsedParents: [c.input.composition.focusParentIndex] },
    { collapsedParents: [index], extra: true },
    { collapsedParents: ["0"] },
    unsafe,
  ])
    assert.throws(() =>
      buildInteractionDiagramScene(c.input, measure, options, [], input),
    );
  assert.equal(called, 0);
  assert.deepEqual(build(c.input), initial);
  const pin = {
    kind: "parent",
    parentIndex: index,
    position: { x: 1200, y: -100 },
  };
  const small = buildInteractionDiagramScene(c.input, measure, options, [pin], {
    collapsedParents: [index],
  });
  const restored = buildInteractionDiagramScene(
    c.input,
    measure,
    options,
    small.pins,
    { collapsedParents: [] },
  );
  assert.deepEqual(restored.pins, [pin]);
  assert.equal(
    restored.fragments.find((f) => f.parentIndex === index).box.x,
    1200,
  );
  assert.deepEqual(
    restored.fragments.find((f) => f.parentIndex === index).scene,
    initial.fragments.find((f) => f.parentIndex === index).scene,
  );
});
