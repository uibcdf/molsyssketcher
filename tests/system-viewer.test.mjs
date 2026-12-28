import assert from "node:assert/strict";
import test from "node:test";
import { viewerBinding } from "../examples/system-viewer.mjs";

const runtime = "1".repeat(64);
function fixture() {
  const analysis = {
    owner: "MolSysMT",
    id: "contacts",
    generation: "a".repeat(64),
  };
  const frame = {
    analysisIndex: 0,
    sourceIndex: 7,
    structureIndex: 1,
    chemicalStateIndex: 0,
    preparation: { ...analysis, id: "chemical_states/0" },
  };
  const atoms = {
    sourceIndices: [431, 205],
    topologyIndices: [2, 0],
    chemicalAtomIndices: [2, 0],
    structureAtomIndices: [2, 0],
  };
  const page = {
    analysis,
    structureIndex: 0,
    native: {
      page: {
        n_atoms: 2,
        atom_source_indices: [431, 205],
        structure_source_indices: [7],
      },
    },
  };
  const h5msmAtoms = [
    { index: 0, topologyIndex: 2, name: "OD1", element: "O" },
    { index: 1, topologyIndex: 0, name: "OD2", element: "O" },
  ];
  const parents = [{ summary: { provenance: { h5msmAtoms } } }];
  const current = { frame, atoms, diagram: { page, parents } };
  const payload = {
    atoms: {
      atom_id: [1000, 1001, 1002],
      atom_name: ["OD2", "CG", "OD1"],
      element_symbol: ["O", "C", "O"],
    },
    structures: [0, 1].map((i) => ({
      coordinates: [
        [i, 1, 2],
        [i, 2, 3],
        [i, 3, 4],
      ],
    })),
  };
  const model = {
    runtimeSha256: runtime,
    atomCount: 3,
    structureCount: 2,
    payload,
  };
  return [current, structuredClone({ frame, atoms, analysis, model })];
}

test("the binding follows declared atom and frame maps into a fresh model", () => {
  const [current, reply] = fixture();
  const first = viewerBinding(current, reply, runtime, "first");
  assert.deepEqual(first.atoms, [
    { sourceIndex: 431, viewerIndex: 2 },
    { sourceIndex: 205, viewerIndex: 0 },
  ]);
  assert.equal(first.sourceStructureIndex, 7);
  assert.equal(first.target.structureIndex, 1);
  assert.equal(first.target.atomCount, 3);
  assert.notDeepEqual(
    first.target,
    viewerBinding(current, reply, runtime, "second").target,
  );
});

test("a stale or incomplete viewer reply cannot replace an accepted model", () => {
  for (const alter of [
    (r) => (r.analysis.generation = "new"),
    (r) => (r.frame.preparation.id = "chemical_states/1"),
    (r) => (r.frame.sourceIndex = 1),
    (r) => (r.frame.structureIndex = 0),
    (r) => r.atoms.sourceIndices.reverse(),
    (r) => r.atoms.topologyIndices.pop(),
    (r) => (r.atoms.structureAtomIndices[0] = 0),
    (r) => (r.model.structureCount = 1),
    (r) => (r.model.atomCount = 2),
    (r) => (r.model.runtimeSha256 = "2".repeat(64)),
    (r) => r.model.payload.atoms.atom_name.pop(),
    (r) => r.model.payload.atoms.atom_name.reverse(),
    (r) => (r.model.payload.atoms.element_symbol[0] = "S"),
    (r) => (r.model.payload.atoms.atom_name = "OD1"),
    (r) => r.model.payload.structures[1].coordinates[1].pop(),
    (r) => (r.model.payload.structures[0].coordinates[0][1] = Infinity),
  ]) {
    const [current, reply] = fixture();
    alter(reply);
    assert.throws(
      () => viewerBinding(current, reply, runtime, "live"),
      String(alter),
    );
  }
});

test("3D rendering defaults cannot supply missing summary identities", () => {
  const [current, reply] = fixture();
  const row = current.diagram.parents[0].summary.provenance.h5msmAtoms[0];
  row.name = row.element = null;
  const atoms = reply.model.payload.atoms;
  atoms.atom_name[2] = atoms.element_symbol[2] = null;
  const binding = viewerBinding(current, reply, runtime, "live");
  assert.equal(binding.atoms[0].viewerIndex, 2);
  assert.equal(row.name, null);
  assert.equal(row.element, null);
  for (const label of ["nan", "X", "A3", false, 0]) {
    atoms.atom_name[2] = label;
    assert.throws(
      () => viewerBinding(current, reply, runtime, "bad"),
      /CORRESPONDENCE/,
    );
  }
  atoms.atom_name[2] = "";
  viewerBinding(current, reply, runtime, "blank");
  row.name = "nan";
  assert.throws(
    () => viewerBinding(current, reply, runtime, "bad"),
    /CORRESPONDENCE/,
  );
  atoms.atom_name[2] = "nan";
  viewerBinding(current, reply, runtime, "literal");
  row.topologyIndex = 0;
  assert.throws(
    () => viewerBinding(current, reply, runtime, "bad"),
    /CORRESPONDENCE/,
  );
});

test("a reordered session can bind the original model but cannot permute an atom axis", () => {
  const [current, reply] = fixture();
  current.diagram.page.analysis = Object.fromEntries(
    Object.entries(current.diagram.page.analysis).reverse(),
  );
  current.frame = Object.fromEntries(Object.entries(current.frame).reverse());
  current.atoms = Object.fromEntries(Object.entries(current.atoms).reverse());
  assert.equal(
    viewerBinding(current, reply, runtime, "live").atoms[0].viewerIndex,
    2,
  );
  current.atoms.sourceIndices.reverse();
  assert.throws(() => viewerBinding(current, reply, runtime, "live"));
});

test("matching copies must still agree with the native axes and the single state profile", () => {
  for (const alter of [
    (a) => a.atoms.chemicalAtomIndices.reverse(),
    (a) => a.atoms.sourceIndices.reverse(),
    (a) => (a.frame.chemicalStateIndex = 1),
    (a) => (a.frame.analysisIndex = 1),
    (a) => (a.frame.structureIndex = -1),
    (a) => (a.frame.sourceIndex = 0),
  ]) {
    const [current, reply] = fixture();
    alter(current);
    alter(reply);
    assert.throws(
      () => viewerBinding(current, reply, runtime, "live"),
      String(alter),
    );
  }
});
