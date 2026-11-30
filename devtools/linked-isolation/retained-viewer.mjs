import { MolSysViewerController } from "./viewer.js";

const container = document.querySelector("#viewer");
let viewer;
let controllerCreations = 0;
const send = (message) => viewer.handleMessage(message, { throwOnError: true });

function requireEmptyViewer() {
  if (
    viewer.getStructureData() ||
    viewer.currentActiveSelection?.atom_indices?.length
  )
    throw Error("The retained viewer still has a model or selection.");
}

function dispose() {
  viewer?.dispose();
  viewer = undefined;
  container.replaceChildren();
}

window.retainedStructureHost = {
  async open({ messages, atomCount, structureIndex, reset }) {
    if (!viewer) {
      viewer = await MolSysViewerController.create(
        container,
        () => {},
        undefined,
        {
          hasInitialStructures: true,
        },
      );
      controllerCreations++;
    }
    requireEmptyViewer();
    if (reset) await send({ op: "clear_all", awaiting_structure: true });
    for (const message of messages) await send(message);
    if (!atomCount) {
      requireEmptyViewer();
      return;
    }
    if (
      viewer.getStructureData()?.elementCount !== atomCount ||
      viewer.trajectory.getTrajectoryState().currentFrame !== structureIndex ||
      viewer.currentActiveSelection?.atom_indices?.length
    )
      throw Error(
        "The viewer did not reopen the original atom axis and frame.",
      );
  },
  async check(selectAtom) {
    if (!selectAtom) {
      requireEmptyViewer();
      return true;
    }
    await send({ op: "set_active_selection", atom_indices: [29] });
    return viewer.currentActiveSelection?.atom_indices.join(",") === "29";
  },
  async close(keepController, reset) {
    if (keepController) {
      if (reset) {
        await send({ op: "clear_active_selection" });
        await send({ op: "clear_all", awaiting_structure: true });
      }
      requireEmptyViewer();
    } else {
      dispose();
    }
  },
  statistics() {
    return {
      controllerCreations,
      viewerResourceEntries: performance
        .getEntriesByType("resource")
        .filter(({ name }) => new URL(name).pathname.endsWith("/viewer.js"))
        .length,
    };
  },
  dispose,
};
