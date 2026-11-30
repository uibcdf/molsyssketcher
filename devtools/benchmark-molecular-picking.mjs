import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { molecule } from "../tests/fixtures.mjs";

/** Disjoint synthetic CO drawings laid out on a grid, with exact bijections. */
export function molecularPickingExtent(components) {
  const input = molecule(`synthetic-grid-${components}`);
  const base = structuredClone(input);
  const columns = Math.ceil(Math.sqrt(components));
  input.original.data = Array(components).fill("CO").join(".");
  input.atoms = [];
  input.bonds = [];
  input.depiction.atoms = [];
  input.depiction.bonds = [];
  for (let i = 0; i < components; i++) {
    const key = (id) => `${id}-${i}`;
    input.atoms.push(
      ...base.atoms.map((atom) => ({
        ...atom,
        id: key(atom.id),
        providerIndex: 2 * i + atom.providerIndex,
      })),
    );
    input.bonds.push(
      ...base.bonds.map((bond) => ({
        ...bond,
        id: key(bond.id),
        providerIndex: i,
        atoms: bond.atoms.map(key),
      })),
    );
    input.depiction.atoms.push(
      ...base.depiction.atoms.map((atom) => ({
        ...atom,
        id: key(atom.id),
        atomId: key(atom.atomId),
        x: atom.x + 4 * (i % columns),
        y: atom.y + 4 * Math.floor(i / columns),
      })),
    );
    input.depiction.bonds.push(
      ...base.depiction.bonds.map((bond) => ({
        ...bond,
        id: key(bond.id),
        bondId: key(bond.bondId),
        atoms: bond.atoms.map(key),
      })),
    );
  }
  return input;
}

function probes(scene) {
  const transforms = [
    { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    { a: 1.1, b: 0.35, c: 0.24, d: 0.8, e: 11, f: -19 },
  ];
  const points = [];
  for (let i = 0; i < 8; i++) {
    const sample = (items) => items[Math.floor((i * (items.length - 1)) / 7)];
    const glyph = sample(scene.glyphs).mask;
    const [first, second] = sample(scene.bonds).primitives[0].points;
    points.push(
      sample(scene.atoms).position,
      { x: glyph.x + glyph.width / 2, y: glyph.y + glyph.height / 2 },
      { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      { x: scene.bounds.x + scene.bounds.width + 100 + i, y: scene.bounds.y },
    );
  }
  return transforms.flatMap((matrix) =>
    points.map(({ x, y }) => ({
      matrix,
      point: {
        x: x * matrix.a + y * matrix.c + matrix.e,
        y: x * matrix.b + y * matrix.d + matrix.f,
      },
    })),
  );
}

async function compare(baseline, candidate) {
  const load = (directory) =>
    import(pathToFileURL(join(resolve(directory), "index.js")).href);
  const builds = {
    baseline: await load(baseline),
    candidate: await load(candidate),
  };
  const bts = JSON.parse(
    readFileSync(
      new URL("../examples/data/bts-prepared.json", import.meta.url),
    ),
  ).document;
  const inputs = [bts, ...[32, 64, 128].map(molecularPickingExtent)];
  const measure = (text, size) => ({
    x: 0,
    y: -0.8 * size,
    width: text.length * 0.6 * size,
    height: size,
  });
  const workloads = [];
  for (const input of inputs) {
    const scenes = Object.fromEntries(
      Object.entries(builds).map(([label, build]) => [
        label,
        build.buildMolecularScene(input, measure, {
          instanceId: "molecular-picking-benchmark",
          generation: 1,
        }),
      ]),
    );
    assert.deepEqual(scenes.candidate, scenes.baseline, input.id);
    const queries = probes(scenes.baseline);
    const picks = (label) =>
      queries.map(({ point, matrix }) =>
        builds[label].hitTestMolecularScene(scenes[label], point, matrix),
      );
    const expected = picks("baseline");
    assert.deepEqual(picks("candidate"), expected, input.id);
    const samples = { baseline: [], candidate: [] };
    for (let trial = 0; trial < 12; trial++) {
      const labels =
        trial % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"];
      for (const label of labels) {
        const start = performance.now();
        const received = picks(label);
        const elapsed = performance.now() - start;
        assert.deepEqual(received, expected, input.id);
        if (trial >= 2) samples[label].push(elapsed / queries.length);
      }
    }
    workloads.push({
      id: input.id,
      atoms: scenes.baseline.atoms.length,
      glyphs: scenes.baseline.glyphs.length,
      bonds: scenes.baseline.bonds.length,
      queriesPerBatch: queries.length,
      pickCounts: {
        atoms: expected.filter((pick) => pick?.kind === "atom").length,
        bonds: expected.filter((pick) => pick?.kind === "bond").length,
        misses: expected.filter((pick) => !pick).length,
      },
      samplesMsPerPick: samples,
    });
  }
  return {
    node: process.version,
    metric: "batch milliseconds per pick",
    workloads,
  };
}

if (import.meta.main) {
  const [baseline, candidate, output] = process.argv.slice(2);
  assert.ok(
    baseline && candidate && output,
    "Supply both built directories and a fresh receipt path",
  );
  writeFileSync(
    output,
    JSON.stringify(await compare(baseline, candidate), null, 2) + "\n",
    { flag: "wx" },
  );
}
