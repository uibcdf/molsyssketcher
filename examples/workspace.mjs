import {
  compareInteractionDiagrams,
  createInteractionInspector,
  createMolecularInspector,
  createSketcherWorkspace,
  describeInteractionTarget,
  describeSystemFrame,
  getInteractionPageStatus,
  getInteractionSystemFrame,
  inspectInteractionTemporalSummary,
  inspectWorkspaceRelationship,
  interactionAtomSource,
  interactionTypeLabel,
  isDraftInteractionHistorical,
  molecularDraftVersion,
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
import {
  mountContact,
  mountContactList,
  renderMeasurements,
  selectedOccurrence,
  selectionCaption,
} from "./workspace-contact.mjs";
import {
  comparisonCsv,
  comparisonFigure,
  interactionCsv,
  temporalCsv,
  temporalFigure,
} from "./workspace-exports.mjs";
import { mountContactNotes } from "./workspace-notes.mjs";
import { mountMolecularDetail } from "./workspace-detail.mjs";

const element = (id) => document.getElementById(id);
const host = element("workspace");
const layout = element("layout");
const compact = element("compact");
const activePane = element("active-pane");
// Keep the native popover's Escape and outside-click handling. Tabbing
// beyond its controls should also uncover the drawing underneath.
for (const trigger of document.querySelectorAll(
  "#workspace-bar [popovertarget]",
)) {
  const panel = trigger.popoverTargetElement;
  panel.onfocusout = ({ relatedTarget }) => {
    if (
      relatedTarget &&
      relatedTarget !== trigger &&
      !panel.contains(relatedTarget)
    )
      panel.hidePopover();
  };
}
const narrow = matchMedia("(max-width: 740px)");
const roomForBoth = matchMedia("(min-width: 1024px)");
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
  element("split-value").value = split ? width + "%" : "Split only";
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
    // Following a role activates its destination. Switching the compact
    // inspector on pointerdown can move the button before pointerup.
    if (event.target.closest("[data-follow-role]")) return;
    const panel = event.target.closest("[data-workspace-panel]");
    if (panel && !panel.hasAttribute("data-active")) activatePanel(panel);
  });

// Native Tab scrolling can stop at the input, leaving its result below the
// fold. Move only the page, keeping the focused control first on short screens.
function revealReading(target) {
  if (target !== document.activeElement || !host.contains(target)) return;
  const inspector = target.closest("[data-workspace-panel] > fieldset");
  let end;
  if (target.matches(".contact-scope select"))
    end = target.closest(".diagram-key");
  else if (target.matches("[data-contact-query], [data-contact-visibility]"))
    end = target
      .closest("[data-observation-filter]")
      .querySelector("[data-contact-count]");
  else if (target.matches("[data-properties] input, [data-properties] select"))
    end = target.closest("[data-properties]").querySelector(".property-rows");
  else if (inspector && target.matches('input[type="search"], select'))
    end = inspector.querySelector(":scope > button");
  else return;
  const bar = element("workspace-bar");
  const top =
    getComputedStyle(bar).position === "sticky"
      ? bar.getBoundingClientRect().bottom
      : 0;
  const start = target.getBoundingClientRect().top - top - 8;
  const overflow = end.getBoundingClientRect().bottom + 8 - innerHeight;
  const delta = Math.min(start, Math.max(0, overflow));
  if (delta) window.scrollBy(0, delta);
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Tab")
    requestAnimationFrame(() => revealReading(document.activeElement));
});
host.addEventListener("input", ({ target }) => {
  if (target.matches('input[type="search"]')) revealReading(target);
});
host.addEventListener("change", ({ target }) => {
  if (target.matches("select:focus-visible")) revealReading(target);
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
      case "$.notes":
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
      return "Unsupported file version. Use a compatible version of MolSysSketcher.";
    if (error.code === "invalid-input")
      return "Check the file type and the saved source references.";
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
      exportComparison(visible, table) {
        const report = {
          ...visible,
          molecularContext: draftInteractionContext ?? "original",
        };
        if (table === "figure")
          download(
            comparisonFigure(report, document, interactionTypeLabel),
            "comparison.svg",
            "image/svg+xml",
          );
        else {
          const text = comparisonCsv(report, table);
          if (text)
            download(
              text,
              "comparison-" + table + ".csv",
              "text/csv;charset=utf-8",
            );
        }
      },
      exportSummary: (accepted, request, table) =>
        table === "figure"
          ? download(
              temporalFigure(accepted, request, document),
              "temporal-presence.svg",
              "image/svg+xml",
            )
          : download(
              temporalCsv(accepted, request, table),
              "temporal-" + table + ".csv",
              "text/csv;charset=utf-8",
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
const extraKinds = [
  draftEditor && "drafts",
  catalogue && "system sessions",
].filter(Boolean);
if (extraKinds.length)
  element("open-saved-kinds").textContent =
    "It also opens " + extraKinds.join(" and ") + ".";
if (draftEditor) {
  const file = element("source-file");
  const format = element("source-format");
  const text = element("source-text");
  const useText = element("import-use-text");
  let textFormat;
  function describeImport() {
    const name = file.files[0]?.name;
    useText.hidden = !name;
    element("import-active").textContent =
      (name ? "Using file · " + name : "Using text") +
      " · " +
      format.selectedOptions[0].textContent;
  }
  function selectText() {
    file.value = "";
    if (textFormat) format.value = textFormat;
    textFormat = undefined;
    describeImport();
  }
  file.onchange = () => {
    if (!file.files.length) return selectText();
    textFormat ??= format.value;
    const extension = file.files[0].name.split(".").pop().toLowerCase();
    if (["smiles", "smi", "mol", "sdf"].includes(extension))
      format.value = extension === "smi" ? "smiles" : extension;
    describeImport();
  };
  useText.onclick = () => {
    selectText();
    text.focus();
  };
  text.oninput = selectText;
  format.onchange = describeImport;
  describeImport();
  element("import-form").hidden = false;
  element("import-provider").textContent =
    "RDKit · Type or paste text, or choose a file. Check the format before preparing.";
  element("sample").append(
    new Option("Ethanol · chemical editing", "ethanol"),
    new Option("Ethanol · water hydrogen bond", "ethanol-water"),
    new Option("Tetrahedral stereo · source review", "tetra-a"),
    new Option("Alkene stereo · source review", "alkene-a"),
  );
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
  button.onclick = async () => {
    element("sample").value = key;
    element("example-scope").value = "workspace";
    const opened = await open(() => samples[key]);
    if (!opened) return;
    const stillHere =
      document.activeElement === button ||
      document.activeElement === document.body;
    if (key === "ethanol-water") {
      mountedDraft?.start?.(stillHere);
      return;
    }
    if (!stillHere) return;
    const target = host.querySelector(".contact-scope select");
    if (!target) return;
    target.focus({ preventScroll: true });
    revealReading(target);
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
const annotationGuard = element("annotation-guard");
const recovery = element("save-recovery");

function confirmAnnotations(pinned, contact = false, molecular = true) {
  element("annotation-contact").hidden = !contact;
  element("annotation-molecular").hidden = !molecular;
  element("annotation-pinned").hidden = !pinned;
  annotationGuard.returnValue = "stay";
  annotationGuard.showModal();
  return new Promise((resolve) =>
    annotationGuard.addEventListener(
      "close",
      () => resolve(annotationGuard.returnValue === "leave"),
      { once: true },
    ),
  );
}

function protectDraft(event) {
  event.preventDefault();
  event.returnValue = true;
}

function updateSaveLabel() {
  const editing = !element("save-active-draft").hidden;
  const moleculeOnly = onlyPane === "molecular";
  element("save-session").textContent = editing
    ? "Save session (no edits)"
    : "Save session";
  element("molecular-svg").textContent = editing
    ? "Export original molecule SVG"
    : "Export molecular SVG";
  if (!editing) {
    element("save").textContent = moleculeOnly
      ? "Save molecule"
      : onlyPane
        ? "Save diagram"
        : "Save workspace";
    return;
  }
  element("save").textContent = moleculeOnly
    ? "Save original molecule"
    : "Save workspace (no edits)";
  const label = moleculeOnly
    ? "Save draft with molecule"
    : "Save draft with both views";
  for (const id of ["save-active-draft", "draft-save", "draft-guard-save"])
    element(id).textContent = label;
}

function updateDraftActions(active, state) {
  if (state.dirty) window.addEventListener("beforeunload", protectDraft);
  else window.removeEventListener("beforeunload", protectDraft);
  element("save-active-draft").hidden = !active;
  element("draft-notice").hidden = !active;
  element("draft-notice").textContent = active ? state.message : "";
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
function confirmReplacement(editor, discarding = false) {
  if (guard.open) return false;
  element("draft-guard-action").textContent = discarding
    ? "Discarding will remove this draft and its edit history."
    : "Opening another document will replace this draft.";
  element("draft-guard-discard").textContent = discarding
    ? "Discard draft"
    : "Discard and continue";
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

// The inspector searches targets. This control changes the visible subset
// for both the diagram and its complete figure, keeping the native page.
function mountObservationFilter(panel, view, ready) {
  const filter =
    element("observation-filter").content.firstElementChild.cloneNode(true);
  const heading = filter.querySelector("summary");
  const items = filter.querySelector("[data-choices]");
  // Keep the same shortcuts by the filter and in Export. Replace the
  // toolbar copy on remount so it cannot keep the previous view alive.
  const tables = filter.querySelector("[data-tables]");
  const menu = element("export-tables");
  const shortcuts = [tables, tables.cloneNode(true)];
  menu.replaceChildren(shortcuts[1]);
  const buttons = shortcuts.flatMap((group) => [
    ...group.querySelectorAll("[data-csv]"),
  ]);
  const only = filter.querySelector("[data-only]");
  const all = filter.querySelector("[data-all]");
  const warning = filter.querySelector("[data-warning]");
  panel.querySelector(".diagram-legend").append(filter);

  const undo = filter.querySelector("[data-restore-filter]");
  let generation, list, notes, previous, last;
  function refresh() {
    const { accepted, selection } = view.state;
    const rows = accepted?.scene.topology.observations ?? [];
    menu.hidden = filter.hidden = !rows.length;
    if (generation !== accepted?.documentGeneration) {
      generation = accepted?.documentGeneration;
      warning.hidden = true;
      previous = last = undefined;
      list = rows.length
        ? mountContactList(filter, accepted.scene, inspect)
        : undefined;
      const container = filter.querySelector("[data-contact-notes]");
      const replacement = element("observation-filter")
        .content.querySelector("[data-contact-notes]")
        .cloneNode(true);
      container.replaceWith(replacement);
      replacement.querySelector("[data-save-noted-diagram]").onclick = () => {
        if (replacement.isConnected && ready()) saveSources("interaction");
      };
      notes = list
        ? mountContactNotes(
            replacement,
            view,
            accepted,
            () => ready() && element("system-cancel").disabled,
            inspect,
          )
        : undefined;
      if (!list) items.replaceChildren();
    }
    if (!rows.length) return;
    const shown = accepted.scene.observations.map((o) => o.occurrenceIndex);
    heading.textContent = `Filter and export · ${shown.length} of ${rows.length} on page`;
    const fields = Object.keys(accepted.document.page.native.page.measurements);
    for (const button of buttons)
      button.disabled =
        !shown.length ||
        (button.dataset.csv === "measurements" && !fields.length);
    for (const group of shortcuts)
      group.querySelector("strong").textContent = shown.length
        ? "CSV · visible observations only"
        : "Show an observation to export CSV.";
    list.refresh(accepted, selection);
    notes.refresh(selection, shown);
    if (last !== accepted.scene.filter) previous = undefined;
    undo.disabled = !previous;
    const selected = selectedOccurrence(accepted, selection);
    only.textContent =
      selected === undefined
        ? "Show only selected"
        : "Show only occurrence " + selected;
    only.disabled = selected === undefined || shown.length < 2;
    all.disabled = accepted.scene.filter.occurrenceIndices === null;
  }
  function apply(indices, { restoring = false, target } = {}) {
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
    if (view.state.accepted !== next) return;
    last = next.scene.filter;
    previous = restoring
      ? undefined
      : scene.observations.map((o) => o.occurrenceIndex);
    undo.disabled = !previous;
    const id = target?.id ?? occurrence;
    if (id === undefined || !indices.includes(id)) return;
    select(
      next.scene,
      id,
      target ? target.participant : selection.member?.participantIndex,
    );
    const table = panel.querySelector("fieldset details[data-measurements]");
    if (table && tableOpen) table.open = true;
  }
  function select(scene, id, participant) {
    const target =
      participant === undefined
        ? scene.observations.find((o) => o.occurrenceIndex === id)
        : scene.incidences.find(
            ({ member }) =>
              member.occurrenceIndex === id &&
              member.participantIndex === participant,
          );
    if (target) view.setSelection(target.id, scene.generation);
  }
  function inspect(id, participant) {
    if (!filter.isConnected || !ready() || !element("system-cancel").disabled)
      return;
    const { scene } = view.state.accepted;
    const shown = scene.observations.map((o) => o.occurrenceIndex);
    if (shown.includes(id)) select(scene, id, participant);
    else apply([...shown, id], { target: { id, participant } });
  }
  filter.querySelector("[data-apply-query]").onclick = () => {
    const listed = list.indices();
    if (listed.length) apply(listed);
  };
  undo.onclick = () => {
    if (previous) apply(previous, { restoring: true });
  };
  const ids = (selector) =>
    Array.from(items.querySelectorAll(selector), (box) => Number(box.value));
  items.onchange = () => apply(ids("input:checked"));
  only.onclick = () => {
    const { accepted, selection } = view.state;
    const index = selectedOccurrence(accepted, selection);
    if (index !== undefined) apply([index]);
  };
  all.onclick = () => apply(ids("input"));
  for (const button of buttons) {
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
      if (csv) {
        if (menu.contains(button)) element("figure-tools").hidePopover();
        download(
          csv,
          "interaction-" + table + ".csv",
          "text/csv;charset=utf-8",
        );
      }
    };
  }
  return {
    refresh,
    get pendingText() {
      return notes?.pendingText;
    },
    get changed() {
      return notes?.changed;
    },
  };
}

function mountSourceLabels(
  molecularPanel,
  interactionPanel,
  { molecular, interaction },
  reference,
  participants,
  contact,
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
  key.className = "diagram-legend";
  const names = document.createElement("strong");
  const coverage = contact.querySelector("[data-coverage]");
  const figureScope = element("interaction-figure-scope");
  const counts = figureScope.querySelector("[data-counts]");
  const hiddenNotice = figureScope.querySelector("[data-hidden]");
  key.append(names, "Schematic lengths do not represent distances.");
  relationship.className = analysis.className = "workspace-source";
  analysis.dataset.workspaceAnalysis = "";
  molecularPanel.prepend(moleculeTitle, source, relationship, reference);
  interactionPanel.prepend(diagramTitle, analysis, contact);
  interactionPanel.append(participants, key);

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
    key.hidden = contact.hidden = figureScope.hidden = !page;
    if (page) {
      const labels = diagram.parents.map((parent) => parent.label);
      names.textContent =
        labels.slice(0, 4).join("  /  ") +
        (labels.length > 4 ? ` · ${labels.length - 4} more` : "");
      const native = page.native.page;
      const visible = accepted.scene.observations.length;
      const retained = native.occurrence_indices.length;
      coverage.textContent = counts.textContent = {
        observations: `${visible} visible · ${retained} retained · ${native.total_count} in query`,
        unevaluated: "Structure not evaluated",
        "evaluated-empty": "Evaluated · no observations",
        "window-empty": "Evaluated · empty page within a nonempty result",
      }[getInteractionPageStatus(page)];
      const hidden = retained - visible;
      hiddenNotice.hidden = hidden === 0;
      hiddenNotice.textContent = hidden
        ? `SVG metadata and saved JSON include ${hidden} hidden ${hidden === 1 ? "observation" : "observations"}.`
        : "";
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
  locate,
  locateRole,
) {
  const views = workspace.views;
  const { molecular, interaction } = views;
  const detail = mountMolecularDetail(molecularPanel, views, {
    ready: () => ready(),
    selectAtom,
    locate,
    download,
    saveMolecule: () => saveSources("molecular"),
  });
  const ui = element("reference-navigation").content.cloneNode(true);
  const [reference, participants, contact] = ui.children;
  const returnToPair = contact.querySelector("[data-return-comparison]");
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
    contact,
  );
  const contactTools = mountObservationFilter(
    interactionPanel,
    interaction,
    () => ready(),
  );
  const reading = mountContact(contact, interactionPanel, workspace, {
    ready: () => ready(),
    locate: locateRole,
    coordinates: (page, id) => catalogue?.coordinates(page, id),
    follow(parent, atom, current) {
      if (current) selectAtom(atom, true);
      else void switchMolecule(parent, atom);
    },
  });
  let pinned = false;
  let original;
  function protectAnnotations(event) {
    if (detail.notes?.changed || original?.marksChanged || contactTools.changed)
      protectDraft(event);
  }
  window.addEventListener("beforeunload", protectAnnotations);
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
      contact.before(note);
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
        confirmDiscard: () => confirmReplacement(mountedDraft, true),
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
    catalogue?.selection(
      page,
      selection,
      describeInteractionTarget,
      returnToPair,
    );
    if (switchingMolecule) {
      if (page !== diagram || (pendingRole && selection !== pendingRole))
        molecular.cancelPending();
      return;
    }
    if (source === current && diagram === page) {
      const changedRole = selection !== rolePick;
      if (changedRole) updateRole();
      else contactTools.refresh();
      if (changedRole || atomPick !== molecular.state.selection)
        updateMatches();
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
    match = refreshLabels(link);
    detail.refresh({ match, link });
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
    detail.select();
    reading.markAtom(pick);
    matches.replaceChildren();
    matches.hidden = pick?.kind !== "atom" || !diagram;
    if (matches.hidden) return;
    const roles = link
      ? link.matches(diagram.scene, pick.semanticId)
      : workspace.matchingRoles;
    const active = roles.find(
      ({ visualId }) => visualId && visualId === rolePick?.visualId,
    );
    // Keep the existing reverse link by the atom detail when the two picks
    // agree. Other matches retain their order and filtered state.
    if (link || active) {
      const drawing = molecularPanel.querySelector(":scope > svg");
      const anchor =
        molecularPanel.querySelector(".selection-location:not([hidden])") ??
        drawing;
      if (anchor.nextElementSibling !== matches) anchor.after(matches);
    } else if (matches.nextElementSibling) molecularPanel.append(matches);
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
    const selectedRole = rolePick;
    for (const { member, visualId } of roles) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.matchRole = member.role;
      button.textContent = `${member.role.replaceAll("_", " ")} · occurrence ${member.occurrenceIndex} · participant ${member.participantIndex}${visualId === null ? " (filtered)" : ""}`;
      button.disabled = visualId === null;
      if (active && active.visualId === visualId) {
        button.dataset.currentRole = "";
        button.textContent = "Return to " + button.textContent;
        button.title =
          "Read this role and its measurements in Interaction View.";
      }
      button.onclick = () => {
        if (
          !ready() ||
          !button.isConnected ||
          !visualId ||
          page !== diagram ||
          molecular.state.selection !== pick ||
          interaction.state.selection !== selectedRole
        )
          return;
        if (rolePick?.visualId !== visualId)
          interaction.setSelection(visualId, page.scene.generation);
        // A different role updates the picker after the view transition.
        queueMicrotask(() => {
          if (
            !ready() ||
            page !== diagram ||
            molecular.state.selection !== pick ||
            interaction.state.selection?.visualId !== visualId
          )
            return;
          const target = contact.querySelector(".contact-scope select");
          if (!target || target.value !== visualId) return;
          activatePanel(interactionPanel);
          target.focus({ preventScroll: true });
          revealReading(target);
        });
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

  function updateRole() {
    rolePick = interaction.state.selection;
    detail.mark();
    contactTools.refresh();
    reading.refresh({ link, match, pinned, original, source });
  }

  function selectAtom(atom, fromRole = false) {
    const { accepted, viewport } = molecular.state;
    const { scene } = accepted;
    const { position } = scene.atoms.find(
      (item) => item.semanticId === atom.id,
    );
    const box = viewportBounds(scene.bounds, viewport);
    const outside =
      position.x < box.x ||
      position.x > box.x + box.width ||
      position.y < box.y ||
      position.y > box.y + box.height;
    molecular.setSelection(
      { kind: "atom", semanticId: atom.id },
      scene.generation,
    );
    if (disposed || molecular.state.accepted !== accepted) return;
    status.textContent = `Selected ${atom.element} ${atom.id} in ${accepted.document.context.molecule.id}.`;
    revealDrawing(molecularPanel);
    if (outside) locate();
    if (!fromRole || outside) return;
    const pick = molecular.state.selection;
    const role = interaction.state.selection;
    // Inspection updates rebuild the reverse links in a microtask.
    queueMicrotask(() => {
      if (
        !ready() ||
        molecular.state.selection !== pick ||
        interaction.state.selection !== role
      )
        return;
      const action = matches.querySelector("[data-current-role]");
      if (!action) return;
      action.focus({ preventScroll: true });
      action.scrollIntoView({ block: "nearest" });
    });
  }

  const ready = () =>
    !disposed &&
    !switchingMolecule &&
    !guard.open &&
    !annotationGuard.open &&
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
  let importRevision = 0;
  let readingFile = false;
  function busyImport(busy) {
    for (const id of [
      "import-submit",
      "source-file",
      "source-text",
      "source-format",
      "import-use-text",
    ])
      element(id).disabled = busy;
    cancelImport.disabled = !(busy && readingFile);
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!provider || !ready() || submit.disabled) return;
    openProblem.textContent = "";
    const previous = source;
    const file = element("source-file").files[0];
    const format = element("source-format").value;
    const requestIntent = intent;
    const revision = ++importRevision;
    readingFile = !!file;
    busyImport(true);
    if (file) status.textContent = "Reading molecule file…";
    try {
      if (file && file.size > 1_000_000) throw Error("File too large");
      const data = file
        ? new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          )
        : element("source-text").value;
      if (
        revision !== importRevision ||
        !ready() ||
        source !== previous ||
        intent !== requestIntent
      )
        return;
      if (
        data.length > 1_000_000 ||
        !data.trim() ||
        new TextEncoder().encode(data).length > 1_000_000
      )
        throw Error("Empty or oversized source");
      readingFile = false;
      cancelImport.disabled = true;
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
      if (!disposed && intent === requestIntent && revision === importRevision)
        status.textContent = "Choose a nonempty UTF-8 source up to 1 MB.";
    } finally {
      if (!disposed && revision === importRevision) {
        readingFile = false;
        busyImport(false);
      }
    }
  };
  cancelImport.onclick = () => {
    if (!readingFile) return molecular.cancelPending();
    // A File read may finish after the next request starts.
    ++importRevision;
    readingFile = false;
    busyImport(false);
    status.textContent = "Import canceled.";
  };
  async function switchMolecule(parent, atom, request) {
    catalogue?.cancelStructure();
    switchingMolecule = true;
    pendingRole = atom && rolePick;
    element("open-tools").inert = true;
    element("undo").disabled = true;
    mountedDraft?.setOpening?.(true);
    try {
      const returning = !parent && !request;
      const keepReference = !returning && pinned && !original;
      if (
        (!keepReference || detail.notes?.pendingText) &&
        detail.notes?.changed &&
        !(await confirmAnnotations(false))
      ) {
        status.textContent = "Opening canceled.";
        return;
      }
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
      const saved = keepReference
        ? {
            context: source.document.context,
            restore: molecular.createReturnPoint(),
            marksChanged: detail.notes.changed,
            markBaseline: detail.notes.baseline,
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
      if (returning) detail.notes.baseline = saved.markBaseline;
      if (request) revealDrawing(molecularPanel);
      else if (
        pendingRole &&
        interaction.state.selection === pendingRole &&
        interaction.state.accepted === diagram
      )
        selectAtom(atom, true);
      else if (returning) {
        activatePanel(molecularPanel);
        pin.focus({ preventScroll: true });
        pin.scrollIntoView({ block: "nearest" });
      } else if (original) back.focus({ preventScroll: true });
    } catch {
      if (!disposed) status.textContent = "The molecule could not be opened.";
    } finally {
      cancelImport.disabled = true;
      pendingRole = undefined;
      switchingMolecule = false;
      element("open-tools").inert = false;
      element("undo").disabled = !workspace.canUndo;
      mountedDraft?.setOpening?.(false);
      refresh();
    }
  }

  const stopMolecular = molecular.subscribeInspection(refresh);
  const stopOverlays = molecular.subscribeInteraction(({ kind }) => {
    if (disposed || switchingMolecule || molecular.state.accepted !== source)
      return;
    if (kind === "annotations") {
      detail.refresh({ match, link });
      detail.mark();
    }
    if (kind === "atom-layer") {
      detail.layer();
      detail.select();
    }
  });
  const stopInteraction = interaction.subscribeInspection(refresh);
  mountEditor(initialDraft);
  refresh();
  return {
    get pendingLabel() {
      return detail.notes?.pendingText;
    },
    get pendingNote() {
      return contactTools.pendingText;
    },
    get marksChanged() {
      return detail.notes?.changed || original?.marksChanged;
    },
    get notesChanged() {
      return contactTools.changed;
    },
    get pinnedChanges() {
      return original?.marksChanged;
    },
    refreshSystem() {
      if (!disposed && !switchingMolecule && workspace.views === views)
        updateActions();
    },
    restoreDraft: mountEditor,
    dispose() {
      disposed = true;
      window.removeEventListener("beforeunload", protectAnnotations);
      stopMolecular();
      stopOverlays();
      detail.dispose();
      stopInteraction();
      disposeEditor?.();
      original = undefined;
      pin.onclick = picker.onchange = show.onclick = back.onclick = null;
      reading.dispose();
      matches.remove();
      readingFile = false;
      busyImport(false);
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
  let locateAtom, locateRole;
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
    element("show-layout").hidden = !both;
    if (!both) element("layout-tools").hidePopover();
    element("start-hint").hidden = !host.hidden;
    element("save").disabled = host.hidden;
    element("molecular-svg").disabled = !source;
    element("interaction-svg").disabled = !diagram;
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
      locateAtom = navigation.onLocate;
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
      locateRole = navigation.onLocate;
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
    () => locateAtom(),
    () => locateRole(),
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

function inspectOccurrence(diagram, occurrence, participant) {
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
  const item =
    participant === undefined
      ? current.scene.observations.find((o) => o.occurrenceIndex === occurrence)
      : current.scene.incidences.find(
          ({ member }) =>
            member.occurrenceIndex === occurrence &&
            member.participantIndex === participant,
        );
  if (!item) return;
  interaction.setSelection(item.id, current.scene.generation);
  const panel = host.querySelector('[data-workspace-panel="interaction"]');
  activatePanel(panel);
  if (participant !== undefined) {
    // Inspection subscribers reveal the return control in a microtask.
    const pick = interaction.state.selection;
    queueMicrotask(() => {
      if (
        workspace.views.interaction !== interaction ||
        interaction.state.selection !== pick
      )
        return;
      const back = panel.querySelector("[data-return-comparison]");
      if (back && !back.hidden) {
        back.focus({ preventScroll: true });
        back.scrollIntoView({ block: "center" });
      }
    });
  }
}

// Structure navigation only replaces the interaction drawing. Always verify
// this exact candidate, even when ordinary JSON imports use schema checks.
async function openStructure(diagram, signal, revisit) {
  if (
    guard.open ||
    annotationGuard.open ||
    switchingMolecule ||
    !element("cancel").disabled
  )
    return false;
  const { interaction } = workspace.views;
  const cancel = () => interaction.cancelPending();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let candidate = diagram;
    if ((!revisit && session.notesChanged) || session.pendingNote) {
      const leave = await confirmAnnotations(false, true, false);
      signal.throwIfAborted();
      if (!leave || workspace.views.interaction !== interaction) return false;
    }
    if (revisit) {
      const current = interaction.state.accepted;
      if (
        current?.document !== revisit.previous ||
        !current?.pageVerifiedByHost
      )
        throw Error("invalid-structure");
      // Stage the subset with the incoming document. A refused page must
      // never publish a new filter or transiently show all observations.
      if (current.scene.filter.occurrenceIndices !== null || interaction.notes)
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

function isDraft(kind) {
  return kind === "molecular-view-draft" || kind === "sketcher-workspace-draft";
}

async function open(input) {
  if (guard.open || annotationGuard.open || switchingMolecule) return;
  const request = ++intent;
  openProblem.textContent = "";
  cancelOpening();
  mountedDraft?.setOpening?.(true);
  element("cancel").disabled = false;
  element("undo").disabled = true;
  status.textContent = "Opening workspace…";
  let openingDraft = false;
  try {
    const supplied = input && (await input());
    if (request !== intent) return;
    openingDraft = isDraft(supplied?.kind);
    let draftFile;
    if (openingDraft) {
      if (!draftEditor)
        throw new SketcherError(
          "unsupported-feature",
          "Open this draft in a workspace with the editor enabled.",
          "$.json",
        );
      status.textContent = "Opening draft…";
      draftFile =
        supplied.kind === "molecular-view-draft"
          ? prepareMolecularViewDraftSnapshot(supplied)
          : prepareSketcherWorkspaceDraftSnapshot(supplied);
    }
    let file = draftFile?.molecular ?? draftFile?.workspace ?? supplied;
    let restore;
    if (file?.kind === "sketcher-system-session") {
      if (!catalogue) throw Error("session-host");
      const saved = prepareSystemSessionSnapshot(file);
      if (window.molsyssketcherProvider) {
        await mountedDraft?.settlePreparation?.();
        if (request !== intent) return;
      }
      sessionOpening = new AbortController();
      status.textContent = "Opening system session…";
      const candidate = await catalogue.openSession(
        saved,
        sessionOpening.signal,
      );
      if (request !== intent) return;
      if (!candidate) {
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
      const { molecular, interaction, presentation } = candidate.snapshot;
      file = molecular
        ? {
            kind: "sketcher-workspace-snapshot",
            schemaVersion: 1,
            molecular,
            interaction,
          }
        : interaction;
      restore = () => {
        candidate.commit(workspace.views);
        layout.value = presentation.layout;
        element("split").value = String(presentation.split);
        compact.checked = presentation.compact;
        activePane.value = presentation.active;
        applyLayout();
        status.textContent = candidate.changes.length
          ? "New session opened with current versions. Source and page verified. Save it separately."
          : "System session opened. Source and page verified.";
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
    const protectMolecule = single !== "interaction" && session.marksChanged;
    const protectNotes = single !== "molecular" && session.notesChanged;
    const protectEditor =
      single !== "interaction" && mountedDraft?.fileState?.().dirty;
    if (protectMolecule || protectNotes || protectEditor) {
      if (input && !draftFile && !single)
        prepareSketcherWorkspaceSnapshot(file);
      let proceed =
        (!protectMolecule && !protectNotes) ||
        (await confirmAnnotations(
          protectMolecule && session.pinnedChanges,
          protectNotes,
          protectMolecule,
        ));
      if (request !== intent) return;
      if (proceed && protectEditor)
        proceed = await confirmReplacement(mountedDraft);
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
    return true;
  } catch (error) {
    if (request === intent) {
      status.textContent = openingDraft
        ? "The draft could not be opened."
        : "The workspace could not be opened.";
      openProblem.textContent =
        explainRefusal(error) +
        (host.hidden ? "" : " Your current work is still open.");
      openProblem.scrollIntoView({ block: "nearest" });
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
  element("examples").hidePopover();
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
const snapshotFileLimit = 6_500_000;
element("open-file").onchange = (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  void open(async () => {
    // Bound the read first. Only a declared draft may use the larger budget.
    if (
      file.size > (draftEditor ? WORKSPACE_DRAFT_FILE_LIMIT : snapshotFileLimit)
    )
      throw new SketcherError("input-limit", "File exceeds the size limit.");
    const saved = parseSketcherJson(await file.arrayBuffer());
    if (file.size > snapshotFileLimit && !isDraft(saved?.kind))
      throw new SketcherError("input-limit", "File exceeds the size limit.");
    if (saved?.kind === "validated-molecular-draft")
      throw new SketcherError(
        "unsupported-feature",
        "This is an export for MolSysMT. To resume editing, open the file created with Save draft.",
        "$.json",
      );
    return saved;
  });
};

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

// Only committed annotations belong in files. Apply the same check to
// toolbar, recovery and editor saves, including a save from the draft guard.
function readyToSave(pane) {
  const pending = [];
  if (pane !== "interaction" && session.pendingLabel)
    pending.push("molecular label");
  if (pane !== "molecular" && session.pendingNote) pending.push("contact note");
  if (!pending.length) return true;
  const message =
    "Finish or cancel the " + pending.join(" and ") + " before saving.";
  if (guard.open) element("draft-guard-status").textContent = message;
  else {
    element("save-problem").textContent = message;
    element("save-separately").hidden = true;
    recovery.hidden = false;
    recovery.scrollIntoView({ block: "nearest" });
  }
  return false;
}

async function saveDraft(draft, molecularOnly) {
  const combined = !onlyPane && !molecularOnly;
  if (!readyToSave(combined ? undefined : "molecular")) return "failed";
  const schemaVersion = molecularDraftVersion(
    workspace.views.molecular.state.accepted.document,
    draft.graph,
  );
  let text;
  try {
    text =
      JSON.stringify(
        !combined
          ? prepareMolecularViewDraftSnapshot({
              schemaVersion,
              kind: "molecular-view-draft",
              molecular: workspace.views.molecular.exportSnapshot(),
              draft,
            })
          : prepareSketcherWorkspaceDraftSnapshot({
              schemaVersion,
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
  if (!readyToSave(pane)) return;
  try {
    const data = pane
      ? workspace.views[pane].exportSnapshot()
      : workspace.exportSnapshot();
    download(
      JSON.stringify(data) + "\n",
      (pane ?? "workspace") + ".json",
      "application/json",
    );
    if (!pane || element("save-separately").hidden) recovery.hidden = true;
  } catch (error) {
    showSaveProblem(error, !pane);
  }
}
element("save").onclick = () => saveSources(onlyPane);
element("save-session").onclick = () => {
  if (!catalogue || !readyToSave()) return;
  try {
    const snapshot = catalogue.saveSession(workspace.views, {
      layout: layout.value,
      split: element("split").valueAsNumber,
      compact: compact.checked,
      active: activePane.value,
    });
    const text = JSON.stringify(snapshot) + "\n";
    if (new TextEncoder().encode(text).length > snapshotFileLimit)
      throw new SketcherError("input-limit", "Session exceeds the size limit.");
    download(text, catalogue.sessionFilename, "application/json");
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
element("molecular-svg").onclick = () => {
  element("figure-tools").hidePopover();
  if (!readyToSave("molecular")) return;
  download(
    workspace.views.molecular.exportFigureSvg(),
    "molecular.svg",
    "image/svg+xml",
  );
};
element("interaction-svg").onclick = () => {
  element("figure-tools").hidePopover();
  if (!readyToSave("interaction")) return;
  download(
    workspace.views.interaction.exportFigureSvg({
      draftContext: draftInteractionContext,
    }),
    "interaction.svg",
    "image/svg+xml",
  );
};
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
