import { createMolecularSvgView } from "./assets/share/molsyssketcher/dist/index.js";

const [documentInput, binding, capture] = await Promise.all([
  fetch("./document.json").then((r) => r.json()),
  fetch("./binding.json").then((r) => r.json()),
  fetch("./source.json").then((r) => r.text()),
]);
const container = document.querySelector("#drawing");
const atomLayer = binding.atomLayer
  ? await fetch("./atom-layer.json").then((response) => response.json())
  : null;
const layerToggle = document.querySelector("#show-layer");
let view,
  ticket = 0;

function showSelection(pick) {
  document.querySelector("#source").disabled = !pick;
  const layer = view.state.atomLayer;
  const row =
    pick?.kind === "atom"
      ? layer?.atoms.find(({ displayId }) => displayId === pick.displayId)
      : undefined;
  document.querySelector("#selection").textContent = pick
    ? JSON.stringify(
        {
          inspection: view.inspectSelection(pick),
          binding,
          ...(row && {
            measurement: {
              field: layer.quantity.field,
              unit: layer.quantity.unit,
              result: layer.result,
              row,
            },
          }),
        },
        null,
        2,
      )
    : "Choose an atom or bond.";
}

function showAtomLayer() {
  const accepted = view.state.accepted;
  if (!atomLayer || !accepted) return;
  view.setAtomLayer(
    layerToggle.checked ? atomLayer : null,
    accepted.scene.generation,
  );
  document.querySelector("#layer-legend").hidden = !layerToggle.checked;
  showSelection(view.state.selection);
}

if (atomLayer) {
  document.querySelector("#layer-control").hidden = false;
  document.querySelector("#layer-label").textContent =
    `${atomLayer.label} (${atomLayer.quantity.unit})`;
  const list = document.querySelector("#layer-legend ul");
  for (const { color, label } of atomLayer.legend) {
    const entry = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.borderColor = color;
    swatch.setAttribute("aria-hidden", "true");
    entry.append(swatch, label);
    list.append(entry);
  }
  if (atomLayer.atoms.some(({ status }) => status === "missing")) {
    const entry = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.borderStyle = "dashed";
    swatch.setAttribute("aria-hidden", "true");
    entry.append(swatch, "Unavailable");
    list.append(entry);
  }
  layerToggle.onchange = showAtomLayer;
}

async function mount() {
  const intent = ++ticket;
  view?.dispose();
  view = createMolecularSvgView(container, {
    instanceId: `source-example-${intent}`,
    theme: document.querySelector("#theme").value,
  });
  view.subscribeSelection(showSelection);
  const result = await view.replace(documentInput);
  if (intent !== ticket) return;
  document.querySelector("#status").textContent =
    result.status === "accepted"
      ? `Ready · ${documentInput.atoms.length} atoms · ${documentInput.bonds.length} bonds · read-only`
      : `Preparation not displayed: ${result.status}`;
  if (atomLayer && result.status === "accepted") showAtomLayer();
  else showSelection(null);
  // Public diagnostic handle for bounded receiving; application hosts own their API.
  window.molecularExample = { view, binding };
}
document.querySelector("#fit").onclick = () => view.fit();
document.querySelector("#zoom-in").onclick = () => view.zoomBy(1.25);
document.querySelector("#zoom-out").onclick = () => view.zoomBy(0.8);
document.querySelector("#theme").onchange = mount;
document.querySelector("#source").onclick = () => {
  if (!view.state.selection) return;
  const current = view.inspectSelection(view.state.selection);
  document.querySelector("#capture").textContent =
    JSON.stringify(
      {
        original: current.original,
        sourceSha256: binding.sourceSha256,
        declarationPointer: binding.declarationPointer,
        consumerContext: binding.consumerContext,
      },
      null,
      2,
    ) +
    "\n\n" +
    capture;
  document.querySelector("#reading").hidden = true;
  document.querySelector("#original").hidden = false;
  document.querySelector("#back").focus();
};
document.querySelector("#back").onclick = () => {
  document.querySelector("#original").hidden = true;
  document.querySelector("#reading").hidden = false;
  container.querySelector("svg")?.focus();
};
window.addEventListener("pagehide", () => view?.dispose(), { once: true });
await mount();
