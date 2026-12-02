import { readFileSync, statSync } from "node:fs";
import { prepareSketcherWorkspaceSnapshot } from "../dist/index.js";
import { DIAGRAM_ROUTING } from "../dist/interaction-layout.js";
import { stageExample } from "./staged-example.mjs";

const [site, input, snapshotFile, ...extra] = process.argv.slice(2);
const snapshots = input === "--snapshots";
const prepared = snapshots ? snapshotFile : input;
if (
  !site ||
  !prepared ||
  (!snapshots && snapshotFile) ||
  extra.length ||
  !statSync(prepared).isFile() ||
  statSync(prepared).size > 1_000_000
)
  throw Error(
    "Supply a new site and prepared layers, or --snapshots and prepared workspace snapshots.",
  );

function samplesFromLayers({ molecular, diagrams }) {
  const { cases } = JSON.parse(
    readFileSync(new URL("../tests/data/real-interface.json", import.meta.url)),
  );
  const snapshot = (entry, schemaVersion, molecule = molecular) =>
    prepareSketcherWorkspaceSnapshot({
      schemaVersion: 1,
      kind: "sketcher-workspace-snapshot",
      molecular: {
        schemaVersion: 1,
        kind: "molecular-view-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        ...molecule,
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
  const layer = molecular.atomLayer;
  if (layer?.quantity.field === "atomic_mass") {
    const { field, unit } = layer.quantity;
    samples["missing-mass"] = snapshot({ document: cases[0].input }, 3, {
      ...molecular,
      atomLayer: {
        ...layer,
        id: "review-missing-mass",
        label: "Reference atomic mass (demonstration)",
        result: {
          owner: "molsyssketcher-example",
          id: "intentionally-unavailable-mass",
          generation: "1",
        },
        quantity: { field, unit, record: null },
        atoms: layer.atoms.map(({ atomId, displayId, providerIndex }) => ({
          atomId,
          displayId,
          providerIndex,
          status: "missing",
          reason: "Mass values are intentionally absent in this demonstration.",
        })),
      },
    });
  }
  return samples;
}

const raw = readFileSync(prepared);
const source = JSON.parse(raw);
if (snapshots) {
  for (const name of ["interface", "ligand", "historical"])
    prepareSketcherWorkspaceSnapshot(source[name]);
  if (Object.hasOwn(source, "missing-mass"))
    prepareSketcherWorkspaceSnapshot(source["missing-mass"]);
}
stageExample(site, {
  kind: "workspace-example",
  includeServer: !snapshots,
  files: {
    "index.html": readFileSync(
      new URL("../examples/workspace.html", import.meta.url),
    ),
    "app.mjs": readFileSync(
      new URL("../examples/workspace.mjs", import.meta.url),
    ),
    "deposited-boundaries.mjs": readFileSync(
      new URL("../examples/deposited-boundaries.mjs", import.meta.url),
    ),
    "samples.json": snapshots
      ? raw
      : JSON.stringify(samplesFromLayers(source)) + "\n",
  },
});
