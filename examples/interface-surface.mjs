import {
  parseSketcherJson,
  createInteractionSvgView,
  createMolecularSvgView,
  getInteractionPageStatus,
  inspectNonbondedEnergy,
  renderInteractionProjectionSvg,
  prepareInteractionDiagramSnapshot,
} from "./assets/share/molsyssketcher/dist/index.js";

const { cases, sourceSha256 } = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const view = createInteractionSvgView(element("interface"), {
  instanceId: "binding-environment",
});
const molecule = createMolecularSvgView(element("molecule"), {
  instanceId: "binding-region",
});
const chooser = element("frame");
const analysis = element("analysis");
const hasEnergy = cases.every((item) => item.energyDocuments);
element("analysis-control").hidden = !hasEnergy;
if (hasEnergy) element("title").textContent = "Four-ion interface";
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
  const energy = view.inspectNonbondedEnergy();
  const projection = renderInteractionProjectionSvg(document, window.document);
  element("projection").replaceChildren(...(projection ? [projection] : []));
  element("surface").hidden = !!energy;
  element("energy").hidden = !energy;
  if (energy) {
    chooser.value = String(document.page.structureIndex);
    analysis.value = energy.exclusion;
    const scope =
      energy.exclusion === "excluded"
        ? "Explicit pair exclusion"
        : "Standard pair terms";
    element("status").textContent =
      `Source structure ${energy.sourceFrame} · chemical state ${energy.chemicalState} · ${scope}`;
    const [left, right] = energy.sourceAtomIndices;
    const value = energy.value === 0 ? "0" : energy.value.toPrecision(7);
    element("energy").textContent =
      `Cross-set potential ${value} ${energy.unit} · source atoms A ${left}, B ${right} · MolSysMT / OpenMM Reference · NonbondedForce / NoCutoff · E(A ∪ B) − E(A) − E(B)`;
    return;
  }
  const frame = surface.sourceStructureIndex;
  chooser.value = String(frame);
  analysis.value = "surface";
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
    element("status").textContent =
      "The interface diagram could not be opened.";
}

async function pinRegion() {
  const accepted = view.state.accepted;
  if (!accepted) return;
  const frame = accepted.document.page.structureIndex;
  const parent = accepted.document.parents[0].molecule;
  const area =
    view.state.atomLayers?.layers.find(({ parentIndex }) => parentIndex === 0)
      ?.layer ?? null;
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
    : "Select the pinned ion to inspect it.";
});

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function selectAnalysis() {
  const candidate = cases.find(
    ({ document }) => String(document.page.structureIndex) === chooser.value,
  );
  if (candidate)
    void show(
      candidate.energyDocuments?.[analysis.value] ?? snapshot(candidate),
    );
}
chooser.onchange = selectAnalysis;
analysis.onchange = selectAnalysis;
function fileName() {
  return view.inspectNonbondedEnergy()
    ? "nonbonded-potential"
    : "binding-surface";
}
element("pin").onclick = () => pinRegion();
element("save").onclick = () =>
  download(
    JSON.stringify(view.exportSnapshot()) + "\n",
    `${fileName()}.interactions.json`,
    "application/json",
  );
element("figure").onclick = () =>
  download(view.exportFigureSvg(), `${fileName()}.svg`, "image/svg+xml");
element("open").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++intent;
  try {
    if (file.size > 2_000_000)
      throw Error("Saved surface is over the file limit");
    const data = prepareInteractionDiagramSnapshot(
      parseSketcherJson(await file.arrayBuffer()),
    );
    const native = data.document.page.native.page;
    const source = cases[0].atomLayers.surface.sourceId;
    const surface =
      data.schemaVersion === 4 &&
      data.atomLayers.schemaVersion === 2 &&
      data.atomLayers.surface.sourceId === source;
    const energy =
      inspectNonbondedEnergy(data.document) &&
      native.parameters.source_revision === sourceSha256 &&
      native.source_id === source;
    if (!surface && !energy)
      throw Error("Supply a saved interface diagram from this source");
    await show(data, ticket);
  } catch {
    if (ticket === intent)
      element("status").textContent =
        "This saved interface diagram could not be read.";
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
