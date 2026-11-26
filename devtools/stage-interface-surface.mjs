import { readFileSync, statSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [output, input] = process.argv.slice(2);
if (
  !output ||
  !input ||
  !statSync(input).isFile() ||
  statSync(input).size > 300_000
)
  throw Error("Supply a new site and bounded BindingMT surface inputs.");
stageExample(output, {
  kind: "interface-surface-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/interface-surface.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/interface-surface.mjs", import.meta.url),
    ),
    "inputs.json": readFileSync(input),
  },
});
