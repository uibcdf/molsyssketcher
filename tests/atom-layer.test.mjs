import assert from "node:assert/strict";
import test from "node:test";
import {
  prepareMolecularAtomLayer,
  prepareSuppliedMolecule,
} from "../dist/index.js";
import { molecule, reference } from "./fixtures.mjs";

const document = prepareSuppliedMolecule(molecule());
const overlay = () => ({
  schemaVersion: 1,
  kind: "molecular-atom-layer",
  id: "test-layer",
  label: "Test measurement",
  target: {
    documentId: document.id,
    context: structuredClone(document.context),
    depictionGeneration: document.depiction.generation,
  },
  result: reference("test-result"),
  quantity: { field: "measure", unit: "test-unit", record: { opaque: [1] } },
  legend: [{ id: "bin", label: "First class", color: "#008855" }],
  atoms: [
    {
      atomId: "oxygen",
      displayId: "display-o",
      providerIndex: 1,
      status: "missing",
      reason: "Outside the selected calculation.",
    },
    {
      atomId: "carbon",
      displayId: "display-c",
      providerIndex: 0,
      status: "present",
      recordIndex: 0,
      category: "bin",
      formattedValue: "1",
    },
  ],
});

test("prepares an exact owned atom layer with ordered opaque records and explicit missing values", () => {
  const source = overlay();
  const received = prepareMolecularAtomLayer(source, document);
  assert.deepEqual(received, source);
  source.atoms[1].formattedValue = "mutated";
  source.quantity.record.opaque.push(2);
  assert.equal(received.atoms[1].formattedValue, "1");
  assert.deepEqual(received.quantity.record.opaque, [1]);
  assert.ok(
    Object.isFrozen(received.atoms[0]) &&
      Object.isFrozen(received.quantity.record.opaque),
  );
  const missing = overlay();
  missing.atoms[1] = {
    atomId: "carbon",
    displayId: "display-c",
    providerIndex: 0,
    status: "missing",
    reason: "No value reported.",
  };
  missing.quantity.record = null;
  missing.legend = [];
  assert.deepEqual(prepareMolecularAtomLayer(missing, document), missing);
});

test("refuses stale contexts, misbound rows, incomplete coverage and invalid legends or quantity declarations", () => {
  const variants = [
    (input) => {
      input.target.context.structure = "different";
    },
    (input) => {
      input.target.depictionGeneration = "different";
    },
    (input) => {
      input.atoms[1].providerIndex = 1;
    },
    (input) => {
      input.atoms[1].displayId = "display-o";
    },
    (input) => {
      input.atoms[0] = structuredClone(input.atoms[1]);
    },
    (input) => {
      input.atoms.pop();
    },
    (input) => {
      input.atoms[1].recordIndex = 1;
    },
    (input) => {
      input.atoms[1].category = "unknown";
    },
    (input) => {
      input.legend[0].color = "url(#external)";
    },
    (input) => {
      input.quantity.unit = "";
    },
    (input) => {
      input.quantity.record = null;
    },
  ];
  for (const change of variants) {
    const input = overlay();
    change(input);
    assert.throws(() => prepareMolecularAtomLayer(input, document), {
      code: "invalid-input",
    });
  }
});
