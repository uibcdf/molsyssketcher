import {
  parseSketcherJson,
  compareInteractionDiagrams,
  createInteractionSvgView,
} from "./assets/share/molsyssketcher/dist/index.js";

const input = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const verifyPage =
  input.verifyQuantities === true
    ? async ({ native }, { signal }) => {
        const response = await fetch("./verify-quantities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: native.page,
            quantityRecordsText: native.quantityRecordsText,
          }),
          signal,
        });
        return (
          response.ok &&
          (await response.json()).kind === "interaction-page-verification"
        );
      }
    : undefined;
const views = {
  left: createInteractionSvgView(
    element("left-view"),
    { instanceId: "investigation-left" },
    verifyPage,
  ),
  right: createInteractionSvgView(
    element("right-view"),
    { instanceId: "investigation-right" },
    verifyPage,
  ),
};
const chosenFrames = { left: null, right: null };
let comparison = null;
let openIntent = 0;
element("host-open").hidden = verifyPage === undefined;

function chosenFrame(side, accepted) {
  const previous = chosenFrames[side];
  return previous && previous.generation === accepted?.documentGeneration
    ? previous.index
    : null;
}

function update() {
  for (const [side, view] of Object.entries(views)) {
    const current = view.state.accepted;
    const historical = view.state.historical;
    const page = current?.document.page;
    const choice = chosenFrame(side, current);
    const control = element(`${side}-frame`);
    control.value = choice === null ? "" : String(choice);
    control.options[0].textContent =
      current && choice === null ? "Opened diagram" : "Choose a prepared frame";
    element(`${side}-context`).textContent = page
      ? `${page.native.page.method} · ${view.inspect().coverage} · ${page.native.page.total_count} observations${current.pageVerifiedByHost ? " · quantities verified by host" : ""}`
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
  const choice = chosenFrame(side, current);
  const control = element(`${side}-frame`);
  const candidate = input.frames[index];
  control.value = choice === null ? "" : String(choice);
  if (
    !candidate ||
    index === choice ||
    control.disabled ||
    view.state.operation.status === "pending"
  )
    return;
  control.disabled = true;
  try {
    const result =
      choice === null
        ? await view.replace(candidate)
        : await view.replaceFrame(current.documentGeneration, candidate);
    if (
      result.status === "accepted" &&
      view.state.accepted === result.accepted
    ) {
      chosenFrames[side] = {
        index,
        generation: result.accepted.documentGeneration,
      };
      update();
    }
  } finally {
    control.disabled = false;
  }
}

await choose("left", 0);
await choose("right", 1);
const ownerReferences = input.references
  ? await (
      await import("./owner-references.mjs")
    ).mountOwnerReferences(
      element("owner-references"),
      input.references,
      verifyPage,
    )
  : null;
for (const side of Object.keys(views))
  element(`${side}-frame`).onchange = (event) => {
    if (event.target.value !== "")
      return choose(side, Number(event.target.value));
  };
element("mapped").onchange = update;
element("open-left").onchange = async (event) => {
  const picker = event.target;
  const file = picker.files[0];
  if (!file) return;
  picker.value = "";
  const intent = ++openIntent;
  const status = element("open-status");
  status.textContent = "Opening diagram…";
  try {
    if (file.size > 1_000_000) throw Error("Diagram file exceeds its limit.");
    const data = parseSketcherJson(await file.arrayBuffer());
    if (intent !== openIntent) return;
    const result = await views.left.replace(data);
    if (intent !== openIntent) return;
    status.textContent =
      result.status === "accepted" ? "Diagram opened." : "Diagram refused.";
    if (result.status === "accepted") {
      element("mapped").checked = false;
      update();
    }
  } catch {
    if (intent === openIntent) status.textContent = "Diagram refused.";
  }
};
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
  verifyPage,
  ownerReferences,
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
    ownerReferences?.view.dispose();
    for (const view of Object.values(views)) view.dispose();
  },
  { once: true },
);
