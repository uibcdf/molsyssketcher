import { readFileSync, statSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [output, input] = process.argv.slice(2);
if (
  !output ||
  !input ||
  !statSync(input).isFile() ||
  statSync(input).size > 1_500_000
)
  throw Error("Supply a new site and a bounded deposited fragment input.");

stageExample(output, {
  kind: "open-fragments-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/open-fragments.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/open-fragments.mjs", import.meta.url),
    ),
    "inputs.json": readFileSync(input),
  },
});
