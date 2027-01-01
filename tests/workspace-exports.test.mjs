import assert from "node:assert/strict";
import test from "node:test";
import {
  propertyCsv,
  interactionCsv,
  comparisonCsv,
} from "../examples/workspace-exports.mjs";

import { propertyRows } from "../examples/workspace-figure.mjs";

function inspection() {
  const atom = { index: 0, sourceIndex: 7, parentIndex: 1, atomId: 'O,"one"' };
  return {
    analysis: {
      owner: "MolSysMT",
      id: " =untrusted",
      generation: "a".repeat(64),
    },
    method: "contact",
    structureIndex: 0,
    sourceStructureIndex: 11,
    display: { visibleCount: 1, retainedCount: 2 },
    pagination: { offset: 8, total: 16 },
    observations: [
      {
        visible: false,
        occurrenceIndex: 8,
        measurements: [{ field: "hidden" }],
      },
      {
        visible: true,
        occurrenceIndex: 9,
        relationIndex: 0,
        interactionType: "hbond",
        evidence: "line 1\nline 2",
        measurements: [
          { field: "x", value: -0.19, unit: "nm" },
          { field: "y", value: 0, unit: "rad" },
        ],
        participants: [
          {
            participantIndex: 0,
            role: "donor",
            image: [0, -1, 0],
            atoms: [atom],
          },
          { participantIndex: 1, role: "acceptor", image: null, atoms: [atom] },
        ],
      },
    ],
  };
}

test("CSV keeps visible native numbers and marks unverified historical measurements", () => {
  const data = inspection();
  const csv = interactionCsv(
    data,
    "measurements",
    undefined,
    false,
    "historical",
  );
  assert.equal(csv.split("\r\n").length, 4);
  assert.ok(csv.includes(`"' =untrusted"`));
  assert.ok(csv.includes('"unverified","historical",8,16,2,1,9,0,'));
  assert.ok(csv.includes('"line 1\nline 2","x",-0.19,"nm"\r\n'));
  assert.ok(csv.endsWith('"y",0,"rad"\r\n'));
  assert.ok(!csv.includes("hidden"));
  data.observations[1].visible = false;
  assert.equal(interactionCsv(data, "measurements"), "");
});

test("CSV repeats an atom in two roles, preserves zero indices and keeps absent values empty", () => {
  const data = inspection();
  const csv = interactionCsv(
    data,
    "participants",
    (index) => {
      assert.equal(index, 0);
      return {
        topology: 0,
        deposited: 11,
        depositedId: "@id",
        name: "O",
        element: "O",
      };
    },
    true,
  );
  assert.equal(csv.split("\r\n").length, 4);
  assert.ok(csv.includes('"verified",,8,16,2,1,9,0,'));
  assert.ok(
    csv.includes(
      `0,"donor",0,0,7,1,"O,""one""",0,11,"'@id","O","O",,"[0,-1,0]"`,
    ),
  );
  assert.ok(
    csv.endsWith(`1,"acceptor",0,0,7,1,"O,""one""",0,11,"'@id","O","O",,\r\n`),
  );
});

test("comparison exports distinguish an absent side from present zero or missing fields", () => {
  const sample = inspection();
  const observed = sample.observations[1];
  const report = {
    analysis: sample.analysis,
    sourceId: "+spreadsheet",
    method: sample.method,
    molecularContext: "historical",
    frames: [0, 1].map((index) => ({
      analysisIndex: index,
      sourceIndex: index + 10,
      structureIndex: 1 - index,
      chemicalStateIndex: 0,
      total: 1 - index,
    })),
    totalGroups: 2,
    filter: { presence: "left-only", role: "donor", sourceAtomIndex: 7 },
    groups: [
      {
        number: 2,
        type: "hbond",
        roles: [{ role: "donor", sourceAtomIndices: [7] }],
        observations: [[observed], []],
      },
    ],
  };
  const evidence = comparisonCsv(report, "evidence");
  assert.ok(evidence.includes(`"' =untrusted"`));
  assert.ok(evidence.includes(`"'+spreadsheet","contact","historical"`));
  assert.ok(evidence.includes('""image"":[0,-1,0]'));
  assert.ok(evidence.endsWith('"other",1,11,0,0,0,"absent",,,,\r\n'));
  const values = comparisonCsv(report, "measurements");
  assert.ok(!values.includes("absent"));
  assert.ok(values.includes('"x",-0.19,"nm"\r\n'));
  assert.ok(values.endsWith('"y",0,"rad"\r\n'));
  observed.measurements = [];
  assert.equal(comparisonCsv(report, "measurements"), "");
  assert.equal(comparisonCsv(report, "evidence"), evidence);
  report.groups = [];
  assert.equal(comparisonCsv(report, "evidence"), "");
  assert.throws(
    () => comparisonCsv(report, "unknown"),
    /Unknown comparison table/,
  );
});

function exampleProperty() {
  const atoms = new Map(
    ["atom:10", "atom:1", "atom:4"].map((id, i) => [
      id,
      { id, element: i ? "C" : "S", isotope: i === 1 ? 13 : null },
    ]),
  );
  const ref = { owner: "test", id: "x", generation: "a" };
  const layer = {
    id: "reference",
    target: {
      documentId: "document",
      depictionGeneration: "drawing",
      context: {
        molecule: ref,
        preparation: ref,
        chemicalState: "state",
        structure: "structure",
      },
    },
    result: { ...ref, id: " =formula" },
    quantity: { field: "field", unit: "unit", record: { secret: "opaque" } },
    scale: { kind: "linear", domain: [-2, 0] },
    atoms: [
      {
        atomId: "atom:10",
        displayId: "display-E",
        providerIndex: 7,
        status: "present",
        recordIndex: 1,
        fraction: 1,
        formattedValue: "0.0000",
      },
      {
        atomId: "atom:1",
        displayId: "display-A",
        providerIndex: 10,
        status: "missing",
        reason: '@absent,"reason"',
      },
      {
        atomId: "atom:4",
        displayId: "display-B",
        providerIndex: 0,
        status: "present",
        recordIndex: 0,
        fraction: 0,
        formattedValue: "-2.0000",
      },
    ],
  };
  return { layer, atoms };
}

test("exact atom filters retain declared order and intersect availability", () => {
  const { layer, atoms } = exampleProperty();
  for (const [q, status, ids] of [
    ["atom:1", "", ["atom:1"]],
    ["10", "", ["atom:1"]],
    [" display-E ", "", ["atom:10"]],
    ["c", "", ["atom:1", "atom:4"]],
    ["S", "missing", []],
    ["", "present", ["atom:10", "atom:4"]],
    ["0", "", ["atom:4"]],
  ])
    assert.deepEqual(
      propertyRows(layer, atoms, q, status).map(({ atom }) => atom.id),
      ids,
    );
});

test("property CSV retains indices, scope, zero, opaque display precision and explicit absence", () => {
  const { layer, atoms } = exampleProperty();
  const csv = (q, status = "") =>
    propertyCsv(layer, propertyRows(layer, atoms, q, status));
  assert.equal(csv("not-found"), "");
  const full = csv("");
  assert.ok(!full.includes("opaque"));
  assert.ok(full.includes('"test","\' =formula","a","field","unit",3,3,'));
  assert.ok(
    full.includes(
      '"atom:4","C",,"display-B",0,"present",0,"\'-2.0000",,,0,-2,0',
    ),
  );
  assert.ok(
    full.includes(
      '"atom:1","C",13,"display-A",10,"missing",,,"\'@absent,""reason""",,,-2',
    ),
  );
  const row = csv("atom:10");
  assert.equal(row.split("\r\n").length, 3);
  assert.ok(
    row.includes(
      '3,1,"atom:10","S",,"display-E",7,"present",1,"0.0000",,,1,-2,0',
    ),
  );
  delete layer.scale;
  delete layer.atoms[0].fraction;
  layer.atoms[0].category = "light";
  assert.ok(csv("atom:10").endsWith(',"light",,,\r\n'));
});

test("very long result identities cannot expand into an unbounded repeated table", () => {
  const { layer, atoms } = exampleProperty();
  layer.result.generation = "x".repeat(100_000);
  const rows = propertyRows(layer, atoms, "", "present");
  assert.throws(() => propertyCsv(layer, Array(70).fill(rows[0])), RangeError);
  assert.ok(propertyCsv(layer, rows).includes(layer.result.generation));
});
