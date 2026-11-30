const mode = new URL(location.href).searchParams.get("view");
const data = await (await fetch("./linked.json")).json();

if (mode === "viewer") {
  const frame = document.querySelector("#structure");
  const loaded = new Promise((resolve) =>
    frame.addEventListener("load", resolve, { once: true }),
  );
  frame.src = "./structure.html";
  await loaded;
  const viewer = await frame.contentWindow.structureHost.ready;
  const send = (message) =>
    viewer.handleMessage(message, { throwOnError: true });
  await send({ op: "clear_all", awaiting_structure: true });
  for (const message of data.messages) await send(message);
  if (viewer.getStructureData()?.elementCount !== data.binding.target.atomCount)
    throw Error("The viewer loaded a different atom axis.");
  window.isolated = {
    async select() {
      await send({ op: "set_active_selection", atom_indices: [29] });
      this.selectionReceived =
        viewer.currentActiveSelection.atom_indices.join(",") === "29";
    },
    dispose: () => viewer.dispose(),
  };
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
    select() {
      view.setSelection(scene.incidences[0].id, scene.generation);
      this.selectionReceived =
        view.state.selection?.member.atoms[0].sourceIndex === 431;
    },
    dispose: () => view.dispose(),
  };
} else throw Error("Expected a diagram or viewer isolation mode.");
