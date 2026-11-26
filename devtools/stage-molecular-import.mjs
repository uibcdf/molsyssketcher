import { readFileSync, statSync } from "node:fs";
import { stageExample } from "./staged-example.mjs";

const [site, controls] = process.argv.slice(2);
if (
  !site ||
  !controls ||
  !statSync(controls).isFile() ||
  statSync(controls).size > 500_000
)
  throw Error("Supply a new site and bounded native import controls.");
stageExample(site, {
  kind: "molecular-import-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/molecular-import.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/molecular-import.mjs", import.meta.url),
    ),
    "provider-route.mjs": readFileSync(
      new URL("./source-preparation-route.mjs", import.meta.url),
    ),
    "controls.json": readFileSync(controls),
  },
});
