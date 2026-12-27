// Node receivers and the staged workspace use the same public entry point.
const { sameJsonValue, getInteractionRecordConflict } = await import(
  typeof window === "undefined"
    ? "../dist/index.js"
    : "./assets/share/molsyssketcher/dist/index.js"
);

export class RecordConflict extends Error {
  constructor(code, { kind, index }) {
    super(code + "-" + kind);
    this.description =
      kind === "occurrence"
        ? `Occurrence ${index} does not match its original structure, position or relation. Check the original observations.`
        : `Relation ${index} does not match its original interaction type, roles or atoms. Check the original participants.`;
  }
}

export function checkRecords(page, reference, code) {
  const conflict = getInteractionRecordConflict(page, reference);
  if (conflict) throw new RecordConflict(code, conflict);
}

// An optional field can be absent in both records. Explicit null is data.
export function sameField(left, right) {
  return left === undefined || right === undefined
    ? left === right
    : sameJsonValue(left, right);
}

// A source summary covers only the atoms retained for display. Match a
// complete role through the host axes, never through a label or a drawing ID.
const sameReference = (a, b) =>
  a.owner === b.owner && a.id === b.id && a.generation === b.generation;
const axes = [
  "sourceIndices",
  "topologyIndices",
  "chemicalAtomIndices",
  "structureAtomIndices",
];
export function checkAxes(map, size) {
  for (const key of axes) {
    const values = map?.[key];
    if (
      !Array.isArray(values) ||
      values.length !== size ||
      values.some((v) => !Number.isSafeInteger(v) || v < 0) ||
      new Set(values).size !== size
    )
      throw Error("invalid-structure");
  }
}

function aligned(a, b) {
  return axes.every(
    (key) =>
      a[key].length === b[key].length &&
      a[key].every((v, i) => v === b[key][i]),
  );
}

export function linkDrawing(document, current) {
  const { frame, diagram, atoms } = current;
  const info = document.provider.options.h5msm;
  const page = diagram.page;
  if (
    !info ||
    !sameReference(page.analysis, info.analysis) ||
    !sameReference(frame.preparation, info.frame.preparation) ||
    page.native.page.structure_source_indices[info.frame.analysisIndex] !==
      info.frame.sourceIndex ||
    (info.frame.analysisIndex === frame.analysisIndex &&
      info.frame.structureIndex !== frame.structureIndex)
  )
    return null;
  const byIndex = new Map();
  for (const [i, row] of info.atoms.entries()) {
    const j = row.analysisIndex;
    if (
      row.sourceIndex !== atoms.sourceIndices[j] ||
      row.topologyIndex !== atoms.topologyIndices[j] ||
      row.chemicalAtomIndex !== atoms.chemicalAtomIndices[j] ||
      row.structureAtomIndex !== atoms.structureAtomIndices[j]
    )
      return null;
    byIndex.set(j, document.atoms[i]);
  }
  function members(role) {
    const group = role.atoms.map(
      (atom) =>
        atom.sourceIndex === atoms.sourceIndices[atom.index] &&
        byIndex.get(atom.index),
    );
    return group.every(Boolean) ? group : null;
  }
  return {
    frame: frame.analysisIndex,
    members,
    matches(scene, id) {
      const result = [];
      for (const { participants } of scene.topology.observations) {
        for (const member of participants) {
          if (!members(member)?.some((atom) => atom.id === id)) continue;
          const visible = scene.incidences.find(
            ({ member: m }) =>
              m.occurrenceIndex === member.occurrenceIndex &&
              m.participantIndex === member.participantIndex,
          );
          result.push({ member, visualId: visible?.id ?? null });
        }
      }
      return result;
    },
  };
}

function refusal(current) {
  const page = current.diagram.page;
  const native = page.native.page;
  if (!native.evaluated_structure_indices.includes(page.structureIndex))
    return "This structure was not evaluated.";
  if (
    native.offset !== 0 ||
    native.total_count !== native.occurrence_indices.length
  )
    return "This structure has a partial page. Presence requires all observations.";
  if (page.correspondence.atoms.length !== native.n_atoms)
    return "The summary does not map the complete analysis atom axis.";
}

// The same verified analysis has a single native index domain. Both complete
// attachments must independently attest the mapping before the core compares
// criteria, parent identities, ordered roles and native occurrence indices.
export function compareFrames(a, b, compare) {
  const refuse = (reason) => ({ status: "unavailable", reason });
  const reason = refusal(a) || refusal(b);
  if (reason) return refuse(reason);
  const left = a.diagram.page,
    right = b.diagram.page;
  if (
    !sameReference(left.analysis, right.analysis) ||
    !sameReference(a.frame.preparation, b.frame.preparation)
  )
    return refuse("The analysis or chemical preparation differs.");
  if (!aligned(a.atoms, b.atoms)) return refuse("The source atom maps differ.");
  const other = new Map(
    right.correspondence.atoms.map((atom) => [atom.index, atom]),
  );
  const pairs = [];
  for (const atom of left.correspondence.atoms) {
    const peer = other.get(atom.index);
    if (
      !peer ||
      peer.parentIndex !== atom.parentIndex ||
      peer.atomId !== atom.atomId ||
      atom.sourceIndex !== peer.sourceIndex ||
      atom.sourceIndex !== a.atoms.sourceIndices[atom.index]
    )
      return refuse("The native atom bindings differ.");
    pairs.push({ left: atom.index, right: peer.index });
  }
  const context = compare(a.diagram, b.diagram);
  return compare(a.diagram, b.diagram, {
    schemaVersion: 1,
    authority: left.analysis,
    left: context.left.target,
    right: context.right.target,
    atoms: pairs,
  });
}

export function mountComparison(
  field,
  compare,
  typeLabel,
  visit,
  renderMeasurements,
) {
  const panel = field("comparison"),
    pin = field("compare"),
    clear = field("clear-comparison");
  const status = field("comparison-status"),
    list = field("relations");
  const detail = field("observation");
  let reference, other, active;

  function button(target, text, occurrence) {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = text;
    if (occurrence !== undefined) {
      item.dataset.occurrence = String(occurrence);
      item.dataset.structure = String(target.index);
    }
    item.onclick = () => {
      if (item.isConnected) visit(target, occurrence);
    };
    return item;
  }

  function show(current) {
    active = current;
    list.replaceChildren();
    detail.textContent = "";
    status.textContent = "";
    panel.hidden =
      !current || current.diagram.page.native.page.n_structures < 2;
    if (panel.hidden) {
      reference = other = undefined;
      return;
    }
    const why = refusal(current);
    pin.hidden = !!reference;
    pin.disabled = !!why;
    clear.hidden = !reference;
    if (!reference) {
      pin.textContent = "Compare from structure " + current.index;
      status.textContent =
        why ?? "Choose a reference, then open another structure.";
      return;
    }
    if (current.index === reference.index) reference = current;
    else other = current;
    if (!other) {
      status.textContent =
        "Reference · structure " +
        reference.index +
        ". Open a second structure.";
      return;
    }
    const pair = [reference, other];
    const summary = pair
      .map(
        (v) => "Structure " + v.index + " (source " + v.frame.sourceIndex + ")",
      )
      .join(" vs ");
    const result = compareFrames(reference, other, compare);
    const alternate = current === reference ? other : reference;
    status.textContent = summary + " · ";
    status.append(button(alternate, "View structure " + alternate.index));
    if (result.status !== "mapped") {
      status.append(" · Comparison unavailable. " + result.reason);
      return;
    }
    const n = result.rows.length;
    status.append(
      " · " + (n === 1 ? "1 interaction group" : n + " interaction groups"),
    );
    for (const row of result.rows) {
      const li = document.createElement("li");
      const roles = row.roles.map(
        ({ role, atomIndices }) =>
          role.replaceAll("_", " ") +
          " [" +
          atomIndices.map((i) => reference.atoms.sourceIndices[i]).join(", ") +
          "]",
      );
      const presence =
        row.presence === "both"
          ? "Present in both"
          : "Present only in structure " +
            (row.presence === "left-only" ? reference.index : other.index);
      const caption = document.createElement("strong");
      caption.textContent = typeLabel(row.type) + " · " + presence;
      li.append(caption, " · Source atoms · " + roles.join(" · "));
      for (const [i, occurrences] of [
        row.leftOccurrences,
        row.rightOccurrences,
      ].entries()) {
        const side = document.createElement("div");
        const label = "Structure " + pair[i].index;
        side.textContent =
          label + " · " + (occurrences.length === 0 ? "Absent" : "");
        for (const id of occurrences) {
          const entry = document.createElement("div");
          entry.className = "comparison-reading";
          entry.append(button(pair[i], "Occurrence " + id, id));
          const measurements = renderMeasurements(pair[i].diagram.page, id, {
            compact: true,
            verified: true,
          });
          if (measurements) entry.append(measurements);
          side.append(entry);
        }
        li.append(side);
      }
      list.append(li);
    }
  }
  pin.onclick = () => {
    if (!active || pin.disabled || pin.hidden) return;
    reference = active;
    show(active);
  };
  clear.onclick = () => {
    reference = other = undefined;
    show(active);
  };
  function selection(accepted, pick, describe) {
    if (!list.childElementCount) return;
    const scene = accepted?.scene;
    const observation =
      accepted?.document === active.diagram && pick?.kind === "observation"
        ? scene.observations.find((row) => row.id === pick.visualId)
        : null;
    for (const item of list.querySelectorAll("button[data-occurrence]")) {
      const chosen =
        !!observation &&
        Number(item.dataset.structure) === active.index &&
        Number(item.dataset.occurrence) === observation.occurrenceIndex;
      item.toggleAttribute("data-current", chosen);
    }
    detail.textContent = observation
      ? "Structure " + active.index + " · " + describe(scene, pick)
      : "";
  }
  return {
    show,
    selection,
    // Keep the other side in scope even when the active page is empty.
    get alternate() {
      return active === reference ? other : reference;
    },
  };
}
