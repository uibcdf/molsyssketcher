import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { prepareSuppliedMolecule } from "../dist/index.js";

const [output, preparedPath, sourcePath, pointer, consumerPath] =
  process.argv.slice(2);
if (!output || !preparedPath || !sourcePath || !pointer)
  throw Error(
    "Usage: stage-molecular-example.mjs NEW_SITE PREPARED SOURCE JSON_POINTER [CONSUMER_CONTEXT]",
  );
const root = resolve(import.meta.dirname, ".."),
  destination = resolve(output);
if (existsSync(destination))
  throw Error("Refusing to overwrite an existing site.");
const bounded = (path) => {
  const raw = readFileSync(path);
  if (raw.length > 1_000_000)
    throw Error(
      "Use a source/preparation within the 1,000,000-byte example limit.",
    );
  return raw;
};
const prepared = JSON.parse(bounded(preparedPath));
const document = prepareSuppliedMolecule(prepared.document);
const source = bounded(sourcePath);
const hash = (data) => createHash("sha256").update(data).digest("hex");
if (document.original.source.generation !== hash(source))
  throw Error(
    "This example requires the complete retained source SHA256 as its source generation.",
  );
if (!pointer.startsWith("/") || pointer.length > 4096)
  throw Error("Supply an explicit JSON declaration pointer.");
const parts = pointer.slice(1).split("/");
if (parts.length > 32 || parts.some((p) => /~(?![01])/u.test(p)))
  throw Error("Unsupported declaration pointer.");
let value = JSON.parse(source);
for (const part of parts) {
  const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
  if (!value || typeof value !== "object" || !Object.hasOwn(value, key))
    throw Error("The supplied source lacks the declared field.");
  value = value[key];
}
if (document.original.format !== "smiles" || value !== document.original.data)
  throw Error("The exact retained declaration and prepared original differ.");
const consumerContext = consumerPath ? JSON.parse(bounded(consumerPath)) : null;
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
  copyFileSync(
    join(root, "examples/source-linked-molecule.html"),
    join(destination, "index.html"),
  );
  copyFileSync(
    join(root, "examples/source-linked-molecule.mjs"),
    join(destination, "app.mjs"),
  );
  copyFileSync(
    join(root, "examples/SOURCE_LINKED_MOLECULE.md"),
    join(destination, "README.md"),
  );
  copyFileSync(
    join(root, "devtools/serve-molecular-example.mjs"),
    join(destination, "server.mjs"),
  );
  writeFileSync(
    join(destination, "document.json"),
    JSON.stringify(document, null, 2) + "\n",
  );
  writeFileSync(
    join(destination, "reference.json"),
    JSON.stringify(prepared.reference ?? null, null, 2) + "\n",
  );
  writeFileSync(join(destination, "source.json"), source);
  writeFileSync(
    join(destination, "binding.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        sourceReference: document.original.source,
        sourceSha256: hash(source),
        declarationPointer: pointer,
        consumerContext,
        atomIdentityScope:
          "provider-interpreted retained SMILES; no CCD atom-name or 3D correspondence inferred",
      },
      null,
      2,
    ) + "\n",
  );
  const assetsRoot = "assets/share/molsyssketcher";
  const assets = JSON.parse(
    readFileSync(join(destination, assetsRoot, "asset-manifest.json")),
  );
  const files = [
    "index.html",
    "app.mjs",
    "README.md",
    "server.mjs",
    "document.json",
    "reference.json",
    "source.json",
    "binding.json",
    `${assetsRoot}/asset-manifest.json`,
    ...assets.files.map((f) => `${assetsRoot}/${f.path}`),
  ];
  writeFileSync(
    join(destination, "handoff-manifest.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        kind: "molecular-source-example",
        version,
        module: `${assetsRoot}/dist/index.js`,
        files: files.sort().map((path) => ({
          path,
          sha256: hash(readFileSync(join(destination, path))),
        })),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Staged a source-linked molecular example; no public package was published.",
  );
} catch (error) {
  rmSync(destination, { recursive: true, force: true });
  throw error;
}
