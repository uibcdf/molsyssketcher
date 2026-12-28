import assert from "node:assert/strict";
import test from "node:test";
import { interactionCsv } from "../examples/workspace-exports.mjs";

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
