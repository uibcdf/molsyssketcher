import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { stageExample } from "./staged-example.mjs";

const root = resolve(import.meta.dirname, "..");
const temporary = mkdtempSync(join(tmpdir(), "molsyssketcher-conda-layout-"));
const version = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;
const recipeTest = join(root, "devtools/conda-build/run_test.mjs");
const preparedTest = join(root, "devtools/conda-build/receive-prepared.mjs");

function checkRefusal(relocated, name, change, diagnostic) {
  const fixture = join(temporary, name);
  cpSync(relocated, fixture, { recursive: true });
  const resources = join(fixture, "share", "molsyssketcher");
  const manifestPath = join(resources, "asset-manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  change(resources, manifest);
  writeFileSync(manifestPath, JSON.stringify(manifest) + "\n");
  const consumers = [
    [recipeTest, fixture, version],
    [preparedTest, fixture, "unused-bts.json", "unused-linked.json"],
  ];
  for (const command of consumers) {
    const result = spawnSync(process.execPath, command, {
      cwd: temporary,
      encoding: "utf8",
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 1, `Expected installed refusal for ${name}.`);
    assert.match(result.stderr, diagnostic);
  }
  const site = join(temporary, `site-${name}`);
  assert.throws(
    () =>
      stageExample(site, {
        kind: "workspace-example",
        files: { "index.html": "<title>Resource receiver</title>" },
        installedPrefix: fixture,
      }),
    diagnostic,
  );
  assert.equal(existsSync(site), false, `Expected no staged site for ${name}.`);
}

try {
  const prefix = join(temporary, "prefix");
  execFileSync(
    process.execPath,
    [join(root, "devtools/stage-conda-assets.mjs"), prefix, version],
    { stdio: "inherit" },
  );
  const relocated = join(temporary, "relocated-prefix");
  renameSync(prefix, relocated);
  execFileSync(process.execPath, [recipeTest, relocated, version], {
    cwd: temporary,
    stdio: "inherit",
  });
  const installedNamespace = join(temporary, "node_modules", "@uibcdf");
  mkdirSync(installedNamespace, { recursive: true });
  symlinkSync(
    join(relocated, "share", "molsyssketcher"),
    join(installedNamespace, "molsyssketcher"),
    "junction",
  );
  writeFileSync(
    join(temporary, "consumer.mts"),
    `import {
  createSketcherWorkspace,
  type PreparedMolecule,
  type SketcherWorkspaceSnapshot,
} from "@uibcdf/molsyssketcher";

export function reopen(host: HTMLDivElement, snapshot: SketcherWorkspaceSnapshot) {
  return createSketcherWorkspace(host, { instanceId: "installed-types" }).replace(snapshot);
}

export function source(molecule: PreparedMolecule) {
  // @ts-expect-error The source declaration is immutable.
  molecule.original.data = "replacement";
  return molecule.original.source;
}
`,
  );
  execFileSync(
    process.execPath,
    [
      join(root, "node_modules", "typescript", "bin", "tsc"),
      "--strict",
      "--module",
      "NodeNext",
      "--target",
      "ES2022",
      "--noEmit",
      "consumer.mts",
    ],
    { cwd: temporary, stdio: "inherit" },
  );
  const inventory =
    /The asset manifest must list the complete installed payload once/;
  checkRefusal(
    relocated,
    "omitted-entry",
    (_path, manifest) => {
      manifest.files = manifest.files.filter(
        ({ path }) => path !== "dist/index.js",
      );
    },
    inventory,
  );
  checkRefusal(
    relocated,
    "duplicate-member",
    (_path, manifest) => {
      manifest.files.push(manifest.files[0]);
    },
    inventory,
  );
  checkRefusal(
    relocated,
    "unlisted-resource",
    (path) => {
      writeFileSync(join(path, "dist", "extra.d.ts"), "export {};\n");
    },
    inventory,
  );
  checkRefusal(
    relocated,
    "linked-member",
    (path) => {
      const readme = join(path, "README.md");
      rmSync(readme);
      symlinkSync(
        join(relocated, "share", "molsyssketcher", "README.md"),
        readme,
      );
    },
    /The installed resource root must use regular files and directories/,
  );
  checkRefusal(
    relocated,
    "missing-readme",
    (path) => {
      rmSync(join(path, "README.md"));
    },
    /The installed resource root has missing or unlisted entries/,
  );
  checkRefusal(
    relocated,
    "changed-declaration",
    (path) => {
      writeFileSync(join(path, "dist", "index.d.ts"), "export {};\n");
    },
    /Installed resource digest mismatch/,
  );
  checkRefusal(
    relocated,
    "unpaired-declaration",
    (path, manifest) => {
      const missing = "dist/workspace.d.ts";
      rmSync(join(path, missing));
      manifest.files = manifest.files.filter(({ path }) => path !== missing);
    },
    /Missing installed dist\/workspace\.d\.ts for dist\/workspace\.js/,
  );
  checkRefusal(
    relocated,
    "unpaired-module",
    (path, manifest) => {
      const missing = "dist/workspace.js";
      rmSync(join(path, missing));
      manifest.files = manifest.files.filter(({ path }) => path !== missing);
    },
    /Missing installed dist\/workspace\.js for dist\/workspace\.d\.ts/,
  );
  checkRefusal(
    relocated,
    "missing-public-types",
    (path, manifest) => {
      const missing = new Set(["dist/types.js", "dist/types.d.ts"]);
      for (const member of missing) rmSync(join(path, member));
      manifest.files = manifest.files.filter(({ path }) => !missing.has(path));
    },
    /Missing installed dist\/types\.d\.ts/,
  );
  checkRefusal(
    relocated,
    "wrong-export",
    (path, manifest) => {
      const metadataPath = join(path, "package.json");
      const metadata = JSON.parse(readFileSync(metadataPath, "utf8"));
      metadata.exports["."].import = "./dist/documents.js";
      const bytes = JSON.stringify(metadata) + "\n";
      writeFileSync(metadataPath, bytes);
      manifest.files.find(({ path }) => path === "package.json").sha256 =
        createHash("sha256").update(bytes).digest("hex");
    },
    /dist\/documents\.js/,
  );
  console.log(
    "Conda staged prefix, relocation and TypeScript consumer checks passed.",
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
