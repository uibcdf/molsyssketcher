// Optional workspace integration. The owner supplies the molecular model.
// Only selections with complete current correspondence cross between views.
import { checkAxes, sameField as same } from "./system-links.mjs";

// The host checks the full topology. Independently compare the atoms visible
// on this page with the model that will actually reach the embedded viewer.
function checkViewerAtoms(diagram, columns, indices) {
  // The compact page trims labels, while the Python host checks the exact
  // original text, including blanks, before allowing a model through.
  const matches = (declared, value) =>
    value === null
      ? declared === null
      : typeof value === "string" && (value.trim() || null) === declared;
  for (const parent of diagram.parents) {
    for (const row of parent.summary.provenance.h5msmAtoms) {
      const index = indices[row.index];
      if (
        index !== row.topologyIndex ||
        !matches(row.name, columns.atom_name[index]) ||
        !matches(row.element, columns.element_symbol[index])
      )
        throw Error("MSS-MSM-CORRESPONDENCE");
    }
  }
}

export function viewerBinding(current, reply, runtime, generation) {
  const { model, frame, analysis, atoms } = reply;
  const page = current.diagram.page;
  const native = page.native.page;
  const n = model?.atomCount,
    count = model?.structureCount;
  checkAxes(atoms, native.n_atoms);
  if (
    !same(analysis, page.analysis) ||
    !same(frame, current.frame) ||
    !same(atoms, current.atoms) ||
    !same(atoms.sourceIndices, native.atom_source_indices) ||
    frame.analysisIndex !== page.structureIndex ||
    frame.sourceIndex !==
      native.structure_source_indices[page.structureIndex] ||
    frame.chemicalStateIndex !== 0 ||
    !Number.isSafeInteger(frame.structureIndex) ||
    frame.structureIndex < 0 ||
    model?.runtimeSha256 !== runtime ||
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    !Number.isSafeInteger(count) ||
    count <= frame.structureIndex ||
    n * count > 8192 ||
    !["atom_id", "atom_name", "element_symbol"].every((key) => {
      const values = model.payload?.atoms?.[key];
      return Array.isArray(values) && values.length === n;
    }) ||
    model.payload.structures?.length !== count ||
    !model.payload.structures.every(
      (s) =>
        s.coordinates?.length === n &&
        s.coordinates.every(
          (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
        ),
    ) ||
    atoms.topologyIndices.some(
      (j, i) =>
        j >= n ||
        j !== atoms.structureAtomIndices[i] ||
        j !== atoms.chemicalAtomIndices[i],
    )
  )
    throw Error(
      "The 3D model, runtime or atom map differs from the accepted structure.",
    );
  checkViewerAtoms(current.diagram, model.payload.atoms, atoms.topologyIndices);
  return {
    analysis,
    sourceStructureIndex: frame.sourceIndex,
    target: {
      model: { owner: "MolSysViewer", id: analysis.generation, generation },
      structureIndex: frame.structureIndex,
      atomCount: n,
    },
    atoms: atoms.sourceIndices.map((sourceIndex, i) => ({
      sourceIndex,
      viewerIndex: atoms.topologyIndices[i],
    })),
  };
}

const messages = {
  empty: "3D selection cleared.",
  partial: "Only part of a role matches. Select the whole group.",
  unmapped: "Some selected atoms have no analysis mapping.",
  hidden: "Matching roles are hidden in the diagram.",
  outside: "No complete role on this page matches the selection.",
  unsupported: "This role requires an explicit periodic image map.",
  stale: "The model or structure changed. Reopen 3D for this diagram.",
  unavailable: "The 3D link is unavailable.",
};

export function mountSystemViewer({ runtime, interaction, forward, reverse }) {
  const button = document.querySelector("#system-viewer");
  const panel = document.querySelector("#system-model");
  const status = document.querySelector("#model-status");
  const identity = document.querySelector("#model-identity");
  const choices = document.querySelector("#model-choices");
  const focus = document.querySelector("#model-focus");
  let current, read, pending, live;
  function show(text) {
    status.textContent = text;
  }
  function buttons() {
    button.disabled = !!pending;
    button.textContent = live ? "Reload 3D" : "Open in 3D";
    button.setAttribute("aria-expanded", String(!panel.hidden));
    focus.disabled = live?.selection()?.status !== "mapped";
    identity.hidden = !live?.missingLabels;
  }
  function retire(link) {
    if (!link) return;
    link.stop?.();
    link.host?.dispose();
    link.frame.remove();
  }
  function cancelPending() {
    if (!pending) return;
    const candidate = pending;
    pending = null;
    candidate.job.abort();
    retire(candidate);
    show("3D opening canceled.");
    buttons();
  }
  function close() {
    cancelPending();
    const old = live;
    live = null;
    retire(old);
    choices.replaceChildren();
    panel.hidden = true;
    show("");
    buttons();
  }

  function connect(link, host, viewer, binding, diagram) {
    const model = viewer.getStructureData();
    const { target } = binding;
    let mirrored = false,
      owned = false,
      revision = 0;
    const active = () =>
      live === link &&
      interaction() === diagram &&
      diagram.state.accepted?.pageVerifiedByHost &&
      diagram.state.accepted?.document === current.diagram;
    const valid = () =>
      active() &&
      !!host.ready &&
      viewer.getStructureData() === model &&
      viewer.trajectory.getTrajectoryState().currentFrame ===
        target.structureIndex;
    function invalidate() {
      if (live !== link) return;
      close();
      panel.hidden = false;
      show(messages.stale);
      buttons();
    }
    function selection() {
      const { accepted, selection: pick } = diagram.state;
      return valid() && pick?.kind === "participant"
        ? forward(accepted.scene, pick.visualId, binding, target)
        : null;
    }
    link.selection = selection;
    // Serialize outgoing operations. Recheck the live model and the latest
    // pick after every await so old actions cannot run on a replacement.
    let writes = Promise.resolve();
    function dispatch(zoom = false) {
      if (mirrored || live !== link) return;
      if (!valid()) return invalidate();
      const token = ++revision;
      choices.replaceChildren();
      const result = selection();
      buttons();
      writes = writes
        .then(async () => {
          if (token !== revision || !active()) return;
          if (!valid()) return invalidate();
          if (result?.status !== "mapped") {
            if (owned)
              await viewer.handleMessage(
                { op: "clear_active_selection" },
                { throwOnError: true },
              );
            owned = false;
            if (token === revision && valid())
              show(
                result
                  ? messages[result.status]
                  : "Select a participant in the diagram or a group in 3D.",
              );
            return;
          }
          const ids = result.atomIndices;
          if (!zoom) owned = true;
          await viewer.handleMessage(
            zoom
              ? { op: "zoom", atom_indices: ids, options: { duration_ms: 0 } }
              : { op: "set_active_selection", atom_indices: ids },
            { throwOnError: true },
          );
          if (token === revision && valid())
            show(
              `${zoom ? "Focused" : "Selected"} ${ids.length} atom(s) in 3D.`,
            );
        })
        .catch(() => {
          if (active() && token === revision)
            show("The 3D action failed. Reload the model to retry.");
        });
    }
    function receive(event) {
      if (
        event?.event !== "interaction_active_selection_changed" ||
        live !== link
      )
        return;
      if (!valid()) return invalidate();
      const token = ++revision;
      owned = false;
      choices.replaceChildren();
      if (!["element", "empty"].includes(event.source_kind))
        return show("Choose atoms or a group in 3D.");
      const scene = diagram.state.accepted.scene;
      const pick = {
        target,
        instanceId: scene.instanceId,
        sceneGeneration: scene.generation,
        atomIndices: Array.isArray(event.atom_indices)
          ? [...event.atom_indices]
          : null,
      };
      const choose = (role) => {
        if (
          !active() ||
          revision !== token ||
          !valid() ||
          diagram.state.accepted.scene !== scene
        )
          return;
        mirrored = true;
        try {
          diagram.setSelection(role?.visualId ?? null, scene.generation);
        } finally {
          mirrored = false;
        }
        buttons();
      };
      try {
        const match = reverse(scene, pick, binding, target);
        const hidden = match.hiddenCount
          ? ` ${match.hiddenCount} other matching role(s) are hidden.`
          : "";
        if (match.status === "mapped") {
          choose(match.roles[0]);
          show("Selected the complete role in the diagram." + hidden);
        } else {
          choose(null);
          if (match.status !== "ambiguous") return show(messages[match.status]);
          show("Several roles match this 3D selection. Choose one." + hidden);
          for (const role of match.roles) {
            const item = document.createElement("button");
            item.type = "button";
            item.textContent = `${role.role.replaceAll("_", " ")} · occurrence ${role.occurrenceIndex} · participant ${role.participantIndex}`;
            item.onclick = () => {
              if (live !== link || revision !== token) return;
              if (!valid()) return invalidate();
              if (diagram.state.accepted.scene !== scene) {
                choices.replaceChildren();
                show("The diagram changed. Choose a group in 3D again.");
                return;
              }
              choose(role);
              show("Role selected. The original 3D group is still selected.");
            };
            choices.append(item);
          }
        }
      } catch {
        show("The 3D selection has no usable correspondence.");
      }
    }
    host.receive = receive;
    link.frame.addEventListener("load", invalidate, { once: true });
    const unsubscribe = diagram.subscribeSelection(() => dispatch());
    const stopFrame = viewer.onTrajectoryState(
      ({ currentFrame }) => {
        // The owner finishes its frame operation after notifying listeners.
        // Refuse actions now, then dispose outside the owner's call stack.
        if (currentFrame !== target.structureIndex) setTimeout(invalidate, 0);
      },
      { immediate: false },
    );
    link.stop = () => {
      ++revision;
      link.frame.removeEventListener("load", invalidate);
      host.receive = null;
      unsubscribe();
      stopFrame();
    };
    link.dispatch = dispatch;
  }

  async function open() {
    if (!current || pending) return;
    const diagram = interaction();
    const accepted = diagram.state.accepted;
    if (!accepted?.pageVerifiedByHost || accepted.document !== current.diagram)
      return;
    panel.hidden = false;
    const frame = document.createElement("iframe");
    frame.dataset.pending = "";
    frame.title = "MolSysViewer · current prepared structure";
    const job = new AbortController();
    const { signal } = job;
    const link = { frame, job };
    pending = link;
    buttons();
    show("Preparing this structure in MolSysViewer…");
    const timer = setTimeout(() => {
      if (pending === link) {
        cancelPending();
        show("3D opening timed out. The 2D views are still available.");
      }
    }, 25000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      const reply = await read(signal);
      signal.throwIfAborted();
      const binding = viewerBinding(
        current,
        reply,
        runtime,
        crypto.randomUUID(),
      );
      await new Promise((resolve) => {
        frame.addEventListener("load", resolve, { once: true, signal });
        signal.addEventListener("abort", resolve, { once: true });
        frame.src = "./structure.html";
        panel.append(frame);
      });
      signal.throwIfAborted();
      const host = frame.contentDocument?.defaultView.structureHost;
      if (!host) throw Error("missing-viewer");
      link.host = host;
      const viewer = await host.ready;
      signal.throwIfAborted();
      const send = async (message) => {
        await viewer.handleMessage(message, { throwOnError: true });
        signal.throwIfAborted();
      };
      await send({
        op: "load_molsys_payload",
        payload: reply.model.payload,
        label: binding.analysis.id,
        multiple_structures: reply.model.structureCount > 1,
      });
      await send({
        op: "set_whole_representation",
        representation: "ball-and-stick",
        preset: null,
        params: {},
      });
      await send({ op: "show_whole", target: "whole" });
      if (
        binding.target.structureIndex !== 0 &&
        !(await viewer.setTrajectoryFrame(binding.target.structureIndex))
      )
        throw Error("invalid-structure");
      signal.throwIfAborted();
      if (
        diagram !== interaction() ||
        diagram.state.accepted?.document !== current.diagram ||
        viewer.getStructureData()?.elementCount !== binding.target.atomCount ||
        viewer.trajectory.getTrajectoryState().frameCount !==
          reply.model.structureCount ||
        viewer.trajectory.getTrajectoryState().currentFrame !==
          binding.target.structureIndex
      )
        throw Error("invalid-structure");
      connect(link, host, viewer, binding, diagram);
      link.missingLabels = current.diagram.parents.some((parent) =>
        parent.summary.provenance.h5msmAtoms.some(
          (atom) => atom.name === null || atom.element === null,
        ),
      );
      const old = live;
      live = link;
      retire(old);
      delete frame.dataset.pending;
      choices.replaceChildren();
      link.dispatch();
    } catch (error) {
      if (pending !== link) return;
      retire(link);
      show(
        {
          "MSS-MSM-UNSUPPORTED":
            "This 3D profile needs a bounded model with shared axes and one chemical state.",
          "MSS-MSM-MISSING":
            "MolSysViewer or MolSysMT is missing from the Python host.",
          "MSS-MSM-CORRESPONDENCE":
            "Could not verify the 3D atoms against the prepared structure." +
            (live
              ? " The previous model is still available."
              : " Both 2D views remain available."),
          "provider-busy":
            "Finish the current file operation before opening 3D.",
          "provider-timeout":
            "The Python host timed out preparing the 3D model. " +
            (live
              ? "The previous model is still available. Choose Reload 3D to retry."
              : "The diagram is still available. Choose Open in 3D to retry."),
          "invalid-structure":
            "Could not verify the new 3D model against this structure." +
            (live ? " The previous model is still available." : ""),
        }[error.message] ??
          "Could not verify or load this model. Check the local MolSysViewer runtime and WebGL.",
      );
    } finally {
      clearTimeout(timer);
      if (pending === link) {
        pending = null;
        buttons();
      }
    }
  }
  button.onclick = open;
  document.querySelector("#model-close").onclick = close;
  focus.onclick = () => live?.dispatch(true);
  return {
    close,
    cancelPending,
    bind(next, loader) {
      close();
      current = next;
      read = loader;
      button.hidden = !next;
    },
  };
}
