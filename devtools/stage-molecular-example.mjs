import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import {
  prepareMolecularAtomLayer,
  prepareSuppliedMolecule,
} from "../dist/index.js";
import { stageExample } from "./staged-example.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { "atom-layer": { type: "string" } },
});
const [output, preparedPath, sourcePath, pointer, consumerPath] = positionals;
if (!output || !preparedPath || !sourcePath || !pointer)
  throw Error(
    "Usage: stage-molecular-example.mjs NEW_SITE PREPARED SOURCE JSON_POINTER [CONSUMER_CONTEXT] [--atom-layer LAYER]",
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
const atomLayer = values["atom-layer"]
  ? prepareMolecularAtomLayer(
      JSON.parse(bounded(values["atom-layer"])),
      document,
    )
  : null;
stageExample(destination, {
  kind: "molecular-source-example",
  files: {
    "index.html": readFileSync(
      join(root, "examples/source-linked-molecule.html"),
    ),
    "app.mjs": readFileSync(join(root, "examples/source-linked-molecule.mjs")),
    "README.md": readFileSync(join(root, "examples/SOURCE_LINKED_MOLECULE.md")),
    "document.json": JSON.stringify(document, null, 2) + "\n",
    "reference.json":
      JSON.stringify(prepared.reference ?? null, null, 2) + "\n",
    "source.json": source,
    ...(atomLayer && { "atom-layer.json": JSON.stringify(atomLayer) + "\n" }),
    "binding.json":
      JSON.stringify(
        {
          schemaVersion: 1,
          sourceReference: document.original.source,
          sourceSha256: hash(source),
          declarationPointer: pointer,
          consumerContext,
          ...(atomLayer && { atomLayer: true }),
          atomIdentityScope:
            "provider-interpreted retained SMILES; no CCD atom-name or 3D correspondence inferred",
        },
        null,
        2,
      ) + "\n",
  },
});
console.log(
  "Staged a source-linked molecular example; no public package was published.",
);
