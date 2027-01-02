import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  inspectInteractionDiagram,
  inspectDiagramTarget,
  hitTestInteractionDiagramScene,
  prepareInteractionDiagramSnapshot,
  createInteractionNote,
  interactionNotesTarget,
  prepareInteractionNotes,
} from "../dist/index.js";
const cases = JSON.parse(
  readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
).cases;
const measure = (t, s) => ({
  x: 0,
  y: -s,
  width: t.length * s * 0.55,
  height: s,
});
const build = (
  input,
  filter = { occurrenceIndices: null },
  pins = [],
  presentation = { collapsedParents: [] },
) =>
  buildInteractionDiagramScene(
    input,
    measure,
    { instanceId: "filter", generation: 1 },
    pins,
    presentation,
    filter,
  );

test("whole native observations filter reversibly in both modes without changing compound, directed or mediated membership", () => {
  for (const c of cases) {
    const baseline = build(c.input);
    for (const indices of [
      [],
      ...baseline.observations.map((o) => [o.occurrenceIndex]),
    ]) {
      const scene = build(c.input, { occurrenceIndices: indices });
      assert.deepEqual(scene.document, baseline.document);
      assert.deepEqual(scene.topology, baseline.topology);
      assert.deepEqual(
        scene.observations.map((o) => o.occurrenceIndex),
        baseline.observations
          .filter((o) => indices.includes(o.occurrenceIndex))
          .map((o) => o.occurrenceIndex),
      );
      assert.deepEqual(
        scene.incidences.map((i) => i.member),
        baseline.incidences
          .filter((i) => indices.includes(i.member.occurrenceIndex))
          .map((i) => i.member),
      );
      for (const o of baseline.observations.filter(
        (o) => !indices.includes(o.occurrenceIndex),
      ))
        assert.equal(inspectDiagramTarget(scene, o.id), null);
      for (const fragment of scene.fragments) {
        const original = baseline.fragments.find(
          (f) => f.parentIndex === fragment.parentIndex,
        );
        assert.deepEqual(fragment.scene.atoms, original.scene.atoms);
        assert.deepEqual(fragment.scene.bonds, original.scene.bonds);
      }
      assert.ok(scene.header.some((h) => h.text.includes("Visual filter:")));
    }
    assert.deepEqual(build(c.input), baseline);
  }
});

test("filter indices are exact native identities, immutable, bounded and separate from retained pins and membership", () => {
  const c = cases.find((c) => c.id === "rings-edge-interface-centered");
  const baseline = build(c.input);
  for (const filter of [
    null,
    {},
    { occurrenceIndices: [0] },
    { occurrenceIndices: [1, 1] },
    { occurrenceIndices: [1.5] },
    { occurrenceIndices: [NaN] },
    { occurrenceIndices: ["1"] },
    { occurrenceIndices: [1], role: "ring_a" },
  ])
    assert.throws(() => build(c.input, filter));
  let calls = 0;
  const unsafe = Object.defineProperty({}, "occurrenceIndices", {
    enumerable: true,
    get() {
      calls++;
      return [1];
    },
  });
  assert.throws(() => build(c.input, unsafe));
  assert.equal(calls, 0);
  const input = { occurrenceIndices: [1] };
  const filtered = build(c.input, input);
  input.occurrenceIndices.length = 0;
  assert.deepEqual(filtered.filter, { occurrenceIndices: [1] });
  assert.ok(Object.isFrozen(filtered.filter.occurrenceIndices));
  const pin = {
    kind: "observation",
    occurrenceIndex: 1,
    position: { x: 2200, y: 1600 },
  };
  const hidden = build(c.input, { occurrenceIndices: [] }, [pin], {
    collapsedParents: [0, 1],
  });
  assert.deepEqual(hidden.pins, [pin]);
  const pick = inspectDiagramTarget(hidden, hidden.fragments[0].summary.id);
  assert.equal(pick.memberships.length, 1);
  assert.equal(pick.visibleMemberships.length, 0);
  const chemical = build(c.input, { occurrenceIndices: [] });
  const f = chemical.fragments[0],
    atom = f.scene.atoms.find((a) =>
      baseline.incidences[0].member.atoms.some(
        (b) => b.atomId === a.semanticId,
      ),
    );
  const hit = hitTestInteractionDiagramScene(
    chemical,
    { x: atom.position.x + f.offset.x, y: atom.position.y + f.offset.y },
    { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
  );
  assert.equal(hit.kind, "molecular");
  assert.equal(hit.memberships.length, 1);
  assert.equal(hit.visibleMemberships.length, 0);
  assert.deepEqual(
    build(c.input, { occurrenceIndices: null }, hidden.pins).observations[0].box
      .x,
    2200,
  );
});

test("inspection distinguishes a visual empty result from source coverage and retains exact criteria, frame, units and opaque records", () => {
  for (const c of cases) {
    const scene = build(c.input, { occurrenceIndices: [] });
    const info = inspectInteractionDiagram(scene),
      page = c.input.page;
    assert.equal(info.display.status, "filtered-empty");
    assert.equal(info.display.visibleCount, 0);
    assert.equal(
      info.display.retainedCount,
      page.native.page.occurrence_indices.length,
    );
    assert.deepEqual(
      info.display.hiddenOccurrenceIndices,
      page.native.page.occurrence_indices,
    );
    assert.equal(info.coverage, scene.topology.coverage);
    assert.equal(info.partial, scene.topology.partial);
    assert.deepEqual(info.parameters, page.native.page.parameters);
    assert.deepEqual(info.quantities.records, page.native.quantityRecords);
    assert.deepEqual(
      info.quantities.measureUnits,
      page.native.page.measure_units,
    );
    assert.deepEqual(info.analysis, page.analysis);
    assert.equal(info.structureIndex, page.structureIndex);
    assert.ok(info.observations.every((o) => !o.visible));
    assert.deepEqual(
      info.observations.flatMap((o) => o.participants.map((p) => p.role)),
      page.native.page.participant_roles,
    );
    assert.ok(Object.isFrozen(info.quantities.records));
    assert.ok(Object.isFrozen(info.display.hiddenOccurrenceIndices));
    assert.ok(info.legend.some((s) => s.includes("nonphysical")));
    assert.equal(JSON.stringify(info).includes('"original"'), false);
    assert.equal(
      inspectInteractionDiagram(build(c.input)).display.status,
      "all-retained",
    );
  }
});

test("schema 1 stays exact while schema 2 explicitly reopens filters with no hidden pin or scientific loss", () => {
  const c = cases.find((c) => c.id === "hydrogen-bonds-interface-centered");
  const scene = build(c.input, { occurrenceIndices: [1] });
  const base = {
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: scene.routing.algorithm,
    document: scene.document,
    pins: scene.pins,
    presentation: scene.presentation,
  };
  const old = prepareInteractionDiagramSnapshot({ schemaVersion: 1, ...base });
  assert.equal(Object.hasOwn(old, "filter"), false);
  const saved = prepareInteractionDiagramSnapshot({
    schemaVersion: 2,
    ...base,
    filter: scene.filter,
  });
  const received = prepareInteractionDiagramSnapshot(
    JSON.parse(JSON.stringify(saved)),
  );
  assert.deepEqual(
    build(
      received.document,
      received.filter,
      received.pins,
      received.presentation,
    ),
    scene,
  );
  for (const input of [
    { ...old, filter: scene.filter },
    { ...old, schemaVersion: 2 },
    { ...saved, filter: { occurrenceIndices: [3] } },
  ])
    assert.throws(() => prepareInteractionDiagramSnapshot(input), {
      code: "invalid-input",
    });
});

test("author notes bind only to the exact retained page and ordered role", () => {
  const c = cases.find((c) => c.id === "hydrogen-bonds-interface-centered");
  const scene = build(c.input, { occurrenceIndices: [1] });
  const { document } = scene;
  const { occurrenceIndex, relationIndex } = scene.topology.observations[0];
  const note = createInteractionNote(
    document,
    { occurrenceIndex, relationIndex, participantIndex: 0 },
    "Check donor",
  );
  const notes = {
    target: interactionNotesTarget(document),
    notes: [
      note,
      createInteractionNote(
        document,
        { occurrenceIndex, relationIndex, participantIndex: null },
        "Check contact",
      ),
    ],
  };
  const snapshot = {
    schemaVersion: 7,
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: scene.routing.algorithm,
    document,
    filter: scene.filter,
    pins: scene.pins,
    presentation: scene.presentation,
    atomLayers: null,
    pharmacophore: null,
    notes,
  };
  const saved = prepareInteractionDiagramSnapshot(snapshot);
  assert.deepEqual(saved.notes, notes);
  assert.ok(Object.isFrozen(saved.notes.notes[0]));
  assert.deepEqual(
    prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved))),
    saved,
  );
  assert.throws(
    () => prepareInteractionDiagramSnapshot({ ...snapshot, schemaVersion: 6 }),
    { code: "unsupported-schema" },
  );
  for (const change of [
    { bindings: [] },
    { bindings: [{ ...note.bindings[0], role: "other" }] },
    {
      bindings: [
        {
          ...note.bindings[0],
          atoms: [{ ...note.bindings[0].atoms[0], sourceIndex: 999 }],
        },
      ],
    },
    { occurrenceIndex: 99 },
    { participantIndex: 99 },
    { participantIndex: -1 },
    { relationIndex: 999 },
    { text: " " },
    { text: "a".repeat(241) },
    { text: "a\u0000b" },
    { extra: true },
  ])
    assert.throws(
      () =>
        prepareInteractionNotes(
          { ...notes, notes: [{ ...note, ...change }] },
          document,
        ),
      { code: "invalid-input" },
    );
  for (const change of [
    { parents: [] },
    { frames: [] },
    { query: { mode: "within_selection", atomIndices: [0] } },
    { pageOffset: 1 },
    { structureIndex: 1 },
    { documentId: "other" },
    { occurrenceIndices: [0] },
  ])
    assert.throws(
      () =>
        prepareInteractionNotes(
          { ...notes, target: { ...notes.target, ...change } },
          document,
        ),
      { code: "invalid-input" },
    );
  for (const bad of [[], [note, note], Array.from({ length: 33 }, () => note)])
    assert.throws(
      () => prepareInteractionNotes({ ...notes, notes: bad }, document),
      { code: "invalid-input" },
    );
  assert.throws(
    () => prepareInteractionDiagramSnapshot({ ...snapshot, schemaVersion: 5 }),
    { code: "invalid-input" },
  );
});

test("notes retain every ordered ring member, mediated leg and periodic image", () => {
  for (const id of [
    "rings-parallel-interface-centered",
    "two-water-periodic-interface-centered",
  ]) {
    const { document, topology } = build(cases.find((c) => c.id === id).input);
    const { occurrenceIndex, relationIndex, participants } =
      topology.observations[0];
    const key = { occurrenceIndex, relationIndex, participantIndex: null };
    const whole = createInteractionNote(
      document,
      key,
      "Inspect all participants",
    );
    assert.equal(whole.bindings.length, participants.length);
    const note = createInteractionNote(
      document,
      { ...key, participantIndex: 0 },
      "Inspect first role",
    );
    assert.deepEqual(note.bindings, [whole.bindings[0]]);
    const changed = structuredClone(whole);
    if (id.startsWith("rings")) {
      assert.equal(changed.bindings[0].atoms.length, 6);
      changed.bindings[0].atoms.reverse();
    } else {
      assert.equal(changed.bindings.length, 9);
      assert.deepEqual(
        changed.bindings.map((b) => b.image),
        document.page.native.page.image_vectors,
      );
      changed.bindings[1].image[0]++;
    }
    const target = interactionNotesTarget(document);
    assert.throws(
      () => prepareInteractionNotes({ target, notes: [changed] }, document),
      { code: "invalid-input" },
    );
    assert.throws(
      () =>
        prepareInteractionNotes(
          { target, notes: [{ ...whole, bindings: whole.bindings.slice(1) }] },
          document,
        ),
      { code: "invalid-input" },
    );
  }
});
