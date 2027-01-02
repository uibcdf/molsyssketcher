import {
  applyMolecularDraftEdit,
  checkDraftHalogens,
  molecularDraftVersion,
  createMolecularSvgView,
  hasDeclaredMolecularStereo,
  hasMolecularDraftSelection,
  MOLECULAR_DRAFT_PROFILE,
  MolecularDraftHistory,
  molecularDraftMatchesPreparation,
  prepareMolecularDraftGraph,
  prepareMolecularOwnerExports,
  prepareSuppliedMolecule,
  sameMolecularDraftGraph,
  sameJsonValue,
  molecularDraftSourceRestriction,
  SketcherError,
} from "./assets/share/molsyssketcher/dist/index.js";
import { requestQt } from "./workspace-provider.mjs";

const bondStyle = ["", "single", "double", "triple"];

function options(select, rows, prompt) {
  const previous = select.value;
  select.replaceChildren(
    new Option(prompt, ""),
    ...rows.map(([id, label]) => new Option(label, id)),
  );
  if (rows.some(([id]) => id === previous)) select.value = previous;
}

function refusal(code) {
  switch (code) {
    case "MSS-RDKIT-MALFORMED":
      return "RDKit could not validate this draft.";
    case "MSS-RDKIT-UNSUPPORTED":
      return "This molecule is outside the neutral C/N/O profile with implicit hydrogens and terminal F, Cl, Br or I.";
    case "MSS-RDKIT-DRAFT-STEREO":
      return "Stereo-sensitive editing is unavailable for this graph.";
    case "MSS-RDKIT-MISSING":
      return "The RDKit provider is unavailable in the current Python environment.";
    case "provider-busy":
      return "RDKit is still finishing a request. Try again.";
    case "provider-timeout":
      return "RDKit did not respond in time. Try validation again.";
    case "provider-unavailable":
      return "The draft worker is unavailable. Check the Python host.";
    case "invalid-request":
    case "MSS-RDKIT-ARGUMENT":
      return "The draft request was refused. Check the graph and its source.";
    default:
      return "Draft preparation failed.";
  }
}

export async function prepareSource(payload, { signal }) {
  const result = await requestDraft(payload, signal, true);
  if (result?.status !== "failed") return result;
  throw new SketcherError(
    result.code === "MSS-RDKIT-UNSUPPORTED"
      ? "unsupported-feature"
      : ["MSS-RDKIT-MALFORMED", "MSS-RDKIT-ARGUMENT"].includes(result.code)
        ? "invalid-input"
        : "preparation-failed",
    "The molecular source was refused.",
  );
}

async function requestDraft(payload, signal, importing = false) {
  const body = JSON.stringify(payload);
  if (!window.molsyssketcherDraftChannel) {
    const response = await fetch(importing ? "./prepare" : "./prepare-draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body,
    });
    const result = await response.json();
    return response.ok ? result : { status: "failed", code: result.code };
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  const key = importing
    ? "import-" + payload.context.molecule.generation
    : payload.revision;
  return requestQt(
    window.molsyssketcherDraftChannel,
    importing ? "importSource" : "submit",
    key,
    body,
    deadline,
  );
}

function checkReceipt(result, version, token) {
  if (
    !result ||
    Object.keys(result).length !== 7 ||
    result.kind !== "molecular-draft-result" ||
    result.schemaVersion !== version ||
    result.revision !== token ||
    result.provider?.name !== "RDKit" ||
    Object.keys(result.provider).length !== 2 ||
    typeof result.provider.version !== "string" ||
    !result.provider.version.trim() ||
    result.provider.version.trim() !== result.provider.version ||
    !Object.hasOwn(result, "exports")
  )
    throw Error("Unbound draft receipt");
}

function matchesAxes(document, graph) {
  return (
    molecularDraftMatchesPreparation(graph, document) &&
    document.atoms.every(
      ({ id, providerIndex }) => graph.atoms[providerIndex]?.id === id,
    ) &&
    document.bonds.every(
      ({ id, providerIndex }) => graph.bonds[providerIndex]?.id === id,
    )
  );
}

function checkDrawing(document, graph, token, version) {
  const ref = {
    owner: "molsyssketcher",
    id: "molecular-draft",
    generation: token,
  };
  const context = {
    molecule: ref,
    chemicalState: token,
    structure: "no-physical-structure",
    preparation: ref,
  };
  if (
    document.id !== ref.id ||
    !sameJsonValue(document.context, context) ||
    document.original.format !== "mol" ||
    !sameJsonValue(document.original.source, ref) ||
    document.depiction.generation !== token ||
    document.provider.name !== "RDKit" ||
    document.provider.route !== "python-rdkit-draft" ||
    document.provider.version !== version ||
    !matchesAxes(document, graph)
  )
    throw Error("Prepared draft mismatch");
}

function offerOriginal(notice, source, download) {
  const { format, data } = source.original;
  if (["smiles", "mol", "sdf"].includes(format)) {
    const extension = format === "smiles" ? "smi" : format;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "draft-source-declaration";
    button.textContent = `Export original ${format.toUpperCase()}`;
    button.onclick = () =>
      download(
        data,
        `molecular-source.${extension}`,
        "text/plain;charset=utf-8",
      );
    notice.append(button);
  }
}

function mountReadOnlyNotice(panel, source, download, restriction) {
  if (
    !hasDeclaredMolecularStereo(source) &&
    source.context.molecule.owner !== "molsyssketcher-workspace" &&
    source.provider.route !== "python-rdkit-source"
  )
    return null;
  const notice = document.createElement("section");
  notice.dataset.molecularDraft = "";
  const status = document.createElement("p");
  status.dataset.draftStereoScope = "";
  status.textContent = "Read only. " + restriction;
  notice.append(status);
  offerOriginal(notice, source, download);
  panel.querySelector(":scope > svg").after(notice);
  return { snapshot: () => null, dispose: () => notice.remove() };
}

export function mountMolecularDraftEditor(
  panel,
  originalView,
  {
    restored,
    baseline,
    save,
    download,
    confirmDiscard,
    onSourceEdited,
    onDraftState,
  },
) {
  const source = originalView.state.accepted.document;
  const restriction = molecularDraftSourceRestriction(source);
  if (restriction)
    return mountReadOnlyNotice(panel, source, download, restriction);

  const entry = document.createElement("div");
  entry.id = "draft-entry";
  entry.innerHTML = `
    <button type="button" id="draft-start">Edit molecule</button>
    <span role="status">You can select an atom or bond before editing.</span>`;
  const launch = entry.querySelector("button");
  const hint = entry.querySelector("span");
  const initialHint = hint.textContent;
  const section = document.createElement("section");
  section.dataset.molecularDraft = "";
  section.hidden = true;
  section.innerHTML = `
    <fieldset id="draft-tools" hidden>
      <legend>Molecular draft</legend>
      <div class="draft-summary">
        <strong id="draft-counts"></strong>
        <span role="status" id="draft-save-state" hidden></span>
      </div>
      <div role="group" aria-label="Draft history and file">
        <button type="button" id="draft-undo" title="Undo edit (Ctrl or Cmd + Z)" aria-keyshortcuts="Control+z Meta+z">Undo edit</button>
        <button type="button" id="draft-redo" title="Redo edit (Ctrl or Cmd + Shift + Z, or Ctrl + Y)" aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y">Redo edit</button>
        <button type="button" id="draft-save">Save draft</button>
      </div>
      <div id="draft-result">
        <div role="group" aria-label="Draft validation">
          <button type="button" id="draft-validate">Validate with RDKit</button>
          <span role="status" id="draft-status" tabindex="-1" hidden></span>
        </div>
        <div data-draft-preview aria-label="Draft drawing" hidden></div>
        <div class="draft-target" role="group" aria-label="Atom">
          <label>Atom <select id="draft-atom"></select></label>
          <button type="button" id="draft-remove-atom">Remove atom</button>
        </div>
        <div id="draft-attach" role="group" aria-label="Attach by single bond" hidden>
          Attach by single bond
          ${MOLECULAR_DRAFT_PROFILE.elements.map((element) => `<button type="button" value="${element}">${element}</button>`).join("")}
        </div>
        <div id="draft-replace" role="group" aria-label="Replace terminal atom" hidden>
          <label>Replace with <select id="draft-replacement"></select></label>
          <button type="button" id="draft-apply-replacement">Replace atom</button>
        </div>
        <div class="draft-target" role="group" aria-label="Bond">
          <label>Bond <select id="draft-bond"></select></label>
          <button type="button" id="draft-remove-bond">Remove bond</button>
        </div>
        <div id="draft-bond-order" role="group" aria-label="Bond order" hidden>
          Set order
          <button type="button" value="1">Single</button>
          <button type="button" value="2">Double</button>
          <button type="button" value="3">Triple</button>
        </div>
        <div id="draft-exports" role="group" aria-label="Chemical exports" hidden>
          <button type="button" id="draft-export-smiles">Export draft SMILES</button>
          <button type="button" id="draft-export-mol">Export draft MOL</button>
          <button type="button" id="draft-export-owner">Export for MolSysMT</button>
        </div>
      </div>
      <details id="draft-add">
        <summary>Add a separate atom or connect existing atoms</summary>
        <div role="group" aria-label="Separate atom">
          <label>New atom <select id="draft-element">
            <option>C</option><option>N</option><option>O</option>
          </select></label>
          <button type="button" id="draft-add-atom">Add atom</button>
        </div>
        <div role="group" aria-label="Connect the selected atom to a partner">
          <label>Bond partner <select id="draft-partner"></select></label>
          <label>New bond order <select id="draft-order">
            <option value="1">Single</option><option value="2">Double</option><option value="3">Triple</option>
          </select></label>
          <button type="button" id="draft-add-bond">Add bond</button>
        </div>
      </details>
      <div role="group" aria-label="Return to original molecule">
        <button type="button" id="draft-original">Show original</button>
        <button type="button" id="draft-discard">Discard draft</button>
      </div>
    </fieldset>`;
  const drawing = panel.querySelector(":scope > svg");
  drawing.before(entry);
  drawing.after(section);

  const byId = (id) => section.querySelector(`#draft-${id}`);
  const atom = byId("atom");
  const bond = byId("bond");
  const replacement = byId("replacement");
  const order = byId("order");
  const partner = byId("partner");
  const status = byId("status");
  const preview = section.querySelector("[data-draft-preview]");
  const draftSource = {
    schemaVersion: 1,
    kind: "molecular-preparation-request",
    documentId: source.id,
    original: source.original,
    context: source.context,
  };
  let graph = restored?.graph ?? null;
  let selection = restored?.selection ?? null;
  let sourceEdited = restored?.sourceEdited ?? false;
  let view = null;
  let active = null;
  let refreshTimer;
  let preparation;
  let revision = 0;
  let layout = null;
  let validatedSnapshot = null;
  const history = new MolecularDraftHistory();
  let nextAtom = restored?.nextAtom ?? 1;
  let nextBond = restored?.nextBond ?? 1;
  const snapshot = () =>
    graph && { graph, selection, sourceEdited, nextAtom, nextBond };
  // The edit history and RDKit validation have separate lifetimes. Only
  // compare the bounded fields that actually go into the draft file.
  let saved = baseline ?? JSON.stringify(snapshot());
  let saveJob;
  let saveResult;
  let disposed = false;
  function fileState() {
    const saving = !!saveJob;
    const current = JSON.stringify(snapshot());
    const dirty = !!graph && current !== saved;
    const result = saveResult?.content === current ? saveResult.outcome : null;
    const message = saving
      ? "Saving draft…"
      : ({
          saved: "Draft saved.",
          requested:
            "Download requested. Check the saved file before continuing.",
          canceled: "Save canceled. Your draft is still here.",
          oversize:
            "The combined draft is too large. Cancel any pending opening and use Save molecule with draft.",
          failed: "The draft could not be saved. Your changes are still here.",
        }[result] ??
        (dirty ? "Unsaved draft changes." : "No unsaved changes."));
    const separate =
      saveResult?.molecularOnly &&
      (result === "requested" || result === "saved");
    return {
      dirty,
      saving,
      result,
      message: separate
        ? message +
          " This file contains the molecule and draft. Save the diagram separately."
        : message,
    };
  }

  function updateSaveState() {
    const state = fileState();
    byId("save").disabled = !graph || state.saving;
    byId("save-state").hidden = !graph;
    byId("save-state").textContent = state.message;
    onDraftState(!!graph, state);
  }

  async function saveCurrent(molecularOnly = false) {
    if (disposed || !graph || saveJob) return;
    const draft = snapshot();
    const content = JSON.stringify(draft);
    saveJob = draft;
    updateSaveState();
    let outcome;
    try {
      outcome = await save(draft, molecularOnly);
    } catch {
      outcome = "failed";
    }
    if (saveJob !== draft) return;
    saveJob = undefined;
    if (outcome === "saved") saved = content;
    saveResult = { content, outcome, molecularOnly };
    updateSaveState();
    return content === JSON.stringify(snapshot()) ? outcome : undefined;
  }

  const showStatus = (message) => {
    hint.textContent = graph
      ? "Original molecule · edits appear in the draft."
      : message || initialHint;
    status.textContent = message;
    status.hidden = !message;
  };

  function controls() {
    launch.textContent = graph
      ? "Go to draft"
      : active
        ? "Cancel opening"
        : "Edit molecule";
    section.hidden = !graph;
    byId("tools").hidden = !graph;
    byId("remove-atom").hidden = !atom.value;
    byId("remove-atom").disabled = !atom.value;
    const attach = byId("attach");
    const orders = byId("bond-order");
    const selectedAtom = graph?.atoms.find(({ id }) => id === atom.value);
    const terminal =
      selectedAtom &&
      graph.bonds.filter(({ atoms }) => atoms.includes(atom.value));
    const isHalogen = (target) =>
      MOLECULAR_DRAFT_PROFILE.halogens.includes(target?.element);
    attach.hidden = !selectedAtom || isHalogen(selectedAtom);
    byId("replace").hidden = terminal?.length !== 1 || terminal[0].order !== 1;
    byId("apply-replacement").disabled =
      byId("replace").hidden ||
      !replacement.value ||
      nextAtom === Number.MAX_SAFE_INTEGER ||
      nextBond === Number.MAX_SAFE_INTEGER;
    orders.hidden = !bond.value;
    const selectedBond = graph?.bonds.find((item) => item.id === bond.value);
    const halogenBond = selectedBond?.atoms.some((id) =>
      isHalogen(graph.atoms.find((atom) => atom.id === id)),
    );
    for (const button of orders.querySelectorAll("button")) {
      button.disabled = !!halogenBond;
      const current = selectedBond?.order === Number(button.value);
      button.setAttribute("aria-pressed", String(current));
    }
    byId("remove-bond").hidden = !bond.value;
    byId("remove-bond").disabled = !bond.value || !!halogenBond;
    byId("add-atom").disabled =
      (graph?.atoms.length ?? 0) >= MOLECULAR_DRAFT_PROFILE.maxAtoms ||
      nextAtom === Number.MAX_SAFE_INTEGER;
    for (const button of attach.querySelectorAll("button"))
      button.disabled =
        byId("add-atom").disabled ||
        graph?.bonds.length >= MOLECULAR_DRAFT_PROFILE.maxBonds ||
        nextBond === Number.MAX_SAFE_INTEGER;
    byId("add-bond").disabled =
      !atom.value ||
      isHalogen(selectedAtom) ||
      !partner.value ||
      atom.value === partner.value ||
      graph?.bonds.length >= MOLECULAR_DRAFT_PROFILE.maxBonds ||
      nextBond === Number.MAX_SAFE_INTEGER ||
      graph?.bonds.some(
        ({ atoms }) =>
          atoms.includes(atom.value) && atoms.includes(partner.value),
      );
    byId("validate").disabled = !graph || !!active;
    byId("exports").hidden = !validatedSnapshot;
    byId("export-smiles").disabled = !validatedSnapshot;
    byId("export-mol").disabled = !validatedSnapshot;
    byId("export-owner").disabled = !validatedSnapshot;
    updateSaveState();
    byId("undo").disabled = !history.undoCount;
    byId("redo").disabled = !history.redoCount;
  }

  function updateTargets() {
    const count = (n, label) => n + " " + label + (n === 1 ? "" : "s");
    byId("counts").textContent =
      count(graph.atoms.length, "explicit atom") +
      " · " +
      count(graph.bonds.length, "bond");
    const atoms = graph.atoms.map(({ id, element }) => [
      id,
      `${element} · ${id}`,
    ]);
    options(atom, atoms, "Choose atom");
    options(
      partner,
      atoms.filter(
        ([id]) =>
          !MOLECULAR_DRAFT_PROFILE.halogens.includes(
            graph.atoms.find((item) => item.id === id).element,
          ),
      ),
      "Choose partner",
    );
    const labels = new Map(atoms);
    options(
      bond,
      graph.bonds.map(({ id, atoms: endpoints, order }) => [
        id,
        `${id} · ${endpoints.map((id) => labels.get(id)).join(" — ")} · ${bondStyle[order]}`,
      ]),
      "Choose bond",
    );
  }

  function reflectPreviewSelection() {
    view.setSelection(selection, view.state.accepted.scene.generation);
  }

  function resetTargets() {
    atom.value = "";
    bond.value = "";
    partner.value = "";
    order.value = "1";
    replacement.value = "";
  }

  function reflectTargetSelection() {
    atom.value = selection?.kind === "atom" ? selection.semanticId : "";
    bond.value = selection?.kind === "bond" ? selection.semanticId : "";
    if (!atom.value || atom.value === partner.value) partner.value = "";
    const target = graph?.atoms.find(({ id }) => id === atom.value);
    if (target) {
      const other = graph.bonds
        .find(({ atoms }) => atoms.includes(target.id))
        ?.atoms.find((id) => id !== target.id);
      const neighbor = graph.atoms.find(({ id }) => id === other);
      const choices = MOLECULAR_DRAFT_PROFILE.elements.filter(
        (element) =>
          element !== target.element &&
          !(
            MOLECULAR_DRAFT_PROFILE.halogens.includes(neighbor?.element) &&
            MOLECULAR_DRAFT_PROFILE.halogens.includes(element)
          ),
      );
      options(
        replacement,
        choices.map((element) => [element, element]),
        "Choose element",
      );
    }
  }

  function showTools() {
    const field = selection?.kind === "bond" ? bond : atom;
    field.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
  }

  function showOriginal() {
    launch.focus({ preventScroll: true });
    entry.scrollIntoView({ block: "start" });
  }

  atom.onchange = () => {
    selection = atom.value ? { kind: "atom", semanticId: atom.value } : null;
    reflectTargetSelection();
    if (preview.hidden) controls();
    else reflectPreviewSelection();
  };
  bond.onchange = () => {
    selection = bond.value ? { kind: "bond", semanticId: bond.value } : null;
    reflectTargetSelection();
    if (preview.hidden) controls();
    else reflectPreviewSelection();
  };
  partner.onchange = controls;
  replacement.onchange = controls;

  function clearPreview() {
    preview.hidden = true;
    view?.dispose();
    view = null;
  }

  function cancelPreparation() {
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    active?.abort();
    active = null;
    preparation = undefined;
    delete preview.dataset.pending;
  }

  const historyEntry = () => Object.freeze({ graph, selection, layout });

  async function drawDraft(prepared, current) {
    // A graph edit already retired its earlier drawing. For the same graph,
    // let the view commit a replacement only after it has been prepared.
    const existing = !!view;
    const candidate =
      view ??
      createMolecularSvgView(preview, {
        instanceId: "workspace-draft",
        labelLayout: "fit",
      });
    view = candidate;
    const drawnRevision = revision;
    const replacement = await candidate.replace(prepared);
    if (!current()) return false;
    if (replacement.status !== "accepted") {
      if (!existing) clearPreview();
      throw Error("Prepared draft refused");
    }
    preview.hidden = false;
    preview.title =
      "Choose an atom or bond. Use arrow keys and Enter on the drawing.";
    preview
      .querySelector("svg")
      .setAttribute(
        "aria-label",
        "Molecular draft. Choose an atom or bond with the arrow keys and Enter.",
      );
    candidate.setPointerNavigation("disabled");
    candidate.fit();
    if (!existing)
      candidate.subscribeInteraction((event) => {
        if (
          view !== candidate ||
          revision !== drawnRevision ||
          event.kind !== "selection"
        )
          return;
        selection = event.pick
          ? { kind: event.pick.kind, semanticId: event.pick.semanticId }
          : null;
        reflectTargetSelection();
        controls();
        if (
          event.pick &&
          document.activeElement === preview.querySelector("svg")
        ) {
          const actions =
            event.pick.kind === "atom" ? byId("attach") : byId("bond-order");
          actions.scrollIntoView({ block: "nearest" });
        }
      });
    if (graph) reflectPreviewSelection();
    return true;
  }

  function edit(operations, selectedAtom) {
    let next = graph;
    try {
      for (const operation of operations)
        next = applyMolecularDraftEdit(next, operation);
      checkDraftHalogens(next);
    } catch (error) {
      showStatus(
        error instanceof SketcherError
          ? error.message
          : "The edit was refused. The draft is unchanged.",
      );
      return;
    }
    cancelPreparation();
    history.record(historyEntry());
    graph = next;
    layout = null;
    validatedSnapshot = null;
    ++revision;
    if (!hasMolecularDraftSelection(graph, selection)) selection = null;
    if (selectedAtom) selection = { kind: "atom", semanticId: selectedAtom };
    sourceEdited = true;
    onSourceEdited(true);
    clearPreview();
    updateTargets();
    reflectTargetSelection();
    // Reserve the drawing space without leaving obsolete geometry selectable.
    preview.dataset.pending = "";
    showStatus("Updating with RDKit…");
    // Coalesce rapid changes from the fields. A manual request can run sooner.
    refreshTimer = setTimeout(() => prepare(graph), 120);
    controls();
    return true;
  }

  async function restoreEdit(entry, message) {
    if (!entry) return;
    cancelPreparation();
    const generation = ++revision;
    const current = () => revision === generation;
    ({ graph, selection, layout } = entry);
    validatedSnapshot = null;
    clearPreview();
    resetTargets();
    updateTargets();
    reflectTargetSelection();
    controls();
    showStatus(`${message} Validate to prepare a current drawing.`);
    if (!layout) return;
    try {
      if ((await drawDraft(layout, current)) && current())
        showStatus(
          `${message} Previous drawing restored. Validate to refresh the RDKit result.`,
        );
    } catch {
      if (current())
        showStatus(`${message} Validate to prepare a new drawing.`);
    }
  }

  function addAtom(element, anchor) {
    const id = `draft-atom:${nextAtom}`;
    const operations = [
      {
        kind: "add-atom",
        atom: { id, element, isotope: null, formalCharge: 0 },
      },
    ];
    if (anchor)
      operations.push({
        kind: "add-bond",
        bond: { id: `draft-bond:${nextBond}`, atoms: [anchor, id], order: 1 },
      });
    if (!edit(operations, id)) return;
    nextAtom++;
    if (anchor) nextBond++;
    controls();
    if (anchor) atom.focus();
  }

  byId("apply-replacement").onclick = () => {
    if (!atom.value || !replacement.value) return;
    const id = `draft-atom:${nextAtom}`;
    const operation = {
      kind: "replace-terminal-atom",
      atomId: atom.value,
      atom: { id, element: replacement.value, isotope: null, formalCharge: 0 },
      bondId: `draft-bond:${nextBond}`,
    };
    if (!edit([operation], id)) return;
    nextAtom++;
    nextBond++;
    controls();
    atom.focus();
  };
  byId("add-atom").onclick = () => addAtom(byId("element").value);
  for (const button of byId("attach").querySelectorAll("button"))
    button.onclick = () => {
      if (atom.value) addAtom(button.value, atom.value);
    };
  byId("remove-atom").onclick = () => {
    if (atom.value) edit([{ kind: "remove-atom", atomId: atom.value }]);
    atom.focus();
  };
  byId("add-bond").onclick = () => {
    if (
      edit([
        {
          kind: "add-bond",
          bond: {
            id: `draft-bond:${nextBond}`,
            atoms: [atom.value, partner.value],
            order: Number(order.value),
          },
        },
      ])
    ) {
      nextBond++;
      controls();
    }
  };
  byId("remove-bond").onclick = () => {
    if (bond.value) edit([{ kind: "remove-bond", bondId: bond.value }]);
    bond.focus();
  };
  for (const button of byId("bond-order").querySelectorAll("button"))
    button.onclick = () => {
      const value = Number(button.value);
      const selected = graph?.bonds.find(({ id }) => id === bond.value);
      if (selected && selected.order !== value) {
        edit([{ kind: "set-bond-order", bondId: selected.id, order: value }]);
        bond.focus();
      }
    };

  function prepare(submitted, sourcePick) {
    if (!active) preparation = prepareRevision(submitted, sourcePick);
    return preparation;
  }

  async function prepareRevision(submitted, sourcePick) {
    const automatic = refreshTimer !== undefined;
    const initialFocus = document.activeElement;
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    const generation = revision;
    const schemaVersion = molecularDraftVersion(source, submitted);
    const token = crypto.randomUUID();
    const request = new AbortController();
    active = request;
    validatedSnapshot = null;
    const current = () => active === request && revision === generation;
    let receivedReply = false;
    showStatus(
      submitted ? "Validating with RDKit…" : "Reading the original source…",
    );
    // Disabling the focused button would drop keyboard focus on the page.
    if (submitted && document.activeElement === byId("validate"))
      status.focus({ preventScroll: true });
    controls();
    try {
      const result = await requestDraft(
        {
          schemaVersion,
          kind: "molecular-draft-request",
          revision: token,
          source: draftSource,
          graph: submitted,
        },
        request.signal,
      );
      if (!current()) return;
      receivedReply = true;
      if (result?.status === "failed") {
        if (
          !submitted &&
          ["MSS-RDKIT-UNSUPPORTED", "MSS-RDKIT-DRAFT-STEREO"].includes(
            result.code,
          ) &&
          !entry.querySelector("#draft-source-declaration")
        )
          offerOriginal(entry, source, download);
        showStatus(refusal(result.code));
        return;
      }
      checkReceipt(result, schemaVersion, token);
      const received = prepareMolecularDraftGraph(result.graph);
      checkDraftHalogens(received);
      if (!submitted) {
        if (
          result.document !== null ||
          result.exports !== null ||
          !matchesAxes(source, received)
        )
          throw Error("Source graph mismatch");
        if (!(await drawDraft(source, current)) || !current()) return;
        graph = received;
        layout = source;
        // Only seed a new draft after the complete source graph has matched.
        // A restored draft and an edited graph own their selections.
        if (sourcePick?.kind === "atom" || sourcePick?.kind === "bond") {
          const pick = {
            kind: sourcePick.kind,
            semanticId: sourcePick.semanticId,
          };
          if (hasMolecularDraftSelection(graph, pick)) selection = pick;
        }
        saved = JSON.stringify(snapshot());
        updateTargets();
        reflectTargetSelection();
        reflectPreviewSelection();
        showStatus("Select an atom or bond on the drawing.");
        return;
      }
      const prepared = prepareSuppliedMolecule(result.document);
      if (!sameMolecularDraftGraph(received, submitted))
        throw Error("Draft graph mismatch");
      checkDrawing(prepared, received, token, result.provider.version);
      const exports =
        result.exports === null
          ? null
          : prepareMolecularOwnerExports(result.exports, prepared);
      if (!(await drawDraft(prepared, current)) || !current()) return;
      if (exports?.smiles && exports.mol) {
        validatedSnapshot = {
          schemaVersion,
          kind: "validated-molecular-draft",
          revision: token,
          source: draftSource,
          graph: received,
          provider: { name: "RDKit", version: result.provider.version },
          exports,
        };
      }
      layout = prepared;
      showStatus(
        `Draft validated by RDKit ${result.provider.version}.${validatedSnapshot ? "" : " Chemical files are unavailable from this provider."}`,
      );
    } catch (error) {
      if (current())
        showStatus(
          error?.name === "TimeoutError"
            ? refusal("provider-timeout")
            : receivedReply
              ? "The RDKit reply does not match this draft. Check the source and validate again."
              : submitted
                ? "Draft preparation failed. The source and draft are available."
                : "Could not start the draft. The original molecule is still open.",
        );
    } finally {
      if (active === request) {
        active = null;
        delete preview.dataset.pending;
        controls();
        if (!submitted && graph && document.activeElement === launch)
          showTools();
        if (submitted && document.activeElement === status) {
          byId("validate").focus({ preventScroll: true });
          byId("result").scrollIntoView({ block: "nearest" });
        } else if (
          automatic &&
          document.activeElement === initialFocus &&
          (initialFocus === atom || initialFocus === bond)
        ) {
          // Keep the drawing and its status clear of the sticky header.
          byId("validate").scrollIntoView({ block: "nearest" });
        }
      }
    }
  }

  function discard() {
    ++revision;
    cancelPreparation();
    graph = null;
    selection = null;
    layout = null;
    validatedSnapshot = null;
    history.clear();
    saveJob = undefined;
    saveResult = undefined;
    sourceEdited = false;
    nextAtom = 1;
    nextBond = 1;
    resetTargets();
    byId("element").selectedIndex = 0;
    byId("add").open = false;
    onSourceEdited(false);
    clearPreview();
    controls();
    showStatus("");
  }
  function start(focus) {
    if (disposed || active || graph || entry.inert) return;
    if (focus) launch.focus({ preventScroll: true });
    void prepare(null, originalView.state.selection);
  }
  launch.onclick = () => {
    if (graph) showTools();
    else if (active) discard();
    else start(true);
  };
  byId("validate").onclick = () => void prepare(graph);
  byId("export-smiles").onclick = () => {
    if (validatedSnapshot)
      download(
        validatedSnapshot.exports.smiles + "\n",
        "molecular-draft.smi",
        "text/plain;charset=utf-8",
      );
  };
  byId("export-mol").onclick = () => {
    if (validatedSnapshot)
      download(
        validatedSnapshot.exports.mol,
        "molecular-draft.mol",
        "text/plain;charset=utf-8",
      );
  };
  byId("export-owner").onclick = () => {
    if (validatedSnapshot)
      download(
        JSON.stringify(validatedSnapshot, null, 2) + "\n",
        "validated-molecular-draft.json",
        "application/json",
      );
  };
  byId("original").onclick = showOriginal;
  byId("discard").onclick = async () => {
    if (disposed || section.inert || !graph) return;
    if (fileState().dirty && !(await confirmDiscard())) return;
    if (disposed || section.inert) return;
    discard();
    showOriginal();
  };
  byId("undo").onclick = () =>
    void restoreEdit(history.undo(historyEntry()), "Edit undone.");
  byId("redo").onclick = () =>
    void restoreEdit(history.redo(historyEntry()), "Edit redone.");
  byId("tools").onkeydown = (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey === event.metaKey ||
      disposed ||
      !graph ||
      section.inert ||
      event.target.isContentEditable ||
      event.target.closest("input, textarea")
    )
      return;
    const key = event.key.toLowerCase();
    if (key !== "z" && !(key === "y" && event.ctrlKey && !event.shiftKey))
      return;
    const command = byId(key === "y" || event.shiftKey ? "redo" : "undo");
    if (command.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    command.click();
    if (document.activeElement === document.body) showTools();
  };
  byId("save").onclick = () => void saveCurrent();
  if (restored) {
    updateTargets();
    reflectTargetSelection();
    controls();
    onSourceEdited(sourceEdited);
    showStatus("Draft restored. Validate to prepare its drawing.");
  }
  return {
    start,
    snapshot,
    get baseline() {
      return saved;
    },
    fileState,
    save: saveCurrent,
    settlePreparation() {
      // The session reader and the draft share a single Qt worker.
      if (refreshTimer !== undefined) return prepare(graph);
      return preparation;
    },
    setOpening(opening) {
      entry.inert = section.inert = opening;
    },
    dispose() {
      disposed = true;
      discard();
      entry.remove();
      section.remove();
    },
  };
}
