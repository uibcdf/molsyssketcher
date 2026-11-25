import { readFileSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [site, input] = process.argv.slice(2);
if (!site || !input)
  throw Error(
    "Usage: stage-interaction-investigation.mjs NEW_SITE PREPARED_INPUTS",
  );
const raw = readFileSync(input);
if (raw.length > 1_000_000) throw Error("Use bounded investigation inputs.");
stageExample(site, {
  kind: "interaction-investigation-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/interaction-investigation.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/interaction-investigation.mjs", import.meta.url),
    ),
    "inputs.json": raw,
  },
});
