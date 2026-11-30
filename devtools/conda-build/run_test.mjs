import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readInstalledResources } from "./installed-resources.mjs";

// Standalone installed-payload receiver: imports only files below the tested prefix.
const prefix = process.argv[2] ?? process.env.PREFIX;
const expectedVersion = process.argv[3] ?? process.env.PKG_VERSION;
assert.ok(prefix, "A test prefix is required.");
assert.ok(expectedVersion, "A test version is required.");
const { directory } = readInstalledResources(prefix, { expectedVersion });
const {
  createMolecularController,
  createInteractionController,
  createMolecularSvgView,
  createInteractionSvgView,
  createSketcherWorkspace,
  MolecularSvgView,
  InteractionSvgView,
  SketcherWorkspace,
  buildMolecularScene,
} = await import(pathToFileURL(join(directory, "dist/index.js")).href);
assert.equal(typeof createMolecularSvgView, "function");
assert.equal(typeof createInteractionSvgView, "function");
assert.equal(
  typeof createSketcherWorkspace,
  "function",
  "Missing installed createSketcherWorkspace factory",
);
assert.equal(typeof buildMolecularScene, "function");
for (const view of [MolecularSvgView, InteractionSvgView, SketcherWorkspace]) {
  for (const method of ["exportSnapshot", "replace"])
    assert.equal(
      typeof view.prototype[method],
      "function",
      `Missing installed ${view.name}.${method} method`,
    );
}
const molecular = createMolecularController({
  instanceId: "installed-molecular",
});
assert.equal((await molecular.replace({})).status, "failed");
const parent = {
  molecule: { owner: "synthetic", id: "molecule", generation: "1" },
  chemicalState: "0",
  structure: "0",
  preparation: { owner: "synthetic", id: "prep", generation: "1" },
};
for (const mode of ["ligand-centered", "interface-centered"]) {
  const diagram = createInteractionController({
    instanceId: `installed-${mode}`,
  });
  const result = await diagram.replace({
    schemaVersion: 1,
    kind: "interaction-document",
    id: "diagram",
    mode,
    parents: [parent],
    analyses: [
      {
        result: { owner: "synthetic", id: "analysis", generation: "1" },
        parents: [parent],
      },
    ],
  });
  assert.equal(result.status, "accepted");
  assert.equal(result.snapshot.document.mode, mode);
  diagram.dispose();
}
molecular.dispose();
console.log(
  `Installed asset identity/import checks passed: MolSysSketcher ${expectedVersion}`,
);
