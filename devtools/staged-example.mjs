// Shared developer staging of finite 2D examples; no production transport or release.
import { execFileSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import {
  readInstalledResources,
  resourceRoot,
} from "./conda-build/installed-resources.mjs";

const hash = (data) => createHash("sha256").update(data).digest("hex");

function stageInstalledResources(prefix, destination) {
  const { version, rawManifest, files } = readInstalledResources(prefix, {
    maxManifestBytes: 65_536,
    maxFiles: 128,
    maxResourceBytes: 262_144,
  });
  for (const [path, data] of files) {
    const target = join(destination, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }
  writeFileSync(join(destination, "asset-manifest.json"), rawManifest);
  return version;
}

export function stageExample(
  output,
  {
    kind,
    files,
    installedPrefix = process.env.MOLSYSSKETCHER_INSTALLED_PREFIX,
    includeServer = true,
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
    if (includeServer)
      writeFileSync(
        join(destination, "server.mjs"),
        readFileSync(join(root, "devtools/serve-staged-example.mjs")),
      );
    const assets = JSON.parse(
      readFileSync(join(destination, assetsRoot, "asset-manifest.json")),
    );
    const paths = [
      ...Object.keys(files),
      ...(includeServer ? ["server.mjs"] : []),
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
