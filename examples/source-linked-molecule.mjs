import { createMolecularSvgView } from "./assets/share/molsyssketcher/dist/index.js";

const [documentInput, binding, capture] = await Promise.all([
  fetch("./document.json").then((r) => r.json()),
  fetch("./binding.json").then((r) => r.json()),
  fetch("./source.json").then((r) => r.text()),
]);
const container = document.querySelector("#drawing");
let view,
  ticket = 0;
async function mount() {
  const intent = ++ticket;
  view?.dispose();
  view = createMolecularSvgView(container, {
    instanceId: `source-example-${intent}`,
    theme: document.querySelector("#theme").value,
  });
  view.subscribeSelection((pick) => {
    document.querySelector("#source").disabled = !pick;
    document.querySelector("#selection").textContent = pick
      ? JSON.stringify(
          { inspection: view.inspectSelection(pick), binding },
          null,
          2,
        )
      : "Choose an atom or bond.";
  });
  const result = await view.replace(documentInput);
  if (intent !== ticket) return;
  document.querySelector("#status").textContent =
    result.status === "accepted"
      ? `Ready · ${documentInput.atoms.length} atoms · ${documentInput.bonds.length} bonds · read-only`
      : `Preparation not displayed: ${result.status}`;
  document.querySelector("#source").disabled = true;
  document.querySelector("#selection").textContent = "Choose an atom or bond.";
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
