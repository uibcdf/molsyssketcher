import {
  parseSketcherJson,
  createInteractionSvgView,
  createMolecularSvgView,
  describeInteractionPeptides,
  describeInteractionTarget,
  prepareInteractionDiagramSnapshot,
} from "./assets/share/molsyssketcher/dist/index.js";

const response = await fetch("./inputs.json");
if (!response.ok) throw Error("Peptide sources could not be loaded.");
const { cases } = await response.json();
const element = (name) => document.getElementById(name);
const view = createInteractionSvgView(element("interface"), {
  instanceId: "peptide-interface",
});
const molecule = createMolecularSvgView(element("molecule"), {
  instanceId: "pinned-peptide",
});
const source = element("source"),
  status = element("status");
let intent = 0;

function location(diagram) {
  const item = cases.find(({ windows }) => windows[0].id === diagram.id);
  const index = item?.windows.findIndex(
    ({ page }) => page.native.page.offset === diagram.page.native.page.offset,
  );
  if (!item || index === -1) throw Error("Unknown peptide source window.");
  return { item, index };
}

function update() {
  const diagram = view.state.accepted.document;
  const { item, index } = location(diagram);
  const { pagination, display, parameters } = view.inspect();
  source.value = item.id;
  status.textContent = `Contacts ${pagination.offset + 1}–${pagination.offset + display.retainedCount} of ${pagination.total} · ${parameters.cutoff_nm} nm cutoff`;
  element("previous").disabled = index === 0;
  element("next").disabled = pagination.nextOffset === null;
  element("pin-left").disabled = !("molecule" in diagram.parents[0]);
  element("pin-right").disabled = !("molecule" in diagram.parents[1]);
  element("peptides").replaceChildren(
    ...describeInteractionPeptides(diagram).map((text) => {
      const row = document.createElement("li");
      row.textContent = text;
      return row;
    }),
  );
}

async function show(input, ticket = ++intent) {
  if (ticket !== intent) return;
  const result = await view.replace(input);
  if (ticket !== intent) return;
  if (result.status === "accepted") update();
  else status.textContent = "The peptide diagram could not be opened.";
}

async function pin(index) {
  const parent = view.state.accepted.document.parents[index];
  if (!("molecule" in parent)) return;
  const result = await molecule.replace(parent.molecule);
  if (result.status === "accepted")
    element("molecule-title").textContent = `Molecular View · ${parent.label}`;
}

view.subscribeSelection((pick) => {
  element("interaction-pick").textContent = pick
    ? describeInteractionTarget(view.state.accepted.scene, pick)
    : "Select an atom or contact.";
});
molecule.subscribeSelection((pick) => {
  element("molecule-pick").textContent = pick
    ? molecule.describeSelection(pick)
    : "Select an atom or bond.";
});

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

source.onchange = () =>
  show(cases.find(({ id }) => id === source.value).windows[0]);
function move(delta) {
  const { item, index } = location(view.state.accepted.document);
  const next = item.windows[index + delta];
  if (next) void show(next);
}
element("previous").onclick = () => move(-1);
element("next").onclick = () => move(1);
element("pin-left").onclick = () => pin(0);
element("pin-right").onclick = () => pin(1);
element("save").onclick = () =>
  download(
    JSON.stringify(view.exportSnapshot()) + "\n",
    "peptide-interface.interactions.json",
    "application/json",
  );
element("figure").onclick = () =>
  download(view.exportFigureSvg(), "peptide-interface.svg", "image/svg+xml");
element("open").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++intent;
  try {
    if (file.size > 2_000_000)
      throw Error("Saved peptide diagram exceeds the file limit.");
    const saved = prepareInteractionDiagramSnapshot(
      parseSketcherJson(await file.arrayBuffer()),
    );
    const { item, index } = location(saved.document);
    if (JSON.stringify(saved.document) !== JSON.stringify(item.windows[index]))
      throw Error(
        "Saved source fields differ from the staged owner declaration.",
      );
    await show(saved, ticket);
  } catch {
    if (ticket === intent)
      status.textContent = "This saved peptide diagram could not be read.";
  }
};

await show(cases[0].windows[0]);
if (!view.state.accepted) throw Error("The peptide reference did not load.");
await pin(0);
window.peptideExample = { view, molecule, cases };
window.addEventListener(
  "pagehide",
  () => {
    view.dispose();
    molecule.dispose();
  },
  { once: true },
);
