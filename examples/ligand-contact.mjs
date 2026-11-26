import {
  createInteractionSvgView,
  getInteractionPageStatus,
  getInteractionPageWindow,
} from "./assets/share/molsyssketcher/dist/index.js";

const { cases } = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const view = createInteractionSvgView(element("diagram"), {
  instanceId: "1iep-contact-diagram",
});
const chooser = element("scope");
const selection = element("selection");
for (const item of cases) {
  const option = document.createElement("option");
  option.value = String(item.cutoffNm);
  option.textContent = `${item.cutoffNm.toFixed(2)} nm`;
  chooser.append(option);
}
const readCase = () =>
  cases.find(({ cutoffNm }) => String(cutoffNm) === chooser.value);
const pageByOffset = (offset) =>
  readCase()?.pages.find(
    ({ input }) => input.page.native.page.offset === offset,
  );
const occurrences = (pick) => [
  ...new Set(
    pick?.visibleMemberships.map(({ occurrenceIndex }) => occurrenceIndex),
  ),
];

function update() {
  const current = view.state.accepted;
  if (!current) return;
  const page = current.document.page;
  const range = getInteractionPageWindow(page);
  chooser.value = String(page.native.page.parameters.cutoff_nm);
  const known = pageByOffset(range.offset)?.input.page.analysis;
  const browsable =
    known &&
    ["owner", "id", "generation"].every(
      (field) => known[field] === page.analysis[field],
    );
  element("previous").disabled = !browsable || range.previousOffset === null;
  element("next").disabled = !browsable || range.nextOffset === null;
  element("clear-filter").disabled =
    current.scene.filter.occurrenceIndices === null;
  const retained = range.count
    ? `${range.offset + 1}–${range.offset + range.count} of ${range.total}`
    : "0";
  const text =
    getInteractionPageStatus(page) === "evaluated-empty"
      ? "Evaluated without contacts at this cutoff."
      : `${retained} native contacts retained · ${current.scene.observations.length} shown.`;
  element("status").textContent = text;
}

view.subscribeSelection((pick) => {
  const incident = occurrences(pick);
  element("keep-contact").disabled = incident.length !== 1;
  if (!pick) {
    selection.textContent = "Select an observation or atom.";
    return;
  }
  const report = view.inspect();
  const description = pick.member
    ? pick.member.role.replaceAll("_", " ")
    : pick.kind === "observation"
      ? "Geometric contact"
      : pick.kind === "molecular"
        ? `${pick.molecular.kind} ${pick.molecular.semanticId}`
        : view.state.accepted.document.parents[pick.parentIndex]?.label;
  const endpoint = pick.member?.atoms
    .map(({ atomId, sourceIndex }) => `${atomId} (source index ${sourceIndex})`)
    .join(", ");
  const quantities = report.observations
    .filter(({ occurrenceIndex }) => incident.includes(occurrenceIndex))
    .flatMap(({ measurements }) => measurements)
    .map(({ value, unit }) => `${value} ${unit}`);
  selection.textContent = [description, endpoint, ...quantities]
    .filter(Boolean)
    .join(" · ");
});

let intent = 0;
async function show(input, direction, ticket = ++intent) {
  if (!input || ticket !== intent) return;
  try {
    const pending = direction
      ? view.replacePage(
          direction,
          view.state.accepted.documentGeneration,
          input,
        )
      : view.replace(input);
    element("previous").disabled = true;
    element("next").disabled = true;
    const result = await pending;
    if (ticket !== intent) return;
    if (result.status !== "accepted") throw Error("Unavailable page");
    update();
    selection.textContent = "Select an observation or atom.";
  } catch {
    if (ticket === intent) {
      update();
      element("status").textContent = "This diagram could not be opened.";
    }
  }
}

for (const [id, key] of [
  ["previous", "previousOffset"],
  ["next", "nextOffset"],
]) {
  element(id).onclick = () => {
    const offset = getInteractionPageWindow(view.state.accepted.document.page)[
      key
    ];
    void show(pageByOffset(offset)?.input, id);
  };
}
chooser.onchange = () => show(readCase()?.pages[0]?.input);
element("keep-contact").onclick = () => {
  const selected = occurrences(view.state.selection);
  if (selected.length !== 1) return;
  view.setFilter(
    { occurrenceIndices: selected },
    view.state.accepted.scene.generation,
  );
  update();
};
element("clear-filter").onclick = () => {
  view.setFilter(
    { occurrenceIndices: null },
    view.state.accepted.scene.generation,
  );
  update();
};
element("open").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++intent;
  try {
    if (file.size > 6_500_000) throw Error("File too large");
    const saved = JSON.parse(await file.text());
    if (saved.kind !== "interaction-diagram-snapshot")
      throw Error("Expected saved diagram");
    const analysis = saved.document?.page?.analysis;
    if (
      !cases.some(({ pages }) => {
        const reference = pages[0].input.page.analysis;
        return ["owner", "id", "generation"].every(
          (field) => reference[field] === analysis?.[field],
        );
      })
    )
      throw Error("Expected a saved 1IEP contact diagram");
    await show(saved, undefined, ticket);
  } catch {
    if (ticket === intent) {
      update();
      element("status").textContent = "This saved diagram could not be read.";
    }
  }
};

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
element("save").onclick = () =>
  download(
    JSON.stringify(view.exportSnapshot()) + "\n",
    "1iep.interactions.json",
    "application/json",
  );
element("figure").onclick = () =>
  download(view.exportFigureSvg(), "1iep-contacts.svg", "image/svg+xml");

await show(cases[0].pages[0].input);
if (!view.state.accepted) throw Error("The 1IEP diagram did not load.");
window.ligandContacts = { view, cases };
window.addEventListener("pagehide", () => view.dispose(), { once: true });
