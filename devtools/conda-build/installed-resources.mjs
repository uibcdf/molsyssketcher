import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { canonicalVersion } from "../version.mjs";

export const resourceRoot = "share/molsyssketcher";

function regularBytes(path, limit) {
  const stats = lstatSync(path);
  assert.ok(
    stats.isFile() && stats.size <= limit && realpathSync(path) === path,
    "Expected a bounded regular installed resource.",
  );
  return readFileSync(path);
}

/** Receive the exact installed resources before a test imports or copies them. */
export function readInstalledResources(
  prefix,
  {
    expectedVersion,
    maxManifestBytes = Infinity,
    maxFiles = Infinity,
    maxResourceBytes = Infinity,
  } = {},
) {
  const directory = join(realpathSync(prefix), resourceRoot);
  assert.ok(
    lstatSync(dirname(directory)).isDirectory() &&
      lstatSync(directory).isDirectory(),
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
    assert.ok(
      payload.includes(publicEntry),
      `Missing installed ${publicEntry}.`,
    );

  const rawManifest = regularBytes(
    join(directory, "asset-manifest.json"),
    maxManifestBytes,
  );
  const manifest = JSON.parse(rawManifest);
  assert.equal(manifest.package, "molsyssketcher");
  assert.equal(manifest.schemaVersion, 1);
  const version = canonicalVersion(manifest.version);
  if (expectedVersion !== undefined)
    assert.equal(version, canonicalVersion(expectedVersion));
  assert.ok(Array.isArray(manifest.files) && manifest.files.length <= maxFiles);
  assert.deepEqual(
    manifest.files.map(({ path }) => path).sort(),
    payload.sort(),
    "The asset manifest must list the complete installed payload once.",
  );
  const moduleNames = new Set(modules.map(({ name }) => name));
  // The public declarations re-export a module reached only by TypeScript.
  assert.ok(
    moduleNames.has("types.d.ts"),
    "Missing installed dist/types.d.ts.",
  );
  for (const name of moduleNames) {
    const counterpart = name.endsWith(".js")
      ? name.replace(/\.js$/u, ".d.ts")
      : name.replace(/\.d\.ts$/u, ".js");
    assert.ok(
      moduleNames.has(counterpart),
      `Missing installed dist/${counterpart} for dist/${name}.`,
    );
  }
  const files = new Map();
  for (const { path, sha256 } of manifest.files) {
    const bytes = regularBytes(join(directory, path), maxResourceBytes);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      sha256,
      "Installed resource digest mismatch.",
    );
    files.set(path, bytes);
  }
  const metadata = JSON.parse(files.get("package.json"));
  assert.equal(metadata.name, "@uibcdf/molsyssketcher");
  assert.equal(metadata.version, version);
  assert.equal(metadata.license, "MIT");
  assert.equal(metadata.type, "module");
  assert.equal(metadata.devDependencies, undefined);
  assert.equal(metadata.types, "./dist/index.d.ts");
  assert.equal(metadata.exports?.["."]?.types, "./dist/index.d.ts");
  assert.equal(metadata.exports?.["."]?.import, "./dist/index.js");
  return { directory, version, rawManifest, files };
}
