import {
  createInteractionInspector,
  createMolecularInspector,
  createSketcherWorkspace,
  inspectWorkspaceRelationship,
  interactionTypeLabel,
  isDraftInteractionHistorical,
  prepareSketcherWorkspaceDraftSnapshot,
  WORKSPACE_DRAFT_FILE_LIMIT,
} from "./assets/share/molsyssketcher/dist/index.js";
import { mountDepositedBoundaries } from "./deposited-boundaries.mjs";

const element = (id) => document.getElementById(id);
const host = element("workspace");
const status = element("status");
const workspace = createSketcherWorkspace(host, {
  instanceId: "review-workspace",
  molecular: { labelLayout: "fit" },
  rememberPrevious: true,
});
const response = await fetch("./samples.json");
if (!response.ok) throw Error("The prepared examples are unavailable.");
const samples = await response.json();
const draftEditor = document.querySelector(
  'meta[name="molecular-draft-provider"]',
)
  ? (await import("./draft-editor.mjs")).mountMolecularDraftEditor
  : null;
if (draftEditor) {
  element("sample").append(
    new Option("Ethanol · chemical editing", "ethanol"),
    new Option("Ethanol · water hydrogen bond", "ethanol-water"),
    new Option("Tetrahedral stereo · source review", "tetra-a"),
    new Option("Alkene stereo · source review", "alkene-a"),
  );
  element("open-draft-label").hidden = false;
}
if (samples["missing-mass"])
  element("sample").append(
    new Option("Missing mass demonstration", "missing-mass"),
  );
let controls = [];
let intent = 0;
let draftInteractionContext;
let mountedDraft;
let draftBeforeOpening;

function mountSourceLabels(
  molecularPanel,
  interactionPanel,
  molecular,
  interaction,
) {
  const moleculeTitle = document.createElement("h2");
  const diagramTitle = document.createElement("h2");
  const relationship = document.createElement("p");
  const analysis = document.createElement("p");
  relationship.className = analysis.className = "workspace-source";
  analysis.dataset.workspaceAnalysis = "";
  molecularPanel.prepend(moleculeTitle, relationship);
  interactionPanel.prepend(diagramTitle, analysis);

  let previousMolecule, previousDiagram;
  function refresh() {
    const molecule = molecular.state.accepted?.document;
    const accepted = interaction.state.accepted;
    const diagram = accepted?.document;
    if (molecule === previousMolecule && diagram === previousDiagram) return;
    previousMolecule = molecule;
    previousDiagram = diagram;
    moleculeTitle.textContent = molecule
      ? `Molecular View · ${molecule.context.molecule.id}`
      : "Molecular View";
    const page = diagram?.page;
    const families = new Set(
      accepted?.scene.topology.observations.map((row) => row.interactionType),
    );
    diagramTitle.textContent =
      families.size === 1
        ? `Interaction View · ${interactionTypeLabel([...families][0])}`
        : "Interaction View";
    analysis.textContent = page
      ? `${page.analysis.id} · Structure ${page.structureIndex}`
      : "No current diagram";
    if (!molecule || !diagram) {
      relationship.dataset.workspaceRelationship = "unavailable";
      relationship.textContent = molecule
        ? "No current diagram"
        : "No current molecule";
      return;
    }
    const match = inspectWorkspaceRelationship(molecule, diagram);
    relationship.dataset.workspaceRelationship = match.kind;
    relationship.textContent = {
      independent: "Independent reference",
      "different-context":
        "Independent reference · Different molecular context",
      "summary-only": "Source summary only · No prepared drawing to compare",
      conflict: "Unconfirmed match · Prepared documents differ",
      participant: `Diagram participant · ${match.label}`,
      source: `Diagram source · ${match.label} · No role on this page`,
    }[match.kind];
  }
  const stopMolecular = molecular.subscribeInspection(refresh);
  const stopInteraction = interaction.subscribeInspection(refresh);
  refresh();
  return {
    dispose() {
      stopMolecular();
      stopInteraction();
    },
  };
}

function mountDrawingNavigation(panel, view, viewName) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.drawingNavigation = "";
  button.textContent = "Explore drawing";
  button.setAttribute("aria-label", `Explore drawing in ${viewName}`);
  const lock = document.createElement("span");
  lock.className = "drawing-lock";
  lock.setAttribute("aria-hidden", "true");
  button.prepend(lock);
  function setExploring(exploring) {
    view.setPointerNavigation(exploring ? "primary-and-secondary" : "disabled");
    button.setAttribute("aria-pressed", String(exploring));
    button.title = exploring
      ? "Lock wheel zoom and dragging for this drawing."
      : "Enable wheel zoom and dragging for this drawing.";
  }
  setExploring(false);
  button.onclick = () =>
    setExploring(button.getAttribute("aria-pressed") !== "true");
  panel.querySelector(":scope > svg").before(button);
}

async function open(input, kind = "workspace") {
  const request = ++intent;
  workspace.cancel();
  element("cancel").disabled = false;
  element("undo").disabled = true;
  status.textContent =
    kind === "draft" ? "Opening draft…" : "Opening workspace…";
  try {
    const supplied = input && (await input());
    if (request !== intent) return;
    const draftFile =
      kind === "draft" ? prepareSketcherWorkspaceDraftSnapshot(supplied) : null;
    const restoredDraft = input ? draftFile?.draft : draftBeforeOpening;
    const result = await (input
      ? workspace.replace(draftFile?.workspace ?? supplied)
      : workspace.undo());
    if (request !== intent) return;
    if (result.status !== "accepted") throw Error("The workspace was refused.");
    draftBeforeOpening =
      input && workspace.canUndo ? mountedDraft?.snapshot() : undefined;
    for (const control of controls) control.dispose();
    mountedDraft = undefined;
    const { molecular, interaction } = workspace.views;
    const mount = (kind) =>
      host.querySelector(`[data-workspace-panel="${kind}"]`);
    const molecularPanel = mount("molecular");
    const interactionPanel = mount("interaction");
    mountDrawingNavigation(molecularPanel, molecular, "Molecular View");
    mountDrawingNavigation(interactionPanel, interaction, "Interaction View");

    const boundaries = document.createElement("section");
    boundaries.dataset.depositedBoundaries = "";
    const heading = document.createElement("h2");
    heading.textContent = "Deposited peptide boundaries";
    const hint = document.createElement("p");
    hint.textContent =
      "Select an endpoint to locate the short capped mark where the chain continues.";
    const list = document.createElement("ul");
    boundaries.append(heading, hint, list);
    interactionPanel.append(boundaries);
    const inspectorOptions = { search: true };
    controls = [
      mountSourceLabels(
        molecularPanel,
        interactionPanel,
        molecular,
        interaction,
      ),
      createMolecularInspector(molecularPanel, molecular, inspectorOptions),
      mountDepositedBoundaries(boundaries, list, interaction),
      createInteractionInspector(
        interactionPanel,
        interaction,
        inspectorOptions,
      ),
    ];
    draftInteractionContext = undefined;
    if (draftEditor) {
      const note = document.createElement("p");
      note.dataset.draftContextNote = "";
      note.hidden = true;
      note.setAttribute("role", "status");
      note.textContent = "Historical interactions · original molecular context";
      interactionPanel.querySelector(":scope > svg").before(note);
      let sourceEdited = false;
      const reviseInteractionScope = () => {
        if (!interaction.state.accepted) return;
        const historical = isDraftInteractionHistorical(
          molecular.state.accepted.document.context,
          interaction.state.accepted.document.page,
          sourceEdited,
        );
        draftInteractionContext = historical ? "historical" : undefined;
        note.hidden = !historical;
        if (historical) interactionPanel.dataset.draftContext = "historical";
        else delete interactionPanel.dataset.draftContext;
      };
      mountedDraft = draftEditor(molecularPanel, molecular, {
        restored: restoredDraft,
        save: saveDraft,
        download,
        onSourceEdited(edited) {
          sourceEdited = edited;
          reviseInteractionScope();
        },
      });
      if (mountedDraft) {
        const unsubscribe = interaction.subscribeInspection(
          reviseInteractionScope,
        );
        controls.push(mountedDraft, { dispose: unsubscribe });
      }
    }
    for (const id of ["save", "molecular-svg", "interaction-svg"])
      element(id).disabled = false;
    status.textContent = draftFile
      ? "Draft opened."
      : input
        ? "Workspace opened."
        : "Previous workspace restored.";
  } catch {
    if (request === intent)
      status.textContent =
        kind === "draft"
          ? "The draft could not be opened."
          : "The workspace could not be opened.";
  } finally {
    if (request === intent) {
      element("cancel").disabled = true;
      element("undo").disabled = !workspace.canUndo;
    }
  }
}

element("examples").onsubmit = (event) => {
  event.preventDefault();
  void open(() => samples[element("sample").value]);
};
element("cancel").onclick = () => {
  ++intent;
  workspace.cancel();
  element("cancel").disabled = true;
  element("undo").disabled = !workspace.canUndo;
  status.textContent = "Opening canceled.";
};
element("undo").onclick = () => void open(null);
function openFile(event, kind, limit) {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  void open(async () => {
    if (file.size > limit) throw Error("File exceeds the size limit.");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    return JSON.parse(text);
  }, kind);
}
element("open-file").onchange = (event) =>
  openFile(event, "workspace", 6_500_000);
if (draftEditor)
  element("open-draft-file").onchange = (event) =>
    openFile(event, "draft", WORKSPACE_DRAFT_FILE_LIMIT);

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function saveDraft(draft) {
  const text =
    JSON.stringify(
      prepareSketcherWorkspaceDraftSnapshot({
        schemaVersion: 1,
        kind: "sketcher-workspace-draft",
        workspace: workspace.exportSnapshot(),
        draft,
      }),
    ) + "\n";
  if (new TextEncoder().encode(text).byteLength > WORKSPACE_DRAFT_FILE_LIMIT)
    throw Error("Draft file exceeds the size limit.");
  download(text, "molecular-draft.json", "application/json");
}
element("save").onclick = () =>
  download(
    JSON.stringify(workspace.exportSnapshot()) + "\n",
    "workspace.json",
    "application/json",
  );
element("molecular-svg").onclick = () =>
  download(
    workspace.views.molecular.exportFigureSvg(),
    "molecular.svg",
    "image/svg+xml",
  );
element("interaction-svg").onclick = () =>
  download(
    workspace.views.interaction.exportFigureSvg({
      draftContext: draftInteractionContext,
    }),
    "interaction.svg",
    "image/svg+xml",
  );
await open(() => samples.interface);
window.workspaceExample = {
  workspace,
  samples,
  initialReadyAt: performance.now(),
};
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  ++intent;
  for (const control of controls) control.dispose();
  workspace.dispose();
});
