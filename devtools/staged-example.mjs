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
export function stageExample(output, { kind, files }) {
  const root = resolve(import.meta.dirname, ".."),
    destination = resolve(output);
  if (existsSync(destination))
    throw Error("Refusing to overwrite an existing site.");
  if (
    ![
      "molecular-source-example",
      "interaction-navigation-example",
      "linked-interaction-example",
    ].includes(kind)
  )
    throw Error("Unsupported example profile.");
  for (const name of Object.keys(files))
    if (
      name.includes("/") ||
      [".", "..", "server.mjs", "handoff-manifest.json", ""].includes(name)
    )
      throw Error("Use explicit top-level example files.");
  const version = JSON.parse(readFileSync(join(root, "package.json"))).version;
  mkdirSync(dirname(destination), { recursive: true });
  mkdirSync(destination, { mode: 0o700 });
  try {
    execFileSync(
      process.execPath,
      [
        join(root, "devtools/stage-conda-assets.mjs"),
        join(destination, "assets"),
        version,
      ],
      { stdio: "inherit" },
    );
    for (const [name, data] of Object.entries(files))
      writeFileSync(join(destination, name), data);
    writeFileSync(
      join(destination, "server.mjs"),
      readFileSync(join(root, "devtools/serve-staged-example.mjs")),
    );
    const assetsRoot = "assets/share/molsyssketcher",
      assets = JSON.parse(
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
        sha256: createHash("sha256")
          .update(readFileSync(join(destination, path)))
          .digest("hex"),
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
