import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  mapInteractionParticipantToViewer,
  mapViewerSelectionToInteractionRoles,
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
  const periodicTarget = { ...target, atomCount: 14 };
  const periodicBinding = {
    ...binding,
    target: periodicTarget,
    atoms: Array.from({ length: 14 }, (_, i) => ({
      sourceIndex: i,
      viewerIndex: 13 - i,
    })),
  };
  assert.deepEqual(
    mapViewerSelectionToInteractionRoles(
      scene,
      viewerPick(scene, [12], periodicTarget),
      periodicBinding,
      periodicTarget,
    ),
    { status: "unsupported" },
  );
  assert.deepEqual(
    mapViewerSelectionToInteractionRoles(
      scene,
      viewerPick(scene, [10], periodicTarget),
      periodicBinding,
      periodicTarget,
    ),
    { status: "outside" },
  );
});

const viewerPick = (scene, atomIndices, model = target) => ({
  target: model,
  instanceId: scene.instanceId,
  sceneGeneration: scene.generation,
  atomIndices,
});

test("reverse mapping keeps complete compounds, ambiguity and whole hidden roles distinct", () => {
  const scene = build(cases[0].input);
  const binding = bind(scene);
  const complete = mapInteractionParticipantToViewer(
    scene,
    scene.incidences[0].id,
    binding,
    target,
  );
  const reverse = (indices) =>
    mapViewerSelectionToInteractionRoles(
      scene,
      viewerPick(scene, indices),
      binding,
      target,
    );
  const match = reverse(complete.atomIndices);
  assert.equal(match.status, "mapped");
  assert.deepEqual(
    match.roles.map((role) => role.visualId),
    [scene.incidences[0].id],
  );
  assert.ok(Object.isFrozen(match.roles) && Object.isFrozen(match.roles[0]));
  assert.deepEqual(reverse(complete.atomIndices.slice(0, 3)), {
    status: "partial",
  });
  assert.deepEqual(reverse([]), { status: "empty" });
  const both = reverse(binding.atoms.map((entry) => entry.viewerIndex));
  assert.equal(both.status, "ambiguous");
  assert.deepEqual(
    both.roles.map((role) => role.visualId),
    scene.incidences.map((row) => row.id),
  );
  const filtered = buildInteractionDiagramScene(
    cases[0].input,
    measure,
    { instanceId: "source-link", generation: 2 },
    [],
    { collapsedParents: [] },
    { occurrenceIndices: [] },
  );
  assert.deepEqual(
    mapViewerSelectionToInteractionRoles(
      filtered,
      viewerPick(filtered, complete.atomIndices),
      binding,
      target,
    ),
    { status: "hidden", hiddenCount: 1 },
  );
});

test("reverse mapping guards the host event, malformed indices and incomplete bindings", () => {
  const scene = build(cases[0].input),
    binding = bind(scene);
  const pick = viewerPick(scene, [0]);
  const map = (event, declared = binding, current = target) =>
    mapViewerSelectionToInteractionRoles(scene, event, declared, current);
  assert.deepEqual(map(pick, null), { status: "unavailable" });
  assert.deepEqual(map({ ...pick, instanceId: "peer" }), { status: "stale" });
  assert.deepEqual(map({ ...pick, sceneGeneration: 2 }), { status: "stale" });
  assert.deepEqual(map(pick, binding, { ...target, structureIndex: 1 }), {
    status: "stale",
  });
  assert.deepEqual(
    map({
      ...pick,
      target: { ...target, model: { ...target.model, generation: "2" } },
    }),
    { status: "stale" },
  );
  assert.deepEqual(
    map(pick, {
      ...binding,
      atoms: binding.atoms.filter((a) => a.viewerIndex !== 0),
    }),
    { status: "unmapped", viewerIndices: [0] },
  );
  for (const atomIndices of [[0, 0], [-1], [12], [0.5]])
    assert.throws(() => map({ ...pick, atomIndices }), {
      code: "invalid-input",
    });
});
