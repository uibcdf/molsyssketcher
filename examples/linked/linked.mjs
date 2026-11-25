import {
  createInteractionSvgView,
  mapInteractionParticipantToViewer,
  mapViewerSelectionToInteractionRoles,
} from "./assets/share/molsyssketcher/dist/index.js";

const data = await (await fetch("./linked.json")).json();
const status = document.querySelector("#status");
const frameButton = document.querySelector("#other-frame");
const reloadButton = document.querySelector("#reload-model");
const bindButton = document.querySelector("#bind-model");
const focusButton = document.querySelector("#focus-participant");
const candidates = document.querySelector("#role-candidates");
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
let mirroring = false;
let reversed = null;
let reverseResult = null;
// The iframe owns MolSysViewer's document-level styles and interaction panels.
const frame = document.querySelector("#structure");
const loadedFrame = new Promise((resolve) =>
  frame.addEventListener("load", resolve, { once: true }),
);
frame.src = "./structure.html";
await loadedFrame;
const host = frame.contentWindow.structureHost;
if (!host) throw Error("The MolSysViewer frame could not start.");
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

function selectedViewerAtoms() {
  const { accepted, selection } = diagram.state;
  return selection?.kind === "participant"
    ? mapInteractionParticipantToViewer(
        accepted.scene,
        selection.visualId,
        binding,
        target(),
      )
    : null;
}

function selectFromViewer(id, generation) {
  const scene = diagram.state.accepted?.scene;
  if (scene?.generation !== generation) return;
  mirroring = true;
  try {
    diagram.setSelection(id, generation);
    reversed = id === null ? null : { id, generation };
  } finally {
    mirroring = false;
  }
}

function clearReverse() {
  candidates.replaceChildren();
  reverseResult = null;
  if (reversed && reversed.id === diagram.state.selection?.visualId)
    selectFromViewer(null, reversed.generation);
  reversed = null;
}

host.receive = (event) => {
  if (event.event !== "interaction_active_selection_changed" || retired) return;
  ++nativeSelectionEvents;
  ownedSelection = false;
  applied = [];
  const current = target();
  const scene = diagram.state.accepted?.scene;
  if (!current || !scene) return;
  clearReverse();
  if (event.source_kind !== "element" && event.source_kind !== "empty") {
    status.textContent = "Choose atoms or a source group in the 3D viewer.";
    focusButton.disabled = selectedViewerAtoms()?.status !== "mapped";
    return;
  }
  try {
    const pick = {
      target: current,
      instanceId: scene.instanceId,
      sceneGeneration: scene.generation,
      atomIndices: [...event.atom_indices],
    };
    const result = mapViewerSelectionToInteractionRoles(
      scene,
      pick,
      binding,
      current,
    );
    reverseResult = result;
    if (result.status === "mapped") {
      selectFromViewer(result.roles[0].visualId, scene.generation);
      status.textContent = "Selected the matching diagram role.";
    } else if (result.status === "ambiguous") {
      for (const role of result.roles) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${role.role.replaceAll("_", " ")} · occurrence ${role.occurrenceIndex}`;
        button.onclick = () => {
          if (busy || retired || reverseResult !== result) return;
          const currentScene = diagram.state.accepted?.scene;
          const fresh =
            currentScene &&
            mapViewerSelectionToInteractionRoles(
              currentScene,
              pick,
              binding,
              target(),
            );
          if (
            !fresh ||
            !("roles" in fresh) ||
            !fresh.roles.some(
              (candidate) => candidate.visualId === role.visualId,
            )
          ) {
            clearReverse();
            status.textContent = "Choose a group for the current diagram.";
            return;
          }
          selectFromViewer(role.visualId, scene.generation);
          status.textContent = `Showing ${button.textContent} in the diagram.`;
          focusButton.disabled = selectedViewerAtoms()?.status !== "mapped";
        };
        candidates.append(button);
      }
      status.textContent = `${result.roles.length} matching diagram roles. Choose one.`;
    } else {
      status.textContent = {
        empty: "3D selection cleared.",
        outside: "The selection is outside the retained roles.",
        partial: "The selection contains only part of a native role.",
        hidden: "Matching roles are hidden by the diagram filter.",
        unmapped: "The selection contains atoms without source correspondence.",
        unavailable: "Connect the current 3D model to the diagram.",
        stale: "This 3D model or structure has no current diagram binding.",
        unsupported:
          "This selection requires exact source or periodic-image correspondence.",
      }[result.status];
    }
    if (
      (result.status === "mapped" || result.status === "ambiguous") &&
      result.hiddenCount
    )
      status.textContent += ` ${result.hiddenCount} other matching role(s) are hidden.`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    focusButton.disabled = selectedViewerAtoms()?.status !== "mapped";
  }
};

function unlock() {
  busy = false;
  const current = target();
  frameButton.disabled = !current;
  reloadButton.disabled = false;
  bindButton.disabled = !current || current.structureIndex !== 0;
  focusButton.disabled = selectedViewerAtoms()?.status !== "mapped";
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
  for (const button of [frameButton, reloadButton, bindButton, focusButton])
    button.disabled = true;
  try {
    await operation();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    if (!retired) unlock();
  }
}

let lastFrame = viewer.trajectory.getTrajectoryState().currentFrame;
const stopTrajectory = viewer.onTrajectoryState(({ currentFrame }) => {
  if (currentFrame === lastFrame) return;
  lastFrame = currentFrame;
  if (!loaded || retired || busy) return;
  clearReverse();
  void run(async () => {
    await clearOwnedSelection();
    status.textContent = `Viewing structure ${currentFrame + 1}.`;
  });
});

diagram.subscribeSelection((pick) => {
  if (busy || retired || mirroring) return;
  reversed = null;
  clearReverse();
  if (pick?.kind !== "participant") {
    void run(async () => {
      await clearOwnedSelection();
      status.textContent = "Choose a native participant row.";
    });
    return;
  }
  const current = target();
  void run(async () => {
    const result = mapInteractionParticipantToViewer(
      diagram.state.accepted.scene,
      pick.visualId,
      binding,
      current,
    );
    if (result.status !== "mapped") {
      await clearOwnedSelection();
      status.textContent = `Selection ${result.status} for the current 3D model and structure.`;
      return;
    }
    const events = nativeSelectionEvents;
    await send({
      op: "set_active_selection",
      atom_indices: result.atomIndices,
    });
    if (nativeSelectionEvents === events) {
      ownedSelection = true;
      applied = result.atomIndices;
      status.textContent = `Selected ${result.atomIndices.length} atom(s) in MolSysViewer.`;
    }
  });
});
focusButton.onclick = () => {
  const result = selectedViewerAtoms();
  if (result?.status !== "mapped") return;
  void run(async () => {
    await send({
      op: "zoom",
      atom_indices: result.atomIndices,
      options: { duration_ms: 0 },
    });
    status.textContent = `Focused ${result.atomIndices.length} atom(s) in MolSysViewer.`;
  });
};
frameButton.onclick = () =>
  run(async () => {
    clearReverse();
    await clearOwnedSelection();
    const next =
      viewer.trajectory.getTrajectoryState().currentFrame === 0 ? 1 : 0;
    if (!(await viewer.setTrajectoryFrame(next)))
      throw Error("The requested structure is unavailable.");
    status.textContent = `Viewing structure ${next + 1}.`;
  });
reloadButton.onclick = () =>
  run(async () => {
    clearReverse();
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
  focusButton.disabled = selectedViewerAtoms()?.status !== "mapped";
  status.textContent = "Current model connected.";
};

function dispose() {
  if (retired) return;
  retired = true;
  diagram.dispose();
  host.receive = null;
  stopTrajectory();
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
  get reverseResult() {
    return reverseResult;
  },
  set binding(value) {
    binding = value;
  },
  dispose,
};
