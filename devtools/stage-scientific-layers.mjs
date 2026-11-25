import { readFileSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [site, input] = process.argv.slice(2);
if (!site || !input)
  throw Error("Usage: stage-scientific-layers.mjs NEW_SITE PREPARED_INPUTS");
const bytes = readFileSync(input);
if (bytes.length > 1_000_000)
  throw Error("Use bounded scientific layer inputs.");
stageExample(site, {
  kind: "scientific-layer-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/scientific-layers.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/scientific-layers.mjs", import.meta.url),
    ),
    "inputs.json": bytes,
  },
});
