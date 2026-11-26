import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createInteractionDiagramController,
  describeInteractionPeptides,
  prepareInteractionDiagram,
} from "../dist/index.js";

const corpus = JSON.parse(
  readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
);

function control() {
  const { input } = corpus.cases.find(
    ({ id }) => id === "two-water-interface-centered",
  );
  const diagram = structuredClone(input);
  const { page } = diagram;
  const native = page.native.page;
  native.source_id = "contract-test";
  native.parameters = {
    ...native.parameters,
    source_revision: page.analysis.generation,
    chemical_state_index: 0,
  };
  native.software.molsysmt = "contract-test";
  const groupIndex = 13;
  const parentIndex = 0;
  diagram.peptideDetails = {
    schemaVersion: 1,
    method: "molsysmt.chemical_states.get_peptide_termini",
    sourceId: native.source_id,
    sourceRevision: page.analysis.generation,
    sourceFrame: native.structure_source_indices[page.structureIndex],
    chemicalStateIndex: native.parameters.chemical_state_index,
    molsysmtVersion: native.software.molsysmt,
    parents: [
      {
        parentIndex,
        chainIndex: 3,
        groups: [
          {
            sourceIndex: groupIndex,
            name: "TEST",
            atoms: page.correspondence.atoms
              .filter((atom) => atom.parentIndex === parentIndex)
              .map(({ sourceIndex, atomId }) => ({
                sourceIndex,
                atomId,
                name: atomId,
              })),
          },
        ],
        backboneGroups: [groupIndex],
        backbone: {
          kind: "linear",
          n: { groupIndex, capped: true },
          c: { groupIndex, capped: false },
        },
        evidence: {
          connectivityCompleteness: "complete",
          untypedStoredBonds: 0,
        },
      },
    ],
  };
  return diagram;
}

test("accepted peptide details remain immutable and expose the owner endpoint flags", () => {
  const diagram = control();
  const accepted = prepareInteractionDiagram(diagram);
  assert.deepEqual(accepted.peptideDetails, diagram.peptideDetails);
  const [label] = describeInteractionPeptides(accepted);
  assert.match(label, /N end capped · C end free · TEST 13/);
  diagram.peptideDetails.parents[0].backbone.n.capped = false;
  assert.ok(
    Object.isFrozen(accepted.peptideDetails.parents[0].groups[0].atoms),
  );
  assert.deepEqual(describeInteractionPeptides(accepted), [label]);
});

test("wrong native scopes, incomplete mappings and ambiguous endpoint declarations refuse", () => {
  for (const mutate of [
    (p) => (p.sourceId += "-foreign"),
    (p) => (p.sourceRevision += "-foreign"),
    (p) => p.sourceFrame++,
    (p) => p.chemicalStateIndex++,
    (p) => (p.molsysmtVersion += "-foreign"),
    (p) => p.parents[0].groups[0].atoms[0].sourceIndex++,
    (p) => p.parents[0].groups[0].atoms.push(p.parents[0].groups[0].atoms[0]),
    (p) => p.parents[0].groups[0].atoms.pop(),
    (p) => p.parents[0].backbone.n.groupIndex++,
    (p) => p.parents[0].backboneGroups.push(13),
    (p) => (p.parents[0].backbone.kind = "cyclic"),
    (p) =>
      (p.parents[0].backbone = { kind: "unassessed", reason: "missing link" }),
  ]) {
    const diagram = control();
    mutate(diagram.peptideDetails);
    assert.throws(() => prepareInteractionDiagram(diagram), {
      code: "invalid-input",
      message: /Peptide detail/,
    });
  }
});

test("unassessed source-only detail publishes no endpoints and preserves accepted state on error", async () => {
  const diagram = control();
  diagram.schemaVersion = 2;
  const [parent] = diagram.parents;
  diagram.parents[0] = {
    parentIndex: parent.parentIndex,
    label: parent.label,
    summary: {
      kind: "source-summary",
      atomIds: parent.molecule.atoms.map(({ id }) => id),
      reason: "Missing link",
      provenance: {},
    },
  };
  diagram.peptideDetails.parents[0].backbone = {
    kind: "unassessed",
    reason: "missing link",
  };
  const controller = createInteractionDiagramController({
    instanceId: "peptide",
  });
  const accepted = await controller.replace(diagram);
  assert.equal(accepted.status, "accepted");
  assert.match(
    describeInteractionPeptides(controller.state.accepted.document)[0],
    /Backbone unassessed · missing link · TEST 13 · Chemical detail unavailable/,
  );
  const previous = controller.state.accepted;
  diagram.peptideDetails.parents[0].backbone.n = {
    groupIndex: 13,
    capped: false,
  };
  const refused = await controller.replace(diagram);
  assert.equal(refused.status, "failed");
  assert.equal(controller.state.accepted, previous);
});
