import { checkRecords, sameField as same } from "./system-links.mjs";

// The owner samples in first-seen order. Weights always address the local axis.
export const pageSize = 8;
const index = (value) => Number.isSafeInteger(value) && value >= 0;

export function sampleRequest(sample, vector, size) {
  const split = (text) => text.trim().split(/\s*,\s*/);
  const ids = sample.trim() ? split(sample) : null;
  if (
    (!ids && size > 64) ||
    ids?.length > 128 ||
    ids?.some((id) => !/^\d+$/.test(id) || Number(id) >= size)
  )
    throw Error("sample");
  const indices = ids
    ? ids.map(Number)
    : Array.from({ length: size }, (_, i) => i);
  if (!indices.length || new Set(indices).size > 64) throw Error("sample");
  let weights = null;
  if (vector.trim()) {
    const values = split(vector);
    if (
      values.length !== size ||
      values.some(
        (v) =>
          !/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v) ||
          !Number.isFinite(Number(v)) ||
          (Number.isInteger(Number(v)) && !Number.isSafeInteger(Number(v))) ||
          (Number(v) === 0 && /[1-9]/.test(v.split(/e/i)[0])),
      )
    )
      throw Error("weights");
    weights = values.map(Number);
  }
  return { indices, weights };
}

// Explain the proposed mapping without predicting evaluation or presence.
export function samplePreview({ indices, weights }) {
  const order = [...new Set(indices)];
  return (
    "Preview · local index → weight · " +
    order.map((i) => i + " → " + (weights?.[i] ?? 1)).join(" · ") +
    (order.length === indices.length ? "" : ". Repeated indices count once.")
  );
}

function requireMatch(ok) {
  if (!ok) throw Error("invalid-presence");
}

// Check the requested sample independently of the report's internal arithmetic.
// The native relation column joins each occurrence to its exact catalogue row.
export function checkPresence(window, sample, inspect) {
  const { presence, attachment, structures, evaluationScope: scope } = window;
  const { summary, uniformDenominator, weightedDenominator } = inspect(
    presence.summary,
  );
  const { report } = summary;
  const requested = [...new Set(sample.indices)];
  const sourceAtoms = attachment.atoms.sourceIndices;
  requireMatch(
    same(summary.source, window.analysis) &&
      same(report.requested_structure_indices, sample.indices) &&
      uniformDenominator === presence.uniformDenominator &&
      weightedDenominator === presence.weightedDenominator &&
      report.source_id === window.sourceId &&
      report.method === window.method &&
      same(report.software, window.software) &&
      same(report.parameters, window.parameters) &&
      same(report.units, window.measureUnits) &&
      scope.mode === report.evaluation_mode &&
      scope.atom_indices_b === null &&
      same(scope.atom_indices, report.evaluated_atom_indices) &&
      scope.atom_indices.every((i) => i < sourceAtoms.length) &&
      structures.length === requested.length &&
      window.nextOffset === null,
  );
  if (scope.universe_indices !== null) {
    const universe = new Set(scope.universe_indices);
    requireMatch(
      universe.size === scope.universe_indices.length &&
        scope.universe_indices.every(
          (i) => index(i) && i < sourceAtoms.length,
        ) &&
        scope.atom_indices.every((i) => universe.has(i)),
    );
  }
  const evaluated = [],
    seen = new Map(),
    states = new Set();
  for (const [i, row] of structures.entries()) {
    const item = report.structures[i];
    const ids = row.relationIndices;
    const expected =
      row.coverage === "evaluated"
        ? "with_occurrences"
        : row.coverage === "evaluated-empty"
          ? "evaluated_empty"
          : "unevaluated";
    requireMatch(
      row.index === requested[i] &&
        row.index === item.structure_index &&
        row.sourceIndex === item.source_structure_index &&
        item.weight === (sample.weights?.[row.index] ?? 1) &&
        item.status === expected &&
        ["evaluated", "evaluated-empty", "unevaluated"].includes(
          row.coverage,
        ) &&
        same(item.occurrence_indices, row.occurrenceIndices) &&
        item.occurrence_indices.length === row.occurrenceCount &&
        ids.length === row.occurrenceCount &&
        ids.every(index),
    );
    if (row.coverage !== "unevaluated") {
      evaluated.push(row.index);
      states.add(attachment.frames[i].chemicalStateIndex);
    }
    for (const id of new Set(ids)) {
      if (!seen.has(id)) seen.set(id, []);
      seen.get(id).push(row.index);
    }
  }
  requireMatch(
    states.size <= 1 &&
      same(evaluated, report.evaluated_structure_indices) &&
      seen.size === report.relations.length,
  );
  for (const relation of report.relations) {
    requireMatch(
      same(
        seen.get(relation.relation_index),
        relation.presence_structure_indices,
      ),
    );
    for (const part of relation.participants)
      requireMatch(
        same(
          part.atom_indices.map((i) => sourceAtoms[i]),
          part.source_atom_indices,
        ),
      );
  }
  return summary;
}

// Sampling order and weights can change. A retained structure still names
// the same complete native query, including all occurrence-to-relation joins.
export function checkResample(previous, next) {
  const scope = (window) => [
    window.analysis,
    window.attachment.atoms,
    window.evaluationScope,
    window.method,
    window.parameters,
    window.measureUnits,
    window.software,
    window.sourceId,
  ];
  requireMatch(same(scope(previous), scope(next)));
  checkRecords(
    next.presence.summary,
    previous.presence.summary,
    "invalid-presence",
  );
  for (const [i, row] of next.structures.entries()) {
    const j = previous.structures.findIndex((r) => r.index === row.index);
    if (j < 0) continue;
    requireMatch(
      same(row, previous.structures[j]) &&
        same(next.attachment.frames[i], previous.attachment.frames[j]),
    );
  }
}

// A page outside the sample still belongs to the same analysis. Check its
// common axes and criteria in both directions before comparing any frame.
export function checkSourcePage(window, diagram, atoms, frame) {
  const { page } = diagram;
  const raw = page.native.page;
  const { report } = window.presence.summary;
  requireMatch(
    same(window.analysis, page.analysis) &&
      same(window.attachment.atoms, atoms) &&
      same(window.evaluationScope, page.native.evaluationScope) &&
      raw.method === report.method &&
      raw.source_id === report.source_id &&
      same(raw.software, report.software) &&
      same(raw.parameters, report.parameters) &&
      same(raw.measure_units, report.units) &&
      window.structures.every(
        (s) => raw.structure_source_indices[s.index] === s.sourceIndex,
      ),
  );
  checkRecords(page, window.presence.summary, "invalid-presence");
  const pos = window.structures.findIndex(
    (s) => s.index === page.structureIndex,
  );
  if (pos < 0) return;
  const row = window.structures[pos];
  const end = Math.min(raw.offset + pageSize, row.occurrenceCount);
  requireMatch(
    same(window.attachment.frames[pos], frame) &&
      same(
        raw.evaluated_structure_indices,
        row.coverage === "unevaluated" ? [] : [row.index],
      ) &&
      raw.total_count === row.occurrenceCount &&
      same(
        raw.occurrence_indices,
        row.occurrenceIndices.slice(raw.offset, end),
      ) &&
      same(raw.relation_indices, row.relationIndices.slice(raw.offset, end)),
  );
  requireMatch(
    raw.relation_catalog_indices.every((id) =>
      report.relations.some((r) => r.relation_index === id),
    ),
  );
}

// Describe only denominator membership. A displayed occurrence or filter
// cannot determine which relations were present in the complete query.
export function samplePosition(report, index) {
  const row = report.structures.find((s) => s.structure_index === index);
  const label = "Structure " + index;
  if (!row) return label + " is outside the sample";
  if (row.status === "unevaluated")
    return label + " is excluded from both denominators (not evaluated)";
  if (row.weight === 0)
    return label + " counts only in the uniform denominator (weight 0)";
  return label + " counts in both denominators (weight " + row.weight + ")";
}

export function mountPresence(
  field,
  inspect,
  render,
  read,
  visit,
  cancel,
  exportSummary,
) {
  const panel = field("temporal"),
    title = field("temporal-title"),
    coverage = field("sample-coverage"),
    position = field("sample-position");
  const form = field("sampling"),
    sample = field("sample"),
    vector = field("weights"),
    restoreInputs = field("restore-sample");
  const output = field("summary"),
    notice = field("sample-notice");
  const heading = "Temporal presence";
  let entry, accepted, acceptedRequest, acceptedInputs;
  const preview = field("sample-preview");
  const exports = {
    figure: field("presence-svg"),
    coverage: field("coverage-csv"),
    relations: field("relations-csv"),
  };
  for (const [table, button] of Object.entries(exports)) {
    button.onclick = () => {
      if (accepted && acceptedRequest && !button.hidden)
        exportSummary(accepted, acceptedRequest, table);
    };
  }
  function updatePreview() {
    preview.hidden = !entry || (!sample.value.trim() && !vector.value.trim());
    preview.textContent = "";
    if (preview.hidden) return;
    try {
      preview.textContent = samplePreview(
        sampleRequest(sample.value, vector.value, entry.nStructures),
      );
    } catch (error) {
      preview.textContent =
        error.message === "weights"
          ? "Preview unavailable. Enter " +
            entry.nStructures +
            " nonnegative weights in local order."
          : "Preview unavailable. Check the local structure indices.";
    }
  }

  function reset(row) {
    entry = row;
    accepted = undefined;
    acceptedRequest = null;
    for (const button of Object.values(exports)) button.hidden = true;
    acceptedInputs = null;
    restoreInputs.hidden = true;
    form.reset();
    updatePreview();
    coverage.textContent = heading;
    position.textContent = "";
    output.replaceChildren();
    notice.textContent = "";
    panel.open = false;
    panel.hidden = !row || row.nStructures < 2;
    if (!panel.hidden) {
      field("sample-axis").textContent =
        "Weights in local order (0–" + (row.nStructures - 1) + ")";
      sample.placeholder =
        row.nStructures <= 64 ? "All structures" : "Choose up to 64";
    }
  }
  function refuse(code, explanation) {
    const message =
      {
        sample:
          "Use comma-separated local indices. Choose up to 64 distinct structures and 128 entries.",
        weights:
          "Enter one finite, nonnegative weight per local structure, or leave weights blank.",
        "MSS-MSM-UNSUPPORTED":
          "Choose an internal analysis with one chemical state across evaluated structures and complete results within the summary limits.",
        "MSS-MSM-ARGUMENT":
          "Check the sample and weights. Their evaluated sum must be finite.",
        "invalid-structure":
          "Check the returned structure axes and the size of the sample request.",
      }[code] ??
      explanation ??
      "The returned summary could not be verified.";
    notice.textContent =
      message + (accepted ? " The previous result is unchanged." : "");
  }
  form.oninput = () => {
    cancel();
    updatePreview();
    restoreInputs.hidden =
      !acceptedInputs ||
      (acceptedInputs.sample === sample.value &&
        acceptedInputs.vector === vector.value);
    notice.textContent = !restoreInputs.hidden
      ? "Inputs changed. The result still uses the last accepted sample and weights."
      : "";
  };
  restoreInputs.onclick = () => {
    if (!acceptedInputs) return;
    cancel();
    sample.value = acceptedInputs.sample;
    vector.value = acceptedInputs.vector;
    restoreInputs.hidden = true;
    notice.textContent = "";
    updatePreview();
    sample.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (panel.hidden) return;
    cancel();
    try {
      const request = sampleRequest(
        sample.value,
        vector.value,
        entry.nStructures,
      );
      notice.textContent = accepted ? "Showing the last accepted result." : "";
      void read(request);
    } catch (error) {
      refuse(error.message);
    }
  };
  function showFrame(i, collapse) {
    if (!accepted) return;
    position.textContent =
      i === undefined
        ? ""
        : samplePosition(accepted.presence.summary.report, i);
    for (const button of output.querySelectorAll("[data-view-structure]")) {
      const current = Number(button.dataset.viewStructure) === i;
      button.closest("tr").toggleAttribute("data-current", current);
      if (current) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    if (collapse) {
      panel.open = false;
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "nearest" });
    }
  }

  // Build and check the complete result before replacing any live controls.
  function stage(candidate, request, current, alternate, previous) {
    const summary = checkPresence(candidate, request, inspect);
    if (previous) checkResample(previous, candidate);
    for (const page of [current, alternate])
      if (page)
        checkSourcePage(candidate, page.diagram, page.atoms, page.frame);
    const section = render(summary, document);
    const { structures, relations } = summary.report;
    const { uniformDenominator, weightedDenominator } = candidate.presence;
    const excluded = structures
      .filter((s) => s.status === "unevaluated")
      .map((s) => s.structure_index);
    const totals = document.createElement("p");
    totals.className = "presence-totals";
    totals.textContent =
      "Uniform denominator " +
      uniformDenominator +
      " · Weighted denominator " +
      weightedDenominator +
      (excluded.length
        ? " · Excluded " +
          (excluded.length === 1 ? "structure " : "structures ") +
          excluded.join(", ") +
          " (not evaluated)"
        : " · All sampled structures evaluated");
    const explanation = document.createElement("p");
    explanation.textContent = !uniformDenominator
      ? "No sampled structures were evaluated. Presence is undefined."
      : (weightedDenominator === 0
          ? "All evaluated weights are zero. Weighted presence is undefined. "
          : "") +
        (relations.length
          ? "Each relation counts at most once per evaluated structure. Open an occurrence for its original measurements."
          : "No relations were observed in the evaluated sample.");
    const requestLine = document.createElement("p");
    const evaluatedFrame = candidate.attachment.frames.find(
      (_, i) => structures[i].status !== "unevaluated",
    );
    requestLine.textContent =
      "Requested order · " +
      request.indices.join(", ") +
      (request.indices.length !== structures.length
        ? " · Repeated indices count once."
        : "") +
      (evaluatedFrame
        ? " · Evaluated chemical state " + evaluatedFrame.chemicalStateIndex
        : "");
    const button = (text, frame, offset, id) => {
      const action = document.createElement("button");
      action.type = "button";
      action.textContent = text;
      action.onclick = () => {
        if (action.isConnected && accepted === candidate)
          void visit(frame, offset, id);
      };
      return action;
    };
    for (const [pos, row] of structures.entries()) {
      const i = row.structure_index;
      const view = button("View structure " + i, i, 0);
      view.dataset.viewStructure = String(i);
      section
        .querySelector('[data-structure-index="' + i + '"]')
        .replaceChildren(view);
      if (row.occurrence_indices.length) {
        const controls = row.occurrence_indices.map((id, j) => {
          const relation = candidate.structures[pos].relationIndices[j];
          const label =
            (relations.length > 1 || relation !== 0
              ? "Relation " + relation + " · "
              : "") +
            "Occurrence " +
            id;
          const item = button(label, i, j - (j % pageSize), id);
          item.dataset.viewOccurrence = String(id);
          return item;
        });
        section
          .querySelector('[data-occurrences-for="' + i + '"]')
          .replaceChildren(...controls);
      }
    }
    const [sources, presence] = section.querySelectorAll("table");
    sources.before(requestLine, totals);
    if (relations.length) sources.before(presence);
    else presence.remove();
    sources.before(explanation);
    for (const table of section.querySelectorAll("table")) {
      const scroller = document.createElement("div");
      scroller.className = "presence-table";
      table.replaceWith(scroller);
      scroller.append(table);
    }
    return (restore = false) => {
      output.replaceChildren(section);
      notice.textContent = "";
      const n = structures.length;
      coverage.textContent =
        heading +
        " · " +
        (n === entry.nStructures
          ? uniformDenominator + " of " + n + " evaluated"
          : n +
            " of " +
            entry.nStructures +
            " sampled · " +
            uniformDenominator +
            " evaluated");
      accepted = candidate;
      acceptedRequest = request;
      exports.figure.hidden = exports.coverage.hidden = false;
      exports.relations.hidden = !relations.length;
      if (restore) {
        sample.value = request.indices.join(", ");
        vector.value = request.weights?.join(", ") ?? "";
      }
      updatePreview();
      acceptedInputs = { sample: sample.value, vector: vector.value };
      restoreInputs.hidden = true;
      showFrame(current?.index);
    };
  }
  return {
    reset,
    stage,
    accept(candidate, request, current, alternate) {
      stage(candidate, request, current, alternate, accepted)();
    },
    get request() {
      return acceptedRequest;
    },
    refuse,
    showFrame,
    checkPage(diagram, atoms, frame) {
      if (accepted) checkSourcePage(accepted, diagram, atoms, frame);
    },
  };
}
