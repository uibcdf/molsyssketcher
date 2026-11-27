import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { stageExample } from "./staged-example.mjs";
const root = resolve(import.meta.dirname, "..");
const [
  output,
  corpus = join(root, "tests/data/interaction-diagrams.json"),
  realCorpus = join(root, "tests/data/real-interface.json"),
] = process.argv.slice(2);
if (
  !output ||
  [corpus, realCorpus].some((path) => {
    const stats = statSync(path);
    return !stats.isFile() || stats.size > 3_000_000;
  })
)
  throw Error("Supply a new site and optional bounded diagram corpora.");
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
    "real-interface.json": readFileSync(realCorpus),
    "diagrams.json": readFileSync(corpus),
  },
});
console.log(
  "Staged the finite interaction gallery; no public package was published.",
);
