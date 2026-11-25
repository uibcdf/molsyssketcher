import {
  compareInteractionDiagrams,
  createInteractionSvgView,
} from "./assets/share/molsyssketcher/dist/index.js";

const input = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const views = {
  left: createInteractionSvgView(element("left-view"), {
    instanceId: "investigation-left",
  }),
  right: createInteractionSvgView(element("right-view"), {
    instanceId: "investigation-right",
  }),
};
let comparison = null;

function update() {
  for (const [side, view] of Object.entries(views)) {
    const current = view.state.accepted;
    const historical = view.state.historical;
    const page = current?.document.page;
    element(`${side}-context`).textContent = page
      ? `${page.native.page.method} · ${view.inspect().coverage} · ${page.native.page.total_count} observations`
      : "Choose a live frame.";
    const retained = page ?? historical?.snapshot.document.page;
    element(`${side}-details`).textContent = retained
      ? JSON.stringify(
          {
            analysis: retained.analysis,
            parents: retained.document.parents,
            structureIndex: retained.structureIndex,
            parameters: retained.native.page.parameters,
            software: retained.native.page.software,
            units: retained.native.page.measure_units,
          },
          null,
          2,
        )
      : "";
    element(`${side}-history`).hidden = !historical;
    element(`${side}-history-label`).textContent = historical
      ? `Historical frame ${historical.snapshot.document.page.structureIndex} · ${historical.inspection.coverage}`
      : "";
    element(`${side}-history-details`).textContent = historical
      ? JSON.stringify(historical.inspection, null, 2)
      : "";
  }
  element("retire-left").disabled = !views.left.state.accepted;
  const left = views.left.state.accepted?.document;
  const right = views.right.state.accepted?.document;
  const list = element("presence");
  list.replaceChildren();
  comparison = null;
  if (!left || !right) {
    element("comparison-status").textContent =
      "Choose a live frame on each side.";
    return;
  }
  const independent = compareInteractionDiagrams(left, right);
  comparison = element("mapped").checked
    ? compareInteractionDiagrams(left, right, {
        ...input.mapping,
        left: independent.left.target,
        right: independent.right.target,
      })
    : independent;
  element("comparison-status").textContent =
    comparison.status === "mapped"
      ? `${comparison.rows.length} mapped interaction groups`
      : comparison.status === "unavailable"
        ? comparison.reason
        : "Independent frame contexts.";
  if (comparison.status !== "mapped") return;
  for (const row of comparison.rows) {
    const item = document.createElement("li");
    item.textContent = `${row.type} · ${row.roles.map(({ role, atomIndices }) => `${role} [${atomIndices.join(", ")}]`).join(" · ")} · ${row.leftOccurrences.length} left, ${row.rightOccurrences.length} right`;
    list.append(item);
  }
}

async function choose(side, index) {
  const view = views[side];
  const current = view.state.accepted;
  if (
    current?.document.page.structureIndex === index ||
    view.state.operation.status === "pending"
  )
    return;
  const control = element(`${side}-frame`);
  control.disabled = true;
  try {
    const result = current
      ? await view.replaceFrame(current.documentGeneration, input.frames[index])
      : await view.replace(input.frames[index]);
    if (result.status === "accepted") update();
  } finally {
    control.disabled = false;
  }
}

await choose("left", 0);
await choose("right", 1);
for (const side of Object.keys(views))
  element(`${side}-frame`).onchange = (event) =>
    choose(side, Number(event.target.value));
element("mapped").onchange = update;
element("retire-left").onclick = () => {
  const { scene } = views.left.state.accepted;
  views.left.invalidate({
    kind: "frame",
    instanceId: scene.instanceId,
    sceneGeneration: scene.generation,
  });
  update();
};
window.investigationExample = {
  views,
  input,
  choose,
  update,
  get comparison() {
    return comparison;
  },
};
window.addEventListener(
  "pagehide",
  () => {
    for (const view of Object.values(views)) view.dispose();
  },
  { once: true },
);
