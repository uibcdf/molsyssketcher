import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { stageExample } from "./staged-example.mjs";
const [output] = process.argv.slice(2);
if (!output) throw Error("Usage: stage-interaction-example.mjs NEW_SITE");
const root = resolve(import.meta.dirname, "..");
let html = readFileSync(
  join(root, "examples/interaction-gallery.html"),
  "utf8",
);
for (const [from, to] of [
  [
    'from "/dist/index.js"',
    'from "./assets/share/molsyssketcher/dist/index.js"',
  ],
  ['"/tests/data/interaction-diagrams.json"', '"./diagrams.json"'],
  ['"/tests/data/real-interface.json"', '"./real-interface.json"'],
  [
    '<a href="/">Molecular gallery</a>',
    "<span>Standalone interaction gallery</span>",
  ],
]) {
  if (html.split(from).length !== 2)
    throw Error("Review the finite gallery staging paths.");
  html = html.replace(from, to);
}
const scripts = [
  ...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g),
];
if (scripts.length !== 1)
  throw Error("Review the finite gallery module entry.");
html = html.replace(
  scripts[0][0],
  '<script type="module" src="./app.mjs"></script>',
);
stageExample(output, {
  kind: "interaction-navigation-example",
  files: {
    "index.html": html,
    "app.mjs": scripts[0][1],
    "real-interface.json": readFileSync(
      join(root, "tests/data/real-interface.json"),
    ),
    "diagrams.json": readFileSync(
      join(root, "tests/data/interaction-diagrams.json"),
    ),
  },
});
console.log(
  "Staged the finite interaction gallery; no public package was published.",
);
