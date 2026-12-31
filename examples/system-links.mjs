// Node receivers and the staged workspace use the same public entry point.
const {
  buildInteractionTopology,
  getInteractionObservationMeasurements,
  sameJsonValue,
  getInteractionRecordConflict,
} = await import(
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

// Build the list once from both complete pages. Drawing filters and visual
// identifiers have no authority over this comparison or its exports.
export function describePair(pair, result) {
  if (result.status !== "mapped") throw Error("unavailable-comparison");
  const { analysis, native } = pair[0].diagram.page;
  const lookups = pair.map(({ diagram: { page } }) => {
    const { observations } = buildInteractionTopology(page, {
      instanceId: "pair",
      generation: 1,
    });
    return new Map(
      observations.map(
        ({ occurrenceIndex, relationIndex, evidence, participants }) => [
          occurrenceIndex,
          {
            occurrenceIndex,
            relationIndex,
            evidence,
            participants: participants.map(
              ({ participantIndex, role, atoms, image }) => ({
                participantIndex,
                role,
                atomIndices: atoms.map((a) => a.index),
                sourceAtomIndices: atoms.map((a) => a.sourceIndex),
                image,
              }),
            ),
            measurements: getInteractionObservationMeasurements(
              page,
              occurrenceIndex,
            ),
          },
        ],
      ),
    );
  });
  const groups = result.rows.map((row, i) => ({
    number: i + 1,
    type: row.type,
    presence: row.presence,
    roles: row.roles.map(({ role, atomIndices }) => ({
      role,
      sourceAtomIndices: atomIndices.map(
        (index) => pair[0].atoms.sourceIndices[index],
      ),
    })),
    observations: [row.leftOccurrences, row.rightOccurrences].map((ids, side) =>
      ids.map((id) => lookups[side].get(id)),
    ),
  }));
  return {
    analysis,
    sourceId: native.page.source_id,
    method: native.page.method,
    parameters: native.page.parameters,
    software: native.page.software,
    evaluationScope: native.evaluationScope,
    frames: pair.map(({ frame, diagram }) => ({
      ...frame,
      total: diagram.page.native.page.total_count,
    })),
    totalGroups: groups.length,
    groups,
  };
}

// Apply both role constraints to the same participant. Zero is a valid
// source index. Partial numbers and scientific notation are not indices.
export function filterPair(report, presence, role, text) {
  const value = text.trim();
  if (value && (!/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value))))
    return null;
  const sourceAtomIndex = value ? Number(value) : null;
  const groups = report.groups.filter(
    (group) =>
      (presence === "all" || group.presence === presence) &&
      group.roles.some(
        (r) =>
          (!role || r.role === role) &&
          (sourceAtomIndex === null ||
            r.sourceAtomIndices.includes(sourceAtomIndex)),
      ),
  );
  return {
    ...report,
    filter: { presence, role: role || null, sourceAtomIndex },
    groups,
  };
}

function element(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}

export function mountComparison(
  field,
  compare,
  typeLabel,
  visit,
  renderMeasurements,
  cancelVisit,
  exportComparison,
) {
  const panel = field("comparison"),
    pin = field("compare"),
    clear = field("clear-comparison");
  const status = field("comparison-status"),
    list = field("relations"),
    detail = field("observation");
  const body = field("pair"),
    context = field("pair-context"),
    count = field("pair-count");
  const presence = field("pair-presence"),
    role = field("pair-role"),
    atom = field("pair-atom");
  const reset = field("pair-reset"),
    reverse = field("reverse");
  const share = field("pair-share"),
    scope = field("pair-scope");
  const evidence = field("pair-evidence"),
    measurements = field("pair-measurements"),
    figure = field("pair-figure");
  let reference, other, active, report, selected, back, listed;

  for (const [button, table] of [
    [evidence, "evidence"],
    [measurements, "measurements"],
    [figure, "figure"],
  ]) {
    button.onclick = () => {
      if (listed && !button.disabled && !body.hidden && button.isConnected)
        exportComparison(listed, table);
    };
  }

  function updateExports(visible) {
    listed = visible;
    evidence.disabled = measurements.disabled = figure.disabled = true;
    scope.textContent = "";
    if (!visible || (!visible.groups.length && visible.totalGroups)) {
      if (report)
        scope.textContent = "Choose matching groups before exporting.";
      return;
    }
    let observed = 0,
      absent = 0,
      values = 0;
    for (const group of visible.groups) {
      for (const rows of group.observations) {
        if (!rows.length) absent++;
        observed += rows.length;
        for (const row of rows) values += row.measurements.length;
      }
    }
    const count = (n, what) => n + " " + what + (n === 1 ? "" : "s");
    scope.textContent =
      count(observed, "occurrence") +
      " · " +
      count(absent, "evaluated absence") +
      " · " +
      count(values, "measurement");
    evidence.disabled = !observed;
    measurements.disabled = !values;
    figure.disabled = false;
  }

  function button(target, text, occurrence, participant) {
    const item = element("button", text);
    item.type = "button";
    if (occurrence !== undefined) {
      item.dataset.occurrence = String(occurrence);
      item.dataset.structure = String(target.index);
      const label = "Structure " + target.index + " · Occurrence " + occurrence;
      if (participant !== undefined)
        item.dataset.pairParticipant = String(participant);
      item.setAttribute(
        "aria-label",
        participant === undefined ? label : label + " · " + text,
      );
    }
    item.onclick = () => {
      if (item.isConnected && panel.contains(item))
        visit(target, occurrence, participant);
    };
    return item;
  }

  function renderGroup(group) {
    const li = element("li");
    li.dataset.pairGroup = String(group.number);
    const label =
      group.presence === "both"
        ? "Present in both"
        : "Present only in structure " +
          (group.presence === "left-only" ? reference.index : other.index);
    li.append(
      element(
        "strong",
        group.number + " · " + typeLabel(group.type) + " · " + label,
      ),
    );
    const columns = element("div");
    columns.className = "pair-columns";
    for (const [i, target] of [reference, other].entries()) {
      const rows = group.observations[i];
      const side = element(
        "div",
        "Structure " + target.index + (rows.length ? "" : " · Absent"),
      );
      for (const { occurrenceIndex: id, participants, measurements } of rows) {
        const entry = element("div");
        entry.className = "comparison-reading";
        entry.append(button(target, "Occurrence " + id, id));
        for (const part of participants) {
          const text =
            part.role.replaceAll("_", " ") +
            " [" +
            part.sourceAtomIndices.join(", ") +
            "]";
          entry.append(button(target, text, id, part.participantIndex));
        }
        const values = renderMeasurements(target.diagram.page, id, {
          compact: true,
          verified: true,
          measurements,
        });
        if (values) entry.append(values);
        side.append(entry);
      }
      columns.append(side);
    }
    li.append(columns);
    return li;
  }

  function mark() {
    let match;
    for (const item of list.querySelectorAll("button[data-occurrence]")) {
      const chosen =
        !!selected &&
        Number(item.dataset.structure) === active.index &&
        Number(item.dataset.occurrence) === selected.occurrence &&
        item.dataset.pairParticipant ===
          (selected.participant === undefined
            ? undefined
            : String(selected.participant));
      item.toggleAttribute("data-current", chosen);
      if (chosen) match = item;
    }
    detail.textContent = match ? selected.text : "";
    if (back) {
      back.hidden = !match;
      back.onclick = match
        ? () => {
            if (match.isConnected && match.hasAttribute("data-current")) {
              match.focus({ preventScroll: true });
              match.scrollIntoView({ block: "center" });
            }
          }
        : null;
    }
  }
  function selection(accepted, pick, describe, control) {
    back = control;
    selected = undefined;
    if (report && pick && accepted?.document === active.diagram) {
      const occurrence =
        pick.kind === "observation"
          ? accepted.scene.observations.find((row) => row.id === pick.visualId)
              ?.occurrenceIndex
          : pick.member?.occurrenceIndex;
      if (occurrence !== undefined)
        selected = {
          occurrence,
          participant: pick.member?.participantIndex,
          text:
            "Structure " +
            active.index +
            " · " +
            describe(accepted.scene, pick),
        };
    }
    mark();
  }

  function render() {
    list.replaceChildren();
    const visible =
      report && filterPair(report, presence.value, role.value, atom.value);
    updateExports(visible);
    atom.setAttribute("aria-invalid", String(visible === null));
    if (!report) count.textContent = "";
    else if (!visible)
      count.textContent = "Enter a whole source atom index or leave it blank.";
    else {
      const n = visible.groups.length;
      count.textContent = !report.totalGroups
        ? "Both structures were evaluated with no observations."
        : !n
          ? "No groups match these filters. Reset filters to see the pair."
          : (report.totalGroups === 1
              ? "1 group"
              : n + " of " + report.totalGroups + " groups") +
            " · Source atom indices in brackets · Diagram filter is separate.";
      list.append(...visible.groups.map(renderGroup));
    }
    mark();
  }

  function resetFilters() {
    presence.value = "all";
    atom.value = role.value = "";
  }
  function show(current) {
    const previous = active;
    active = current;
    if (previous?.diagram !== active?.diagram) selected = undefined;
    report = undefined;
    body.hidden = reverse.hidden = true;
    context.replaceChildren();
    status.textContent = "";
    render();
    panel.hidden =
      !current || current.diagram.page.native.page.n_structures < 2;
    if (panel.hidden) {
      share.open = false;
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
    const samePair =
      other &&
      (current.index === reference.index || current.index === other.index);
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
    const alternate = current === reference ? other : reference;
    const result = compareFrames(reference, other, compare);
    if (result.status !== "mapped")
      status.textContent =
        pair
          .map(
            (v) =>
              "Structure " + v.index + " (source " + v.frame.sourceIndex + ")",
          )
          .join(" vs ") + " · ";
    status.append(button(alternate, "View structure " + alternate.index));
    if (result.status !== "mapped") {
      status.append(" · Comparison unavailable. " + result.reason);
      return;
    }
    report = describePair(pair, result);
    body.hidden = reverse.hidden = false;
    field("pair-tools").hidden = !report.totalGroups;
    for (const [i, frame] of report.frames.entries()) {
      const title =
        (i ? "Other" : "Reference") + " · Structure " + frame.analysisIndex;
      const here = frame.analysisIndex === active.index;
      const box = element("div");
      box.toggleAttribute("data-active", here);
      box.append(
        element("strong", title + (here ? " · In diagram" : "")),
        element("br"),
        "Source " +
          frame.sourceIndex +
          " · Stored " +
          frame.structureIndex +
          " · Chemical state " +
          frame.chemicalStateIndex +
          " · Evaluated · " +
          frame.total +
          (frame.total === 1 ? " observation" : " observations"),
      );
      context.append(box);
    }
    presence.options[2].text = "Only in structure " + reference.index;
    presence.options[3].text = "Only in structure " + other.index;
    const prior = role.value;
    const roles = new Set(
      report.groups.flatMap((group) => group.roles.map((r) => r.role)),
    );
    role.replaceChildren(
      new Option("Any role", ""),
      ...[...roles].map((name) => new Option(name.replaceAll("_", " "), name)),
    );
    if (samePair) role.value = prior;
    else {
      resetFilters();
      share.open = false;
    }
    render();
  }
  reset.onclick = () => {
    cancelVisit();
    resetFilters();
    render();
  };
  role.onchange =
    presence.onchange =
    atom.oninput =
      () => {
        cancelVisit();
        render();
      };
  reverse.onclick = () => {
    if (!report) return;
    cancelVisit();
    [reference, other] = [other, reference];
    if (presence.value === "left-only") presence.value = "right-only";
    else if (presence.value === "right-only") presence.value = "left-only";
    show(active);
  };
  pin.onclick = () => {
    if (!active || pin.disabled || pin.hidden) return;
    reference = active;
    show(active);
    clear.focus({ preventScroll: true });
  };
  clear.onclick = () => {
    cancelVisit();
    reference = other = undefined;
    show(active);
    if (!pin.disabled) pin.focus({ preventScroll: true });
  };
  return {
    show,
    selection,
    get alternate() {
      return active === reference ? other : reference;
    },
  };
}
