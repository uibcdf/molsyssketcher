import {
  createInteractionSvgView,
  createMolecularSvgView,
  getInteractionPageStatus,
  prepareInteractionDiagramSnapshot,
} from "./assets/share/molsyssketcher/dist/index.js";

const { cases } = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const view = createInteractionSvgView(element("interface"), {
  instanceId: "binding-environment",
});
const molecule = createMolecularSvgView(element("molecule"), {
  instanceId: "binding-region",
});
const chooser = element("frame");
for (const item of cases) {
  const frame = item.document.page.structureIndex;
  const option = document.createElement("option");
  option.value = String(frame);
  option.textContent = `Structure ${frame}`;
  chooser.append(option);
}
function snapshot({ document, atomLayers }) {
  return {
    schemaVersion: 4,
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: "rectilinear-congestion@2",
    document,
    atomLayers,
    pins: [],
    presentation: { collapsedParents: [] },
    filter: { occurrenceIndices: null },
  };
}

function update() {
  const { document } = view.state.accepted;
  const { pagination } = view.inspect();
  const surface = view.inspectSurface();
  const frame = surface.sourceStructureIndex;
  chooser.value = String(frame);
  const outcome =
    getInteractionPageStatus(document.page) === "evaluated-empty"
      ? "Evaluated without contacts"
      : `${pagination.total} geometric contact${pagination.total === 1 ? "" : "s"}`;
  element("status").textContent =
    `Source structure ${frame} · chemical state ${surface.chemicalStateIndex} · ${outcome}`;
  element("surface").textContent = [
    `BindingMT · Shrake–Rupley · probe ${surface.probeRadiusNm} nm · ${surface.spherePoints} sphere points`,
    ...surface.sides.map(
      ({ parentIndex, areaNm2 }) =>
        `${document.parents[parentIndex].label} · ${areaNm2.toPrecision(6)} nm²`,
    ),
  ].join(" | ");
}

let intent = 0;
async function show(input, ticket = ++intent) {
  if (ticket !== intent) return;
  const result = await view.replace(input);
  if (ticket !== intent) return;
  if (result.status === "accepted") update();
  else
    element("status").textContent = "The surface diagram could not be opened.";
}

async function pinRegion() {
  const accepted = view.state.accepted;
  if (!accepted) return;
  const frame = accepted.document.page.structureIndex;
  const parent = accepted.document.parents[0].molecule;
  const area = view.state.atomLayers.layers.find(
    ({ parentIndex }) => parentIndex === 0,
  ).layer;
  const result = await molecule.replace({
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document: parent,
    atomLayer: area,
    annotations: null,
  });
  if (result.status === "accepted")
    element("molecule-title").textContent =
      `Pinned region ion · structure ${frame}`;
}
molecule.subscribeSelection((pick) => {
  element("ion").textContent = pick
    ? molecule.describeSelection(pick)
    : "Select the pinned ion to read its area.";
});

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

chooser.onchange = () => {
  const candidate = cases.find(
    ({ document }) => String(document.page.structureIndex) === chooser.value,
  );
  if (candidate) void show(snapshot(candidate));
};
element("pin").onclick = () => pinRegion();
element("save").onclick = () =>
  download(
    JSON.stringify(view.exportSnapshot()) + "\n",
    "binding-surface.interactions.json",
    "application/json",
  );
element("figure").onclick = () =>
  download(view.exportFigureSvg(), "binding-surface.svg", "image/svg+xml");
element("open").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++intent;
  try {
    if (file.size > 2_000_000)
      throw Error("Saved surface is over the file limit");
    const data = prepareInteractionDiagramSnapshot(
      JSON.parse(await file.text()),
    );
    if (
      data.schemaVersion !== 4 ||
      data.atomLayers.schemaVersion !== 2 ||
      data.atomLayers.surface.sourceId !== cases[0].atomLayers.surface.sourceId
    )
      throw Error("Supply a saved surface diagram from this source");
    await show(data, ticket);
  } catch {
    if (ticket === intent)
      element("status").textContent =
        "This saved surface diagram could not be read.";
  }
};

await show(snapshot(cases[0]));
if (!view.state.accepted) throw Error("The binding reference did not load.");
await pinRegion();
window.interfaceSurface = { view, molecule, cases };
window.addEventListener(
  "pagehide",
  () => {
    view.dispose();
    molecule.dispose();
  },
  { once: true },
);
