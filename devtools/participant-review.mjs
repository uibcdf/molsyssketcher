// Fixed comparisons for the workspace design review. No provider calls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  buildInteractionTopology,
  prepareSketcherWorkspaceSnapshot,
  sameMolecularContext,
} from "../dist/index.js";

const receipt = JSON.parse(
  readFileSync(
    new URL(
      "../devguide/evidence/guided_workspace_review_20261201.json",
      import.meta.url,
    ),
  ),
);

function reference(directory, name) {
  const path = join(directory, name);
  const info = statSync(path);
  assert(info.isFile() && info.size <= 1_000_000);
  const bytes = readFileSync(path);
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    receipt.archive.retainedScientificInputs[`cases/${name}`],
    `Unexpected review input ${name}`,
  );
  const pair = prepareSketcherWorkspaceSnapshot(JSON.parse(bytes));
  const { document } = pair.molecular;
  assert.equal(document.context.molecule.id, "BTS");
  assert(
    !pair.interaction.document.page.document.parents.some((parent) =>
      sameMolecularContext(document.context, parent),
    ),
  );
  return pair;
}

function withParticipant(pair, occurrenceIndex, role, expectedAtoms) {
  const { page, parents } = pair.interaction.document;
  const topology = buildInteractionTopology(page, {
    instanceId: "participant-review",
    generation: 1,
  });
  const observation = topology.observations.find(
    (row) => row.occurrenceIndex === occurrenceIndex,
  );
  const matches = observation.participants.filter((row) => row.role === role);
  assert.equal(matches.length, 1);
  const { atoms } = matches[0];
  assert.deepEqual(
    atoms.map((atom) => atom.atomId),
    expectedAtoms,
  );
  const { parentIndex } = atoms[0];
  assert(atoms.every((atom) => atom.parentIndex === parentIndex));
  const parent = parents.find((entry) => entry.parentIndex === parentIndex);
  assert(parent.molecule, "A source summary cannot provide a drawing.");
  assert(
    sameMolecularContext(
      parent.molecule.context,
      page.document.parents[parentIndex],
    ),
  );
  assert.throws(
    () =>
      prepareSketcherWorkspaceSnapshot({
        ...pair,
        molecular: { ...pair.molecular, document: parent.molecule },
      }),
    "The BTS overlays must be refused on a different molecule.",
  );
  const paired = prepareSketcherWorkspaceSnapshot({
    ...pair,
    molecular: {
      ...pair.molecular,
      document: parent.molecule,
      atomLayer: null,
      annotations: null,
    },
  });
  const reopened = prepareSketcherWorkspaceSnapshot(
    JSON.parse(JSON.stringify(paired)),
  );
  assert.deepEqual(reopened, paired);
  assert.deepEqual(reopened.interaction, pair.interaction);
  return paired;
}

export function participantReview(directory) {
  const ligand = reference(directory, "1iep-directed.workspace.json");
  const ionic = reference(directory, "1brs-ionic.workspace.json");
  assert.deepEqual(
    ligand.interaction.document.parents
      .filter((entry) => entry.summary)
      .map((entry) => entry.label),
    ["MET 318 · chain A", "ASP 381 · chain A"],
  );
  const sti = withParticipant(ligand, 3, "acceptor", ["atom:4"]);
  assert.deepEqual(withParticipant(ligand, 4, "acceptor", ["atom:35"]), sti);
  const arg = withParticipant(ionic, 0, "positive", ["NE", "CZ", "NH1", "NH2"]);
  const asp = withParticipant(ionic, 0, "negative", ["CG", "OD1", "OD2"]);
  assert.equal(
    asp.molecular.document.atoms.find((atom) => atom.id === "OD1")
      .providerIndex,
    17,
  );
  return {
    "1iep-bts": ligand,
    "1iep-sti": sti,
    "1brs-bts": ionic,
    "1brs-arg": arg,
    "1brs-asp": asp,
  };
}
