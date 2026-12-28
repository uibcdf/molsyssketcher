import {
  parseSketcherJson,
  createInteractionSvgView,
  describeAromaticContactCriteria,
  describeBakerHubbardCriteria,
  getInteractionPageStatus,
  getInteractionPageWindow,
} from "./assets/share/molsyssketcher/dist/index.js";

const {
  cases: geometricCases,
  classifiedCases = [],
  aromaticCase,
  pharmacophore,
  pharmacophoreText,
  pharmacophoreDisplay,
  pharmacophoreHypothesis,
} = await (await fetch("./inputs.json")).json();
const cases = [
  ...geometricCases,
  ...classifiedCases,
  ...(aromaticCase ? [aromaticCase] : []),
];
const element = (id) => document.getElementById(id);
const view = createInteractionSvgView(element("diagram"), {
  instanceId: "1iep-contact-diagram",
});
const chooser = element("scope");
const selection = element("selection");
const observed = element("observed-features");
const feature = element("feature");
const mode = element("feature-mode");
element("feature-control").hidden = !pharmacophore;
const multipleMethods = classifiedCases.length > 0 || !!aromaticCase;
if (multipleMethods) element("scope-label").textContent = "Analysis";
const caseKey = ({ cutoffNm, profile }) =>
  profile === "aromatic-contact"
    ? profile
    : profile
      ? `${profile}:${cutoffNm}`
      : String(cutoffNm);
const sameAnalysis = (left, right) =>
  ["owner", "id", "generation"].every(
    (field) => left?.[field] === right?.[field],
  );
for (const item of cases) {
  const option = document.createElement("option");
  option.value = caseKey(item);
  option.textContent =
    item.profile === "baker-hubbard"
      ? `Hydrogen bonds · H–A < ${item.cutoffNm.toFixed(2)} nm`
      : item.profile === "aromatic-contact"
        ? "Aromatic contact · native 1IEP reference"
        : `${multipleMethods ? "Geometric contacts · " : ""}${item.cutoffNm.toFixed(2)} nm`;
  chooser.append(option);
}
const readCase = () => cases.find((entry) => caseKey(entry) === chooser.value);
const acceptedCase = () => {
  const reference = view.state.accepted?.document.page.analysis;
  return cases.find(({ pages }) =>
    sameAnalysis(reference, pages[0].input.page.analysis),
  );
};
const pageByOffset = (offset) =>
  readCase()?.pages.find(
    ({ input }) => input.page.native.page.offset === offset,
  );
const occurrences = (pick) => [
  ...new Set(
    pick?.visibleMemberships.map(({ occurrenceIndex }) => occurrenceIndex),
  ),
];

function showFeatures(enable) {
  const { document, scene } = view.state.accepted;
  const { page, composition } = document;
  const parentIndex = composition.focusParentIndex;
  view.setPharmacophore(
    enable
      ? {
          ...(pharmacophoreHypothesis
            ? {
                schemaVersion: 2,
                display: mode.value,
                hypothesis: pharmacophoreHypothesis,
              }
            : { schemaVersion: 1 }),
          kind: "interaction-pharmacophore",
          target: {
            documentId: document.id,
            analysis: page.analysis,
            structureIndex: page.structureIndex,
            pageOffset: page.native.page.offset,
            occurrenceIndices: page.native.page.occurrence_indices,
            parentIndex,
            context: document.parents[parentIndex].molecule.context,
          },
          native: pharmacophore,
          nativeText: pharmacophoreText,
        }
      : null,
    scene.generation,
  );
}

function displayedHypothesis(layer) {
  return layer?.schemaVersion === 2 && layer.display === "hypothesis"
    ? layer.hypothesis
    : null;
}

function quantityText(record, display) {
  if (!record) return "Unavailable";
  if (!display) return "Native record retained. Verified display unavailable.";
  const { value, unit } = display;
  return `${Array.isArray(value) ? value.join(", ") : value} · ${unit}`;
}

function showFeatureDetails() {
  const layer = view.inspectPharmacophore();
  const ordinal = Number(feature.value);
  const row = layer?.native.payload.inventory.features[ordinal];
  const detail = element("feature-detail");
  detail.replaceChildren();
  if (!row) return;
  const { scene, document: diagram } = view.state.accepted;
  const { parentIndex } = layer.target;
  const fragment = scene.fragments.find(
    (entry) => entry.parentIndex === parentIndex,
  );
  const drawn = new Set(
    fragment?.scene?.atoms.map(({ semanticId }) => semanticId),
  );
  const bindings = diagram.page.correspondence.atoms;
  const bySource = new Map(
    bindings
      .filter(
        (atom) => atom.parentIndex === parentIndex && drawn.has(atom.atomId),
      )
      .map(({ sourceIndex, atomId }) => [sourceIndex, atomId]),
  );
  const verified =
    layer.nativeText === pharmacophoreText
      ? pharmacophoreDisplay[ordinal]
      : null;
  const geometry = row.geometry_atom_indices
    .map((index) => `${index} (${bySource.get(index) ?? "no drawing atom"})`)
    .join(", ");
  const fields = [
    ["Source atom indices", row.atom_indices.join(", ")],
    ["Geometry atom indices", geometry],
    ["Native center", quantityText(row.center, verified?.center)],
    ["Native direction", quantityText(row.direction, verified?.direction)],
    ["Native ring normal", quantityText(row.normal, verified?.normal)],
    ["Native charge", quantityText(row.charge, verified?.charge)],
  ];
  const hypothesis = displayedHypothesis(layer);
  if (hypothesis) {
    const site = hypothesis.sites[ordinal];
    const angle = `${hypothesis.directionTolerance.value}°`;
    const orientation =
      site.shape === "sphere and vector"
        ? `${angle} · directed donor vector`
        : site.shape === "disk"
          ? `${angle} · unoriented ring normal`
          : "No orientation constraint";
    fields.push(
      ["Constraint shape", site.shape],
      ["Positional tolerance", `${site.radiusNm} nm`],
      ["Angular tolerance", orientation],
      ["Essential", site.essential ? "Yes" : "No"],
      ["Weight", String(site.weight)],
    );
    if (site.orientation)
      fields.push([
        "Model orientation",
        `${site.orientation.join(", ")} · dimensionless`,
      ]);
  }
  for (const [label, value] of fields) {
    const term = document.createElement("dt");
    term.textContent = label;
    const definition = document.createElement("dd");
    definition.textContent = value;
    detail.append(term, definition);
  }
}

function updateFeatures() {
  const layer = view.inspectPharmacophore();
  const panel = element("feature-panel");
  panel.hidden = !layer;
  element("feature-mode-control").hidden =
    !pharmacophoreHypothesis && layer?.schemaVersion !== 2;
  mode.disabled = layer?.schemaVersion !== 2;
  if (!layer) {
    feature.replaceChildren();
    showFeatureDetails();
    return;
  }
  const { coverage, evaluated_families, inventory } = layer.native.payload;
  const hypothesis = displayedHypothesis(layer);
  element("feature-title").textContent = hypothesis
    ? "PharmacophoreMT reference hypothesis"
    : "PharmacophoreMT observed features";
  element("feature-note").textContent = hypothesis
    ? "Corner marks identify constraints. Drawing anchors are schematic. Physical criteria refer to the source frame."
    : "Dashed marks use partial drawing anchors. Native geometry uses the source frame. Tolerance is unavailable for this inventory.";
  element("feature-coverage").textContent = evaluated_families
    .map(
      (family) => `${family} · ${coverage[family].count || "evaluated empty"}`,
    )
    .join("; ");
  const previous = feature.value;
  feature.replaceChildren();
  inventory.features.forEach(({ kind }, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = `${index + 1}. ${kind}`;
    feature.append(option);
  });
  if (previous && Number(previous) < feature.options.length)
    feature.value = previous;
  feature.disabled = !feature.options.length;
  showFeatureDetails();
}

feature.onchange = showFeatureDetails;
mode.onchange = () => {
  const layer = view.inspectPharmacophore();
  if (layer?.schemaVersion !== 2) return;
  view.setPharmacophore(
    { ...layer, display: mode.value },
    view.state.accepted.scene.generation,
  );
  update();
};
observed.onchange = () => {
  showFeatures(observed.checked);
  update();
};

function update() {
  const current = view.state.accepted;
  if (!current) return;
  const page = current.document.page;
  const range = getInteractionPageWindow(page);
  const active = acceptedCase();
  if (active) chooser.value = caseKey(active);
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
  const criteria =
    describeBakerHubbardCriteria(page) ?? describeAromaticContactCriteria(page);
  element("criterion").hidden = !criteria;
  element("criterion").textContent = criteria ?? "";
  const noun =
    active?.profile === "aromatic-contact"
      ? "aromatic contacts"
      : active?.profile === "baker-hubbard"
        ? "hydrogen bonds"
        : "contacts";
  const text =
    getInteractionPageStatus(page) === "evaluated-empty"
      ? `Evaluated without ${noun} at this cutoff.`
      : `${retained} native ${noun} retained · ${current.scene.observations.length} shown.`;
  element("status").textContent = text;
  element("feature-control").hidden =
    !pharmacophore || active?.profile === "aromatic-contact";
  updateFeatures();
}

view.subscribeSelection((pick) => {
  const incident = occurrences(pick);
  element("keep-contact").disabled = incident.length !== 1;
  if (!pick) {
    selection.textContent = "Select an observation or atom.";
    return;
  }
  const report = view.inspect();
  const profile = acceptedCase()?.profile;
  const description = pick.member
    ? pick.member.role.replaceAll("_", " ")
    : pick.kind === "observation"
      ? profile === "baker-hubbard"
        ? "Hydrogen bond"
        : profile === "aromatic-contact"
          ? "Aromatic contact"
          : "Geometric contact"
      : pick.kind === "molecular"
        ? `${pick.molecular.kind} ${pick.molecular.semanticId}`
        : view.state.accepted.document.parents[pick.parentIndex]?.label;
  const endpoint = pick.member?.atoms
    .map(({ atomId, sourceIndex }) => `${atomId} (source index ${sourceIndex})`)
    .join(", ");
  const quantities = report.observations
    .filter(({ occurrenceIndex }) => incident.includes(occurrenceIndex))
    .flatMap(({ measurements }) => measurements)
    .map(
      ({ field, value, unit }) =>
        `${profile ? field.replaceAll("_", " ") + " " : ""}${value} ${unit}`,
    );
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
    observed.disabled = true;
    mode.disabled = true;
    const result = await pending;
    if (ticket !== intent) return;
    if (result.status !== "accepted") throw Error("Unavailable page");
    if (input.kind === "interaction-diagram-snapshot") {
      const layer = view.inspectPharmacophore();
      observed.checked = !!layer;
      mode.value = layer?.schemaVersion === 2 ? layer.display : "observed";
    } else if (
      pharmacophore &&
      observed.checked &&
      acceptedCase()?.profile !== "aromatic-contact"
    )
      showFeatures(true);
    update();
    selection.textContent = "Select an observation or atom.";
  } catch {
    if (ticket === intent) {
      update();
      element("status").textContent = "This diagram could not be opened.";
    }
  } finally {
    if (ticket === intent) observed.disabled = false;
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
    const saved = parseSketcherJson(await file.arrayBuffer());
    if (saved.kind !== "interaction-diagram-snapshot")
      throw Error("Expected saved diagram");
    const analysis = saved.document?.page?.analysis;
    if (
      !cases.some(({ pages }) =>
        sameAnalysis(analysis, pages[0].input.page.analysis),
      )
    )
      throw Error("Expected a saved 1IEP contact diagram");
    await show(saved, undefined, ticket);
  } catch {
    if (ticket === intent) {
      update();
      observed.disabled = false;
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
const fileStem = () => {
  switch (acceptedCase()?.profile) {
    case "baker-hubbard":
      return "1iep-hydrogen-bonds";
    case "aromatic-contact":
      return "1iep-aromatic-ring-contact";
    default:
      return null;
  }
};
element("save").onclick = () =>
  download(
    JSON.stringify(view.exportSnapshot()) + "\n",
    `${fileStem() ?? "1iep"}.interactions.json`,
    "application/json",
  );
element("figure").onclick = () =>
  download(
    view.exportFigureSvg(),
    `${fileStem() ?? "1iep-contacts"}.svg`,
    "image/svg+xml",
  );

await show(cases[0].pages[0].input);
if (!view.state.accepted) throw Error("The 1IEP diagram did not load.");
window.ligandContacts = { view, cases };
window.addEventListener("pagehide", () => view.dispose(), { once: true });
