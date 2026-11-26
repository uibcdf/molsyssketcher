import {
  createInteractionSvgView,
  createMolecularSvgView,
  describeInteractionTarget,
  prepareInteractionDiagramSnapshot,
  prepareMolecularViewSnapshot,
} from "./assets/share/molsyssketcher/dist/index.js";

const response = await fetch("./inputs.json");
if (!response.ok) throw Error("The deposited fragment input is unavailable.");
const { document: diagram } = await response.json();
const element = (id) => document.getElementById(id);
const interaction = createInteractionSvgView(element("diagram"), {
  instanceId: "deposited-interface",
});
const molecular = createMolecularSvgView(element("drawing"), {
  instanceId: "deposited-molecule",
});
const sourcePicker = element("fragment");
const status = element("status");
const prompt = "Select a retained atom to inspect its open links.";
let intent = 0;

function updateContacts() {
  const { pagination, parameters } = interaction.inspect();
  element("contacts").textContent =
    pagination.status === "evaluated-empty"
      ? `Evaluated without geometric contacts at ${parameters.cutoff_nm} nm.`
      : `${pagination.total} geometric contacts at ${parameters.cutoff_nm} nm.`;
}

async function pin(index, ticket = ++intent) {
  const received = await molecular.replace(diagram.parents[index].molecule);
  if (received.status === "accepted" && ticket === intent) {
    sourcePicker.value = String(index);
    element("molecular-pick").textContent = prompt;
    status.textContent = `Opened ${diagram.parents[index].label}.`;
  }
}

interaction.subscribeSelection((pick) => {
  element("interaction-pick").textContent = pick
    ? describeInteractionTarget(interaction.state.accepted.scene, pick)
    : prompt;
});
molecular.subscribeSelection((pick) => {
  element("molecular-pick").textContent = pick
    ? molecular.describeSelection(pick)
    : prompt;
});

function download(data, name, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

for (const [slot, view] of [
  ["interface", interaction],
  ["molecule", molecular],
]) {
  element(`save-${slot}`).onclick = () =>
    download(
      JSON.stringify(view.exportSnapshot()) + "\n",
      `1brs-${slot}.json`,
      "application/json",
    );
  element(`svg-${slot}`).onclick = () =>
    download(view.exportFigureSvg(), `1brs-${slot}.svg`, "image/svg+xml");
}

sourcePicker.onchange = () => {
  void pin(Number(sourcePicker.value));
};
element("open").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++intent;
  try {
    if (file.size > 1_500_000)
      throw Error("The saved view exceeds the file limit.");
    const input = JSON.parse(await file.text());
    if (ticket !== intent) return;
    if (input.kind === "molecular-view-snapshot") {
      const snap = prepareMolecularViewSnapshot(input);
      const found = diagram.parents.find(
        ({ molecule }) =>
          molecule.id === snap.document.id &&
          molecule.original.source.generation ===
            snap.document.original.source.generation,
      );
      if (!found) throw Error("Unknown molecular source.");
      const result = await molecular.replace(snap);
      if (ticket !== intent) return;
      if (result.status !== "accepted")
        throw Error("The saved molecule was refused.");
      sourcePicker.value = String(found.parentIndex);
      element("molecular-pick").textContent = prompt;
    } else {
      const snap = prepareInteractionDiagramSnapshot(input);
      if (
        snap.document.id !== diagram.id ||
        snap.document.page.analysis.generation !==
          diagram.page.analysis.generation
      )
        throw Error("Unknown interface source.");
      const result = await interaction.replace(snap);
      if (ticket !== intent) return;
      if (result.status !== "accepted")
        throw Error("The saved interface was refused.");
      updateContacts();
      element("interaction-pick").textContent = prompt;
    }
    status.textContent = "Saved view opened.";
  } catch {
    if (ticket === intent)
      status.textContent = "The saved view could not be opened.";
  }
};

if ((await interaction.replace(diagram)).status !== "accepted")
  throw Error("The deposited 1BRS interface did not open.");
updateContacts();
await pin(0);
if (!molecular.state.accepted)
  throw Error("The deposited 1BRS fragment did not open.");
window.openFragments = { interaction, molecular, diagram };
window.addEventListener(
  "pagehide",
  () => {
    interaction.dispose();
    molecular.dispose();
  },
  { once: true },
);
