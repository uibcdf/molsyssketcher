import {
  applyMolecularDraftEdit,
  createMolecularSvgView,
  prepareMolecularDraftGraph,
  prepareSuppliedMolecule,
} from "./assets/share/molsyssketcher/dist/index.js";

const bondStyle = ["", "single", "double", "triple"];

function matchesMolecule(graph, molecule) {
  const atoms = new Map(molecule.atoms.map((atom) => [atom.id, atom]));
  const bonds = new Map(molecule.bonds.map((bond) => [bond.id, bond]));
  const styles = new Map(
    molecule.depiction.bonds.map(({ bondId, style }) => [bondId, style]),
  );
  return (
    atoms.size === graph.atoms.length &&
    bonds.size === graph.bonds.length &&
    graph.atoms.every(({ id, element, isotope, formalCharge }) => {
      const atom = atoms.get(id);
      return (
        atom?.element === element &&
        atom.isotope === isotope &&
        atom.formalCharge === formalCharge
      );
    }) &&
    graph.bonds.every(
      ({ id, atoms, order }) =>
        bonds.get(id)?.atoms.every((atom) => atoms.includes(atom)) &&
        styles.get(id) === bondStyle[order],
    )
  );
}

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
    case "MSS-RDKIT-MISSING":
      return "The RDKit provider is unavailable in the current Python environment.";
    case "provider-busy":
      return "RDKit is still finishing a request. Try again.";
    default:
      return "Draft preparation failed.";
  }
}

async function requestDraft(payload, signal) {
  const body = JSON.stringify(payload);
  if (!window.molsyssketcherDraftChannel) {
    const response = await fetch("./prepare-draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body,
    });
    const result = await response.json();
    return response.ok ? result : { status: "failed", code: result.code };
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  return new Promise((resolve, reject) => {
    let bridge;
    function release() {
      deadline.removeEventListener("abort", abort);
      bridge?.prepared.disconnect(receive);
    }
    function abort() {
      release();
      bridge?.cancel(payload.revision);
      reject(deadline.reason);
    }
    function receive(revision, reply) {
      if (revision !== payload.revision) return;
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
        bridge.submit(payload.revision, body);
      })
      .catch((error) => {
        release();
        reject(error);
      });
  });
}

export function mountMolecularDraftEditor(panel, originalView) {
  const source = originalView.state.accepted.document;
  if (
    source.original.format !== "smiles" ||
    source.provider.route !== "python-rdkit-source" ||
    source.depiction.covalentContinuations
  )
    return null;

  const section = document.createElement("section");
  section.dataset.molecularDraft = "";
  section.innerHTML = `
    <button type="button" id="draft-start">Edit molecule</button>
    <button type="button" id="draft-discard" hidden>Discard draft</button>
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
  let graph = null;
  let view = null;
  let active = null;
  let revision = 0;
  let nextAtom = 1;
  let nextBond = 1;

  const showStatus = (message) => {
    status.textContent = message;
    status.hidden = !message;
  };

  function controls() {
    byId("tools").hidden = !graph;
    byId("remove-atom").disabled = !atom.value;
    byId("change-bond").disabled = !bond.value;
    byId("remove-bond").disabled = !bond.value;
    byId("add-atom").disabled = (graph?.atoms.length ?? 0) >= 32;
    byId("add-bond").disabled =
      !atom.value ||
      !partner.value ||
      atom.value === partner.value ||
      graph?.bonds.length >= 64 ||
      graph?.bonds.some(
        ({ atoms }) =>
          atoms.includes(atom.value) && atoms.includes(partner.value),
      );
    byId("validate").disabled = !graph || !!active;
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

  function selectPreview(kind, semanticId) {
    if (preview.hidden) return;
    view.setSelection(
      semanticId ? { kind, semanticId } : null,
      view.state.accepted.scene.generation,
    );
  }

  atom.onchange = () => {
    selectPreview("atom", atom.value);
    controls();
  };
  bond.onchange = () => {
    const selected = graph?.bonds.find(({ id }) => id === bond.value);
    if (selected) order.value = String(selected.order);
    selectPreview("bond", bond.value);
    controls();
  };
  partner.onchange = controls;

  function clearPreview() {
    preview.hidden = true;
    view?.dispose();
    view = null;
  }

  function edit(operation, selectedAtom) {
    try {
      graph = applyMolecularDraftEdit(graph, operation);
    } catch {
      showStatus("The edit was refused. The draft is unchanged.");
      return;
    }
    ++revision;
    clearPreview();
    updateTargets();
    if (selectedAtom) atom.value = selectedAtom;
    controls();
    showStatus("Draft changed. Validate to update its drawing.");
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
        if (result.document !== null || !matchesMolecule(received, source))
          throw Error("Source graph mismatch");
        graph = received;
        updateTargets();
        showStatus("Draft opened from the original source.");
        return;
      }
      const prepared = prepareSuppliedMolecule(result.document);
      if (
        JSON.stringify(received) !== JSON.stringify(submitted) ||
        prepared.context.preparation.generation !== token ||
        prepared.context.molecule.generation !== token ||
        prepared.provider.route !== "python-rdkit-draft" ||
        prepared.provider.version !== result.provider.version ||
        !matchesMolecule(received, prepared)
      )
        throw Error("Prepared draft mismatch");
      clearPreview();
      const candidate = createMolecularSvgView(preview, {
        instanceId: "workspace-draft",
        labelLayout: "fit",
      });
      view = candidate;
      const replacement = await candidate.replace(prepared);
      if (!current()) return;
      if (replacement.status !== "accepted") {
        clearPreview();
        throw Error("Prepared draft refused");
      }
      preview.hidden = false;
      candidate.setPointerNavigation("disabled");
      candidate.fit();
      candidate.subscribeInteraction((event) => {
        if (event.kind !== "selection" || !event.pick) return;
        const target = event.pick.kind === "atom" ? atom : bond;
        target.value = event.pick.semanticId;
        if (target === bond)
          order.value = String(
            graph.bonds.find(({ id }) => id === bond.value).order,
          );
        controls();
      });
      if (atom.value) selectPreview("atom", atom.value);
      showStatus(`Draft validated by RDKit ${result.provider.version}.`);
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
  byId("discard").onclick = discard;
  return {
    dispose() {
      discard();
      section.remove();
    },
  };
}
