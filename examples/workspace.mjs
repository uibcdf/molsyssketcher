import {
  createInteractionInspector,
  createMolecularInspector,
  createSketcherWorkspace,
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
if (draftEditor)
  element("sample").append(new Option("Ethanol · chemical editing", "ethanol"));
if (samples["missing-mass"])
  element("sample").append(
    new Option("Missing mass demonstration", "missing-mass"),
  );
let controls = [];
let intent = 0;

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

async function open(input) {
  const request = ++intent;
  workspace.cancel();
  element("cancel").disabled = false;
  element("undo").disabled = true;
  status.textContent = "Opening workspace…";
  try {
    const snapshot = input && (await input());
    if (request !== intent) return;
    const result = await (input
      ? workspace.replace(snapshot)
      : workspace.undo());
    if (request !== intent) return;
    if (result.status !== "accepted") throw Error("The workspace was refused.");
    for (const control of controls) control.dispose();
    const { molecular, interaction } = workspace.views;
    const mount = (kind) =>
      host.querySelector(`[data-workspace-panel="${kind}"]`);
    const molecularPanel = mount("molecular");
    const interactionPanel = mount("interaction");
    const molecule = molecular.state.accepted.document.context.molecule;
    const title = document.createElement("h2");
    title.textContent = `Molecular View · ${molecule.id}`;
    molecularPanel.prepend(title);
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
      createMolecularInspector(molecularPanel, molecular, inspectorOptions),
      mountDepositedBoundaries(boundaries, list, interaction),
      createInteractionInspector(
        interactionPanel,
        interaction,
        inspectorOptions,
      ),
    ];
    const editor = draftEditor?.(molecularPanel, molecular);
    if (editor) controls.push(editor);
    for (const id of ["save", "molecular-svg", "interaction-svg"])
      element(id).disabled = false;
    status.textContent = input
      ? "Workspace opened."
      : "Previous workspace restored.";
  } catch {
    if (request === intent)
      status.textContent = "The workspace could not be opened.";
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
element("open-file").onchange = (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  void open(async () => {
    if (file.size > 6_500_000) throw Error("Workspace file exceeds the limit.");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    return JSON.parse(text);
  });
};

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    workspace.views.interaction.exportFigureSvg(),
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
