import {
  compareInteractionDiagrams,
  createInteractionInspector,
  createMolecularInspector,
  createSketcherWorkspace,
  describeInteractionLimits,
  describeInteractionMeasurementField,
  describeInteractionTarget,
  describeSystemFrame,
  getInteractionObservationMeasurements,
  getInteractionPageStatus,
  getInteractionSystemFrame,
  inspectInteractionTemporalSummary,
  inspectWorkspaceRelationship,
  interactionAtomSource,
  interactionTypeLabel,
  isDraftInteractionHistorical,
  mapInteractionParticipantToViewer,
  mapViewerSelectionToInteractionRoles,
  parseSketcherJson,
  prepareInteractionDiagramSnapshot,
  prepareMolecularViewDraftSnapshot,
  prepareMolecularViewSnapshot,
  prepareSketcherWorkspaceDraftSnapshot,
  prepareSketcherWorkspaceSnapshot,
  prepareSystemSessionSnapshot,
  renderInteractionTemporalSummary,
  sameMolecularContext,
  SketcherError,
  viewportBounds,
  WORKSPACE_DRAFT_FILE_LIMIT,
} from "./assets/share/molsyssketcher/dist/index.js";
import { mountDepositedBoundaries } from "./deposited-boundaries.mjs";
import { interactionCsv, temporalFigure } from "./workspace-exports.mjs";

const element = (id) => document.getElementById(id);
const host = element("workspace");
const layout = element("layout");
const compact = element("compact");
const activePane = element("active-pane");
const narrow = matchMedia("(max-width: 740px)");
const roomForBoth = matchMedia("(min-width: 1140px)");
let previousLayout = "auto";
let onlyPane;
function applyLayout() {
  const mode = onlyPane || layout.value;
  const split =
    mode === "auto" ? roomForBoth.matches : mode === "split" && !narrow.matches;
  const single = ["molecular", "interaction"].includes(mode);
  if (!single) previousLayout = mode;
  host.dataset.layout = single ? mode : split ? "split" : "stacked";
  if (single) activePane.value = mode;
  element("split").disabled = !split;
  const width = element("split").valueAsNumber;
  host.style.setProperty("--left", width + "fr");
  host.style.setProperty("--right", 100 - width + "fr");
  host.toggleAttribute("data-compact", compact.checked);
  element("inspect-pane").hidden = host.hidden || !compact.checked || single;
  for (const panel of host.querySelectorAll("[data-workspace-panel]")) {
    panel.toggleAttribute(
      "data-active",
      panel.dataset.workspacePanel === activePane.value,
    );
    const expand = panel.querySelector("[data-expand]");
    if (expand) {
      expand.hidden = !!onlyPane;
      expand.textContent = single ? "Both views" : "Expand";
      expand.title = single
        ? "Restore the two drawings"
        : "Inspect this drawing at full size";
    }
  }
}
for (const control of [layout, element("split"), compact, activePane])
  control.oninput = applyLayout;
narrow.addEventListener("change", applyLayout);
roomForBoth.addEventListener("change", applyLayout);
function activatePanel(panel) {
  const name = panel.dataset.workspacePanel;
  if (layout.value === "interaction" || layout.value === "molecular")
    layout.value = name;
  activePane.value = name;
  applyLayout();
}
for (const type of ["focusin", "pointerdown"])
  host.addEventListener(type, (event) => {
    const panel = event.target.closest("[data-workspace-panel]");
    if (panel && !panel.hasAttribute("data-active")) activatePanel(panel);
  });
const status = element("status");
const openProblem = element("open-problem");
function explainRefusal(error) {
  if (error.message === "session-host")
    return "Open this session in a workspace with H5MSM support.";
  if (error instanceof SyntaxError)
    return "Choose a complete JSON file saved by MolSysSketcher.";
  if (error instanceof SketcherError) {
    switch (error.path) {
      case "$.json":
        return error.message;
      case "$.summary":
        return "Check the saved structure sample and its weights.";
      case "$.systemFrame":
      case "$.frame":
        return "The structure or chemical state does not match the saved analysis. Check the source and stored structure indices in the original H5MSM file.";
      case "$.systemDrawing":
      case "$.source":
      case "$.presentation":
        return "Check the file identity, selected structure and presentation in the saved session.";
      case "$.native.evaluationScope":
        return "The contact and the evaluated atom sets disagree. Check the original analysis and its selection.";
      case "$.native.page.atom_source_indices":
        return "The atom map assigns the same source index to multiple atoms. Check the prepared model.";
      case "$.native.quantityRecordsText":
        return "The page measurements could not be verified. Check the original quantity records, units and values.";
      case "$.native.page.measurements":
        return error.message;
    }
    if (error.code === "input-limit")
      return "The file exceeds the supported limits. Try opening the two views separately.";
    if (error.code === "unsupported-schema")
      return "This file version is unsupported. Check which version of MolSysSketcher saved it.";
    if (error.code === "invalid-input")
      return "Check the file type and the saved source references. Use Open draft for files that include edits.";
  }
  return "Check the selected file and the availability of its preparation or verification service.";
}
const runtime = document.querySelector('meta[name="system-viewer"]')?.content;
const viewer = runtime
  ? (await import("./system-viewer.mjs")).mountSystemViewer({
      runtime,
      interaction: () => workspace.views.interaction,
      forward: mapInteractionParticipantToViewer,
      reverse: mapViewerSelectionToInteractionRoles,
    })
  : null;
const catalogue = document.querySelector('meta[name="system-inventory"]')
  ? (await import("./system-catalogue.mjs")).mountCatalogue({
      publish: openStructure,
      prepareSession: prepareSystemSessionSnapshot,
      describeSystemFrame,
      viewer,
      openMolecule: openSystemMolecule,
      compare: compareInteractionDiagrams,
      renderMeasurements,
      inspectSummary: inspectInteractionTemporalSummary,
      renderSummary: renderInteractionTemporalSummary,
      exportSummary: (accepted, request) =>
        download(
          temporalFigure(accepted, request, document),
          "temporal-presence.svg",
          "image/svg+xml",
        ),
      typeLabel: interactionTypeLabel,
      refresh: () => session?.refreshSystem(),
      inspect: inspectOccurrence,
    })
  : null;
const provider = document.querySelector('meta[name="molecular-draft-provider"]')
  ? await import("./draft-editor.mjs")
  : null;
async function verifyPage({ native }, { signal }) {
  const { requestQt, measurementProblem } = await import(
    "./workspace-provider.mjs"
  );
  const body = JSON.stringify({
    page: native.page,
    quantityRecordsText: native.quantityRecordsText,
  });
  let reply;
  if (window.molsyssketcherProvider) {
    reply = await requestQt(
      window.molsyssketcherProvider,
      "verifyPage",
      "verify-" + crypto.randomUUID(),
      body,
      AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    );
  } else {
    const response = await fetch("./verify-quantities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body,
    });
    if (!response.ok && response.status !== 422) return false;
    reply = await response.json();
    if (!response.ok && reply?.status !== "failed") return false;
  }
  const problem = measurementProblem(reply?.code);
  if (problem)
    throw new SketcherError(
      "invalid-input",
      problem,
      "$.native.page.measurements",
    );
  return (
    reply?.status !== "failed" &&
    reply?.kind === "interaction-page-verification"
  );
}
const workspace = createSketcherWorkspace(
  host,
  {
    instanceId: "review-workspace",
    molecular: { labelLayout: "fit" },
    rememberPrevious: true,
  },
  document.querySelector('meta[name="verify-quantities"]')
    ? verifyPage
    : undefined,
  provider?.prepareSource,
);
const response = await fetch("./samples.json");
if (!response.ok) throw Error("The prepared examples are unavailable.");
const samples = await response.json();
const draftEditor = provider?.mountMolecularDraftEditor;
if (draftEditor) {
  element("import-form").hidden = false;
  element("import-provider").textContent =
    "RDKit · Choose the format. A selected file takes precedence over pasted text.";
  element("sample").append(
    new Option("Ethanol · chemical editing", "ethanol"),
    new Option("Ethanol · water hydrogen bond", "ethanol-water"),
    new Option("Tetrahedral stereo · source review", "tetra-a"),
    new Option("Alkene stereo · source review", "alkene-a"),
  );
  element("open-draft-label").hidden = false;
}
if (samples["missing-mass"])
  element("sample").append(
    new Option("Missing mass demonstration", "missing-mass"),
  );
for (const [key, title, hint] of [
  [
    "1brs-asp",
    "1BRS · Ionic contact",
    "Follow ARG and ASP across the interface",
  ],
  ["1iep-sti", "1IEP · Hydrogen bonds", "Inspect ligand atoms and their roles"],
  ["ethanol-water", "Edit ethanol", "Validate a draft with RDKit"],
  ["interface", "Water bridge", "Trace the path between participants"],
  ["ligand", "Ring interaction", "Explore a ligand and its surroundings"],
]) {
  if (!samples[key] || (key === "ethanol-water" && !draftEditor)) continue;
  const quick = element("quick-start");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = title;
  const detail = document.createElement("span");
  detail.textContent = hint;
  button.append(detail);
  button.onclick = () => {
    element("sample").value = key;
    element("example-scope").value = "workspace";
    element("examples").requestSubmit();
  };
  quick.append(button);
  if (quick.childElementCount === 3) break;
}
let controls = [];
let intent = 0;
let sessionOpening;
let draftInteractionContext;
let mountedDraft;
let session;
let draftBeforeOpening;
let switchingMolecule = false;
const guard = element("draft-guard");
const recovery = element("save-recovery");

function protectDraft(event) {
  event.preventDefault();
  event.returnValue = true;
}

function updateSaveLabel() {
  const name =
    onlyPane === "molecular"
      ? "Save molecule"
      : onlyPane === "interaction"
        ? "Save diagram"
        : "Save workspace";
  element("save").textContent = element("save-active-draft").hidden
    ? name
    : name + " (sources only)";
  element("save-session").textContent = element("save-active-draft").hidden
    ? "Save session"
    : "Save session (sources only)";
}

function updateDraftActions(active, state) {
  if (state.dirty) window.addEventListener("beforeunload", protectDraft);
  else window.removeEventListener("beforeunload", protectDraft);
  element("save-active-draft").hidden = !active;
  updateSaveLabel();
  element("save-active-draft").disabled = state.saving;
  element("save-draft-only").hidden = !active;
  element("save-draft-only").disabled = state.saving;
  if (!guard.open) return;
  element("draft-guard-status").textContent = state.message;
  element("draft-guard-save").disabled = state.saving;
  element("draft-guard-confirm").hidden = state.result !== "requested";
}

// A browser download cannot confirm a write. Only a completed native save
// or an explicit choice may release the pending opening.
function confirmReplacement(editor) {
  guard.showModal();
  updateDraftActions(true, editor.fileState());
  return new Promise((resolve) => {
    let pending = true;
    function finish(proceed) {
      if (!pending) return;
      pending = false;
      guard.close();
      guard.oncancel = null;
      for (const button of guard.querySelectorAll("button"))
        button.onclick = null;
      resolve(proceed);
    }
    guard.oncancel = (event) => {
      event.preventDefault();
      finish(false);
    };
    element("draft-guard-cancel").onclick = () => finish(false);
    element("draft-guard-discard").onclick = () => finish("discard");
    element("draft-guard-confirm").onclick = () => {
      if (editor.fileState().result === "requested") finish(true);
    };
    element("draft-guard-save").onclick = async () => {
      if ((await editor.save()) === "saved") finish(true);
    };
  });
}

// Resolve the native row by occurrence ID on its own page, including
// repeated contacts and later pages whose first occurrence is not zero.
function renderMeasurements(
  page,
  occurrence,
  { compact, verified, role, coordinates },
) {
  const values = getInteractionObservationMeasurements(page, occurrence);
  if (!values?.length) return null;
  const label = describeInteractionMeasurementField;
  const reading = ({ value, unit }) => value + " " + unit;
  if (compact && values.length === 1) {
    const text = document.createElement("span");
    text.dataset.measurements = "";
    text.textContent = label(values[0].field) + " " + reading(values[0]);
    return text;
  }
  const details = document.createElement("details");
  details.dataset.measurements = "";
  const summary = document.createElement("summary");
  summary.textContent = compact
    ? values.length + " measurements"
    : "Measurements · Structure " +
      page.structureIndex +
      " · Occurrence " +
      occurrence;
  const table = document.createElement("table");
  const leg = role?.match(/^leg_([1-3])_/u)?.[1];
  const caption = table.createCaption();
  caption.textContent = verified
    ? "Host verified · " +
      (coordinates ?? "Records only · Coordinates not checked")
    : "Unverified page measurements";
  if (leg) caption.textContent += " · Selected role on leg " + leg;
  if (values.some(({ field }) => /(^|_)(dha|hda)_angle$/.test(field)))
    caption.textContent += " · D = donor, H = hydrogen, A = acceptor";
  const limits = describeInteractionLimits(page);
  if (limits) {
    const note = document.createElement("span");
    note.dataset.limits = "";
    note.textContent = "Declared limits · " + limits;
    caption.append(note);
  }
  for (const item of values) {
    const row = table.insertRow();
    row.dataset.field = item.field;
    if (leg && item.field.startsWith("leg_" + leg + "_"))
      row.dataset.selectedLeg = leg;
    const field = document.createElement("th");
    field.scope = "row";
    field.textContent = label(item.field);
    row.append(field);
    row.insertCell().textContent = reading(item);
  }
  details.append(summary, table);
  return details;
}

function selectedOccurrence(accepted, pick) {
  return pick?.kind === "observation"
    ? accepted?.scene.observations.find((row) => row.id === pick.visualId)
        ?.occurrenceIndex
    : pick?.member?.occurrenceIndex;
}

function showSelectedMeasurements(panel, accepted, pick) {
  const inspector = panel.querySelector(":scope > fieldset");
  if (!inspector) return;
  const previous = inspector.querySelector("[data-measurements]");
  const occurrence = selectedOccurrence(accepted, pick);
  const next =
    accepted && occurrence !== undefined
      ? renderMeasurements(accepted.document.page, occurrence, {
          verified: accepted.pageVerifiedByHost,
          coordinates: catalogue?.coordinates(
            accepted.document.page,
            occurrence,
          ),
          role: pick.member?.role,
        })
      : null;
  if (!next) {
    previous?.remove();
    return;
  }
  next.open = previous?.open ?? false;
  if (previous) previous.replaceWith(next);
  else inspector.append(next);
}

// The inspector searches targets. This control changes the visible subset
// for both the diagram and its complete figure, keeping the native page.
function mountObservationFilter(panel, view, ready) {
  const filter =
    element("observation-filter").content.firstElementChild.cloneNode(true);
  const heading = filter.querySelector("summary");
  const items = filter.querySelector("[data-choices]");
  const measurements = filter.querySelector("[data-csv=measurements]");
  const participants = filter.querySelector("[data-csv=participants]");
  const only = filter.querySelector("[data-only]");
  const all = filter.querySelector("[data-all]");
  const warning = filter.querySelector("[data-warning]");
  panel.querySelector(".diagram-key").append(filter);

  let generation;
  function refresh() {
    const { accepted, selection } = view.state;
    const rows = accepted?.scene.topology.observations ?? [];
    filter.hidden = !rows.length;
    if (generation !== accepted?.documentGeneration) {
      generation = accepted?.documentGeneration;
      items.replaceChildren();
      warning.hidden = true;
      for (const row of rows) {
        const label = document.createElement("label");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = String(row.occurrenceIndex);
        label.append(
          check,
          "Occurrence " +
            check.value +
            " · " +
            interactionTypeLabel(row.interactionType),
        );
        items.append(label);
      }
    }
    if (!rows.length) return;
    const shown = accepted.scene.observations.map((o) => o.occurrenceIndex);
    heading.textContent = `Filter and export · ${shown.length} of ${rows.length} on page`;
    measurements.disabled =
      !shown.length ||
      !Object.keys(accepted.document.page.native.page.measurements).length;
    participants.disabled = !shown.length;
    for (const box of items.querySelectorAll("input"))
      box.checked = shown.includes(Number(box.value));
    const selected = selectedOccurrence(accepted, selection);
    only.textContent =
      selected === undefined
        ? "Show only selected"
        : "Show only occurrence " + selected;
    only.disabled = selected === undefined || shown.length < 2;
    all.disabled = accepted.scene.filter.occurrenceIndices === null;
  }
  function apply(indices) {
    const { accepted, selection } = view.state;
    if (!filter.isConnected || workspace.views.interaction !== view) return;
    if (
      !ready() ||
      !element("system-cancel").disabled ||
      !accepted ||
      generation !== accepted.documentGeneration
    ) {
      refresh();
      warning.textContent =
        "Wait for the current opening to finish and try again.";
      warning.hidden = false;
      return;
    }
    const occurrence = selectedOccurrence(accepted, selection);
    const { scene } = accepted;
    const tableOpen = panel.querySelector(
      "fieldset details[data-measurements]",
    )?.open;
    warning.hidden = true;
    let next;
    try {
      next = view.setFilter(
        {
          occurrenceIndices:
            indices.length === scene.topology.observations.length
              ? null
              : indices,
        },
        scene.generation,
      );
    } catch (error) {
      if (!(error instanceof SketcherError)) throw error;
      refresh();
      warning.textContent =
        "Could not display this subset. The previous diagram is still available.";
      warning.hidden = false;
      return;
    }
    // A relayout retires the old pick. Resolve a still visible role or
    // observation again, only on the same page and the new scene.
    if (
      occurrence === undefined ||
      !indices.includes(occurrence) ||
      view.state.accepted !== next
    )
      return;
    const target = selection.member
      ? next.scene.incidences.find(
          ({ member }) =>
            member.occurrenceIndex === occurrence &&
            member.participantIndex === selection.member.participantIndex,
        )
      : next.scene.observations.find(
          (row) => row.occurrenceIndex === occurrence,
        );
    if (target) {
      view.setSelection(target.id, next.scene.generation);
      const table = panel.querySelector("fieldset details[data-measurements]");
      if (table && tableOpen) table.open = true;
    }
  }
  const ids = (selector) =>
    Array.from(items.querySelectorAll(selector), (box) => Number(box.value));
  items.onchange = () => apply(ids("input:checked"));
  only.onclick = () => {
    const { accepted, selection } = view.state;
    const index = selectedOccurrence(accepted, selection);
    if (index !== undefined) apply([index]);
  };
  all.onclick = () => apply(ids("input"));
  for (const button of [measurements, participants]) {
    button.onclick = () => {
      const { accepted } = view.state;
      if (
        !filter.isConnected ||
        workspace.views.interaction !== view ||
        !accepted ||
        generation !== accepted.documentGeneration
      )
        return;
      const table = button.dataset.csv;
      const csv = interactionCsv(
        view.inspect(),
        table,
        (index, atom) => {
          const ref = interactionAtomSource(accepted.scene, index);
          const parent = accepted.document.parents.find(
            (p) => p.parentIndex === atom.parentIndex,
          );
          const declared = parent?.molecule?.atoms.find(
            (a) => a.id === atom.atomId,
          );
          return declared
            ? { ...ref, element: declared.element, isotope: declared.isotope }
            : ref;
        },
        accepted.pageVerifiedByHost,
        draftInteractionContext,
      );
      if (csv)
        download(
          csv,
          "interaction-" + table + ".csv",
          "text/csv;charset=utf-8",
        );
    };
  }
  return refresh;
}

function mountSourceLabels(
  molecularPanel,
  interactionPanel,
  { molecular, interaction },
  reference,
  participants,
) {
  const moleculeTitle = document.createElement("h2");
  const source = document.createElement("p");
  source.className = "workspace-source";
  source.dataset.systemSource = "";
  source.hidden = true;
  const diagramTitle = document.createElement("h2");
  const relationship = document.createElement("p");
  const analysis = document.createElement("p");
  const key = document.createElement("div");
  key.className = "diagram-key";
  const names = document.createElement("strong");
  const coverage = document.createElement("span");
  const integrity = document.createElement("span");
  key.append(
    names,
    coverage,
    " · Schematic lengths do not represent distances. ",
    integrity,
  );
  relationship.className = analysis.className = "workspace-source";
  analysis.dataset.workspaceAnalysis = "";
  molecularPanel.prepend(moleculeTitle, source, relationship, reference);
  interactionPanel.prepend(diagramTitle, analysis, participants);
  interactionPanel.append(key);

  let previousMolecule, previousScene, previousLink, match;
  return function refresh(link) {
    const molecule = molecular.state.accepted?.document;
    const accepted = interaction.state.accepted;
    const diagram = accepted?.document;
    element("verification").toggleAttribute(
      "data-verified",
      accepted?.pageVerifiedByHost === true,
    );
    element("verification").textContent = !accepted
      ? "No current page"
      : accepted.pageVerifiedByHost
        ? "Page quantities verified by PyUnitWizard"
        : "Schema checked · page quantities unverified";
    integrity.textContent = accepted?.pageVerifiedByHost
      ? ""
      : "Page quantities unverified.";
    if (
      molecule === previousMolecule &&
      accepted?.scene === previousScene &&
      previousLink === link
    )
      return match;
    previousMolecule = molecule;
    previousScene = accepted?.scene;
    previousLink = link;
    moleculeTitle.textContent = molecule
      ? `Molecular View · ${molecule.context.molecule.id}`
      : "Molecular View";
    const system = molecule?.provider.options.h5msm;
    source.hidden = !system;
    const cuts = molecule?.depiction.covalentContinuations?.cuts.length;
    source.textContent = system
      ? `${system.analysis.id} · ${describeSystemFrame(system.frame)}` +
        (cuts ? ` · ${cuts} covalent continuations` : "")
      : "";
    const page = diagram?.page;
    key.hidden = !page;
    if (page) {
      const labels = diagram.parents.map((parent) => parent.label);
      names.textContent =
        labels.slice(0, 4).join("  /  ") +
        (labels.length > 4 ? ` · ${labels.length - 4} more` : "");
      const native = page.native.page;
      coverage.textContent = {
        observations: `${accepted.scene.observations.length} visible · ${native.occurrence_indices.length} retained · ${native.total_count} in query`,
        unevaluated: "Structure not evaluated",
        "evaluated-empty": "Evaluated · no observations",
        "window-empty": "Evaluated · empty page within a nonempty result",
      }[getInteractionPageStatus(page)];
    }
    const families = new Set(
      accepted?.scene.topology.observations.map((row) => row.interactionType),
    );
    diagramTitle.textContent =
      families.size === 1
        ? `Interaction View · ${interactionTypeLabel([...families][0])}`
        : "Interaction View";
    analysis.textContent = page
      ? `${page.analysis.id} · Structure ${page.structureIndex}`
      : "No current diagram";
    const frame = diagram && getInteractionSystemFrame(diagram);
    if (frame) {
      analysis.textContent = `${page.analysis.id} · ${describeSystemFrame(frame)} · Indexed source summaries`;
      const { h5msmAtoms, preparationNote } =
        diagram.parents[0].summary.provenance;
      if (h5msmAtoms && preparationNote)
        analysis.textContent += " · " + preparationNote;
    }
    if (!molecule || !diagram) {
      match = undefined;
      relationship.dataset.workspaceRelationship = "unavailable";
      relationship.textContent = molecule
        ? "No current diagram"
        : "No current molecule";
      return;
    }
    if (link !== undefined) {
      match = undefined;
      relationship.dataset.workspaceRelationship = link
        ? "mapped"
        : "different-context";
      relationship.textContent = link
        ? "Mapped to structure " +
          link.frame +
          " · Select an atom or a role to inspect its matches."
        : "Independent drawing · The preparation or atom mapping differs.";
      return;
    }
    match = inspectWorkspaceRelationship(molecule, diagram);
    relationship.dataset.workspaceRelationship = match.kind;
    relationship.textContent = {
      independent: "Independent reference",
      "different-context":
        "Independent reference · Different molecular context",
      "summary-only": "Source summary only · No prepared drawing to compare",
      conflict: "Unconfirmed match · Prepared documents differ",
      participant: `Diagram participant · ${match.label}`,
      source: `Diagram source · ${match.label} · No role on this page`,
    }[match.kind];
    return match;
  };
}

function selectionCaption(view) {
  const { accepted, selection } = view.state;
  if (!selection) return "Selection cleared";
  const { scene } = accepted;
  switch (selection.kind) {
    case "atom": {
      const atom = view.inspectSelection(selection).semantic;
      return [
        atom.element,
        atom.id,
        ...(atom.atomMapNumber ? ["Atom map " + atom.atomMapNumber] : []),
      ].join(" · ");
    }
    case "bond":
      return [
        selection.semanticId,
        ...view.inspectSelection(selection).semantic.atoms,
      ].join(" · ");
    case "participant": {
      const { occurrenceIndex, participantIndex, atoms } = selection.member;
      const row = scene.incidences.find(
        (item) => item.id === selection.visualId,
      );
      const label = `${row.label.text} · Occurrence ${occurrenceIndex} · Participant ${participantIndex}`;
      const [atom] = atoms;
      if (!atom || !atoms.every((a) => a.parentIndex === atom.parentIndex))
        return label;
      const parent = scene.document.parents.find(
        (p) => p.parentIndex === atom.parentIndex,
      );
      const details = [parent.label];
      if (atoms.length === 1) {
        const source = parent.summary?.provenance.h5msmAtoms?.find(
          (a) => a.index === atom.index,
        );
        if (source?.name) details.push(source.name);
        details.push(atom.atomId);
      }
      return label + "\n" + details.join(" · ");
    }
    case "observation":
      return scene.observations.find((item) => item.id === selection.visualId)
        .title.text;
    case "group":
      return scene.groups.find((item) => item.id === selection.visualId).title
        .text;
    case "parent-summary":
    case "molecular": {
      const parent = scene.fragments.find(
        (item) => item.parentIndex === selection.parentIndex,
      );
      return selection.kind === "molecular"
        ? parent.title.text + " · " + selection.molecular.semanticId
        : parent.title.text;
    }
  }
}

function mountDrawingNavigation(panel, view, viewName) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.drawingNavigation = "";
  button.textContent = "Explore drawing";
  button.setAttribute("aria-label", `Explore drawing in ${viewName}`);
  const lock = document.createElement("span");
  lock.className = "drawing-lock";
  lock.setAttribute("aria-hidden", "true");
  button.prepend(lock);
  function setExploring(exploring) {
    view.setPointerNavigation(exploring ? "primary-and-secondary" : "disabled");
    button.setAttribute("aria-pressed", String(exploring));
    button.title = exploring
      ? "Lock wheel zoom and dragging for this drawing."
      : "Enable wheel zoom and dragging for this drawing.";
  }
  setExploring(false);
  button.onclick = () =>
    setExploring(button.getAttribute("aria-pressed") !== "true");
  const tools = document.createElement("div");
  tools.className = "drawing-tools";
  const expand = document.createElement("button");
  expand.type = "button";
  expand.dataset.expand = "";
  expand.onclick = () => {
    const name = panel.dataset.workspacePanel;
    layout.value = layout.value === name ? previousLayout : name;
    applyLayout();
    panel.scrollIntoView({ block: "nearest" });
  };
  tools.append(button, expand);
  const svg = panel.querySelector(":scope > svg");
  svg.before(tools);
  const key = panel.querySelector(".diagram-key");
  if (key) svg.after(key);
  applyLayout();

  // Repeated visits share the camera from before the first Locate. A new
  // drawing retires it even if the same source and target IDs recur.
  const location = document.createElement("div");
  location.className = "selection-location";
  location.hidden = true;
  const caption = document.createElement("strong");
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "Restore view";
  back.title = "Return to the zoom and position before locating the selection.";
  location.append(caption, back);
  svg.after(location);
  let scene, restore;
  function refresh() {
    if (scene !== view.state.accepted?.scene) {
      scene = undefined;
      restore = undefined;
      location.hidden = true;
    }
    if (restore) caption.textContent = selectionCaption(view);
  }
  const unsubscribe = view.subscribeInspection(refresh);
  back.onclick = () => {
    if (!restore?.()) return;
    restore = undefined;
    location.hidden = true;
    const drawing = panel.querySelector(":scope > svg");
    drawing.focus({ preventScroll: true });
    drawing.scrollIntoView({ block: "nearest" });
  };
  return {
    onLocate() {
      refresh();
      const undo = view.locateSelection();
      if (!undo) return;
      scene = view.state.accepted.scene;
      restore ??= undo;
      // The editor and the role tools can mount after the original SVG.
      const drawing = panel.querySelector(":scope > svg");
      if (drawing.nextElementSibling !== location) drawing.after(location);
      refresh();
      location.hidden = false;
      back.focus({ preventScroll: true });
      drawing.scrollIntoView({ block: "center" });
      back.scrollIntoView({ block: "nearest" });
    },
    dispose() {
      unsubscribe();
      restore = scene = undefined;
      button.onclick = expand.onclick = back.onclick = null;
      location.remove();
      tools.remove();
    },
  };
}

// A single session owns the temporary reference and editor for this pair.
// The interaction drawing and its inspector stay mounted throughout a visit.
function mountMolecularSession(
  molecularPanel,
  interactionPanel,
  initialDraft,
  syncPanes,
) {
  const views = workspace.views;
  const { molecular, interaction } = views;
  const ui = element("reference-navigation").content.cloneNode(true);
  const [reference, participants, roleTools] = ui.children;
  interactionPanel.append(roleTools);
  const matches = document.createElement("div");
  matches.className = "reference-tools";
  matches.dataset.roleMatches = "";
  molecularPanel.append(matches);
  const pin = ui.querySelector("[data-pin]");
  const back = ui.querySelector("[data-return]");
  const hint = ui.querySelector("span");
  const picker = ui.querySelector("[data-participants]");
  const show = ui.querySelector("[data-visit]");
  const refreshLabels = mountSourceLabels(
    molecularPanel,
    interactionPanel,
    views,
    reference,
    participants,
  );
  const refreshFilter = mountObservationFilter(
    interactionPanel,
    interaction,
    () => ready(),
  );
  let pinned = false;
  let original;
  let source, diagram, match, link, rolePick, pendingRole, atomPick;
  let choices = [];
  let disposed = false;
  let disposeEditor;
  let reviseScope;
  function mountEditor(restoredDraft) {
    disposeEditor?.();
    draftInteractionContext = undefined;
    if (draftEditor && molecular.state.accepted) {
      const note = document.createElement("p");
      note.dataset.draftContextNote = "";
      note.hidden = true;
      note.setAttribute("role", "status");
      note.textContent = "Historical interactions · original molecular context";
      // A host may retire the diagram while the user is visiting a molecule.
      participants.after(note);
      let sourceEdited = false;
      const reviseInteractionScope = () => {
        if (!interaction.state.accepted || !molecular.state.accepted) return;
        const historical =
          (sourceEdited && !!link) ||
          isDraftInteractionHistorical(
            molecular.state.accepted.document.context,
            interaction.state.accepted.document.page,
            sourceEdited,
          );
        draftInteractionContext = historical ? "historical" : undefined;
        note.hidden = !historical;
        if (historical) interactionPanel.dataset.draftContext = "historical";
        else delete interactionPanel.dataset.draftContext;
      };
      reviseScope = reviseInteractionScope;
      mountedDraft = draftEditor(molecularPanel, molecular, {
        restored: restoredDraft?.draft,
        baseline: restoredDraft?.baseline,
        save: saveDraft,
        download,
        onDraftState: updateDraftActions,
        onSourceEdited(edited) {
          sourceEdited = edited;
          reviseInteractionScope();
        },
      });
      const unsubscribe = interaction.subscribeInspection(
        reviseInteractionScope,
      );
      disposeEditor = () => {
        reviseScope = undefined;
        unsubscribe();
        mountedDraft?.dispose();
        mountedDraft = undefined;
        delete interactionPanel.dataset.draftContext;
        note.remove();
      };
    }
  }

  function refresh() {
    if (disposed || workspace.views !== views) return;
    const current = molecular.state.accepted;
    const { accepted: page, selection } = interaction.state;
    catalogue?.selection(page, selection, describeInteractionTarget);
    if (switchingMolecule) {
      if (page !== diagram || (pendingRole && selection !== pendingRole))
        molecular.cancelPending();
      return;
    }
    if (source === current && diagram === page) {
      if (selection !== rolePick) updateRole();
      if (atomPick !== molecular.state.selection) updateMatches();
      return;
    }
    // An independent molecular replacement also retires the old editor.
    if (source !== current && source !== undefined) {
      pinned = false;
      original = undefined;
      if (current) mountEditor();
      else disposeEditor?.();
    }
    source = current;
    diagram = page;
    updateActions();
  }

  function updateActions() {
    syncPanes(source, diagram);
    const id = source?.document.context.molecule.id;
    link = catalogue?.binding(source?.document, diagram?.document);
    // Keep mapped actions beside the drawings, ahead of the editor.
    if (link) {
      molecularPanel.querySelector(":scope > svg").after(matches);
      interactionPanel.querySelector(":scope > .diagram-key").after(roleTools);
    } else {
      if (matches.nextElementSibling) molecularPanel.append(matches);
      if (roleTools.nextElementSibling) interactionPanel.append(roleTools);
    }
    match = refreshLabels(link);
    reviseScope?.();
    choices =
      !diagram || match?.kind === "conflict"
        ? []
        : workspace.visibleParticipants.filter(
            (parent) =>
              !original ||
              !sameMolecularContext(parent.molecule.context, original.context),
          );
    participants.hidden = !choices.length;
    reference.hidden =
      !pinned &&
      !choices.some((parent) => parent.parentIndex !== match?.parentIndex);
    pin.hidden = !!original;
    pin.textContent = pinned ? "Unpin reference" : "Pin reference";
    pin.setAttribute("aria-pressed", String(pinned));
    back.hidden = !original;
    back.textContent = original
      ? `Return to ${original.context.molecule.id}`
      : "";
    hint.textContent = original
      ? "Save workspace keeps the displayed pair. The return is available only in this session."
      : pinned
        ? `Return to ${id} after inspecting a participant.`
        : "Pin to return after inspecting a participant.";
    const previous = picker.value;
    picker.replaceChildren(
      ...choices.map(
        (parent) => new Option(parent.label, String(parent.parentIndex)),
      ),
    );
    if (choices.some((parent) => String(parent.parentIndex) === previous))
      picker.value = previous;
    else if (choices.length > 1) {
      picker.prepend(new Option("Choose a participant", ""));
      picker.value = "";
    }
    updateVisit();
    updateRole();
    updateMatches();
  }

  function updateMatches() {
    const pick = (atomPick = molecular.state.selection);
    matches.replaceChildren();
    matches.hidden = pick?.kind !== "atom" || !diagram;
    if (matches.hidden) return;
    const roles = link
      ? link.matches(diagram.scene, pick.semanticId)
      : workspace.matchingRoles;
    const count = roles.filter((row) => row.visualId !== null).length;
    const label = document.createElement("span");
    label.textContent =
      link === null
        ? "The drawing is not linked to this structure."
        : link && diagram.scene.topology.coverage === "unevaluated"
          ? "This structure was not evaluated."
          : roles.length
            ? `${pick.semanticId} · ${count} of ${roles.length} roles visible`
            : `${pick.semanticId} · No matching roles in this page.`;
    matches.append(label);
    const page = diagram;
    for (const { member, visualId } of roles) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.matchRole = member.role;
      button.textContent = `${member.role.replaceAll("_", " ")} · occurrence ${member.occurrenceIndex} · participant ${member.participantIndex}${visualId === null ? " (filtered)" : ""}`;
      button.disabled = visualId === null;
      button.onclick = () => {
        if (
          !ready() ||
          !button.isConnected ||
          !visualId ||
          page !== diagram ||
          molecular.state.selection !== pick
        )
          return;
        interaction.setSelection(visualId, page.scene.generation);
        revealDrawing(interactionPanel);
      };
      matches.append(button);
    }
  }

  function revealDrawing(panel) {
    activatePanel(panel);
    const drawing = panel.querySelector(":scope > svg");
    if (!drawing) return;
    drawing.focus({ preventScroll: true });
    drawing.scrollIntoView({ block: "nearest" });
  }

  function selectedParent() {
    return choices.find(
      (parent) => String(parent.parentIndex) === picker.value,
    );
  }

  function updateVisit() {
    const target = selectedParent();
    const current = target && target.parentIndex === match?.parentIndex;
    show.disabled = !target || current;
    show.textContent = current
      ? "In Molecular View"
      : pinned
        ? "Inspect temporarily"
        : "Show in Molecular View";
  }

  // A role selection is passive. Only this explicit action can change the
  // molecule. Retire the button with its pick, even within the same scene.
  function updateRole() {
    rolePick = interaction.state.selection;
    refreshFilter();
    showSelectedMeasurements(
      interactionPanel,
      interaction.state.accepted,
      rolePick,
    );
    const role = rolePick && workspace.selectedRole;
    roleTools.replaceChildren();
    roleTools.hidden = !role;
    if (!role) return;
    const label = document.createElement("span");
    roleTools.append(label);
    if (role.kind === "multiple-parents") {
      label.textContent = "This role spans multiple molecular sources.";
      return;
    }
    const { parent, member } = role;
    const linkedAtoms = role.kind === "summary" && link?.members(member);
    if (role.kind === "summary" && !linkedAtoms) {
      label.textContent = `${parent.label} · Source summary only. ${parent.summary.reason}`;
      return;
    }
    if (match?.kind === "conflict") {
      label.textContent =
        "The prepared documents disagree. Check the molecular source.";
      return;
    }
    if (
      !linkedAtoms &&
      original &&
      sameMolecularContext(parent.molecule.context, original.context)
    ) {
      label.textContent = `Return to ${original.context.molecule.id} before selecting this atom.`;
      return;
    }
    label.textContent = `${member.role.replaceAll("_", " ")} · occurrence ${member.occurrenceIndex} · ${parent.label}`;
    const current = !!linkedAtoms || match?.parentIndex === parent.parentIndex;
    const atoms = linkedAtoms || role.atoms;
    const group = atoms.length > 1;
    if (group)
      label.textContent += ` · ${atoms.length} members. Choose one to inspect in Molecular View.`;
    const pick = rolePick;
    atoms.forEach((atom, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.followRole = "";
      button.dataset.roleAtom = atom.id;
      if (group) {
        const binding = member.atoms[index];
        const deposited = linkedAtoms
          ? source.document.depiction.covalentContinuations?.retainedAtoms.find(
              (row) => row.atomId === atom.id,
            )
          : diagram.document.covalentSourceMap?.atoms.find(
              (row) => row.nativeIndex === binding.index,
            );
        button.textContent =
          `${atom.element} · ${atom.id} · ${linkedAtoms ? "analysis" : "carrier"} ${binding.index}` +
          (deposited ? ` → deposited ${deposited.sourceIndex}` : "");
      } else {
        label.textContent += ` · ${atom.element} ${atom.id}`;
        button.textContent = current
          ? "Select atom in Molecular View"
          : pinned
            ? "Inspect temporarily"
            : "Show in Molecular View";
      }
      button.onclick = () => {
        if (
          !button.isConnected ||
          !ready() ||
          interaction.state.selection !== pick
        )
          return;
        if (current) selectAtom(atom);
        else void switchMolecule(parent, atom);
      };
      roleTools.append(button);
    });
  }

  function selectAtom(atom) {
    const { accepted, viewport } = molecular.state;
    const { scene } = accepted;
    const { position } = scene.atoms.find(
      (item) => item.semanticId === atom.id,
    );
    const box = viewportBounds(scene.bounds, viewport);
    if (
      position.x < box.x ||
      position.x > box.x + box.width ||
      position.y < box.y ||
      position.y > box.y + box.height
    )
      molecular.fit();
    molecular.setSelection(
      { kind: "atom", semanticId: atom.id },
      scene.generation,
    );
    if (disposed || molecular.state.accepted !== accepted) return;
    status.textContent = `Selected ${atom.element} ${atom.id} in ${accepted.document.context.molecule.id}.`;
    revealDrawing(molecularPanel);
  }

  const ready = () =>
    !disposed &&
    !switchingMolecule &&
    !guard.open &&
    element("cancel").disabled &&
    workspace.views === views &&
    source === molecular.state.accepted &&
    diagram === interaction.state.accepted;
  pin.onclick = () => {
    if (!ready() || original) return;
    pinned = !pinned;
    updateActions();
  };
  picker.onchange = updateVisit;
  show.onclick = () => {
    if (!ready()) return;
    const target = selectedParent();
    if (target && target.parentIndex !== match?.parentIndex)
      void switchMolecule(target);
  };
  back.onclick = () => {
    if (ready() && original) void switchMolecule(null);
  };

  const form = element("import-form");
  const submit = element("import-submit");
  const cancelImport = element("import-cancel");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!provider || !ready() || submit.disabled) return;
    openProblem.textContent = "";
    const previous = source;
    const file = element("source-file").files[0];
    const format = element("source-format").value;
    const requestIntent = intent;
    submit.disabled = true;
    try {
      if (file && file.size > 1_000_000) throw Error("File too large");
      const data = file
        ? new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          )
        : element("source-text").value;
      if (!ready() || source !== previous || intent !== requestIntent) return;
      if (!data.trim() || data.length > 1_000_000)
        throw Error("Empty or oversized source");
      const generation = Array.from(
        crypto.getRandomValues(new Uint32Array(4)),
      ).join("-");
      const identity = {
        owner: "molsyssketcher-workspace",
        id: "local-import",
        generation,
      };
      const request = {
        schemaVersion: 1,
        kind: "molecular-preparation-request",
        documentId: identity.id,
        original: { format, data, source: identity },
        context: {
          molecule: { ...identity },
          chemicalState: "declared-" + format,
          structure: "no-physical-structure",
          preparation: { ...identity, owner: "molecular-import-preparation" },
        },
      };
      await switchMolecule(null, null, request);
    } catch {
      if (!disposed && intent === requestIntent)
        status.textContent = "Choose a nonempty UTF-8 source up to 1 MB.";
    } finally {
      submit.disabled = false;
    }
  };
  cancelImport.onclick = () => molecular.cancelPending();
  async function switchMolecule(parent, atom, request) {
    catalogue?.cancelStructure();
    switchingMolecule = true;
    pendingRole = atom && rolePick;
    element("examples").inert = true;
    element("undo").disabled = true;
    mountedDraft?.setOpening?.(true);
    try {
      const decision = mountedDraft?.fileState?.().dirty
        ? await confirmReplacement(mountedDraft)
        : true;
      if (!decision) {
        status.textContent = "Opening canceled.";
        return;
      }
      if (disposed || workspace.views !== views) return;
      if (
        molecular.state.accepted !== source ||
        interaction.state.accepted !== diagram ||
        (pendingRole && interaction.state.selection !== pendingRole)
      ) {
        status.textContent = "The target changed. Choose it again.";
        return;
      }
      const returning = !parent && !request;
      const saved =
        !returning && pinned && !original
          ? {
              context: source.document.context,
              restore: molecular.createReturnPoint(),
              editor:
                decision === "discard"
                  ? undefined
                  : {
                      draft: mountedDraft?.snapshot(),
                      baseline: mountedDraft?.baseline,
                    },
            }
          : original;
      if (request) {
        cancelImport.disabled = false;
        status.textContent = "Preparing molecule…";
      }
      const result = await (returning
        ? saved.restore()
        : molecular.replace(request ?? parent.molecule));
      if (disposed || workspace.views !== views) return;
      if (request && result.status !== "accepted") {
        status.textContent =
          result.status !== "failed"
            ? "Import canceled."
            : result.error.code === "preparation-failed"
              ? "The preparation service is unavailable."
              : result.error.code === "unsupported-feature"
                ? "This source is outside the preparation profile."
                : "This source could not be prepared.";
        return;
      }
      if (
        result.status !== "accepted" ||
        molecular.state.accepted !== result.accepted
      )
        throw Error("Molecular replacement retired.");
      source = result.accepted;
      original = returning ? undefined : saved;
      mountEditor(returning ? saved.editor : undefined);
      status.textContent = request
        ? "Molecule prepared."
        : returning
          ? `Returned to ${source.document.context.molecule.id}.`
          : `Showing ${parent.label} in Molecular View.`;
      updateActions();
      if (request) revealDrawing(molecularPanel);
      else if (
        pendingRole &&
        interaction.state.selection === pendingRole &&
        interaction.state.accepted === diagram
      )
        selectAtom(atom);
      else if (returning) pin.focus({ preventScroll: true });
      else if (original) back.focus({ preventScroll: true });
    } catch {
      if (!disposed) status.textContent = "The molecule could not be opened.";
    } finally {
      cancelImport.disabled = true;
      pendingRole = undefined;
      switchingMolecule = false;
      element("examples").inert = false;
      element("undo").disabled = !workspace.canUndo;
      mountedDraft?.setOpening?.(false);
      refresh();
    }
  }

  const stopMolecular = molecular.subscribeInspection(refresh);
  const stopInteraction = interaction.subscribeInspection(refresh);
  mountEditor(initialDraft);
  refresh();
  return {
    refreshSystem() {
      if (!disposed && !switchingMolecule && workspace.views === views)
        updateActions();
    },
    restoreDraft: mountEditor,
    dispose() {
      disposed = true;
      stopMolecular();
      stopInteraction();
      disposeEditor?.();
      original = undefined;
      pin.onclick = picker.onchange = show.onclick = back.onclick = null;
      roleTools.remove();
      matches.remove();
      form.onsubmit = cancelImport.onclick = null;
    },
  };
}

function mountViews(restoredDraft) {
  for (const control of controls) control.dispose();
  controls = [];
  mountedDraft = undefined;
  const { molecular, interaction } = workspace.views;
  const molecularPanel = host.querySelector(
    '[data-workspace-panel="molecular"]',
  );
  const interactionPanel = host.querySelector(
    '[data-workspace-panel="interaction"]',
  );
  let molecularMounted = false;
  let interactionMounted = false;

  function syncPanes(source, diagram) {
    recovery.hidden = true;
    const both = !!source && !!diagram;
    onlyPane = both
      ? undefined
      : source
        ? "molecular"
        : diagram
          ? "interaction"
          : undefined;
    host.hidden = !source && !diagram;
    element("exports").hidden = host.hidden;
    element("layout-tools").hidden = !diagram;
    element("start-hint").hidden = !host.hidden;
    element("save").disabled = host.hidden;
    element("molecular-svg").disabled = !source;
    element("interaction-svg").disabled = !diagram;
    for (const label of element("layout-tools").querySelectorAll(
      ":scope > label",
    ))
      if (label.id !== "inspect-pane") label.hidden = !both;
    element("verification").hidden = !diagram;
    updateSaveLabel();
    applyLayout();
    if (source && !molecularMounted) {
      molecularMounted = true;
      const navigation = mountDrawingNavigation(
        molecularPanel,
        molecular,
        "Molecular View",
      );
      controls.push(
        navigation,
        createMolecularInspector(molecularPanel, molecular, {
          search: true,
          onLocate: navigation.onLocate,
        }),
      );
    }
    if (diagram && !interactionMounted) {
      interactionMounted = true;
      const navigation = mountDrawingNavigation(
        interactionPanel,
        interaction,
        "Interaction View",
      );
      const boundaries = document.createElement("section");
      boundaries.dataset.depositedBoundaries = "";
      const heading = document.createElement("h2");
      heading.textContent = "Deposited peptide boundaries";
      const hint = document.createElement("p");
      hint.textContent =
        "Select an endpoint to locate the short capped mark where the chain continues.";
      const list = document.createElement("ul");
      boundaries.append(heading, hint, list);
      controls.push(
        navigation,
        mountDepositedBoundaries(boundaries, list, interaction),
        createInteractionInspector(interactionPanel, interaction, {
          search: true,
          onLocate: navigation.onLocate,
        }),
      );
      interactionPanel.append(boundaries);
    }
  }
  session = mountMolecularSession(
    molecularPanel,
    interactionPanel,
    restoredDraft,
    syncPanes,
  );
  controls.push(session);
}

// Receive the same validated single-view snapshot as Open, including its draft guard.
async function openSystemMolecule(document) {
  if (guard.open || switchingMolecule || !element("cancel").disabled) {
    element("system-status").textContent =
      "Another view is opening. Try again when it finishes.";
    return;
  }
  return open(() => ({
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document,
    atomLayer: null,
    annotations: null,
  }));
}

// A visit can extend a filter only on the same verified page. Never
// transfer a choice by visual position across structures or query windows.
function includeOccurrence(scene, occurrence) {
  const ids = scene.filter.occurrenceIndices;
  if (ids === null || ids.includes(occurrence)) return scene.filter;
  if (
    !scene.topology.observations.some(
      (row) => row.occurrenceIndex === occurrence,
    )
  )
    throw Error("invalid-structure");
  return {
    occurrenceIndices:
      ids.length + 1 === scene.topology.observations.length
        ? null
        : [...ids, occurrence],
  };
}

function inspectOccurrence(diagram, occurrence) {
  const { interaction } = workspace.views;
  let current = interaction.state.accepted;
  if (current?.document !== diagram || !current?.pageVerifiedByHost) return;
  const { scene } = current;
  try {
    const filter = includeOccurrence(scene, occurrence);
    if (filter !== scene.filter)
      current = interaction.setFilter(filter, scene.generation);
  } catch {
    element("system-status").textContent =
      "This occurrence could not be shown. The previous diagram is unchanged.";
    return;
  }
  if (interaction.state.accepted !== current) return;
  const item = current.scene.observations.find(
    (o) => o.occurrenceIndex === occurrence,
  );
  if (!item) return;
  interaction.setSelection(item.id, current.scene.generation);
  const panel = host.querySelector('[data-workspace-panel="interaction"]');
  activatePanel(panel);
}

// Structure navigation only replaces the interaction drawing. Always verify
// this exact candidate, even when ordinary JSON imports use schema checks.
async function openStructure(diagram, signal, revisit) {
  if (guard.open || switchingMolecule || !element("cancel").disabled)
    return false;
  const { interaction } = workspace.views;
  const cancel = () => interaction.cancelPending();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let candidate = diagram;
    if (revisit) {
      const current = interaction.state.accepted;
      if (
        current?.document !== revisit.previous ||
        !current?.pageVerifiedByHost
      )
        throw Error("invalid-structure");
      // Stage the subset with the incoming document. A refused page must
      // never publish a new filter or transiently show all observations.
      if (current.scene.filter.occurrenceIndices !== null)
        candidate = {
          ...interaction.exportSnapshot(),
          document: diagram,
          filter: includeOccurrence(current.scene, revisit.occurrence),
        };
    }
    const result = await interaction.replace(candidate, { verifyPage });
    signal.throwIfAborted();
    if (result.status === "failed") {
      if (result.error.path === "$.native.quantityRecordsText")
        throw Error("MSS-MSM-QUANTITY");
      throw result.error;
    }
    if (
      result.status !== "accepted" ||
      workspace.views.interaction !== interaction
    )
      return false;
    openProblem.textContent = "";
    status.textContent = "Diagram opened.";
    activatePanel(host.querySelector('[data-workspace-panel="interaction"]'));
    return result.accepted.document;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
function releaseSession() {
  if (!sessionOpening) return;
  sessionOpening.abort();
  sessionOpening = undefined;
  for (const node of document.querySelectorAll("[data-session-locked]")) {
    node.inert = false;
    delete node.dataset.sessionLocked;
  }
}
function cancelOpening() {
  releaseSession();
  catalogue?.cancelStructure();
  workspace.cancel();
  workspace.views.molecular.cancelPending();
  workspace.views.interaction.cancelPending();
}

async function open(input, kind = "workspace") {
  if (guard.open || switchingMolecule) return;
  const request = ++intent;
  openProblem.textContent = "";
  cancelOpening();
  mountedDraft?.setOpening?.(true);
  element("cancel").disabled = false;
  element("undo").disabled = true;
  status.textContent =
    kind === "draft" ? "Opening draft…" : "Opening workspace…";
  try {
    const supplied = input && (await input());
    if (request !== intent) return;
    const draftFile =
      kind !== "draft"
        ? null
        : supplied?.kind === "molecular-view-draft"
          ? prepareMolecularViewDraftSnapshot(supplied)
          : prepareSketcherWorkspaceDraftSnapshot(supplied);
    let file = draftFile?.molecular ?? draftFile?.workspace ?? supplied;
    let restore;
    if (kind === "workspace" && file?.kind === "sketcher-system-session") {
      if (!catalogue) throw Error("session-host");
      const snapshot = prepareSystemSessionSnapshot(file);
      sessionOpening = new AbortController();
      status.textContent = "Opening system session…";
      const commit = await catalogue.openSession(
        snapshot,
        sessionOpening.signal,
      );
      if (request !== intent) return;
      if (!commit) {
        status.textContent = "Opening canceled.";
        return;
      }
      for (const id of [
        "systems",
        "system-navigation",
        "system-temporal",
        "system-comparison",
        "system-targets",
      ]) {
        const node = element(id);
        if (!node.inert) {
          node.inert = true;
          node.dataset.sessionLocked = "";
        }
      }
      const { molecular, interaction, presentation } = snapshot;
      file = molecular
        ? {
            kind: "sketcher-workspace-snapshot",
            schemaVersion: 1,
            molecular,
            interaction,
          }
        : interaction;
      restore = () => {
        commit(workspace.views);
        layout.value = presentation.layout;
        element("split").value = String(presentation.split);
        compact.checked = presentation.compact;
        activePane.value = presentation.active;
        applyLayout();
        status.textContent = "System session opened. Source and page verified.";
      };
    }
    const policy = restore ? { verifyPage } : undefined;
    const single =
      file?.kind === "interaction-diagram-snapshot"
        ? "interaction"
        : file?.kind === "molecular-view-snapshot"
          ? "molecular"
          : null;
    if (single === "interaction") prepareInteractionDiagramSnapshot(file);
    if (single === "molecular") prepareMolecularViewSnapshot(file);
    if (single !== "interaction" && mountedDraft?.fileState?.().dirty) {
      if (input && !draftFile && !single)
        prepareSketcherWorkspaceSnapshot(file);
      const proceed = await confirmReplacement(mountedDraft);
      if (request !== intent) return;
      if (!proceed) {
        status.textContent = "Opening canceled.";
        return;
      }
    }
    if (single) {
      const result = await workspace.views[single].replace(file, policy);
      if (request !== intent) return;
      if (result.status === "failed") throw result.error;
      if (result.status !== "accepted") throw Error("The view was refused.");
      if (restore) {
        restore();
        return result.accepted.document;
      }
      if (single === "interaction") catalogue?.resetPosition();
      if (draftFile) session.restoreDraft(draftFile);
      activatePanel(
        host.querySelector('[data-workspace-panel="' + single + '"]'),
      );
      status.textContent = draftFile
        ? "Draft opened."
        : single === "interaction"
          ? "Diagram opened."
          : "Molecule opened.";
      return result.accepted.document;
    }
    const restoredDraft = input ? draftFile : draftBeforeOpening;
    // Keep the current editor intact until both replacement panes commit.
    const previous = mountedDraft?.snapshot();
    const previousBaseline = mountedDraft?.baseline;
    const result = await (input
      ? workspace.replace(file, policy)
      : workspace.undo());
    if (request !== intent) return;
    if (result.status === "failed") throw result.error;
    if (result.status !== "accepted") throw Error("The workspace was refused.");
    draftBeforeOpening =
      input && workspace.canUndo && previous
        ? { draft: previous, baseline: previousBaseline }
        : undefined;
    mountViews(restoredDraft);
    if (restore) restore();
    else catalogue?.resetPosition();
    window.workspaceExample.initialReadyAt ??= performance.now();
    if (restore) return;
    status.textContent = draftFile
      ? "Draft opened."
      : input
        ? "Workspace opened."
        : "Previous workspace restored.";
  } catch (error) {
    if (request === intent) {
      status.textContent =
        kind === "draft"
          ? "The draft could not be opened."
          : "The workspace could not be opened.";
      openProblem.textContent =
        explainRefusal(error) +
        (host.hidden ? "" : " Your current work is still open.");
    }
  } finally {
    if (request === intent) {
      releaseSession();
      mountedDraft?.setOpening?.(false);
      element("cancel").disabled = true;
      element("undo").disabled = !workspace.canUndo;
    }
  }
}

element("examples").onsubmit = (event) => {
  event.preventDefault();
  const sample = samples[element("sample").value];
  const scope = element("example-scope").value;
  void open(() => (scope === "workspace" ? sample : sample[scope]));
};
element("cancel").onclick = () => {
  ++intent;
  cancelOpening();
  mountedDraft?.setOpening?.(false);
  element("cancel").disabled = true;
  element("undo").disabled = !workspace.canUndo;
  status.textContent = "Opening canceled.";
};
element("undo").onclick = () => void open(null);
function openFile(event, kind, limit) {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  void open(async () => {
    if (file.size > limit)
      throw new SketcherError("input-limit", "File exceeds the size limit.");
    return parseSketcherJson(await file.arrayBuffer());
  }, kind);
}
element("open-file").onchange = (event) =>
  openFile(event, "workspace", 6_500_000);
if (draftEditor)
  element("open-draft-file").onchange = (event) =>
    openFile(event, "draft", WORKSPACE_DRAFT_FILE_LIMIT);

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  startDownload(url, filename);
}
function startDownload(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
function showSaveProblem(error, combined) {
  const tooLarge = error?.code === "input-limit";
  const separate = combined && tooLarge;
  element("save-problem").textContent = separate
    ? "These views exceed the combined file limit. Save them separately. Open the molecule or draft first, then the diagram."
    : tooLarge
      ? "This file exceeds the size limit. Your work is still open."
      : "Could not start the download. Your work is still open.";
  element("save-separately").hidden = !separate;
  recovery.hidden = false;
  if (!guard.open) recovery.scrollIntoView({ block: "nearest" });
  return separate;
}

async function saveDraft(draft, molecularOnly) {
  const combined = !onlyPane && !molecularOnly;
  let text;
  try {
    text =
      JSON.stringify(
        !combined
          ? prepareMolecularViewDraftSnapshot({
              schemaVersion: 1,
              kind: "molecular-view-draft",
              molecular: workspace.views.molecular.exportSnapshot(),
              draft,
            })
          : prepareSketcherWorkspaceDraftSnapshot({
              schemaVersion: 1,
              kind: "sketcher-workspace-draft",
              workspace: workspace.exportSnapshot(),
              draft,
            }),
      ) + "\n";
    if (new TextEncoder().encode(text).byteLength > WORKSPACE_DRAFT_FILE_LIMIT)
      throw new SketcherError(
        "input-limit",
        "Draft file exceeds the size limit.",
      );
  } catch (error) {
    return showSaveProblem(error, combined) ? "oversize" : "failed";
  }
  const filename = "molecular-draft.json";
  if (!window.molsyssketcherDraftChannel) {
    download(text, filename, "application/json");
    return "requested";
  }
  const bridge = await window.molsyssketcherDraftChannel;
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  return new Promise((resolve) => {
    function receive(target, outcome) {
      if (target !== url) return;
      clearTimeout(timeout);
      bridge.draftSaveFinished.disconnect(receive);
      resolve(outcome);
    }
    const timeout = setTimeout(() => receive(url, "failed"), 120_000);
    bridge.draftSaveFinished.connect(receive);
    try {
      startDownload(url, filename);
    } catch {
      receive(url, "failed");
    }
  });
}
element("save-active-draft").onclick = () => mountedDraft?.save?.();
element("save-draft-only").onclick = () => mountedDraft?.save?.(true);
function saveSources(pane) {
  try {
    const data = pane
      ? workspace.views[pane].exportSnapshot()
      : workspace.exportSnapshot();
    download(
      JSON.stringify(data) + "\n",
      (pane ?? "workspace") + ".json",
      "application/json",
    );
    if (!pane) recovery.hidden = true;
  } catch (error) {
    showSaveProblem(error, !pane);
  }
}
element("save").onclick = () => saveSources(onlyPane);
element("save-session").onclick = () => {
  if (!catalogue) return;
  try {
    const snapshot = catalogue.saveSession(workspace.views, {
      layout: layout.value,
      split: element("split").valueAsNumber,
      compact: compact.checked,
      active: activePane.value,
    });
    const text = JSON.stringify(snapshot) + "\n";
    if (new TextEncoder().encode(text).length > 6_500_000)
      throw new SketcherError("input-limit", "Session exceeds the size limit.");
    download(text, "system-session.json", "application/json");
    status.textContent =
      "Session download requested. Keep the H5MSM file and save any edits with Save draft.";
    openProblem.textContent = "";
    recovery.hidden = true;
  } catch (error) {
    if (error.code === "input-limit") showSaveProblem(error, !onlyPane);
    else
      openProblem.textContent =
        "Open a verified H5MSM structure before saving a session.";
  }
};
element("save-molecule-only").onclick = () => saveSources("molecular");
element("save-diagram-only").onclick = () => saveSources("interaction");
element("molecular-svg").onclick = () =>
  download(
    workspace.views.molecular.exportFigureSvg(),
    "molecular.svg",
    "image/svg+xml",
  );
element("interaction-svg").onclick = () =>
  download(
    workspace.views.interaction.exportFigureSvg({
      draftContext: draftInteractionContext,
    }),
    "interaction.svg",
    "image/svg+xml",
  );
mountViews();
window.workspaceExample = {
  workspace,
  samples,
};
window.addEventListener("pagehide", (event) => {
  releaseSession();
  viewer?.close();
  catalogue?.cancel();
  if (event.persisted) return;
  ++intent;
  window.removeEventListener("beforeunload", protectDraft);
  for (const control of controls) control.dispose();
  workspace.dispose();
});
