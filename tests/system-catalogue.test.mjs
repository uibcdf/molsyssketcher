import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareSuppliedMolecule } from "../dist/index.js";
import { checkDrawing, checkTargets } from "../examples/system-molecules.mjs";
import {
  checkCatalogue,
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

test("a structure must match the requested analysis, window, axes and state before view preparation", () => {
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
    offset: 0,
    limit: 8,
    evaluated_structure_indices: [1],
    measure_units: { distance: "nm" },
  };
  const origin = { frame, stateEvidence: "explicit", topologyIndices: [2] };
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
      measureUnits: { distance: "nm" },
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
        atoms: { sourceIndices: [...axes], topologyIndices: [2, 0, 1] },
      },
      diagram: {
        page,
        parents: [{ parentIndex: 0, summary: { provenance: origin } }],
      },
    },
  };
  assert.equal(
    checkStructure(response, row, request).diagram,
    response.window.diagram,
  );
  for (const change of [
    (w) => (w.analysis = { ...row.analysis, id: "other" }),
    (w) => (w.structures[0].coverage = "unevaluated"),
    (w) => (w.structures[0].sourceIndex = 1),
    (w) => (w.measureUnits.distance = "ps"),
    (w) => (w.attachment.frames[0].chemicalStateIndex = 0),
    (w) => (w.attachment.frames[0].preparation.generation = "b".repeat(64)),
    (w) => w.attachment.atoms.sourceIndices.reverse(),
    (w) => w.attachment.atoms.topologyIndices.reverse(),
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
