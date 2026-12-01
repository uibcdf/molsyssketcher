import { readFileSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [site, input, mode] = process.argv.slice(2);
if (!site || !input || (mode !== undefined && mode !== "--verify-quantities"))
  throw Error(
    "Usage: stage-interaction-investigation.mjs NEW_SITE PREPARED_INPUTS [--verify-quantities]",
  );
const raw = readFileSync(input);
if (raw.length > 1_000_000) throw Error("Use bounded investigation inputs.");
const supplied = JSON.parse(raw);
stageExample(site, {
  kind: "interaction-investigation-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/interaction-investigation.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/interaction-investigation.mjs", import.meta.url),
    ),
    "inputs.json": mode
      ? JSON.stringify({ ...supplied, verifyQuantities: true })
      : raw,
    ...(supplied.references && {
      "deposited-boundaries.mjs": readFileSync(
        new URL("../examples/deposited-boundaries.mjs", import.meta.url),
      ),
      "owner-references.mjs": readFileSync(
        new URL(
          "../examples/interaction-owner-references.mjs",
          import.meta.url,
        ),
      ),
    }),
    ...(mode && {
      "provider-route.mjs": readFileSync(
        new URL("./source-preparation-route.mjs", import.meta.url),
      ),
      "molecular.json": readFileSync(
        new URL("../examples/data/bts-prepared.json", import.meta.url),
      ),
    }),
  },
});
