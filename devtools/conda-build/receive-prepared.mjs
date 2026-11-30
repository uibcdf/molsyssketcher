import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readInstalledResources } from "./installed-resources.mjs";

const [prefix, ligandPath, linkedPath] = process.argv.slice(2);
assert.ok(
  prefix && ligandPath && linkedPath,
  "Expected PREFIX BTS_JSON LINKED_JSON.",
);
const { directory, version, rawManifest, files } =
  readInstalledResources(prefix);
const {
  buildMolecularScene,
  buildInteractionDiagramScene,
  hitTestMolecularScene,
  mapInteractionParticipantToViewer,
} = await import(pathToFileURL(join(directory, "dist/index.js")).href);
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const measure = (text, size) => ({
  x: 0,
  y: -size,
  width: text.length * size * 0.55,
  height: size,
});

const molecular = buildMolecularScene(read(ligandPath).document, measure, {
  instanceId: "installed-bts",
  generation: 1,
});
assert.equal(molecular.atoms.length, 17);
const atom = molecular.atoms[0];
const hit = hitTestMolecularScene(molecular, atom.position);
assert.equal(hit.kind, "atom");
assert.equal(hit.displayId, atom.displayId);

const { diagram, binding } = read(linkedPath);
const interaction = buildInteractionDiagramScene(diagram, measure, {
  instanceId: "installed-native",
  generation: 1,
});
const nativeObservations =
  interaction.document.page.native.page.occurrence_indices.length;
assert.equal(nativeObservations, 2);
assert.equal(interaction.incidences.length, 6);
const ordered = [...binding.atoms].sort(
  (a, b) => a.sourceIndex - b.sourceIndex,
);
assert.equal(ordered.length, 48);
assert.deepEqual(
  ordered.map((atom) => atom.viewerIndex),
  Array.from({ length: 48 }, (_, index) => 47 - index),
);
const row = interaction.incidences[0];
const sourceIndices = row.member.atoms.map(({ sourceIndex }) => sourceIndex);
assert.deepEqual(sourceIndices, [431]);
const expected = { status: "mapped", atomIndices: [29] };
assert.deepEqual(
  mapInteractionParticipantToViewer(
    interaction,
    row.id,
    binding,
    binding.target,
  ),
  expected,
);
const otherFrame = { ...binding.target, structureIndex: 1 };
assert.deepEqual(
  mapInteractionParticipantToViewer(interaction, row.id, binding, otherFrame),
  { status: "stale" },
);
console.log(
  JSON.stringify({
    state: "passed",
    molecularAtoms: molecular.atoms.length,
    nativeObservations,
    participantRows: interaction.incidences.length,
    sourceIndices,
    viewerIndices: expected.atomIndices,
    viewerAtoms: ordered.length,
    frameGuard: "stale",
    nodeVersion: process.versions.node,
    installedVersion: version,
    installedResourceFiles: files.size,
    resourceManifestSha256: createHash("sha256")
      .update(rawManifest)
      .digest("hex"),
  }),
);
