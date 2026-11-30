const params = new URL(location.href).searchParams;
const mode = params.get("view");
const data = await (await fetch("./linked.json")).json();

const beforeController = ["viewer-fetch", "viewer-stream", "viewer-import"];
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
  const messages =
    replay === "full"
      ? data.messages
      : replay === "model"
        ? data.messages.filter(({ op }) =>
            ["load_molsys_payload", "set_trajectory_frame"].includes(op),
          )
        : [];
  if (
    replay === "model" &&
    (messages.length !== 2 ||
      messages[0].op !== "load_molsys_payload" ||
      messages[1].op !== "set_trajectory_frame")
  )
    throw Error("The model replay requires one payload and frame message.");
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
    dispose: host.dispose,
  };
} else if ([...beforeController, "viewer-empty", "viewer"].includes(mode)) {
  const frame = document.querySelector("#structure");
  const loaded = new Promise((resolve) =>
    frame.addEventListener("load", resolve, { once: true }),
  );
  const withoutController = beforeController.includes(mode);
  frame.src = withoutController
    ? `./structure-${mode.slice("viewer-".length)}.html`
    : "./structure.html";
  await loaded;
  if (withoutController) {
    const inner = frame.contentWindow;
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
    const viewer = await frame.contentWindow.structureHost.ready;
    const send = (message) =>
      viewer.handleMessage(message, { throwOnError: true });
    if (mode === "viewer") {
      await send({ op: "clear_all", awaiting_structure: true });
      for (const message of data.messages) await send(message);
      if (
        viewer.getStructureData()?.elementCount !==
        data.binding.target.atomCount
      )
        throw Error("The viewer loaded a different atom axis.");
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
      dispose: () => viewer.dispose(),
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
