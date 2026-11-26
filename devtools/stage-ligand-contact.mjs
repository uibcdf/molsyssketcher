import { readFileSync, statSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [output, input] = process.argv.slice(2);
if (
  !output ||
  !input ||
  !statSync(input).isFile() ||
  statSync(input).size > 850_000
)
  throw Error("Supply a new site and the bounded 1IEP native observations.");
stageExample(output, {
  kind: "ligand-contact-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/ligand-contact.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/ligand-contact.mjs", import.meta.url),
    ),
    "inputs.json": readFileSync(input),
  },
});
