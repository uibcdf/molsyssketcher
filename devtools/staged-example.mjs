// Shared developer staging of finite 2D examples; no production transport or release.
import { execFileSync } from "node:child_process";
import {
  lstatSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { canonicalVersion } from "./version.mjs";

const resourceRoot = "share/molsyssketcher";
const hash = (data) => createHash("sha256").update(data).digest("hex");
const regularBytes = (path, limit) => {
  const stats = lstatSync(path);
  if (!stats.isFile() || stats.size > limit || realpathSync(path) !== path)
    throw Error("Expected a bounded regular installed resource.");
  return readFileSync(path);
};

function stageInstalledResources(prefix, destination) {
  const source = join(realpathSync(prefix), resourceRoot);
  const rawManifest = regularBytes(join(source, "asset-manifest.json"), 65_536);
  const manifest = JSON.parse(rawManifest);
  if (
    manifest.schemaVersion !== 1 ||
    manifest.package !== "molsyssketcher" ||
    !Array.isArray(manifest.files) ||
    manifest.files.length > 128
  )
    throw Error("Expected the installed MolSysSketcher resource manifest.");

  const version = canonicalVersion(manifest.version);
  const paths = new Set();
  for (const { path, sha256 } of manifest.files) {
    if (
      !/^(dist\/[a-z-]+\.(js|d\.ts)|LICENSE|README\.md|package\.json)$/u.test(
        path,
      ) ||
      paths.has(path)
    )
      throw Error("Invalid installed resource path.");
    const data = regularBytes(join(source, path), 262_144);
    if (hash(data) !== sha256)
      throw Error("Installed resource digest mismatch.");
    const target = join(destination, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
    paths.add(path);
  }
  for (const path of ["dist/index.js", "dist/index.d.ts", "package.json"]) {
    if (!paths.has(path)) throw Error("Missing installed public entry.");
  }
  const metadata = JSON.parse(readFileSync(join(destination, "package.json")));
  if (
    metadata.name !== "@uibcdf/molsyssketcher" ||
    metadata.version !== version ||
    metadata.type !== "module" ||
    metadata.exports?.["."]?.import !== "./dist/index.js" ||
    metadata.exports?.["."]?.types !== "./dist/index.d.ts"
  )
    throw Error("Installed package and public entry identities differ.");
  writeFileSync(join(destination, "asset-manifest.json"), rawManifest);
  return version;
}

export function stageExample(
  output,
  {
    kind,
    files,
    installedPrefix = process.env.MOLSYSSKETCHER_INSTALLED_PREFIX,
  },
) {
  const root = resolve(import.meta.dirname, ".."),
    destination = resolve(output);
  if (existsSync(destination))
    throw Error("Refusing to overwrite an existing site.");
  if (
    ![
      "molecular-source-example",
      "interaction-navigation-example",
      "linked-interaction-example",
      "frame-latency-example",
      "scientific-layer-example",
      "interaction-investigation-example",
      "molecular-reading-example",
      "molecular-import-example",
      "ligand-contact-example",
      "interface-surface-example",
      "peptide-interface-example",
      "open-fragments-example",
      "workspace-example",
      "editor-draft-experiment",
    ].includes(kind)
  )
    throw Error("Unsupported example profile.");
  for (const name of Object.keys(files))
    if (
      name.includes("/") ||
      [".", "..", "server.mjs", "handoff-manifest.json", ""].includes(name)
    )
      throw Error("Use explicit top-level example files.");
  const assetsRoot = `assets/${resourceRoot}`;
  mkdirSync(dirname(destination), { recursive: true });
  mkdirSync(destination, { mode: 0o700 });
  try {
    let version;
    if (installedPrefix) {
      version = stageInstalledResources(
        installedPrefix,
        join(destination, assetsRoot),
      );
    } else {
      version = JSON.parse(readFileSync(join(root, "package.json"))).version;
      execFileSync(
        process.execPath,
        [
          join(root, "devtools/stage-conda-assets.mjs"),
          join(destination, "assets"),
          version,
        ],
        { stdio: "inherit" },
      );
    }
    for (const [name, data] of Object.entries(files))
      writeFileSync(join(destination, name), data);
    writeFileSync(
      join(destination, "server.mjs"),
      readFileSync(join(root, "devtools/serve-staged-example.mjs")),
    );
    const assets = JSON.parse(
      readFileSync(join(destination, assetsRoot, "asset-manifest.json")),
    );
    const paths = [
      ...Object.keys(files),
      "server.mjs",
      `${assetsRoot}/asset-manifest.json`,
      ...assets.files.map((f) => `${assetsRoot}/${f.path}`),
    ];
    const manifest = {
      schemaVersion: 1,
      kind,
      version,
      module: `${assetsRoot}/dist/index.js`,
      files: paths.sort().map((path) => ({
        path,
        sha256: hash(readFileSync(join(destination, path))),
      })),
    };
    writeFileSync(
      join(destination, "handoff-manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    return manifest;
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
}
