import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareSuppliedMolecule } from "../dist/index.js";
import { checkDrawing, checkTargets } from "../examples/system-molecules.mjs";
import { checkAxes, linkDrawing } from "../examples/system-links.mjs";
import {
  checkCatalogue,
  checkPageTurn,
  checkStructure,
} from "../examples/system-catalogue.mjs";
import { requestQt } from "../examples/workspace-provider.mjs";

const digest = "a".repeat(64);
const row = {
  analysis: { owner: "MolSysMT", id: "sample", generation: digest },
  nAtoms: 3,
  nStructures: 2,
};
const result = {
  kind: "h5msm-analysis-inventory",
  schemaVersion: 1,
  fileSha256: digest,
  interactionLayer: "named",
  analyses: [row],
  reader: { name: "MolSysMT", version: "example" },
};

test("analysis names follow the Python code point limit and retain significant spaces", () => {
  const named = (id) => ({ ...row, analysis: { ...row.analysis, id } });
  checkCatalogue(
    {
      ...result,
      analyses: [
        named("salt bridge"),
        named("salt  bridge"),
        named("𝛼".repeat(256)),
      ],
    },
    digest,
  );
  assert.throws(
    () =>
      checkCatalogue({ ...result, analyses: [named("𝛼".repeat(257))] }, digest),
    /invalid-catalogue/,
  );
});

test("a catalogue belongs to one file and gives each analysis its own exact name", () => {
  checkCatalogue(result, digest);
  assert.throws(() => checkCatalogue(result, "b".repeat(64)));
  for (const patch of [
    { schemaVersion: 2 },
    { reader: null },
    { kind: "other" },
    { analyses: [] },
    { analyses: [row, row] },
    { interactionLayer: "empty" },
    { analyses: [{ ...row, nAtoms: false }] },
    { analyses: [{ ...row, nStructures: -1 }] },
    {
      analyses: [
        { ...row, analysis: { ...row.analysis, generation: "b".repeat(64) } },
      ],
    },
    { analyses: [{ ...row, analysis: { ...row.analysis, owner: "other" } }] },
    { analyses: [{ ...row, analysis: { ...row.analysis, id: "   " } }] },
  ])
    assert.throws(() => checkCatalogue({ ...result, ...patch }, digest));
  for (const interactionLayer of ["empty", "absent"])
    checkCatalogue({ ...result, interactionLayer, analyses: [] }, digest);
});

function structureReply() {
  const request = { analysis: row.analysis, offset: 1, pageOffset: 0 };
  const preparation = { ...row.analysis, id: "chemical_states/1" };
  const frame = {
    analysisIndex: 1,
    sourceIndex: 9,
    structureIndex: 0,
    chemicalStateIndex: 1,
    preparation,
  };
  const axes = [5, 12, 19];
  const raw = {
    n_atoms: 3,
    n_structures: 2,
    atom_source_indices: axes,
    structure_source_indices: [4, 9],
    total_count: 0,
    occurrence_indices: [],
    relation_catalog_indices: [],
    relation_indices: [],
    offset: 0,
    limit: 8,
    evaluated_structure_indices: [1],
    measure_units: { distance: "nm", angle: "rad" },
  };
  const origin = {
    frame,
    stateEvidence: "explicit",
    topologyIndices: [2],
    h5msmAtoms: [{ index: 0, sourceIndex: axes[0], topologyIndex: 2 }],
  };
  const page = {
    analysis: row.analysis,
    structureIndex: 1,
    reader: result.reader,
    native: { page: raw, quantityRecordsText: "{}" },
    document: {
      parents: [
        {
          preparation,
          chemicalState: preparation.id,
          structure: "structure 1 · source 9 · stored 0",
        },
      ],
    },
    correspondence: { atoms: [{ index: 0, parentIndex: 0 }] },
  };
  const response = {
    ...result,
    window: {
      ...request,
      measureUnits: { angle: "rad", distance: "nm" },
      structures: [
        {
          index: 1,
          sourceIndex: 9,
          occurrenceCount: 0,
          coverage: "evaluated-empty",
        },
      ],
      attachment: {
        status: "attached",
        frames: [frame],
        stateEvidence: "explicit",
        atoms: {
          sourceIndices: [...axes],
          topologyIndices: [2, 0, 1],
          structureAtomIndices: [1, 2, 0],
          chemicalAtomIndices: [2, 0, 1],
        },
      },
      diagram: {
        page,
        parents: [{ parentIndex: 0, summary: { provenance: origin } }],
      },
    },
  };
  return { request, response, raw, frame };
}

test("a structure must match the requested analysis, window, axes and state before view preparation", () => {
  const { request, response } = structureReply();
  assert.equal(
    checkStructure(response, row, request).diagram,
    response.window.diagram,
  );
  const current = { index: 1, ...checkStructure(response, row, request) };
  const next = structuredClone(current);
  next.diagram.page.analysis = Object.fromEntries(
    Object.entries(row.analysis).reverse(),
  );
  const participant = next.diagram.parents[0].summary.provenance.h5msmAtoms;
  participant[0] = Object.fromEntries(Object.entries(participant[0]).reverse());
  checkPageTurn(current, next);
  const altered = structuredClone(next);
  altered.diagram.page.native.quantityRecordsText = "changed";
  assert.throws(() => checkPageTurn(current, altered), /changed-measurements/);
  const provenance = next.diagram.parents[0].summary.provenance;
  provenance.depositedSource = null;
  assert.throws(() => checkPageTurn(current, next), /invalid-structure/);
  delete provenance.depositedSource;
  participant[0].topologyIndex++;
  assert.throws(() => checkPageTurn(current, next), /invalid-structure/);
  for (const change of [
    (w) => (w.analysis = { ...row.analysis, id: "other" }),
    (w) => (w.structures[0].coverage = "unevaluated"),
    (w) => (w.structures[0].sourceIndex = 1),
    (w) => (w.measureUnits.distance = "ps"),
    (w) => (w.attachment.frames[0].chemicalStateIndex = 0),
    (w) => (w.attachment.frames[0].preparation.generation = "b".repeat(64)),
    (w) => w.attachment.atoms.sourceIndices.reverse(),
    (w) => w.attachment.atoms.topologyIndices.reverse(),
    (w) => delete w.diagram.parents[0].summary.provenance.h5msmAtoms,
    (w) => w.diagram.parents[0].summary.provenance.h5msmAtoms[0].sourceIndex++,
    (w) =>
      w.diagram.parents[0].summary.provenance.h5msmAtoms[0].topologyIndex++,
    (w) => w.attachment.atoms.structureAtomIndices.pop(),
    (w) => w.attachment.atoms.chemicalAtomIndices.fill(0),
    (w) => (w.diagram.page.structureIndex = 0),
    (w) => (w.diagram.page.native.page.offset = 8),
    (w) =>
      (w.diagram.parents[0].summary.provenance.stateEvidence =
        "implicit-single-state"),
  ]) {
    const input = JSON.parse(JSON.stringify(response));
    change(input.window);
    assert.throws(
      () => checkStructure(input, row, request),
      /invalid-structure/,
    );
  }
});

test("coordinate evidence follows the occurrence, relation and stored atom axes", () => {
  const { request, response, raw, frame } = structureReply();
  const w = response.window;
  const method = "molsysmt.interactions.ionic.get_ionic_interactions";
  const parameters = { pbc: false };
  const measureUnits = {
    distance: "nm",
    negative_charge: "e",
    positive_charge: "e",
  };
  const measurements = {
    distance: [0.25],
    negative_charge: [-1],
    positive_charge: [1],
  };
  Object.assign(w.structures[0], { coverage: "evaluated", occurrenceCount: 1 });
  Object.assign(w, { method, parameters, measureUnits });
  Object.assign(raw, {
    method,
    parameters,
    measure_units: measureUnits,
    measurements,
    total_count: 1,
    occurrence_indices: [12],
    relation_indices: [19],
    relation_catalog_indices: [19],
    relation_participant_offsets: [0, 2],
    relation_types: ["ionic_contact"],
    participant_roles: ["positive", "negative"],
    participant_atom_offsets: [0, 1, 2],
    participant_atoms: [0, 1],
  });
  const { page, parents } = w.diagram;
  page.correspondence.atoms.push({ index: 1, parentIndex: 0 });
  const origin = parents[0].summary.provenance;
  origin.topologyIndices.push(0);
  origin.h5msmAtoms[0].name = "N";
  origin.h5msmAtoms.push({
    index: 1,
    sourceIndex: 12,
    topologyIndex: 0,
    name: "O",
  });
  const receive = (input) => checkStructure(input, row, request).readings;
  assert.equal(receive(response), undefined);
  w.coordinateCheck = structuredClone({
    frame,
    method,
    measureUnits,
    measurements,
    observations: [
      {
        occurrenceIndex: 12,
        relationIndex: 19,
        roles: { positive: [1], negative: [2] },
        minimumPair: [1, 2],
      },
    ],
  });
  assert.match(receive(response).get(12), /N \(1\) – O \(2\)/);
  for (const change of [
    (receipt) => receipt.frame.structureIndex++,
    (receipt) => (receipt.method = "other"),
    (receipt) => (receipt.measurements.distance[0] += 0.02),
    (receipt) => (receipt.measureUnits.distance = "pm"),
    (receipt) => receipt.observations[0].occurrenceIndex++,
    (receipt) => receipt.observations[0].relationIndex++,
    (receipt) => (receipt.observations[0].roles.negative = [1]),
    (receipt) => receipt.observations[0].minimumPair.reverse(),
    (receipt) => (receipt.observations.length = 0),
  ]) {
    const altered = structuredClone(response);
    change(altered.window.coordinateCheck);
    assert.throws(() => receive(altered), /invalid-structure/);
  }
});

test("moving between structures keeps the analysis axes and criteria fixed", () => {
  const page = (i) => ({
    index: i,
    frame: { analysisIndex: i, chemicalStateIndex: i },
    atoms: { sourceIndices: [5, 12, 19], topologyIndices: [2, 0, 1] },
    diagram: {
      page: {
        analysis: row.analysis,
        structureIndex: i,
        native: {
          evaluationScope: { mode: "internal", atom_indices: [0, 1, 2] },
          page: {
            structure_source_indices: [4, 9],
            evaluated_structure_indices: i ? [] : [0],
            total_count: i ? 0 : 1,
            occurrence_indices: i ? [] : [6],
            relation_catalog_indices: i ? [] : [5],
            relation_indices: i ? [] : [5],
            relation_types: ["hbond"],
            relation_participant_offsets: [0, 3],
            participant_roles: ["donor", "hydrogen", "acceptor"],
            participant_atom_offsets: [0, 1, 2, 3],
            participant_atoms: [0, 1, 2],
            offset: 0,
            method: "test",
            parameters: { cutoff: 3 },
            measure_units: { distance: "nm" },
          },
        },
      },
    },
  });
  const current = page(0);
  checkPageTurn(current, page(1));
  const repeated = structuredClone(current);
  repeated.diagram.page.native.page.evidence = ["changed"];
  assert.throws(() => checkPageTurn(current, repeated), /invalid-structure/);
  const next = structuredClone(current);
  next.index = next.diagram.page.structureIndex = next.frame.analysisIndex = 1;
  const raw = next.diagram.page.native.page;
  raw.evaluated_structure_indices = [1];
  assert.throws(
    () => checkPageTurn(current, next),
    /invalid-structure-occurrence/,
  );
  raw.occurrence_indices = [7];
  checkPageTurn(current, next);
  raw.participant_atoms.reverse();
  assert.throws(
    () => checkPageTurn(current, next),
    /invalid-structure-relation/,
  );
  raw.relation_catalog_indices = raw.relation_indices = [6];
  checkPageTurn(current, next);
  for (const change of [
    (n) => n.atoms.topologyIndices.reverse(),
    (n) => n.diagram.page.native.page.structure_source_indices[0]++,
    (n) => n.diagram.page.native.page.parameters.cutoff++,
    (n) => (n.diagram.page.native.page.measure_units.distance = "pm"),
    (n) => n.diagram.page.native.evaluationScope.atom_indices.pop(),
  ]) {
    const candidate = page(1);
    change(candidate);
    assert.throws(() => checkPageTurn(current, candidate), /invalid-structure/);
  }
});

test("a canceled Qt job disconnects and a delayed channel cannot launch a retired job", async () => {
  const calls = [];
  const subscribers = new Set();
  const channel = Promise.resolve({
    prepared: {
      connect: (fn) => subscribers.add(fn),
      disconnect: (fn) => subscribers.delete(fn),
    },
    inspectSystem: (key) => calls.push(key),
    cancel: (key) => calls.push("cancel " + key),
  });
  const early = new AbortController();
  const first = requestQt(channel, "inspectSystem", "early", "", early.signal);
  early.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.deepEqual(calls, []);
  const active = new AbortController();
  const second = requestQt(
    channel,
    "inspectSystem",
    "active",
    "",
    active.signal,
  );
  await channel;
  assert.equal(subscribers.size, 1);
  for (const callback of subscribers) callback("early", "{}");
  assert.equal(subscribers.size, 1);
  active.abort();
  await assert.rejects(second, { name: "AbortError" });
  assert.equal(subscribers.size, 0);
  assert.deepEqual(calls, ["active", "cancel active"]);
});

function sampleDrawing() {
  const target = {
    kind: "group",
    name: "SOL A8",
    index: 5,
    topologyIndices: [1, 9],
  };
  const analysis = row.analysis;
  const axes = {
    topologyIndices: [9, 1],
    sourceIndices: [100, 60],
    chemicalAtomIndices: [9, 1],
    structureAtomIndices: [7, 4],
  };
  const preparation = { ...analysis, id: "chemical_states/0" };
  const frame = {
    analysisIndex: 0,
    structureIndex: 2,
    sourceIndex: 4,
    chemicalStateIndex: 0,
    preparation,
  };
  const doc = JSON.parse(
    readFileSync(new URL("data/rdkit-prepared.json", import.meta.url)),
  ).cases[0].document;
  doc.context = {
    molecule: { ...analysis, id: "SOL A8 · group 5" },
    structure: "structure 0 · source 4 · stored 2",
    chemicalState: preparation.id,
    preparation,
  };
  doc.provider.options.h5msm = {
    schemaVersion: 1,
    name: target.name,
    kind: target.kind,
    index: target.index,
    analysis,
    frame,
    atoms: doc.atoms.map((atom, i) => {
      const j = 1 - i;
      return {
        atomId: atom.id,
        analysisIndex: j,
        topologyIndex: axes.topologyIndices[j],
        sourceIndex: axes.sourceIndices[j],
        chemicalAtomIndex: axes.chemicalAtomIndices[j],
        structureAtomIndex: axes.structureAtomIndices[j],
      };
    }),
  };
  const response = {
    analysis,
    attachment: { frames: [frame], atoms: axes },
    selection: { status: "prepared", target, document: doc },
  };
  return { response, request: structuredClone({ frame, target, axes }) };
}
test("topology labels may repeat while row identities and ordered membership stay exact", () => {
  const { target } = sampleDrawing().request;
  checkTargets([target, { ...target, index: 6, topologyIndices: [2, 3] }]);
  for (const patch of [
    {},
    { index: 6, topologyIndices: [] },
    { index: 6, topologyIndices: [4, 4] },
    { index: 6, topologyIndices: [5, 1] },
    { kind: "atom" },
    { index: true },
  ]) {
    assert.throws(
      () => checkTargets([target, { ...target, ...patch }]),
      /invalid-target/,
    );
  }
});
test("a host reply must match the requested frame and every source axis even with reordered atoms", () => {
  const { response, request } = sampleDrawing();
  assert.equal(checkDrawing(response, request), response.selection.document);
  request.target = Object.fromEntries(Object.entries(request.target).reverse());
  assert.equal(checkDrawing(response, request), response.selection.document);
  for (const key of [
    "analysisIndex",
    "sourceIndex",
    "topologyIndex",
    "chemicalAtomIndex",
    "structureAtomIndex",
  ]) {
    const altered = structuredClone(response);
    altered.selection.document.provider.options.h5msm.atoms[0][key] = 0;
    assert.throws(() => checkDrawing(altered, request), /invalid-target/);
  }
  for (const change of [
    (r) => r.selection.target.index++,
    (r) => r.attachment.frames[0].structureIndex++,
    (r) => (r.selection.document.context.chemicalState = "changed"),
    (r) => (r.selection.document.provider.options.h5msm.name = "other"),
  ]) {
    const altered = structuredClone(response);
    change(altered);
    assert.throws(() => checkDrawing(altered, request), /invalid-target/);
  }
});
test("saved H5MSM provenance retains identities and refuses inconsistent declarations", () => {
  const doc = sampleDrawing().response.selection.document;
  assert.deepEqual(prepareSuppliedMolecule(doc), doc);
  for (const change of [
    (m) => m.atoms.pop(),
    (m) => m.atoms.reverse(),
    (m) => (m.atoms[0].analysisIndex = 0),
    (m) => (m.atoms[0].sourceIndex = -1),
    (m) => (m.atoms[0].atomId = "OD1"),
    (m) => (m.name = "other"),
    (m) => m.frame.chemicalStateIndex++,
    (m) => m.frame.sourceIndex++,
    (m) => (m.analysis.generation = "b".repeat(64)),
    (m) => (m.kind = "chain"),
    (m) => (m.schemaVersion = 2),
  ]) {
    const modified = structuredClone(doc);
    change(modified.provider.options.h5msm);
    assert.throws(() => prepareSuppliedMolecule(modified), {
      code: "invalid-input",
    });
  }
});

test("live role binding follows the declared atom permutations and requires every constituent", () => {
  const { response, request } = sampleDrawing();
  const doc = prepareSuppliedMolecule(response.selection.document);
  const current = {
    frame: request.frame,
    atoms: request.axes,
    diagram: {
      page: {
        analysis: row.analysis,
        native: { page: { structure_source_indices: [4, 9] } },
      },
    },
  };
  const first = { index: 1, sourceIndex: 60 },
    second = { index: 0, sourceIndex: 100 };
  const member = {
    occurrenceIndex: 0,
    participantIndex: 0,
    atoms: [second, first],
  };
  const link = linkDrawing(doc, current);
  assert.deepEqual(link.members(member), [doc.atoms[1], doc.atoms[0]]);
  for (const extra of [
    { index: 2, sourceIndex: 60 },
    { index: 1, sourceIndex: 100 },
  ]) {
    assert.equal(link.members({ ...member, atoms: [second, extra] }), null);
  }
  const parallel = { ...member, occurrenceIndex: 1 };
  const scene = {
    topology: {
      observations: [{ participants: [member] }, { participants: [parallel] }],
    },
    incidences: [{ member: parallel, id: "second" }],
  };
  assert.deepEqual(link.matches(scene, doc.atoms[0].id), [
    { member, visualId: null },
    { member: parallel, visualId: "second" },
  ]);
  assert.equal(
    linkDrawing(doc, {
      ...current,
      frame: {
        ...request.frame,
        analysisIndex: 1,
        sourceIndex: 9,
        structureIndex: 0,
      },
    }).frame,
    1,
  );
  for (const change of [
    (v) => v.frame.structureIndex++,
    (v) => (v.frame.preparation.id = "chemical_states/1"),
    (v) => (v.diagram.page.analysis.generation = "c".repeat(64)),
    (v) => (v.diagram.page.analysis.id = "different"),
    (v) => v.diagram.page.native.page.structure_source_indices.reverse(),
    ...Object.keys(current.atoms).map((key) => (v) => v.atoms[key].reverse()),
  ]) {
    const altered = structuredClone(current);
    change(altered);
    assert.equal(linkDrawing(doc, altered), null);
  }
});

test("live maps need complete and unambiguous indices for all four atom axes", () => {
  const { axes } = sampleDrawing().request;
  checkAxes(axes, 2);
  for (const key of Object.keys(axes)) {
    for (const invalid of [
      [0, 0],
      [0, -1],
      [0, 1.1],
      [0],
      [0, 1, 2],
      undefined,
    ]) {
      assert.throws(
        () => checkAxes({ ...axes, [key]: invalid }, 2),
        /invalid-structure/,
      );
    }
  }
});
