// Topology labels are search aids. Requests identify a row within one exact file.
const kinds = new Map([
  ["molecule", "Molecules"],
  ["chain", "Chains"],
  ["group", "Residues and groups"],
]);
const reasons = new Map([
  [
    "atom-limit",
    "This selection exceeds the 256-atom drawing limit. Choose a smaller group.",
  ],
  ["incomplete-map", "Some selected atoms have no mapping to this analysis."],
  [
    "other-state",
    "The active chemical state cannot be drawn with this conversion.",
  ],
  [
    "reordered-chemistry",
    "The chemical and topology atom orders differ. This conversion requires aligned atoms.",
  ],
  [
    "open-boundary",
    "The selection cuts a bond without a verified continuation. Choose the complete molecule.",
  ],
  [
    "incomplete-chemistry",
    "The saved chemistry is incomplete for this drawing.",
  ],
  ["missing-rdkit", "RDKit is unavailable in the Python host."],
  [
    "unsupported-stereo",
    "This conversion cannot preserve the declared stereochemistry.",
  ],
  [
    "invalid-target",
    "The returned drawing does not match the requested topology or chemical state.",
  ],
]);
const identity = (row) => row.kind + ":" + row.index;
const label = (row) =>
  (row.name ? row.name + " · " : "") + row.kind + " " + row.index;
const index = (n) => Number.isSafeInteger(n) && n >= 0;
function requireMatch(condition) {
  if (!condition) throw Error("invalid-target");
}
export function checkTargets(rows) {
  requireMatch(Array.isArray(rows));
  const identities = new Set();
  for (const row of rows) {
    const atoms = row?.topologyIndices;
    requireMatch(
      kinds.has(row?.kind) &&
        index(row.index) &&
        typeof row.name === "string" &&
        !identities.has(identity(row)) &&
        Array.isArray(atoms) &&
        atoms.length > 0 &&
        atoms.every((v, i) => index(v) && (!i || atoms[i - 1] < v)),
    );
    identities.add(identity(row));
  }
}

// The two responses come from the same worker. Check the complete membership
// and each explicit axis before entering the workspace replacement guard.
export function checkDrawing(result, { target, frame, axes }) {
  const { selection, attachment, analysis } = result;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  requireMatch(
    same(selection?.target, target) &&
      same(attachment.frames[0], frame) &&
      same(attachment.atoms, axes),
  );
  if (selection.status === "unavailable") throw Error(selection.reason);
  const doc = selection.document;
  const info = doc?.provider?.options?.h5msm;
  const context = doc?.context;
  requireMatch(
    selection.status === "prepared" &&
      info?.schemaVersion === 1 &&
      info.name === target.name &&
      same(info?.analysis, analysis) &&
      same(info.frame, frame) &&
      info.kind === target.kind &&
      info.index === target.index &&
      context.molecule.owner === "MolSysMT" &&
      context.molecule.generation === analysis.generation &&
      context.molecule.id === label(target) &&
      same(context.preparation, frame.preparation) &&
      context.chemicalState === frame.preparation.id &&
      context.structure ===
        "structure " +
          frame.analysisIndex +
          " · source " +
          frame.sourceIndex +
          " · stored " +
          frame.structureIndex &&
      doc.atoms.length === target.topologyIndices.length &&
      info.atoms.length === doc.atoms.length &&
      info.atoms.every((atom, i) => {
        const j = atom.analysisIndex;
        return (
          index(j) &&
          atom.atomId === doc.atoms[i].id &&
          atom.topologyIndex === target.topologyIndices[i] &&
          axes.topologyIndices[j] === atom.topologyIndex &&
          axes.sourceIndices[j] === atom.sourceIndex &&
          axes.chemicalAtomIndices[j] === atom.chemicalAtomIndex &&
          axes.structureAtomIndices[j] === atom.structureAtomIndex
        );
      }),
  );
  return doc;
}

export function mountSystemMolecules(field, read, cancel) {
  const button = field("browse"),
    form = field("targets"),
    search = field("search"),
    picker = field("selection");
  const draw = field("draw"),
    count = field("target-count");
  let catalogue;
  const collator = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  });
  function display(visible) {
    form.hidden = !visible;
    button.setAttribute("aria-expanded", String(visible));
    button.textContent = visible ? "Hide molecules" : "Browse molecules";
  }
  function filter() {
    const terms = search.value.toLowerCase().split(/\s+/);
    const matches = catalogue.rows.filter((row) =>
      terms.every((term) => label(row).toLowerCase().includes(term)),
    );
    picker.replaceChildren();
    if (matches.length !== 1)
      picker.add(
        new Option(
          matches.length
            ? "Choose a molecule, chain or residue"
            : "No matching sources",
          "",
        ),
      );
    for (const [kind, title] of kinds) {
      const group = document.createElement("optgroup");
      group.label = title;
      const rows = matches
        .filter((row) => row.kind === kind)
        .sort((a, b) => collator.compare(label(a), label(b)));
      for (const row of rows) {
        const n = row.topologyIndices.length;
        group.append(
          new Option(
            label(row) + " · " + n + (n === 1 ? " atom" : " atoms"),
            identity(row),
          ),
        );
      }
      if (rows.length) picker.append(group);
    }
    picker.disabled = !matches.length;
    draw.disabled = !picker.value;
    const frame = catalogue.frame;
    count.textContent = catalogue.rows.length
      ? matches.length +
        " of " +
        catalogue.rows.length +
        " · Structure " +
        frame.analysisIndex +
        " · Chemical state " +
        frame.chemicalStateIndex
      : "This topology has no molecules, chains or residues with assigned atoms.";
  }
  button.onclick = () => {
    if (!form.hidden) {
      cancel();
      display(false);
    } else if (
      catalogue?.frame.analysisIndex === field("index").valueAsNumber
    ) {
      display(true);
      search.focus();
    } else void read();
  };
  search.oninput = () => {
    cancel();
    filter();
  };
  picker.onchange = () => {
    cancel();
    draw.disabled = !picker.value;
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const target = catalogue?.rows.find(
      (row) => identity(row) === picker.value,
    );
    if (
      target &&
      catalogue.frame.analysisIndex === field("index").valueAsNumber
    )
      void read({ target, frame: catalogue.frame, axes: catalogue.axes });
  };
  return {
    clear() {
      catalogue = undefined;
      search.value = "";
      picker.replaceChildren();
      count.textContent = "";
      display(false);
    },
    updateFrame(i) {
      if (catalogue?.frame.analysisIndex !== i) display(false);
    },
    show(rows, frame, axes) {
      checkTargets(rows);
      catalogue = { rows, frame, axes };
      search.value = "";
      filter();
      display(true);
      search.focus();
    },
    receive: checkDrawing,
    reason: (key) =>
      reasons.get(key) ?? "Could not prepare a drawing for this selection.",
  };
}
