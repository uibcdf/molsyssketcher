import { readFileSync, statSync } from "node:fs";
import { prepareSketcherWorkspaceSnapshot } from "../dist/index.js";
import { DIAGRAM_ROUTING } from "../dist/interaction-layout.js";
import { stageExample } from "./staged-example.mjs";

const [site, prepared] = process.argv.slice(2);
if (
  !site ||
  !prepared ||
  !statSync(prepared).isFile() ||
  statSync(prepared).size > 1_000_000
)
  throw Error(
    "Supply a new site and bounded prepared scientific-layer inputs.",
  );
const { molecular, diagrams } = JSON.parse(readFileSync(prepared));
const { cases } = JSON.parse(
  readFileSync(new URL("../tests/data/real-interface.json", import.meta.url)),
);
const snapshot = (entry, schemaVersion) =>
  prepareSketcherWorkspaceSnapshot({
    schemaVersion: 1,
    kind: "sketcher-workspace-snapshot",
    molecular: {
      schemaVersion: 1,
      kind: "molecular-view-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      ...molecular,
    },
    interaction: {
      schemaVersion,
      kind: "interaction-diagram-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      routingAlgorithm: DIAGRAM_ROUTING.algorithm,
      pins: [],
      filter: { occurrenceIndices: null },
      presentation: { collapsedParents: [] },
      ...entry,
    },
  });
const samples = {
  interface: snapshot(diagrams[0], 4),
  ligand: snapshot(diagrams[1], 4),
  historical: snapshot({ document: cases[0].input }, 3),
};
stageExample(site, {
  kind: "workspace-example",
  files: {
    "index.html": readFileSync(
      new URL("../examples/workspace.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/workspace.mjs", import.meta.url),
    ),
    "samples.json": JSON.stringify(samples) + "\n",
  },
});
