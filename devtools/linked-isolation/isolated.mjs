import { selectModelReplay } from "./replay-operations.mjs";

const params = new URL(location.href).searchParams;
const mode = params.get("view");
const data = await (await fetch("./linked.json")).json();

const beforeController = [
  "viewer-fetch",
  "viewer-stream",
  "viewer-import",
  "viewer-webgl",
];
if (["viewer-reuse-document", "viewer-reuse-controller"].includes(mode)) {
  const frame = document.querySelector("#structure");
  const loaded = new Promise((resolve) =>
    frame.addEventListener("load", resolve, { once: true }),
  );
  frame.src = "./structure-retained.html";
  await loaded;
  const host = frame.contentWindow.retainedStructureHost;
  if (!host) throw Error("The retained viewer document did not start.");
  const replay = params.get("replay") ?? "full";
  if (!["idle", "empty", "model", "full"].includes(replay))
    throw Error("Unknown retained viewer replay.");
  const { atomCount, structureIndex } = data.binding.target;
  const selectAtom = replay === "model" || replay === "full";
  const reset = replay !== "idle";
  const extras = params.getAll("op");
  const messages =
    replay === "full"
      ? data.messages
      : replay === "model"
        ? selectModelReplay(data.messages, extras)
        : [];
  window.isolated = {
    async open() {
      this.checked = false;
      await host.open({
        messages,
        atomCount: selectAtom ? atomCount : 0,
        structureIndex,
        reset,
      });
    },
    async check() {
      this.checked = await host.check(selectAtom);
    },
    close: () => host.close(mode === "viewer-reuse-controller", reset),
    statistics: host.statistics,
    replayedOperations: messages.map(({ op }) => op),
    dispose: host.dispose,
  };
} else if ([...beforeController, "viewer-empty", "viewer"].includes(mode)) {
  const frame = document.querySelector("#structure");
  const loaded = new Promise((resolve) =>
    frame.addEventListener("load", resolve, { once: true }),
  );
  const withoutController = beforeController.includes(mode);
  // Keep scrollbars from changing the drawing-buffer size in the comparison.
  if (mode === "viewer-webgl" || mode === "viewer-empty")
    frame.scrolling = "no";
  frame.src = withoutController
    ? `./structure-${mode.slice("viewer-".length)}.html`
    : "./structure.html";
  await loaded;
  const inner = frame.contentWindow;
  if (mode === "viewer-webgl") {
    const control = inner.webglOnly;
    if (!control) throw Error("The standalone WebGL context did not start.");
    window.isolated = {
      async check() {
        this.checked = await control.check();
      },
      dispose: control.dispose,
    };
  } else if (withoutController) {
    if (mode === "viewer-fetch") {
      if ((await inner.viewerFetchReady) !== data.runtime.sha256)
        throw Error("The raw viewer download differs from the profile digest.");
    } else if (mode === "viewer-stream") {
      if ((await inner.viewerStreamReady) !== true)
        throw Error(
          "The streamed viewer byte count differs from the staged file.",
        );
    } else if (inner.viewerImported !== true)
      throw Error("The exact viewer module did not import.");
    window.isolated = {
      check() {
        this.checked = !frame.contentDocument.querySelector("canvas");
      },
      dispose() {},
    };
  } else {
    const host = inner.structureHost;
    const viewer = await host.ready;
    const send = (message) =>
      viewer.handleMessage(message, { throwOnError: true });
    if (mode === "viewer") {
      await send({ op: "clear_all", awaiting_structure: true });
      for (const message of data.messages) await send(message);
      const { atomCount, structureIndex } = data.binding.target;
      if (
        viewer.getStructureData()?.elementCount !== atomCount ||
        viewer.trajectory.getTrajectoryState().currentFrame !==
          structureIndex ||
        viewer.currentActiveSelection?.atom_indices?.length
      )
        throw Error(
          "The viewer did not open the original atom axis and frame.",
        );
    }
    window.isolated = {
      async check() {
        if (mode === "viewer-empty") this.checked = !viewer.getStructureData();
        else {
          await send({ op: "set_active_selection", atom_indices: [29] });
          this.checked =
            viewer.currentActiveSelection.atom_indices.join(",") === "29";
        }
      },
      dispose: () => {
        if (typeof host.dispose === "function") host.dispose();
        else viewer.dispose();
      },
    };
  }
} else if (mode === "diagram") {
  const { createInteractionSvgView } = await import(
    "./assets/share/molsyssketcher/dist/index.js"
  );
  const view = createInteractionSvgView(document.querySelector("#diagram"), {
    instanceId: "isolated-interaction",
  });
  const result = await view.replace(data.diagram);
  if (result.status !== "accepted") throw Error("The diagram did not mount.");
  const { scene } = view.state.accepted;
  window.isolated = {
    check() {
      view.setSelection(scene.incidences[0].id, scene.generation);
      this.checked = view.state.selection?.member.atoms[0].sourceIndex === 431;
    },
    dispose: () => view.dispose(),
  };
} else throw Error("Expected a diagram or viewer isolation mode.");
