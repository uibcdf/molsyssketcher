import { readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { prepareSketcherWorkspaceSnapshot } from "../dist/index.js";
import { DIAGRAM_ROUTING } from "../dist/interaction-layout.js";
import { stageExample } from "./staged-example.mjs";

const {
  positionals: [site, prepared, ...extra],
  values: { snapshots, editor },
} = parseArgs({
  allowPositionals: true,
  options: { snapshots: { type: "boolean" }, editor: { type: "boolean" } },
});
if (
  !site ||
  !prepared ||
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
const samples = snapshots ? source : samplesFromLayers(source);
if (editor) {
  const { source: ethanol } = JSON.parse(
    readFileSync(
      new URL("../tests/data/editor-experiment.json", import.meta.url),
    ),
  );
  samples.ethanol = prepareSketcherWorkspaceSnapshot({
    ...samples.interface,
    molecular: {
      ...samples.interface.molecular,
      document: ethanol,
      atomLayer: null,
      annotations: null,
    },
  });
  const { cases: stereoControls } = JSON.parse(
    readFileSync(new URL("../tests/data/rdkit-prepared.json", import.meta.url)),
  );
  for (const id of ["tetra-a", "alkene-a"]) {
    const { document } = stereoControls.find((entry) => entry.id === id);
    samples[id] = prepareSketcherWorkspaceSnapshot({
      ...samples.ethanol,
      molecular: { ...samples.ethanol.molecular, document },
    });
  }
  const { source, page } = JSON.parse(
    readFileSync(
      new URL("../tests/data/editor-native-interactions.json", import.meta.url),
    ),
  );
  samples["ethanol-water"] = prepareSketcherWorkspaceSnapshot({
    ...samples.ethanol,
    molecular: { ...samples.ethanol.molecular, document: source },
    interaction: {
      schemaVersion: 3,
      kind: "interaction-diagram-snapshot",
      coordinateSystem: "nonphysical-drawing-units",
      routingAlgorithm: DIAGRAM_ROUTING.algorithm,
      pins: [],
      filter: { occurrenceIndices: null },
      presentation: { collapsedParents: [] },
      document: {
        schemaVersion: 2,
        kind: "interaction-diagram",
        id: page.document.id,
        page,
        parents: ["Ethanol", "Water"].map((label, parentIndex) => ({
          parentIndex,
          label,
          summary: {
            kind: "source-summary",
            atomIds: page.correspondence.atoms
              .filter((atom) => atom.parentIndex === parentIndex)
              .map((atom) => atom.atomId),
            reason:
              "Native participant identities in the ethanol–water test geometry.",
            provenance: { analysis: page.analysis },
          },
        })),
        composition: {
          mode: "interface-centered",
          left: [0],
          right: [1],
          mediators: [],
        },
        groups: [],
      },
    },
  });
}
const html = readFileSync(
  new URL("../examples/workspace.html", import.meta.url),
  "utf8",
);
stageExample(site, {
  kind: "workspace-example",
  includeServer: !snapshots || editor,
  files: {
    "index.html": editor
      ? html.replace(
          "<title>",
          '<meta name="molecular-draft-provider" content="rdkit" />\n  <title>',
        )
      : html,
    "app.mjs": readFileSync(
      new URL("../examples/workspace.mjs", import.meta.url),
    ),
    "deposited-boundaries.mjs": readFileSync(
      new URL("../examples/deposited-boundaries.mjs", import.meta.url),
    ),
    "samples.json": snapshots && !editor ? raw : JSON.stringify(samples) + "\n",
    ...(editor && {
      "draft-editor.mjs": readFileSync(
        new URL("../examples/workspace-draft.mjs", import.meta.url),
      ),
      "provider-route.mjs": readFileSync(
        new URL("./source-preparation-route.mjs", import.meta.url),
      ),
    }),
  },
});
