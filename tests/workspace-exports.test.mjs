import assert from "node:assert/strict";
import test from "node:test";
import {
  interactionCsv,
  comparisonCsv,
} from "../examples/workspace-exports.mjs";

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
