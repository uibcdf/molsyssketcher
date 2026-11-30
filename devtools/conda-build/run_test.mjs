import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Standalone installed-payload receiver: imports only files below the tested prefix.
const prefix = process.argv[2] ?? process.env.PREFIX;
const expectedVersion = process.argv[3] ?? process.env.PKG_VERSION;
assert.equal(expectedVersion?.trim(), expectedVersion);
assert.ok(prefix, "A test prefix is required.");
assert.match(
  expectedVersion ?? "",
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/,
);
const share = join(resolve(prefix), "share");
const directory = join(share, "molsyssketcher");
assert.ok(
  lstatSync(share).isDirectory() && lstatSync(directory).isDirectory(),
  "The installed resource root must use real directories.",
);
const rootFiles = ["LICENSE", "README.md", "package.json"];
const rootEntries = readdirSync(directory, { withFileTypes: true });
assert.deepEqual(
  rootEntries.map(({ name }) => name).sort(),
  [...rootFiles, "asset-manifest.json", "dist"].sort(),
  "The installed resource root has missing or unlisted entries.",
);
assert.ok(
  rootEntries.every((entry) =>
    entry.name === "dist" ? entry.isDirectory() : entry.isFile(),
  ),
  "The installed resource root must use regular files and directories.",
);
const modules = readdirSync(join(directory, "dist"), { withFileTypes: true });
assert.ok(
  modules.every(
    (entry) => entry.isFile() && /^[a-z-]+\.(js|d\.ts)$/.test(entry.name),
  ),
  "The module directory must contain regular ESM and declaration files.",
);
const payload = [...rootFiles, ...modules.map(({ name }) => `dist/${name}`)];
for (const publicEntry of ["dist/index.js", "dist/index.d.ts"])
  assert.ok(payload.includes(publicEntry), `Missing installed ${publicEntry}.`);
const metadata = JSON.parse(
  readFileSync(join(directory, "package.json"), "utf8"),
);
const manifest = JSON.parse(
  readFileSync(join(directory, "asset-manifest.json"), "utf8"),
);
assert.equal(metadata.name, "@uibcdf/molsyssketcher");
assert.equal(metadata.version, expectedVersion);
assert.equal(metadata.license, "MIT");
assert.equal(metadata.type, "module");
assert.equal(metadata.devDependencies, undefined);
assert.equal(metadata.types, "./dist/index.d.ts");
assert.equal(metadata.exports?.["."]?.types, "./dist/index.d.ts");
assert.equal(metadata.exports?.["."]?.import, "./dist/index.js");
assert.equal(manifest.package, "molsyssketcher");
assert.equal(manifest.version, expectedVersion);
assert.equal(manifest.schemaVersion, 1);
assert.ok(Array.isArray(manifest.files));
assert.deepEqual(
  manifest.files.map(({ path }) => path).sort(),
  payload.sort(),
  "The asset manifest must list the complete installed payload once.",
);
for (const file of manifest.files) {
  assert.equal(
    createHash("sha256")
      .update(readFileSync(join(directory, file.path)))
      .digest("hex"),
    file.sha256,
  );
}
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
