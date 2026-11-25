import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { stageExample } from "./staged-example.mjs";

const [model, owner, destination] = process.argv.slice(2);
if (!model || !owner || !destination)
  throw Error(
    "Supply prepared data, the MolSysViewer checkout and a new site directory.",
  );
const root = resolve(import.meta.dirname, "..");
const fixture = readFileSync(join(model, "linked.json"));
const assetPath = "molsysviewer/viewer.js";
const runtime = readFileSync(join(owner, assetPath));
const git = (...args) =>
  execFileSync("git", ["-C", owner, ...args], { encoding: "utf8" }).trim();
assert.equal(
  git("hash-object", assetPath),
  git("rev-parse", `HEAD:${assetPath}`),
  "Use the committed MolSysViewer runtime.",
);
assert.equal(
  createHash("sha256").update(runtime).digest("hex"),
  JSON.parse(fixture).runtime.sha256,
);
stageExample(destination, {
  kind: "linked-interaction-example",
  files: {
    "index.html": readFileSync(join(root, "examples/linked/index.html")),
    "linked.mjs": readFileSync(join(root, "examples/linked/linked.mjs")),
    "structure.html": readFileSync(
      join(root, "examples/linked/structure.html"),
    ),
    "structure.mjs": readFileSync(join(root, "examples/linked/structure.mjs")),
    "linked.json": fixture,
    "viewer.js": runtime,
  },
});
