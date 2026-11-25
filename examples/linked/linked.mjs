import {
  createInteractionSvgView,
  mapInteractionParticipantToViewer,
} from "./assets/share/molsyssketcher/dist/index.js";

const data = await (await fetch("./linked.json")).json();
const status = document.querySelector("#status");
const frameButton = document.querySelector("#other-frame");
const reloadButton = document.querySelector("#reload-model");
const bindButton = document.querySelector("#bind-model");
const diagram = createInteractionSvgView(document.querySelector("#diagram"), {
  instanceId: "linked-interaction",
});
let busy = true;
let loaded = false;
let ownedSelection = false;
let binding = null;
let model = data.binding.target.model;
let retired = false;
let nativeSelectionEvents = 0;
let applied = [];
// The iframe owns MolSysViewer's document-level styles and interaction panels.
const frame = document.querySelector("#structure");
const loadedFrame = new Promise((resolve) =>
  frame.addEventListener("load", resolve, { once: true }),
);
frame.src = "./structure.html";
await loadedFrame;
const host = frame.contentWindow.structureHost;
if (!host) throw Error("The MolSysViewer frame could not start.");
host.receive = (event) => {
  if (event.event === "interaction_active_selection_changed") {
    ++nativeSelectionEvents;
    if (!busy) ownedSelection = false;
  }
};
const viewer = await host.ready;

const send = (msg) => viewer.handleMessage(msg, { throwOnError: true });

function target() {
  const structure = viewer.getStructureData();
  if (!structure || !loaded || busy || retired) return null;
  return {
    model,
    structureIndex: viewer.trajectory.getTrajectoryState().currentFrame,
    atomCount: structure.elementCount,
  };
}

function unlock() {
  busy = false;
  const current = target();
  frameButton.disabled = !current;
  reloadButton.disabled = false;
  bindButton.disabled = !current || current.structureIndex !== 0;
}

async function reload() {
  loaded = false;
  await send({ op: "clear_all", awaiting_structure: true });
  for (const message of data.messages) await send(message);
  if (viewer.getStructureData()?.elementCount !== data.binding.target.atomCount)
    throw Error("The viewer loaded a different atom axis.");
  loaded = true;
}

async function clearOwnedSelection() {
  if (ownedSelection) await send({ op: "clear_active_selection" });
  ownedSelection = false;
  applied = [];
}

async function run(operation) {
  if (busy || retired) return;
  busy = true;
  for (const button of [frameButton, reloadButton, bindButton])
    button.disabled = true;
  try {
    await operation();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    if (!retired) unlock();
  }
}

diagram.subscribeSelection((pick) => {
  if (busy || retired) return;
  if (pick?.kind !== "participant") {
    void run(async () => {
      await clearOwnedSelection();
      status.textContent = "Choose a native participant row.";
    });
    return;
  }
  const scene = diagram.state.accepted.scene;
  const result = mapInteractionParticipantToViewer(
    scene,
    pick.visualId,
    binding,
    target(),
  );
  void run(async () => {
    if (result.status !== "mapped") {
      await clearOwnedSelection();
      status.textContent = `Selection ${result.status} for the current 3D model and structure.`;
      return;
    }
    await send({
      op: "set_active_selection",
      atom_indices: result.atomIndices,
    });
    ownedSelection = true;
    applied = result.atomIndices;
    status.textContent = `Selected ${result.atomIndices.length} atom(s) in MolSysViewer.`;
  });
});
frameButton.onclick = () =>
  run(async () => {
    await clearOwnedSelection();
    const next =
      viewer.trajectory.getTrajectoryState().currentFrame === 0 ? 1 : 0;
    if (!(await viewer.setTrajectoryFrame(next)))
      throw Error("The requested structure is unavailable.");
    status.textContent = `Viewing structure ${next + 1}.`;
  });
reloadButton.onclick = () =>
  run(async () => {
    await clearOwnedSelection();
    // Create the new identity before replay. Older bindings stay retired.
    model = { ...model, generation: String(Number(model.generation) + 1) };
    await reload();
    status.textContent = "Model reloaded. Connect it to the diagram.";
  });
bindButton.onclick = () => {
  const current = target();
  if (
    !current ||
    current.structureIndex !== 0 ||
    current.atomCount !== data.binding.target.atomCount
  )
    return;
  binding = { ...data.binding, target: current };
  status.textContent = "Current model connected.";
};

function dispose() {
  if (retired) return;
  retired = true;
  diagram.dispose();
  host.receive = null;
  viewer.dispose();
  frame.remove();
}
window.addEventListener("pagehide", dispose, { once: true });

await reload();
const accepted = await diagram.replace(data.diagram);
if (accepted.status !== "accepted")
  throw Error("The interaction diagram could not open.");
unlock();
bindButton.click();
// Development receiving can inspect the live render and exercise explicit host bindings.
window.linkedExample = {
  diagram,
  viewer,
  target,
  get applied() {
    return applied;
  },
  get nativeSelectionEvents() {
    return nativeSelectionEvents;
  },
  set binding(value) {
    binding = value;
  },
  dispose,
};
