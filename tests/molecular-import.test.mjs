import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  prepareMolecularSourceRequest,
  receiveMolecularPreparation,
} from "../dist/index.js";

const { cases } = JSON.parse(
  readFileSync(new URL("./data/rdkit-prepared.json", import.meta.url)),
);
const document = cases[0].document;
const request = {
  schemaVersion: 1,
  kind: "molecular-preparation-request",
  documentId: document.id,
  original: document.original,
  context: document.context,
};
const response = {
  schemaVersion: 1,
  kind: "molecular-preparation-result",
  document,
  exports: { smiles: "opaque-owner-smiles", mol: "opaque-owner-mol\r\n" },
};

test("admit a frozen declared source without guessing a format", () => {
  const raw = structuredClone(request);
  raw.original.format = "sdf";
  raw.original.data = "original\r\n  markup <tag>\r\n";
  const accepted = prepareMolecularSourceRequest(raw);
  assert.deepEqual(accepted, raw);
  assert.ok(Object.isFrozen(accepted.original));
  raw.original.data = "changed";
  assert.notEqual(raw.original.data, accepted.original.data);
  for (const [format, data] of [
    ["sdf", "x".repeat(131073)],
    ["smiles", "C".repeat(4097)],
  ])
    assert.throws(
      () =>
        prepareMolecularSourceRequest({
          ...raw,
          original: { ...raw.original, format, data },
        }),
      { code: "input-limit" },
    );
  assert.throws(() => prepareMolecularSourceRequest({ ...raw, options: {} }), {
    code: "unsupported-feature",
  });
  for (const [data, code] of [
    ["😀".repeat(65537), "input-limit"],
    ["\ud800", "invalid-input"],
  ]) {
    assert.throws(
      () =>
        prepareMolecularSourceRequest({
          ...raw,
          original: { ...raw.original, data },
        }),
      { code },
    );
  }
});

test("a radical declaration requires the exact count of visible marks on the mapped atom", () => {
  const result = structuredClone(response);
  const atom = result.document.atoms[0];
  const drawing = result.document.depiction.atoms.find(
    ({ atomId }) => atomId === atom.id,
  );
  atom.radicalElectrons = 2;
  drawing.label = "CH2••";
  const received = receiveMolecularPreparation(result, request);
  assert.equal(received.document.atoms[0].radicalElectrons, 2);
  assert.equal(received.document.depiction.atoms[0].label, "CH2••");
  for (const label of ["", "CH2", "CH2•", "CH2•••", "••", "•CH2•"]) {
    drawing.label = label;
    assert.throws(
      () => receiveMolecularPreparation(result, request),
      /radical label/,
    );
  }
  drawing.label = "CH2••";
  for (const count of [0, -1, 1.5, 3, null]) {
    atom.radicalElectrons = count;
    assert.throws(
      () => receiveMolecularPreparation(result, request),
      /radical electrons/,
    );
  }
});

test("receive owner exports only for the exact source, context and correspondence", () => {
  const accepted = receiveMolecularPreparation(response, request);
  assert.deepEqual(accepted.exports, response.exports);
  assert.ok(Object.isFrozen(accepted.exports));
  for (const mutate of [
    (draft) => {
      draft.document.original.data += "\r\n";
    },
    (draft) => {
      draft.document.original.source.id += "-other";
    },
    (draft) => {
      draft.document.context.structure += "-other";
    },
    (draft) => {
      draft.document.id += "-other";
    },
    (draft) => {
      draft.document.depiction.generation += "-other";
    },
    (draft) => {
      draft.document.depiction.atoms[0].atomId = "unknown";
    },
    (draft) => {
      draft.exports.mol = "";
    },
  ]) {
    const wrong = structuredClone(response);
    mutate(wrong);
    assert.throws(() => receiveMolecularPreparation(wrong, request), {
      code: "invalid-input",
    });
  }
});

test("explicit unknown double stereo binds the crossed style and refuses lossy SMILES", () => {
  const mixed = structuredClone(response);
  const bond = mixed.document.bonds[0];
  const drawing = mixed.document.depiction.bonds.find(
    ({ bondId }) => bondId === bond.id,
  );
  bond.unknownDoubleStereo = true;
  drawing.style = "crossed-double";
  mixed.exports.smiles = null;
  assert.equal(
    receiveMolecularPreparation(mixed, request).exports.smiles,
    null,
  );
  for (const mutate of [
    (value) => {
      value.exports.smiles = "claims-lost-stereo";
    },
    (value) => {
      delete value.document.bonds[0].unknownDoubleStereo;
    },
    (value) => {
      value.document.bonds[0].dativeFrom = bond.atoms[0];
    },
    (value) => {
      value.document.depiction.bonds.find(
        ({ bondId }) => bondId === bond.id,
      ).style = "double";
    },
    (value) => {
      value.document.depiction.bonds.find(
        ({ bondId }) => bondId === bond.id,
      ).from = drawing.atoms[0];
    },
    (value) => {
      delete value.document.bonds[0].unknownDoubleStereo;
      value.document.depiction.bonds.find(
        ({ bondId }) => bondId === bond.id,
      ).style = "double";
    },
  ]) {
    const wrong = structuredClone(mixed);
    mutate(wrong);
    assert.throws(() => receiveMolecularPreparation(wrong, request), {
      code: "invalid-input",
    });
  }
});

test("a wavy stereo declaration binds exact distinct endpoints and requires a null SMILES export", () => {
  const input = structuredClone(response);
  const [bond] = input.document.bonds;
  const display = input.document.depiction.bonds.find(
    ({ bondId }) => bondId === bond.id,
  );
  bond.unknownTetrahedralAtoms = [...bond.atoms];
  display.style = "wavy";
  input.exports.smiles = null;
  assert.deepEqual(
    receiveMolecularPreparation(input, request).document.bonds[0],
    bond,
  );
  const mutations = [
    (b, d) => (d.style = "single"),
    (b, d) => (d.from = d.atoms[0]),
    (b) => (b.unknownTetrahedralAtoms = []),
    (b) => (b.unknownTetrahedralAtoms = ["foreign-atom"]),
    (b) => (b.unknownTetrahedralAtoms = [b.atoms[0], b.atoms[0]]),
    (b) => (b.unknownDoubleStereo = true),
    (b) => (b.dativeFrom = b.atoms[0]),
    (_b, _d, value) => (value.exports.smiles = "C"),
  ];
  for (const mutate of mutations) {
    const wrong = structuredClone(input);
    mutate(
      wrong.document.bonds[0],
      wrong.document.depiction.bonds.find(({ bondId }) => bondId === bond.id),
      wrong,
    );
    assert.throws(() => receiveMolecularPreparation(wrong, request), {
      code: "invalid-input",
    });
  }
  delete bond.unknownTetrahedralAtoms;
  input.exports.smiles = response.exports.smiles;
  assert.equal(
    receiveMolecularPreparation(input, request).document.depiction.bonds.find(
      ({ bondId }) => bondId === bond.id,
    ).style,
    "wavy",
  );
});
