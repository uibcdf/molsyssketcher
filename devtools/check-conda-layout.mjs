import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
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
    "Conda prefix-layout/relocation checks passed; no Conda archive was built or installed.",
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
