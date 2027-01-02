import { readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { prepareSketcherWorkspaceSnapshot } from "../dist/index.js";
import { DIAGRAM_ROUTING } from "../dist/interaction-layout.js";
import { stageExample } from "./staged-example.mjs";

const {
  positionals: [site, prepared, ...extra],
  values: {
    snapshots,
    editor,
    systems,
    viewer,
    "participant-review": review,
    "verify-quantities": verify,
  },
} = parseArgs({
  allowPositionals: true,
  options: {
    snapshots: { type: "boolean" },
    editor: { type: "boolean" },
    systems: { type: "boolean" },
    viewer: { type: "boolean" },
    "verify-quantities": { type: "boolean" },
    "participant-review": { type: "string" },
  },
});
if (review !== undefined && (!review || !snapshots))
  throw Error("Use --participant-review CASES with --snapshots.");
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
let html = readFileSync(
  new URL("../examples/workspace.html", import.meta.url),
  "utf8",
);
if (review) {
  const { participantReview } = await import("./participant-review.mjs");
  Object.assign(samples, participantReview(review));
}
// A site staged from saved snapshots can already contain these pairs.
// Keep the Examples menu in sync with the starting page in either case.
const comparisons = [
  ["1iep-bts", "1IEP · independent BTS"],
  ["1iep-sti", "1IEP · ligand STI"],
  ["1brs-bts", "1BRS · independent BTS"],
  ["1brs-arg", "1BRS · barnase ARG A83"],
  ["1brs-asp", "1BRS · barstar ASP D39"],
].filter(([key]) => Object.hasOwn(samples, key));
if (comparisons.length) {
  const options = comparisons.map(([key, title]) => {
    prepareSketcherWorkspaceSnapshot(samples[key]);
    return `          <option value="${key}">${title}</option>`;
  });
  html = html.replace(
    /(<select id="sample">[\s\S]*?)<\/select>/u,
    `$1<optgroup label="Compare prepared workspaces">
${options.join("\n")}
        </optgroup>
      </select>`,
  );
}
const viewerAssets = {};
if (viewer) {
  if (!systems) throw Error("Use --viewer with --systems.");
  const runtime = execFileSync(
    "python",
    [
      "-I",
      "-B",
      "-c",
      'from importlib.util import find_spec; from pathlib import Path; print(Path(find_spec("molsysviewer").origin).with_name("viewer.js"))',
    ],
    { encoding: "utf8" },
  ).trim();
  if (!statSync(runtime).isFile() || statSync(runtime).size > 12 * 1024 ** 2)
    throw Error("Expected the local MolSysViewer runtime.");
  viewerAssets["viewer.js"] = readFileSync(runtime);
  const digest = createHash("sha256")
    .update(viewerAssets["viewer.js"])
    .digest("hex");
  html = html
    .replace("object-src 'none'", "object-src 'none'; frame-src 'self'")
    .replace(
      "<title>",
      `<meta name="system-viewer" content="${digest}" /><title>`,
    );
  for (const name of ["structure.html", "structure.mjs"])
    viewerAssets[name] = readFileSync(
      new URL("../examples/linked/" + name, import.meta.url),
    );
  viewerAssets["system-viewer.mjs"] = readFileSync(
    new URL("../examples/system-viewer.mjs", import.meta.url),
  );
}
if (systems)
  html = html
    .replace(
      "<title>",
      '<meta name="system-inventory" content="molsysmt" /><title>',
    )
    .replace("Open workspace or view", "Open workspace, view or session");
if (verify)
  html = html.replace(
    "<title>",
    '<meta name="verify-quantities" content="pyunitwizard" /><title>',
  );
stageExample(site, {
  kind: "workspace-example",
  includeServer: !snapshots || editor || !!review || verify || systems,
  files: {
    ...viewerAssets,
    "index.html": editor
      ? html.replace(
          "<title>",
          '<meta name="molecular-draft-provider" content="rdkit" />\n  <title>',
        )
      : html,
    "app.mjs": readFileSync(
      new URL("../examples/workspace.mjs", import.meta.url),
    ),
    "workspace-comparison.mjs": readFileSync(
      new URL("../examples/workspace-comparison.mjs", import.meta.url),
    ),
    "workspace-notes.mjs": readFileSync(
      new URL("../examples/workspace-notes.mjs", import.meta.url),
    ),
    "workspace-contact.mjs": readFileSync(
      new URL("../examples/workspace-contact.mjs", import.meta.url),
    ),
    "workspace-detail.mjs": readFileSync(
      new URL("../examples/workspace-detail.mjs", import.meta.url),
    ),
    "workspace-annotations.mjs": readFileSync(
      new URL("../examples/workspace-annotations.mjs", import.meta.url),
    ),
    "workspace-figure.mjs": readFileSync(
      new URL("../examples/workspace-figure.mjs", import.meta.url),
    ),
    "workspace-exports.mjs": readFileSync(
      new URL("../examples/workspace-exports.mjs", import.meta.url),
    ),
    "deposited-boundaries.mjs": readFileSync(
      new URL("../examples/deposited-boundaries.mjs", import.meta.url),
    ),
    "samples.json":
      snapshots && !editor && !review ? raw : JSON.stringify(samples) + "\n",
    ...(editor && {
      "draft-editor.mjs": readFileSync(
        new URL("../examples/workspace-draft.mjs", import.meta.url),
      ),
    }),
    ...((systems || editor || verify) && {
      "workspace-provider.mjs": readFileSync(
        new URL("../examples/workspace-provider.mjs", import.meta.url),
      ),
    }),
    ...(systems && {
      "system-session.mjs": readFileSync(
        new URL("../examples/system-session.mjs", import.meta.url),
      ),
      "system-presence.mjs": readFileSync(
        new URL("../examples/system-presence.mjs", import.meta.url),
      ),
      "system-links.mjs": readFileSync(
        new URL("../examples/system-links.mjs", import.meta.url),
      ),
      "system-molecules.mjs": readFileSync(
        new URL("../examples/system-molecules.mjs", import.meta.url),
      ),
      "system-catalogue.mjs": readFileSync(
        new URL("../examples/system-catalogue.mjs", import.meta.url),
      ),
    }),
    ...((editor || verify || systems) && {
      "provider-route.mjs": readFileSync(
        new URL("./source-preparation-route.mjs", import.meta.url),
      ),
    }),
  },
});
