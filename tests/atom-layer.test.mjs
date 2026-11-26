import assert from "node:assert/strict";
import test from "node:test";
import {
  prepareMolecularAnnotations,
  prepareMolecularAtomLayer,
  prepareMolecularViewSnapshot,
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

test("receives a complete immutable molecular view with exact independent layers", () => {
  const atomLayer = overlay();
  const annotations = {
    schemaVersion: 1,
    kind: "molecular-annotations",
    id: "snapshot-mark",
    target: structuredClone(atomLayer.target),
    marks: [{ id: "label", kind: "label", atomId: "oxygen", text: "<note>" }],
  };
  const raw = {
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document: molecule(),
    atomLayer,
    annotations,
  };
  const received = prepareMolecularViewSnapshot(
    JSON.parse(JSON.stringify(raw)),
  );
  assert.deepEqual(received, raw);
  atomLayer.quantity.record.opaque.push(2);
  annotations.marks[0].text = "changed";
  assert.deepEqual(received.atomLayer.quantity.record.opaque, [1]);
  assert.equal(received.annotations.marks[0].text, "<note>");
  assert.ok(
    Object.isFrozen(received) && Object.isFrozen(received.document.original),
  );
  assert.deepEqual(
    prepareMolecularViewSnapshot({ ...raw, atomLayer: null, annotations: null })
      .atomLayer,
    null,
  );
  for (const [change, code] of [
    [{ schemaVersion: 2 }, "unsupported-schema"],
    [{ coordinateSystem: "angstrom" }, "unsupported-schema"],
    [{ chemicalExports: { mol: "foreign" } }, "unsupported-feature"],
    [{ camera: {} }, "unsupported-feature"],
    [{ document: { ...raw.document, id: "other" } }, "invalid-input"],
    [
      {
        annotations: {
          ...annotations,
          marks: [{ ...annotations.marks[0], atomId: "stale" }],
        },
      },
      "invalid-input",
    ],
    [
      {
        atomLayer: {
          ...atomLayer,
          target: { ...atomLayer.target, depictionGeneration: "stale" },
        },
      },
      "invalid-input",
    ],
  ]) {
    assert.throws(() => prepareMolecularViewSnapshot({ ...raw, ...change }), {
      code,
    });
  }
});

test("validates a calibrated layer without reading the opaque quantity values", () => {
  const input = overlay();
  input.scale = { kind: "linear", domain: [0, 4] };
  input.legend.push({ id: "upper", label: "Upper", color: "#991111" });
  delete input.atoms[1].category;
  input.atoms[1].fraction = 0.25;
  assert.deepEqual(prepareMolecularAtomLayer(input, document), input);
  const invalid = [
    (layer) => {
      layer.scale.domain = [4, 0];
    },
    (layer) => {
      layer.atoms[1].fraction = 1.1;
    },
    (layer) => {
      layer.legend.pop();
    },
  ];
  for (const change of invalid) {
    const broken = structuredClone(input);
    change(broken);
    assert.throws(() => prepareMolecularAtomLayer(broken, document), {
      code: "invalid-input",
    });
  }
});

test("anchors each annotation kind to an admitted atom and refuses foreign references", () => {
  const input = {
    schemaVersion: 1,
    kind: "molecular-annotations",
    id: "marks",
    target: overlay().target,
    marks: [
      { id: "label", kind: "label", atomId: "oxygen", text: "<literal>" },
      { id: "arrow", kind: "arrow", from: "carbon", to: "oxygen" },
      { id: "region", kind: "region", atomIds: ["oxygen", "carbon"] },
    ],
  };
  const admitted = prepareMolecularAnnotations(input, document);
  assert.deepEqual(admitted, input);
  assert.ok(Object.isFrozen(admitted.marks[2].atomIds));
  input.marks[1].to = "carbon";
  assert.throws(() => prepareMolecularAnnotations(input, document), {
    code: "invalid-input",
  });
  input.marks[1].to = "retired-id";
  assert.throws(() => prepareMolecularAnnotations(input, document), {
    code: "invalid-input",
  });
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

test("keeps the original quantity JSON through save and refuses a different record", () => {
  const atomLayer = overlay();
  const text = '{ "opaque": [1.0] }';
  atomLayer.quantity.recordText = text;
  const raw = {
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document,
    atomLayer,
    annotations: null,
  };
  const restored = prepareMolecularViewSnapshot(
    JSON.parse(JSON.stringify(raw)),
  );
  assert.equal(restored.atomLayer.quantity.recordText, text);
  atomLayer.quantity.record.opaque[0] = 2;
  assert.throws(() => prepareMolecularViewSnapshot(raw), {
    code: "invalid-input",
  });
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
