import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  mapInteractionParticipantToViewer,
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
const build = (input, generation = 1) =>
  buildInteractionDiagramScene(input, measure, {
    instanceId: "source-link",
    generation,
  });
const target = {
  model: { owner: "host", id: "model", generation: "1" },
  structureIndex: 0,
  atomCount: 12,
};
const bind = (scene) => ({
  analysis: scene.document.page.analysis,
  sourceStructureIndex: 0,
  target,
  atoms: Array.from({ length: 12 }, (_, sourceIndex) => ({
    sourceIndex,
    viewerIndex: 11 - sourceIndex,
  })),
});

test("a compound native participant keeps its complete source membership in a different viewer order", () => {
  const scene = build(cases[0].input);
  const row = scene.incidences[0];
  const binding = bind(scene);
  const selected = mapInteractionParticipantToViewer(
    scene,
    row.id,
    binding,
    target,
  );
  assert.equal(row.member.atoms.length, 6);
  assert.deepEqual(selected, {
    status: "mapped",
    atomIndices: row.member.atoms.map(({ sourceIndex }) => 11 - sourceIndex),
  });
  assert.ok(Object.isFrozen(selected.atomIndices));
  const missing = row.member.atoms[2].sourceIndex;
  binding.atoms = binding.atoms.filter((atom) => atom.sourceIndex !== missing);
  assert.deepEqual(
    mapInteractionParticipantToViewer(scene, row.id, binding, target),
    {
      status: "partial",
      missingSourceIndices: [missing],
    },
  );
  const [first, second] = binding.atoms;
  second.viewerIndex = first.viewerIndex;
  assert.throws(
    () => mapInteractionParticipantToViewer(scene, row.id, binding, target),
    {
      code: "invalid-input",
    },
  );
});

test("model and frame generations and retired role IDs are checked before mapping", () => {
  const scene = build(cases[0].input);
  const row = scene.incidences[0];
  const binding = bind(scene);
  const map = (current) =>
    mapInteractionParticipantToViewer(scene, row.id, binding, current);
  assert.deepEqual(map(null), { status: "unavailable" });
  assert.deepEqual(map({ ...target, structureIndex: 1 }), { status: "stale" });
  assert.deepEqual(
    map({ ...target, model: { ...target.model, generation: "2" } }),
    {
      status: "stale",
    },
  );
  assert.deepEqual(
    mapInteractionParticipantToViewer(
      build(cases[0].input, 2),
      row.id,
      binding,
      target,
    ),
    { status: "stale" },
  );
});

test("translated periodic participants cannot select an unshifted atom as their image", () => {
  const scene = build(
    cases.find((entry) => entry.id.includes("periodic")).input,
  );
  const row = scene.incidences.find((row) =>
    row.member.image?.some((coordinate) => coordinate !== 0),
  );
  assert.ok(row);
  const binding = {
    ...bind(scene),
    sourceStructureIndex:
      scene.document.page.native.page.structure_source_indices[
        scene.document.page.structureIndex
      ],
    atoms: [],
  };
  assert.deepEqual(
    mapInteractionParticipantToViewer(scene, row.id, binding, target),
    {
      status: "unsupported",
    },
  );
});
