import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";

const matrices = [
  { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
  { a: 1.1, b: 0.35, c: 0.24, d: 0.8, e: 11, f: -19 },
  { a: 0, b: 0.8, c: -1.1, d: 0, e: 400, f: 24 },
];
const apply = ({ x, y }, { a, b, c, d, e, f }) => ({
  x: a * x + c * y + e,
  y: b * x + d * y + f,
});
const measure = (text, size) => ({
  x: 0,
  y: -size,
  width: text.length * size * 0.55,
  height: size,
});

function probes(scene) {
  const routes = scene.incidences.flatMap(({ route }) =>
    route.slice(1).map((second, index) => [route[index], second]),
  );
  const sample = (items, count) =>
    Array.from(
      { length: count },
      (_, i) => items[Math.floor((i * (items.length - 1)) / (count - 1))],
    );
  return matrices.flatMap((matrix) => {
    const routePoints = sample(routes, 32).flatMap(([start, end]) => {
      const first = apply(start, matrix),
        last = apply(end, matrix);
      const dx = last.x - first.x,
        dy = last.y - first.y;
      const length = Math.hypot(dx, dy);
      if (!length) return [];
      return [0, 5.9, 6, 6.1, -6].map((offset) => ({
        x: (first.x + last.x) / 2 - (offset * dy) / length,
        y: (first.y + last.y) / 2 + (offset * dx) / length,
      }));
    });
    const rows = sample(scene.incidences, 16).map(({ row }) =>
      apply({ x: row.x + row.width / 2, y: row.y + row.height / 2 }, matrix),
    );
    const misses = Array.from({ length: 16 }, (_, i) =>
      apply({ x: scene.bounds.x + i, y: scene.bounds.y - 20 }, matrix),
    );
    return [...routePoints, ...rows, ...misses].map((point) => ({
      point,
      matrix,
    }));
  });
}

const [baseline, candidate, four, eight, output] = process.argv.slice(2);
assert.ok(baseline && candidate && four && eight && output);
const load = (directory) =>
  import(pathToFileURL(resolve(directory, "index.js")).href);
const builds = {
  baseline: await load(baseline),
  candidate: await load(candidate),
};
const seed = JSON.parse(
  readFileSync(
    new URL("../tests/data/interaction-diagrams.json", import.meta.url),
  ),
).cases.find(({ id }) => id === "one-water-interface-centered").input;
const workloads = [];
for (const [name, input] of [
  ["native-1brs-four", JSON.parse(readFileSync(four)).cases[1].input],
  ["native-1brs-eight", JSON.parse(readFileSync(eight)).cases[1].input],
  ["synthetic-48-roles", createSyntheticInteractionExtent(seed)],
]) {
  const scenes = Object.fromEntries(
    Object.entries(builds).map(([label, build]) => [
      label,
      build.buildInteractionDiagramScene(input, measure, {
        instanceId: "interaction-picking-benchmark",
        generation: 1,
      }),
    ]),
  );
  assert.deepEqual(scenes.candidate, scenes.baseline, name);
  const queries = probes(scenes.baseline);
  const pick = (label) =>
    queries.map(({ point, matrix }) =>
      builds[label].hitTestInteractionDiagramScene(
        scenes[label],
        point,
        matrix,
      ),
    );
  const reference = pick("baseline");
  const samples = { baseline: [], candidate: [] };
  for (let trial = 0; trial < 12; trial++) {
    const order =
      trial % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"];
    for (const label of order) {
      const start = performance.now();
      const result = pick(label);
      const elapsed = performance.now() - start;
      assert.deepEqual(result, reference, name);
      if (trial >= 2) samples[label].push(elapsed / queries.length);
    }
  }
  workloads.push({
    name,
    observations: scenes.baseline.observations.length,
    roles: scenes.baseline.incidences.length,
    queries: queries.length,
    picks: reference.filter(Boolean).length,
    samplesMsPerPick: samples,
  });
}
writeFileSync(
  output,
  `${JSON.stringify({ node: process.version, workloads }, null, 2)}\n`,
  { flag: "wx" },
);
