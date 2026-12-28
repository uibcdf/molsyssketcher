import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildInteractionDiagramScene,
  describeInteractionTarget,
  describeSystemFrame,
  getInteractionSystemFrame,
  prepareInteractionDiagram,
  prepareInteractionDiagramSnapshot,
  inspectInteractionDiagram,
  inspectDiagramTarget,
  hitTestInteractionDiagramScene,
} from "../dist/index.js";
const corpus = JSON.parse(
  readFileSync(new URL("./data/real-interface.json", import.meta.url)),
);
const old = JSON.parse(
  readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
).cases[0].input;
const measure = (t, s) => ({
  x: 0,
  y: -s,
  width: t.length * s * 0.5,
  height: s,
});
const build = (input, filter = { occurrenceIndices: null }, pins = []) =>
  buildInteractionDiagramScene(
    input,
    measure,
    { instanceId: "source-summary", generation: 1 },
    pins,
    { collapsedParents: [] },
    filter,
  );

test("real interface source summaries retain exact native membership without inventing chemical atoms or drawings", () => {
  for (const c of corpus.cases) {
    const scene = build(c.input);
    assert.deepEqual(scene.document, c.input);
    assert.equal(scene.document.schemaVersion, 2);
    assert.equal(scene.observations.length, 2);
    assert.equal(scene.incidences.length, 6);
    assert.equal(scene.topology.partial, true);
    assert.deepEqual(
      scene.incidences.map((i) => i.member.role),
      ["donor", "hydrogen", "acceptor", "donor", "hydrogen", "acceptor"],
    );
    assert.ok(
      scene.incidences.every(
        (i) => i.atoms.length === 0 && i.visibleAtoms.length === 0,
      ),
    );
    for (const f of scene.fragments) {
      assert.equal(f.scene, null);
      assert.ok(f.summary.title.text.includes("chemical detail unavailable"));
      const pick = inspectDiagramTarget(scene, f.summary.id);
      assert.equal(pick.kind, "parent-summary");
      assert.ok(pick.memberships.length > 0);
      assert.deepEqual(
        hitTestInteractionDiagramScene(
          scene,
          { x: f.box.x + 5, y: f.box.y + 5 },
          { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
        ),
        pick,
      );
    }
    const info = inspectInteractionDiagram(scene);
    assert.equal(info.systemFrame, null);
    assert.equal(info.sourceStructureIndex, 0);
    const { offset, total } = info.pagination;
    assert.ok(
      info.legend.includes(
        `Retained query rows ${offset + 1}–${offset + 2} of ${total}`,
      ),
    );
    assert.ok(
      info.depictions.every(
        (d) =>
          d.chemicalDetail === "unavailable" &&
          d.representation === "source-summary",
      ),
    );
    assert.equal(info.pagination.total, 16);
    assert.deepEqual(
      info.quantities.records,
      c.input.page.native.quantityRecords,
    );
    const hidden = build(c.input, { occurrenceIndices: [] });
    assert.equal(hidden.incidences.length, 0);
    assert.deepEqual(hidden.topology, scene.topology);
    assert.ok(hidden.fragments.every((f) => f.summary && f.scene === null));
    assert.ok(Object.isFrozen(hidden.document.parents[0].summary.provenance));
  }
});

test("summary admission refuses ambiguous source membership, unsupported schemas and invented chemical detail", () => {
  for (const mutate of [
    (d) => (d.schemaVersion = 1),
    (d) => d.parents[0].summary.atomIds.pop(),
    (d) => d.parents[0].summary.atomIds.push(d.parents[0].summary.atomIds[0]),
    (d) => (d.parents[0].summary.atomIds[0] = "foreign"),
    (d) => (d.parents[0].summary.reason = ""),
    (d) => (d.parents[0].summary.kind = "chemical"),
    (d) => (d.parents[0].summary.provenance = null),
    (d) => (d.parents[0].molecule = old.parents[0].molecule),
    (d) => (d.composition = { mode: "ligand-centered", focusParentIndex: 0 }),
  ]) {
    const d = structuredClone(corpus.cases[0].input);
    mutate(d);
    assert.throws(() => prepareInteractionDiagram(d));
  }
  const d = structuredClone(corpus.cases[0].input);
  let called = 0;
  Object.defineProperty(d.parents[0].summary, "reason", {
    enumerable: true,
    get() {
      called++;
      return "unsafe";
    },
  });
  assert.throws(() => prepareInteractionDiagram(d), { code: "invalid-input" });
  assert.equal(called, 0);
});

test("indexed summary details follow exact bindings in the inspector and on JSON admission", () => {
  const d = structuredClone(corpus.cases[0].input);
  for (const p of d.parents) {
    const rows = p.summary.provenance.atoms.map((a) => ({
      index: a.index,
      sourceIndex: a.sourceIndex,
      topologyIndex: a.index,
      element: a.element,
      name: a.name,
      isotope: null,
      depositedIndex: null,
    }));
    p.summary.provenance = {
      h5msmAtoms: rows,
      topologyIndices: rows.map((r) => r.topologyIndex),
    };
  }
  const scene = build(d);
  const pick = inspectDiagramTarget(scene, scene.incidences[0].id);
  assert.match(
    describeInteractionTarget(scene, pick),
    /prepared atom 431, NZ, element N/,
  );
  for (const mutate of [
    (p) => p.h5msmAtoms.reverse(),
    (p) => p.h5msmAtoms[0].sourceIndex++,
    (p) => p.h5msmAtoms[0].topologyIndex++,
    (p) => (p.h5msmAtoms[0].isotope = 0),
    (p) => (p.h5msmAtoms[0].isotope = "2"),
    (p) => (p.h5msmAtoms[0].depositedIndex = 1),
    (p) => (p.preparationNote = "Different model"),
    (p) => delete p.h5msmAtoms,
  ]) {
    const changed = structuredClone(d);
    mutate(changed.parents[0].summary.provenance);
    assert.throws(() => prepareInteractionDiagram(changed), {
      code: "invalid-input",
    });
  }
});

// Synthetic S09-style summaries predate the optional indexed atom details.
function systemSummary() {
  const diagram = structuredClone(corpus.cases[0].input);
  const { page } = diagram;
  const generation = "a".repeat(64);
  const preparation = {
    owner: "MolSysMT",
    id: "chemical_states/0",
    generation,
  };
  page.analysis = { owner: "MolSysMT", id: "synthetic", generation };
  page.native.page.source_n_structures = 10;
  page.native.page.structure_source_indices = [4];
  for (const { parentIndex, summary } of diagram.parents) {
    const context = page.document.parents[parentIndex];
    context.molecule = {
      owner: "MolSysSketcher",
      id: "h5msm/test/summary/" + parentIndex,
      generation,
    };
    context.structure = "structure 0 · source 4 · stored 2";
    context.preparation = preparation;
    context.chemicalState = preparation.id;
    Object.assign(page.correspondence.frames[parentIndex], {
      sourceIndex: 4,
      structure: context.structure,
    });
    summary.provenance = {
      frame: {
        analysisIndex: 0,
        sourceIndex: 4,
        structureIndex: 2,
        chemicalStateIndex: 0,
        preparation: structuredClone(preparation),
      },
      stateEvidence: "explicit",
    };
  }
  page.document.analyses[0] = {
    result: page.analysis,
    parents: page.document.parents,
  };
  return diagram;
}

test("a filtered page keeps a separate analysis, source and stored structure without an attached host", () => {
  const input = systemSummary();
  const frame = getInteractionSystemFrame(input);
  const scene = build(input, { occurrenceIndices: [] });
  const info = inspectInteractionDiagram(scene);
  const text = "Structure 0 · Source 4 · Stored structure 2 · Chemical state 0";
  assert.equal(describeSystemFrame(frame), text);
  assert.ok(info.legend.includes(text));
  assert.ok(info.legend.includes("Retained query rows 1–2 of 16"));
  assert.equal(info.display.visibleCount, 0);
  assert.equal(info.sourceStructureIndex, 4);
  assert.deepEqual(info.systemFrame, frame);
  input.parents[0].summary.provenance.frame.sourceIndex = 9;
  assert.equal(frame.sourceIndex, 4);
  assert.ok(Object.isFrozen(frame.preparation));
  assert.equal(getInteractionSystemFrame(corpus.cases[0].input), null);
});

test("agreement between all summaries cannot override the native frame or its preparation", () => {
  for (const change of [
    (p) => p.frame.analysisIndex++,
    (p) => p.frame.sourceIndex++,
    (p) => p.frame.structureIndex++,
    (p) => p.frame.chemicalStateIndex++,
    (p) => (p.frame.preparation.generation = "b".repeat(64)),
    (p) => delete p.frame,
    (p) => (p.stateEvidence = "unknown"),
    (p) => delete p.stateEvidence,
    (p) => (p.frame.extra = true),
  ]) {
    const input = systemSummary();
    for (const p of input.parents) change(p.summary.provenance);
    assert.throws(() => prepareInteractionDiagram(input), {
      code: "invalid-input",
      path: "$.systemFrame",
    });
  }
  const state = systemSummary();
  state.page.native.page.parameters.chemical_state_index = 1;
  assert.throws(() => prepareInteractionDiagram(state), {
    path: "$.systemFrame",
  });
  const mixed = systemSummary();
  mixed.parents[0].summary.provenance.stateEvidence = "implicit-single-state";
  assert.throws(() => prepareInteractionDiagram(mixed), {
    path: "$.systemFrame",
  });
});

test("schema-3 source-summary snapshots preserve pages, filters, pins and refusal compatibility with older documents", () => {
  for (const c of corpus.cases) {
    const original = build(c.input);
    const f = original.fragments[0];
    const pin = {
      kind: "parent",
      parentIndex: f.parentIndex,
      position: { x: f.box.x - 900, y: f.box.y - 100 },
    };
    const scene = build(
      c.input,
      { occurrenceIndices: [c.input.page.native.page.occurrence_indices[1]] },
      [pin],
    );
    const saved = prepareInteractionDiagramSnapshot({
      schemaVersion: 3,
      kind: "interaction-diagram-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      routingAlgorithm: scene.routing.algorithm,
      document: scene.document,
      pins: scene.pins,
      presentation: scene.presentation,
      filter: scene.filter,
    });
    const received = prepareInteractionDiagramSnapshot(
      JSON.parse(JSON.stringify(saved)),
    );
    assert.deepEqual(
      build(received.document, received.filter, received.pins),
      scene,
    );
    assert.equal(received.schemaVersion, 3);
    for (const version of [1, 2]) {
      const input = { ...saved, schemaVersion: version };
      if (version === 1) delete input.filter;
      assert.throws(() => prepareInteractionDiagramSnapshot(input), {
        code: "unsupported-schema",
      });
    }
    assert.throws(
      () => prepareInteractionDiagramSnapshot({ ...saved, document: old }),
      { code: "unsupported-schema" },
    );
  }
});

test("a prepared ligand and an unavailable source context compose without fake chemical coordinates or reversible expansion", () => {
  const input = structuredClone(old);
  input.schemaVersion = 2;
  const molecule = input.parents[1].molecule;
  input.parents[1] = {
    parentIndex: 1,
    label: "Source ring context",
    summary: {
      kind: "source-summary",
      atomIds: molecule.atoms.map((a) => a.id),
      reason:
        "Prepared chemistry intentionally unavailable in this supplied contract control.",
      provenance: { profile: "mixed-supplied-contract@1" },
    },
  };
  const scene = build(input);
  assert.deepEqual(scene.fragments[0].offset, { x: 0, y: 0 });
  assert.ok(scene.fragments[0].scene);
  assert.equal(scene.fragments[1].scene, null);
  assert.equal(scene.incidences[0].visibleAtoms.length, 6);
  assert.equal(scene.incidences[1].visibleAtoms.length, 0);
  assert.equal(scene.incidences[1].member.atoms.length, 6);
  assert.throws(
    () =>
      buildInteractionDiagramScene(
        input,
        measure,
        { instanceId: "source", generation: 1 },
        [],
        { collapsedParents: [1] },
      ),
    { code: "invalid-input" },
  );
});
