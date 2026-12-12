import {
  applyMolecularDraftEdit,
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
  supportsMolecularDraftSource,
  SketcherError,
} from "./assets/share/molsyssketcher/dist/index.js";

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
      return "This molecule is outside the neutral C/N/O profile with implicit hydrogens.";
    case "MSS-RDKIT-DRAFT-STEREO":
      return "Stereo-sensitive editing is unavailable for this graph.";
    case "MSS-RDKIT-MISSING":
      return "The RDKit provider is unavailable in the current Python environment.";
    case "provider-busy":
      return "RDKit is still finishing a request. Try again.";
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
  return new Promise((resolve, reject) => {
    let bridge;
    function release() {
      deadline.removeEventListener("abort", abort);
      bridge?.prepared.disconnect(receive);
    }
    function abort() {
      release();
      bridge?.cancel(key);
      reject(deadline.reason);
    }
    function receive(revision, reply) {
      if (revision !== key) return;
      release();
      try {
        resolve(JSON.parse(reply));
      } catch (error) {
        reject(error);
      }
    }
    deadline.throwIfAborted();
    deadline.addEventListener("abort", abort, { once: true });
    window.molsyssketcherDraftChannel
      .then((provider) => {
        if (deadline.aborted) return;
        bridge = provider;
        bridge.prepared.connect(receive);
        if (importing) bridge.importSource(key, body);
        else bridge.submit(key, body);
      })
      .catch((error) => {
        release();
        reject(error);
      });
  });
}

function mountStereoNotice(panel, source, download) {
  const stereo = hasDeclaredMolecularStereo(source);
  if (!stereo && source.context.molecule.owner !== "molsyssketcher-workspace")
    return null;
  const notice = document.createElement("section");
  notice.dataset.molecularDraft = "";
  const status = document.createElement("p");
  status.dataset.draftStereoScope = "";
  status.textContent = stereo
    ? "Stereo-sensitive editing is unavailable for this source."
    : "Read only. Editing requires a supported neutral C/N/O molecule with implicit hydrogens.";
  notice.append(status);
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
  panel.querySelector(":scope > svg").after(notice);
  return { snapshot: () => null, dispose: () => notice.remove() };
}

export function mountMolecularDraftEditor(
  panel,
  originalView,
  { restored, baseline, save, download, onSourceEdited, onDraftState },
) {
  const source = originalView.state.accepted.document;
  if (!supportsMolecularDraftSource(source))
    return mountStereoNotice(panel, source, download);

  const section = document.createElement("section");
  section.dataset.molecularDraft = "";
  section.innerHTML = `
    <button type="button" id="draft-start">Edit molecule</button>
    <button type="button" id="draft-discard" hidden>Discard draft</button>
    <p role="status" id="draft-save-state" hidden></p>
    <p role="status" id="draft-status" hidden></p>
    <fieldset id="draft-tools" hidden>
      <legend>Molecular draft</legend>
      <label>Atom <select id="draft-atom"></select></label>
      <button type="button" id="draft-remove-atom">Remove atom</button>
      <label>New atom <select id="draft-element">
        <option>C</option><option>N</option><option>O</option>
      </select></label>
      <button type="button" id="draft-add-atom">Add atom</button>
      <br>
      <label>Bond <select id="draft-bond"></select></label>
      <label>Bond order <select id="draft-order">
        <option value="1">Single</option><option value="2">Double</option><option value="3">Triple</option>
      </select></label>
      <button type="button" id="draft-change-bond">Change bond order</button>
      <button type="button" id="draft-remove-bond">Remove bond</button>
      <br>
      <label>Bond partner <select id="draft-partner"></select></label>
      <button type="button" id="draft-add-bond">Add bond</button>
      <button type="button" id="draft-validate">Validate with RDKit</button>
      <button type="button" id="draft-export-smiles">Export draft SMILES</button>
      <button type="button" id="draft-export-mol">Export draft MOL</button>
      <button type="button" id="draft-export-owner">Export for MolSysMT</button>
      <button type="button" id="draft-save">Save draft</button>
      <button type="button" id="draft-undo">Undo edit</button>
      <button type="button" id="draft-redo">Redo edit</button>
    </fieldset>
    <div data-draft-preview aria-label="Validated draft drawing" hidden></div>`;
  panel.querySelector(":scope > svg").after(section);

  const byId = (id) => section.querySelector(`#draft-${id}`);
  const atom = byId("atom");
  const bond = byId("bond");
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
          failed: "The draft could not be saved. Your changes are still here.",
        }[result] ??
        (dirty ? "Unsaved draft changes." : "No unsaved changes."));
    return { dirty, saving, result, message };
  }

  function updateSaveState() {
    const state = fileState();
    byId("save").disabled = !graph || state.saving;
    byId("save-state").hidden = !graph;
    byId("save-state").textContent =
      state.message +
      " Save draft includes your edits and the original workspace.";
    onDraftState(!!graph, state);
  }

  async function saveCurrent() {
    if (disposed || !graph || saveJob) return;
    const draft = snapshot();
    const content = JSON.stringify(draft);
    saveJob = draft;
    updateSaveState();
    let outcome;
    try {
      outcome = await save(draft);
    } catch {
      outcome = "failed";
    }
    if (saveJob !== draft) return;
    saveJob = undefined;
    if (outcome === "saved") saved = content;
    saveResult = { content, outcome };
    updateSaveState();
    return content === JSON.stringify(snapshot()) ? outcome : undefined;
  }

  const showStatus = (message) => {
    status.textContent = message;
    status.hidden = !message;
  };

  function controls() {
    byId("tools").hidden = !graph;
    byId("remove-atom").disabled = !atom.value;
    byId("change-bond").disabled = !bond.value;
    byId("remove-bond").disabled = !bond.value;
    byId("add-atom").disabled =
      (graph?.atoms.length ?? 0) >= MOLECULAR_DRAFT_PROFILE.maxAtoms ||
      nextAtom === Number.MAX_SAFE_INTEGER;
    byId("add-bond").disabled =
      !atom.value ||
      !partner.value ||
      atom.value === partner.value ||
      graph?.bonds.length >= MOLECULAR_DRAFT_PROFILE.maxBonds ||
      nextBond === Number.MAX_SAFE_INTEGER ||
      graph?.bonds.some(
        ({ atoms }) =>
          atoms.includes(atom.value) && atoms.includes(partner.value),
      );
    byId("validate").disabled = !graph || !!active;
    byId("export-smiles").disabled = !validatedSnapshot;
    byId("export-mol").disabled = !validatedSnapshot;
    byId("export-owner").disabled = !validatedSnapshot;
    updateSaveState();
    byId("undo").disabled = !history.undoCount;
    byId("redo").disabled = !history.redoCount;
  }

  function updateTargets() {
    const atoms = graph.atoms.map(({ id, element }) => [
      id,
      `${element} · ${id}`,
    ]);
    options(atom, atoms, "Choose atom");
    options(partner, atoms, "Choose partner");
    const labels = new Map(atoms);
    options(
      bond,
      graph.bonds.map(({ id, atoms: endpoints, order }) => [
        id,
        `${id} · ${endpoints.map((id) => labels.get(id)).join(" — ")} · ${bondStyle[order]}`,
      ]),
      "Choose bond",
    );
    controls();
  }

  function reflectPreviewSelection() {
    if (preview.hidden) return;
    view.setSelection(selection, view.state.accepted.scene.generation);
  }

  function reflectTargetSelection() {
    if (selection?.kind === "atom") atom.value = selection.semanticId;
    if (selection?.kind === "bond") {
      bond.value = selection.semanticId;
      order.value = String(
        graph.bonds.find(({ id }) => id === bond.value).order,
      );
    }
  }

  atom.onchange = () => {
    selection = atom.value ? { kind: "atom", semanticId: atom.value } : null;
    reflectPreviewSelection();
    controls();
  };
  bond.onchange = () => {
    const selected = graph?.bonds.find(({ id }) => id === bond.value);
    if (selected) order.value = String(selected.order);
    selection = bond.value ? { kind: "bond", semanticId: bond.value } : null;
    reflectPreviewSelection();
    controls();
  };
  partner.onchange = controls;

  function clearPreview() {
    preview.hidden = true;
    view?.dispose();
    view = null;
  }

  const historyEntry = () => Object.freeze({ graph, selection, layout });

  async function drawDraft(prepared, current) {
    clearPreview();
    const candidate = createMolecularSvgView(preview, {
      instanceId: "workspace-draft",
      labelLayout: "fit",
    });
    view = candidate;
    const drawnRevision = revision;
    const replacement = await candidate.replace(prepared);
    if (!current()) return false;
    if (replacement.status !== "accepted") {
      clearPreview();
      throw Error("Prepared draft refused");
    }
    preview.hidden = false;
    candidate.setPointerNavigation("disabled");
    candidate.fit();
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
    });
    reflectPreviewSelection();
    return true;
  }

  function edit(operation, selectedAtom) {
    let next;
    try {
      next = applyMolecularDraftEdit(graph, operation);
    } catch {
      showStatus("The edit was refused. The draft is unchanged.");
      return;
    }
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
    controls();
    showStatus("Draft changed. Validate to update its drawing.");
  }

  async function restoreEdit(entry, message) {
    if (!entry) return;
    const generation = ++revision;
    const current = () => revision === generation;
    ({ graph, selection, layout } = entry);
    validatedSnapshot = null;
    clearPreview();
    atom.value = "";
    bond.value = "";
    partner.value = "";
    order.value = "1";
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

  byId("add-atom").onclick = () => {
    const id = `draft-atom:${nextAtom++}`;
    edit(
      {
        kind: "add-atom",
        atom: {
          id,
          element: byId("element").value,
          isotope: null,
          formalCharge: 0,
        },
      },
      id,
    );
  };
  byId("remove-atom").onclick = () =>
    edit({ kind: "remove-atom", atomId: atom.value });
  byId("add-bond").onclick = () =>
    edit({
      kind: "add-bond",
      bond: {
        id: `draft-bond:${nextBond++}`,
        atoms: [atom.value, partner.value],
        order: Number(order.value),
      },
    });
  byId("remove-bond").onclick = () =>
    edit({ kind: "remove-bond", bondId: bond.value });
  byId("change-bond").onclick = () => {
    const selected = graph.bonds.find(({ id }) => id === bond.value);
    const value = Number(order.value);
    if (selected?.order !== value)
      edit({ kind: "set-bond-order", bondId: bond.value, order: value });
  };

  async function prepare(submitted) {
    if (active) return;
    const generation = revision;
    const token = crypto.randomUUID();
    const request = new AbortController();
    active = request;
    validatedSnapshot = null;
    const current = () => active === request && revision === generation;
    controls();
    showStatus(
      submitted ? "Validating draft…" : "Reading the original source…",
    );
    try {
      const result = await requestDraft(
        {
          schemaVersion: 1,
          kind: "molecular-draft-request",
          revision: token,
          source: draftSource,
          graph: submitted,
        },
        request.signal,
      );
      if (!current()) return;
      if (result.status === "failed") {
        showStatus(refusal(result.code));
        return;
      }
      if (
        result.kind !== "molecular-draft-result" ||
        result.schemaVersion !== 1 ||
        result.revision !== token ||
        result.provider?.name !== "RDKit" ||
        typeof result.provider.version !== "string" ||
        !result.provider.version
      )
        throw Error("Unbound draft receipt");
      const received = prepareMolecularDraftGraph(result.graph);
      if (!submitted) {
        if (
          result.document !== null ||
          !molecularDraftMatchesPreparation(received, source)
        )
          throw Error("Source graph mismatch");
        graph = received;
        saved = JSON.stringify(snapshot());
        updateTargets();
        showStatus("Draft opened from the original source.");
        return;
      }
      const prepared = prepareSuppliedMolecule(result.document);
      if (
        !sameMolecularDraftGraph(received, submitted) ||
        prepared.context.preparation.generation !== token ||
        prepared.context.molecule.generation !== token ||
        prepared.provider.route !== "python-rdkit-draft" ||
        prepared.provider.version !== result.provider.version ||
        !molecularDraftMatchesPreparation(received, prepared)
      )
        throw Error("Prepared draft mismatch");
      const exports =
        result.exports == null
          ? null
          : prepareMolecularOwnerExports(result.exports, prepared);
      if (!(await drawDraft(prepared, current)) || !current()) return;
      if (exports?.smiles && exports.mol) {
        validatedSnapshot = {
          schemaVersion: 1,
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
    } catch {
      if (current())
        showStatus(
          "Draft preparation failed. The source and draft are available.",
        );
    } finally {
      if (active === request) {
        active = null;
        byId("start").hidden = !!graph;
        byId("start").disabled = false;
        byId("discard").hidden = !graph;
        controls();
      }
    }
  }

  function discard() {
    ++revision;
    active?.abort();
    active = null;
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
    onSourceEdited(false);
    clearPreview();
    controls();
    byId("start").hidden = false;
    byId("start").disabled = false;
    byId("discard").hidden = true;
    showStatus("");
  }
  byId("start").onclick = () => {
    byId("start").disabled = true;
    byId("discard").hidden = false;
    void prepare(null);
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
  byId("discard").onclick = discard;
  byId("undo").onclick = () =>
    void restoreEdit(history.undo(historyEntry()), "Edit undone.");
  byId("redo").onclick = () =>
    void restoreEdit(history.redo(historyEntry()), "Edit redone.");
  byId("save").onclick = saveCurrent;
  if (restored) {
    byId("start").hidden = true;
    byId("discard").hidden = false;
    updateTargets();
    reflectTargetSelection();
    controls();
    onSourceEdited(sourceEdited);
    showStatus("Draft restored. Validate to prepare its drawing.");
  }
  return {
    snapshot,
    get baseline() {
      return saved;
    },
    fileState,
    save: saveCurrent,
    setOpening(opening) {
      section.inert = opening;
    },
    dispose() {
      disposed = true;
      discard();
      section.remove();
    },
  };
}
