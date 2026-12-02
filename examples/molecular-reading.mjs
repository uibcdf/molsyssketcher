import { createMolecularSvgView } from "./assets/share/molsyssketcher/dist/index.js";

const { cases } = await (await fetch("./inputs.json")).json();
const element = (id) => document.getElementById(id);
const selector = element("molecule");
const mapControl = element("atom-map-control");
const atomMap = element("atom-map");
const view = createMolecularSvgView(element("drawing"), {
  instanceId: "molecular-reading",
  fontFamily: "MolSys Reading Serif",
  fontSize: 32,
  labelLayout: "fit",
});
for (const item of cases.toSorted((left, right) =>
  left.label.localeCompare(right.label, "en"),
)) {
  const option = document.createElement("option");
  option.value = item.id;
  option.textContent = item.label;
  selector.append(option);
}
selector.value = cases[0].id;
const describe = (pick) =>
  pick ? view.describeSelection(pick) : "Choose an atom or bond.";
view.subscribeInteraction((event) => {
  if (event.kind === "focus")
    element("announcement").textContent = event.pick
      ? `Focused ${describe(event.pick)}`
      : "Keyboard target cleared.";
  else if (event.kind === "selection" || event.kind === "atom-layer") {
    const selection = view.state.selection;
    const label = describe(selection);
    atomMap.value = selection?.kind === "atom" ? selection.semanticId : "";
    if (atomMap.selectedIndex < 0) atomMap.selectedIndex = 0;
    element("selection").textContent = label;
    if (event.kind === "selection")
      element("announcement").textContent = event.pick
        ? `Selected ${label}`
        : "Selection cleared.";
    else if (view.state.focus || view.state.selection)
      element("announcement").textContent = describe(
        view.state.focus ?? view.state.selection,
      );
  } else if (event.kind === "scene") {
    const { document, scene } = event.accepted;
    const mappedAtoms = document.atoms.filter(
      (atom) => atom.atomMapNumber !== undefined,
    );
    atomMap.replaceChildren(
      new Option("Choose a mapped atom", ""),
      ...mappedAtoms.map(
        ({ id, element, atomMapNumber }) =>
          new Option(`${atomMapNumber} · ${element} · ${id}`, id),
      ),
    );
    mapControl.hidden = mappedAtoms.length === 0;
    element("selection").textContent = describe(null);
    element("source").textContent = JSON.stringify(
      {
        original: document.original,
        context: document.context,
        provider: document.provider,
      },
      null,
      2,
    );
    const overlaps = scene.labelLayout.remainingOverlaps;
    const adjusted = scene.labelLayout.initialOverlaps > 0;
    element("label-status").textContent = overlaps
      ? `${overlaps} label overlaps remain. Use the keyboard to inspect exact atoms.`
      : adjusted
        ? "Labels adjusted to clear overlaps."
        : "";
    element("announcement").textContent = `Molecule ${document.id} ready.`;
  }
});
async function choose(id) {
  const item = cases.find((entry) => entry.id === id);
  const result = await view.replace(item.document);
  if (result.status === "accepted" && item.atomLayer)
    view.setAtomLayer(item.atomLayer, result.accepted.scene.generation);
  return result;
}
selector.onchange = () => choose(selector.value);
atomMap.onchange = () =>
  view.setSelection(
    atomMap.value ? { kind: "atom", semanticId: atomMap.value } : null,
    view.state.accepted.scene.generation,
  );
if ((await choose(selector.value)).status !== "accepted")
  throw Error("The molecular reading profile did not load.");
window.molecularReading = { view, cases, choose };
window.addEventListener("pagehide", () => view.dispose(), { once: true });
