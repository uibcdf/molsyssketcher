import {
  createInteractionSvgView,
  createMolecularSvgView,
} from "./assets/share/molsyssketcher/dist/index.js";

const input = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const molecular = createMolecularSvgView(element("molecule"), {
  instanceId: "scientific-molecule",
});
const interaction = createInteractionSvgView(element("diagram"), {
  instanceId: "scientific-diagram",
});
const quantity = element("quantity");
let diagramIndex = 0;

function showValue(output, row, unit, empty) {
  output.textContent =
    row?.status === "present"
      ? `${row.formattedValue} ${unit}`
      : row?.status === "missing"
        ? row.reason
        : empty;
}
function showMolecularPick(pick) {
  const layer = molecular.state.atomLayer;
  const row =
    pick?.kind === "atom"
      ? layer?.atoms.find((r) => r.displayId === pick.displayId)
      : undefined;
  showValue(
    element("molecular-pick"),
    row,
    layer?.quantity.unit,
    "Select an atom to inspect its value.",
  );
}
function showDiagramPick(pick) {
  if (pick?.kind === "participant" && pick.member) {
    element("diagram-pick").textContent =
      `${pick.member.role} · ${pick.member.atoms.length} mapped atoms`;
    return;
  }
  const layer =
    pick?.kind === "molecular"
      ? interaction.state.atomLayers?.layers.find(
          (entry) => entry.parentIndex === pick.parentIndex,
        )?.layer
      : undefined;
  const row =
    pick?.kind === "molecular" && pick.molecular.kind === "atom"
      ? layer?.atoms.find((r) => r.displayId === pick.molecular.displayId)
      : undefined;
  showValue(
    element("diagram-pick"),
    row,
    layer?.quantity.unit,
    "Select a participant atom or native role.",
  );
}
function showQuantity() {
  molecular.setAtomLayer(
    quantity.checked ? input.molecular.atomLayer : null,
    molecular.state.accepted.scene.generation,
  );
  if (interaction.state.operation.status !== "pending")
    interaction.setAtomLayers(
      quantity.checked ? input.diagrams[diagramIndex].atomLayers : null,
      interaction.state.accepted.scene.generation,
    );
  element("scale").hidden = !quantity.checked;
  showMolecularPick(molecular.state.selection);
  showDiagramPick(interaction.state.selection);
}
function showAnnotations() {
  molecular.setAnnotations(
    element("annotations").checked ? input.molecular.annotations : null,
    molecular.state.accepted.scene.generation,
  );
}
async function selectDiagram(index) {
  const result = await interaction.replace(input.diagrams[index].document);
  if (result.status === "superseded") return;
  if (result.status !== "accepted")
    throw Error("Diagram could not be accepted.");
  diagramIndex = index;
  showQuantity();
}

const [low, high] = input.molecular.atomLayer.legend;
element("unit").textContent = input.molecular.atomLayer.quantity.unit;
element("lower").textContent = low.label;
element("upper").textContent = high.label;
element("ramp").style.background =
  `linear-gradient(to right in srgb, ${low.color}, ${high.color})`;
molecular.subscribeSelection(showMolecularPick);
interaction.subscribeSelection(showDiagramPick);
if ((await molecular.replace(input.molecular.document)).status !== "accepted")
  throw Error("Molecule could not be accepted.");
await selectDiagram(0);
showAnnotations();
quantity.onchange = showQuantity;
element("annotations").onchange = showAnnotations;
element("case").onchange = (event) => selectDiagram(Number(event.target.value));
window.scientificLayers = { molecular, interaction, input, selectDiagram };
window.addEventListener(
  "pagehide",
  () => {
    molecular.dispose();
    interaction.dispose();
  },
  { once: true },
);
