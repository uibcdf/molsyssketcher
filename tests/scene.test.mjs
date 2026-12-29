import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildMolecularScene,
  hitTestMolecularScene,
  placeMolecularLabels,
  SketcherError,
} from "../dist/index.js";
import { molecule } from "./fixtures.mjs";

// Synthetic metrics exercise geometry only; real SVG metrics have a browser gate.
const measure = (text, size) => ({
  x: 0,
  y: -size * 0.8,
  width: text.length * size * 0.6,
  height: size,
});
const options = { instanceId: "unit-scene", generation: 1 };

function btsScene() {
  const { document } = JSON.parse(
    readFileSync(
      new URL("../examples/data/bts-prepared.json", import.meta.url),
    ),
  );
  return buildMolecularScene(document, measure, options);
}

test("a standalone scene fits a measured BTS note clear of the ring without changing a pick", () => {
  const scene = btsScene();
  const anchor = scene.atoms.find((a) => a.semanticId === "atom:0");
  const pick = hitTestMolecularScene(scene, anchor.position);
  const requests = [{ atomId: anchor.semanticId, width: 94, height: 20 }];
  const [placed] = placeMolecularLabels(scene, requests);
  assert.equal(placed.atomId, pick.semanticId);
  assert.ok(
    placed.box.y >
      Math.max(...scene.atoms.slice(0, 6).map((a) => a.position.y)) + 11,
  );
  assert.ok(
    placed.box.y + placed.box.height <= scene.bounds.y + scene.bounds.height,
  );
  assert.ok(placed.from.y > anchor.position.y && placed.to.y === placed.box.y);
  assert.deepEqual(placeMolecularLabels(scene, requests), [placed]);
  assert.deepEqual(hitTestMolecularScene(scene, anchor.position), pick);
});

test("labels keep input order, reserve previous placements and report exhausted space", () => {
  const scene = btsScene();
  const size = { atomId: "atom:0", width: 12, height: 10 };
  const labels = Array(32).fill(size);
  labels[1] = { ...size, atomId: "atom:13" };
  const slots = placeMolecularLabels(scene, labels);
  assert.equal(slots.length, 32);
  assert.ok(slots.includes(null));
  const placed = slots.filter(Boolean);
  assert.ok(placed.length >= 2);
  assert.deepEqual(
    placed.slice(0, 2).map((p) => p.atomId),
    ["atom:0", "atom:13"],
  );
  assert.throws(() => placeMolecularLabels(scene, Array(1)), SketcherError);
  for (const [i, { box: a }] of placed.entries())
    for (const { box: b } of placed.slice(i + 1))
      assert.ok(
        Math.abs(a.x - b.x) >= a.width || Math.abs(a.y - b.y) >= a.height,
      );
  assert.deepEqual(
    placeMolecularLabels(scene, [{ ...size, width: scene.bounds.width + 1 }]),
    [null],
  );
  for (const invalid of [
    { atomId: "old" },
    { height: 0 },
    { width: NaN },
    { height: Infinity },
  ])
    assert.throws(
      () => placeMolecularLabels(scene, [{ ...size, ...invalid }]),
      SketcherError,
    );
  assert.throws(
    () => placeMolecularLabels(scene, [...labels, size]),
    SketcherError,
  );
});

test("scene preserves exact IDs, source context and immutable source/display separation", () => {
  const input = molecule();
  const original = structuredClone(input);
  const scene = buildMolecularScene(input, measure, options);
  assert.deepEqual(input, original);
  assert.equal(scene.atoms[0].semanticId, "carbon");
  assert.equal(scene.atoms[0].displayId, "display-c");
  assert.deepEqual(scene.context, input.context);
  assert.throws(() => {
    scene.atoms[0].position.x = 2;
  }, TypeError);
  assert.ok(
    scene.glyphs.every(
      (g) => g.mask.width >= g.box.width && g.mask.height >= g.box.height,
    ),
  );
});

test("directed solid/hashed wedges retain their originating endpoint after tuple reversal", () => {
  for (const style of ["solid-wedge", "hashed-wedge"]) {
    const input = molecule();
    input.depiction.bonds[0].style = style;
    input.depiction.bonds[0].from = "display-o";
    const first = buildMolecularScene(input, measure, options);
    input.depiction.bonds[0].atoms.reverse();
    const second = buildMolecularScene(input, measure, options);
    assert.deepEqual(first.bonds[0].primitives, second.bonds[0].primitives);
    const origin = first.atoms.find(
      (a) => a.displayId === "display-o",
    ).position;
    if (style === "solid-wedge")
      assert.deepEqual(first.bonds[0].primitives[0].points[0], origin);
    else {
      const widths = first.bonds[0].primitives.map((p) =>
        Math.hypot(
          p.points[0].x - p.points[1].x,
          p.points[0].y - p.points[1].y,
        ),
      );
      assert.ok(widths.every((width, i) => !i || width > widths[i - 1]));
    }
  }
});

test("dative arrows point at the declared acceptor and exclude its measured mask", () => {
  const input = molecule();
  input.bonds[0].dativeFrom = "carbon";
  Object.assign(input.depiction.bonds[0], {
    style: "dative",
    from: "display-c",
  });
  const first = buildMolecularScene(input, measure, options);
  const { dative, primitives } = first.bonds[0];
  const [shaft, head] = primitives;
  assert.deepEqual(dative, { donor: "carbon", acceptor: "oxygen" });
  assert.equal(shaft.kind, "line");
  assert.equal(head.kind, "polyline");
  assert.deepEqual(head.points[1], shaft.points[1]);
  assert.ok(head.points[1].x > head.points[0].x);
  assert.ok(
    head.points[1].x < Math.min(...first.glyphs.map(({ mask }) => mask.x)),
  );
  const midpoint = { x: (shaft.points[0].x + shaft.points[1].x) / 2, y: 0 };
  assert.equal(hitTestMolecularScene(first, midpoint).semanticId, "bond-co");
  input.depiction.bonds[0].atoms.reverse();
  assert.deepEqual(
    buildMolecularScene(input, measure, options).bonds[0].primitives,
    primitives,
  );
});

test("crowded dative endpoints refuse to publish an arrow hidden by label masks", () => {
  const input = molecule();
  input.bonds[0].dativeFrom = "carbon";
  Object.assign(input.depiction.bonds[0], {
    style: "dative",
    from: "display-c",
  });
  input.depiction.atoms[0].label = "long donor";
  input.depiction.atoms[1].label = "long acceptor";
  assert.throws(
    () => buildMolecularScene(input, measure, options),
    (error) =>
      error.code === "unsupported-feature" &&
      /visible space/.test(error.message),
  );
});

test("crossed double stereo uses two intersecting strokes and refuses a masked crossing", () => {
  const input = molecule();
  input.bonds[0].unknownDoubleStereo = true;
  input.depiction.bonds[0].style = "crossed-double";
  const first = buildMolecularScene(input, measure, options);
  const [a, b] = first.bonds[0].primitives;
  assert.equal(a.kind, b.kind);
  assert.notEqual(a.points[0].y, b.points[0].y);
  assert.equal(a.points[0].y, b.points[1].y);
  const center = { x: (a.points[0].x + a.points[1].x) / 2, y: 0 };
  assert.equal(hitTestMolecularScene(first, center).semanticId, "bond-co");
  input.depiction.bonds[0].atoms.reverse();
  const reversed = buildMolecularScene(input, measure, options);
  assert.deepEqual(
    reversed.bonds[0].primitives.map(({ points }) => [...points].reverse()),
    [a, b].map(({ points }) => points),
  );
  input.depiction.atoms[1].label = "long label masking the crossing";
  assert.throws(() => buildMolecularScene(input, measure, options), {
    code: "unsupported-feature",
  });
});

test("wavy stereo retains exact centers through a reversed display axis and refuses an obscured wave", () => {
  const input = molecule();
  input.bonds[0].unknownTetrahedralAtoms = ["carbon"];
  input.depiction.bonds[0].style = "wavy";
  input.depiction.bonds[0].atoms.reverse();
  const { bonds } = buildMolecularScene(input, measure, options);
  const [bond] = bonds;
  assert.deepEqual(bond.unknownTetrahedralAtoms, ["carbon"]);
  const [wave] = bond.primitives;
  assert.equal(wave.kind, "polyline");
  assert.ok(
    wave.points.some(({ y }) => y > 0) && wave.points.some(({ y }) => y < 0),
  );
  input.depiction.atoms[1].label =
    "very wide label covering every lobe of the wavy bond";
  assert.throws(
    () => buildMolecularScene(input, measure, options),
    /wavy bond needs visible space/,
  );
});

test("opt-in label fitting makes room for a dative arrow without moving its atoms", () => {
  const input = molecule();
  input.bonds[0].dativeFrom = "carbon";
  Object.assign(input.depiction.bonds[0], {
    style: "dative",
    from: "display-c",
  });
  input.depiction.atoms[0].label = "donor";
  input.depiction.atoms[1].label = "metal";
  const fitted = buildMolecularScene(input, measure, {
    ...options,
    fontSize: 32,
    labelLayout: "fit",
  });
  assert.ok(fitted.font.size < 32);
  assert.equal(fitted.bonds[0].primitives[1].kind, "polyline");
  assert.deepEqual(
    fitted.atoms,
    buildMolecularScene(molecule(), measure, options).atoms,
  );
});

test("declared source axes produce the same screen geometry without a user reflection", () => {
  const up = molecule();
  up.depiction.atoms[1].y = 1;
  const down = structuredClone(up);
  down.depiction.axes = "x-right-y-down";
  down.depiction.atoms[1].y = -1;
  assert.deepEqual(
    buildMolecularScene(up, measure, options).atoms,
    buildMolecularScene(down, measure, options).atoms,
  );
});

test("viewport hit testing follows rendered labels and bond primitives at different scales", () => {
  const scene = buildMolecularScene(molecule(), measure, options);
  for (const scale of [0.25, 1, 3]) {
    const matrix = { a: scale, b: 0, c: 0, d: scale, e: 100, f: 50 };
    const atom = scene.atoms[0];
    const hit = hitTestMolecularScene(
      scene,
      { x: atom.position.x * scale + 100, y: atom.position.y * scale + 50 },
      matrix,
    );
    assert.equal(hit.kind, "atom");
    assert.equal(hit.semanticId, "carbon");
    assert.equal(hit.sceneGeneration, 1);
    assert.deepEqual(hit.context, scene.context);
  }
  const [a, b] = scene.atoms.map((a) => a.position);
  assert.equal(
    hitTestMolecularScene(scene, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      .kind,
    "bond",
  );
  const glyph = scene.glyphs[0];
  assert.equal(
    hitTestMolecularScene(scene, {
      x: glyph.box.x + glyph.box.width / 2,
      y: glyph.box.y + glyph.box.height / 2,
    }).semanticId,
    "oxygen",
  );
  assert.equal(hitTestMolecularScene(scene, { x: 10000, y: 10000 }), null);
  for (const scale of [0.5, 8]) {
    const matrix = { a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 };
    const point = {
      x: ((a.x + b.x) / 2) * scale,
      y: ((a.y + b.y) / 2) * scale + 0.8 * scale,
    };
    assert.equal(hitTestMolecularScene(scene, point, matrix, 0)?.kind, "bond");
    assert.equal(
      hitTestMolecularScene(
        scene,
        { ...point, y: point.y + 0.4 * scale },
        matrix,
        0,
      ),
      null,
    );
  }
  assert.throws(
    () =>
      hitTestMolecularScene(
        scene,
        { x: 0, y: 0 },
        { a: -1, b: 0, c: 0, d: 1, e: 0, f: 0 },
      ),
    SketcherError,
  );
});

test("equal atom distances keep depiction order and the inclusive atom tolerance", () => {
  const input = molecule();
  input.depiction.atoms[1].label = "";
  const point = { x: 24, y: 0 };
  for (const expected of ["carbon", "oxygen"]) {
    const scene = buildMolecularScene(input, measure, options);
    const picked = hitTestMolecularScene(scene, point, undefined, 24);
    assert.equal(picked.kind, "atom");
    assert.equal(picked.semanticId, expected);
    assert.equal(
      hitTestMolecularScene(scene, point, undefined, 23).semanticId,
      "bond-co",
    );
    input.depiction.atoms.reverse();
  }
});

test("all declared strokes have geometric primitives and invalid layouts/metrics refuse explicitly", () => {
  for (const [style, count] of [
    ["single", 1],
    ["double", 2],
    ["triple", 3],
    ["wavy", 1],
  ]) {
    const input = molecule();
    input.depiction.bonds[0].style = style;
    assert.equal(
      buildMolecularScene(input, measure, options).bonds[0].primitives.length,
      count,
    );
  }
  assert.throws(
    () =>
      buildMolecularScene(
        molecule(),
        () => ({ x: 0, y: 0, width: NaN, height: 1 }),
        options,
      ),
    SketcherError,
  );
  const coincident = molecule();
  coincident.depiction.atoms[1].x = 0;
  assert.throws(
    () => buildMolecularScene(coincident, measure, options),
    SketcherError,
  );
});
