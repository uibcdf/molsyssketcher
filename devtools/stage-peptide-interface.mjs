import { readFileSync, statSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [output, input] = process.argv.slice(2);
if (
  !output ||
  !input ||
  !statSync(input).isFile() ||
  statSync(input).size > 2_000_000
)
  throw Error("Supply a new site and a bounded peptide interface input.");
stageExample(output, {
  kind: "peptide-interface-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/peptide-interface.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/peptide-interface.mjs", import.meta.url),
    ),
    "inputs.json": readFileSync(input),
  },
});
