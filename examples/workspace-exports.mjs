// These tables describe the visible subset of an accepted page. They never
// decode a quantity record or infer an atom identity from a display label.
function cell(value) {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  const text = String(value);
  const prefix = /^(?:[\t\r\n]|\s*[=+@-])/u.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

export function interactionCsv(
  inspection,
  table,
  source,
  verified,
  draftContext,
) {
  const { analysis, display, pagination, systemFrame } = inspection;
  const scope = {
    owner: analysis.owner,
    analysis: analysis.id,
    generation: analysis.generation,
    method: inspection.method,
    structure_index: inspection.structureIndex,
    source_structure_index: inspection.sourceStructureIndex,
    stored_structure_index: systemFrame?.structureIndex,
    chemical_state_index: systemFrame?.chemicalStateIndex,
    page_quantities: verified ? "verified" : "unverified",
    draft_context: draftContext,
    query_offset: pagination.offset,
    query_total: pagination.total,
    retained: display.retainedCount,
    visible: display.visibleCount,
  };
  const { add, finish } = csvTable();
  for (const row of inspection.observations) {
    if (!row.visible) continue;
    const identity = {
      ...scope,
      occurrence_index: row.occurrenceIndex,
      relation_index: row.relationIndex,
      interaction_type: row.interactionType,
      evidence: row.evidence,
    };
    if (table === "measurements") {
      for (const { field, value, unit } of row.measurements)
        add({ ...identity, field, value, unit });
    } else if (table === "participants") {
      for (const part of row.participants) {
        for (const [position, atom] of part.atoms.entries()) {
          const ref = source(atom.index, atom);
          add({
            ...identity,
            participant_index: part.participantIndex,
            role: part.role,
            atom_position: position,
            atom_index: atom.index,
            source_atom_index: atom.sourceIndex,
            parent_index: atom.parentIndex,
            atom_id: atom.atomId,
            topology_index: ref?.topology,
            deposited_index: ref?.deposited,
            deposited_id: ref?.depositedId,
            name: ref?.name,
            element: ref?.element,
            isotope: ref?.isotope,
            image: part.image == null ? null : JSON.stringify(part.image),
          });
        }
      }
    }
  }
  return finish();
}

// Keep the provider's display text separate from the opaque quantity record.
// A filtered table may skip record indices. Never renumber the remaining rows.
export function propertyCsv(layer, rows) {
  const { context, documentId, depictionGeneration } = layer.target;
  const { molecule, preparation } = context;
  // A long shared identifier repeats on each listed row.
  const { add, finish } = csvTable(6_500_000);
  for (const { row, atom } of rows) {
    add({
      document_id: documentId,
      depiction_generation: depictionGeneration,
      molecule_owner: molecule.owner,
      molecule_id: molecule.id,
      molecule_generation: molecule.generation,
      chemical_state: context.chemicalState,
      structure: context.structure,
      preparation_owner: preparation.owner,
      preparation_id: preparation.id,
      preparation_generation: preparation.generation,
      layer_id: layer.id,
      result_owner: layer.result.owner,
      result_id: layer.result.id,
      result_generation: layer.result.generation,
      field: layer.quantity.field,
      unit: layer.quantity.unit,
      depicted_count: layer.atoms.length,
      listed_count: rows.length,
      atom_id: row.atomId,
      element: atom.element,
      isotope: atom.isotope,
      display_id: row.displayId,
      provider_index: row.providerIndex,
      status: row.status,
      record_index: row.recordIndex,
      formatted_value: row.formattedValue,
      missing_reason: row.reason,
      category: row.category,
      scale_fraction: row.fraction,
      scale_min: layer.scale?.domain[0],
      scale_max: layer.scale?.domain[1],
    });
  }
  return finish();
}

function csvTable(remaining = Infinity) {
  const lines = [];
  function add(row) {
    if (!lines.length) {
      lines.push(Object.keys(row).join(","));
      remaining -= lines[0].length + 2;
    }
    const line = Object.values(row).map(cell).join(",");
    remaining -= line.length + 2;
    if (remaining < 0) throw new RangeError("Table exceeds the export limit.");
    lines.push(line);
  }
  return {
    add,
    finish: () => (lines.length ? lines.join("\r\n") + "\r\n" : ""),
  };
}

// Use the staged owner report and its checked joins. A blank fraction is
// undefined, including the all-zero-weight case. Never derive it from counts.
export function temporalCsv(result, request, table) {
  const { summary, uniformDenominator, weightedDenominator } = result.presence;
  const { source, report } = summary;
  const scope = {
    owner: source.owner,
    analysis: source.id,
    generation: source.generation,
    source_id: report.source_id,
    method: report.method,
    evaluation_mode: report.evaluation_mode,
    requested_structure_indices: JSON.stringify(
      report.requested_structure_indices,
    ),
    weights_by_local_index: JSON.stringify(request.weights),
    uniform_denominator: uniformDenominator,
    weighted_denominator: weightedDenominator,
  };
  const { add, finish } = csvTable();
  if (table === "coverage") {
    for (const [i, row] of report.structures.entries()) {
      const frame = result.attachment.frames[i];
      add({
        ...scope,
        structure_index: row.structure_index,
        source_structure_index: row.source_structure_index,
        stored_structure_index: frame.structureIndex,
        chemical_state_index: frame.chemicalStateIndex,
        status: row.status,
        weight: row.weight,
        occurrence_indices: JSON.stringify(row.occurrence_indices),
        relation_indices: JSON.stringify(result.structures[i].relationIndices),
      });
    }
  } else if (table === "relations") {
    for (const row of report.relations) {
      add({
        ...scope,
        relation_index: row.relation_index,
        interaction_type: row.interaction_type,
        participants: JSON.stringify(row.participants),
        presence_structure_indices: JSON.stringify(
          row.presence_structure_indices,
        ),
        uniform_numerator: row.uniform.numerator,
        uniform_fraction: row.uniform.fraction,
        weighted_numerator: row.weighted.numerator,
        weighted_fraction: row.weighted.fraction,
      });
    }
  } else throw Error("Unknown temporal table");
  return finish();
}

// Keep a standalone figure bounded horizontally. Long labels wrap, including
// unbroken identifiers. The complete accepted declaration travels with it.
function figureCanvas(doc, title, description, metadata) {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  const add = (tag, attrs, content) => {
    const node = doc.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, String(value));
    if (content !== undefined)
      node.textContent = String(content).replace(
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu,
        "�",
      );
    svg.append(node);
    return node;
  };
  add("title", {}, title);
  add("desc", {}, description);
  add(
    "metadata",
    {},
    JSON.stringify(metadata).replace(/[\ufffe\uffff]/gu, (c) =>
      c === "\uffff" ? "\\uffff" : "\\ufffe",
    ),
  );
  const navy = "#133345",
    teal = "#106554",
    muted = "#435e70";
  const width = 1080,
    background = add("rect", { width, fill: "white" });
  let y = 0;
  const rect = (x, dy, width, height, fill) =>
    add("rect", { x, y: y + dy, width, height, fill });
  const text = (x, value, fill = navy, size = 16, bold = false) =>
    add(
      "text",
      {
        x,
        y,
        fill,
        "font-size": size,
        "font-family": "sans-serif",
        "font-weight": bold ? 700 : 400,
      },
      value,
    );
  const wrap = (value, x = 40, label) => {
    const chars = Array.from(value);
    const max = label ? 56 : 64;
    for (let i = 0; i < chars.length; ) {
      let end = Math.min(chars.length, i + max);
      if (end < chars.length) {
        const space = chars.slice(i, end).lastIndexOf(" ");
        if (space > 0) end = i + space + 1;
      }
      y += 22;
      if (label && !i) text(40, label, teal, 14, true);
      text(x, chars.slice(i, end).join("").trimEnd(), muted, 14);
      i = end;
    }
  };
  function move(delta) {
    y += delta;
  }
  function finish() {
    y += 32;
    background.setAttribute("height", String(y));
    svg.setAttribute("viewBox", "0 0 " + width + " " + y);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(y));
    return new XMLSerializer().serializeToString(svg);
  }
  return { navy, teal, muted, width, rect, text, wrap, move, finish };
}

export function temporalFigure(result, request, doc) {
  const { summary, uniformDenominator, weightedDenominator } = result.presence;
  const { source, report } = summary;
  const { frames } = result.attachment;
  const { navy, teal, muted, width, rect, text, wrap, move, finish } =
    figureCanvas(
      doc,
      "Temporal presence · " + source.id,
      "Uniform and weighted presence per relation, followed by the sampled structures and their evaluation status.",
      {
        schemaVersion: 1,
        kind: "temporal-presence-figure",
        request,
        presence: result.presence,
        frames,
        evaluationScope: result.evaluationScope,
        relationIndices: result.structures.map((row) => row.relationIndices),
      },
    );
  rect(0, 0, width, 76, navy);
  move(48);
  text(40, "Temporal presence", "white", 28, true);
  text(
    735,
    report.structures.length +
      " sampled   /   " +
      uniformDenominator +
      " evaluated",
    "white",
    18,
    true,
  );
  move(40);
  wrap(source.owner + " · " + source.id, 224, "Analysis");
  wrap(report.source_id ?? "unspecified", 224, "Source");
  wrap(report.method, 224, "Method");
  wrap(request.indices.join(", "), 224, "Requested order");
  wrap(
    request.weights?.join(", ") ?? "Equal weights for every structure",
    224,
    "Weights in local order",
  );
  move(39);
  text(40, "Relations", navy, 21, true);
  wrap("Each relation counts at most once per evaluated structure.");
  wrap("Repeated indices count once. Unevaluated rows are excluded.");
  wrap(
    "Denominators · Uniform " +
      uniformDenominator +
      "   /   Weighted " +
      weightedDenominator,
  );
  if (!uniformDenominator)
    wrap("No evaluated structures. Both frequencies are undefined.");
  else {
    if (!weightedDenominator)
      wrap("All evaluated weights are zero. Weighted presence is undefined.");
    if (!report.relations.length)
      wrap("No relations observed in the evaluated sample.");
  }
  function bar(x, name, ratio, color) {
    text(x, name, color, 15, true);
    rect(x + 94, -12, 160, 12, "#e0eaee");
    if (ratio.fraction !== null)
      rect(x + 94, -12, 160 * ratio.fraction, 12, color);
    const label =
      ratio.fraction === null
        ? "undefined"
        : ratio.numerator + " / " + ratio.denominator;
    const value = text(x + 266, label, navy, 15, true);
    if (label.length > 21) {
      value.setAttribute("textLength", "210");
      value.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  }
  for (const relation of report.relations) {
    move(30);
    rect(40, -10, 1000, 1, "#d2e0e7");
    wrap(
      "Relation " + relation.relation_index + " · " + relation.interaction_type,
    );
    for (const p of relation.participants)
      wrap(p.role + " · source atoms " + p.source_atom_indices.join(", "), 56);
    wrap(
      "Present in local structures · " +
        relation.presence_structure_indices.join(", "),
      56,
    );
    move(30);
    bar(56, "Uniform", relation.uniform, "#235a99");
    bar(560, "Weighted", relation.weighted, teal);
  }
  move(52);
  text(40, "Sample coverage", navy, 21, true);
  const columns = [48, 148, 260, 370, 470, 728];
  move(34);
  rect(40, -22, 1000, 32, navy);
  ["Local", "Source", "Stored", "State", "Weight", "Evaluation"].forEach(
    (name, i) => text(columns[i], name, "white", 15, true),
  );
  report.structures.forEach((row, i) => {
    const frame = frames[i];
    const missing = row.status === "unevaluated";
    const status = missing
      ? "Not evaluated · excluded"
      : row.status === "evaluated_empty"
        ? "Evaluated · empty"
        : "Evaluated · " +
          row.occurrence_indices.length +
          (row.occurrence_indices.length === 1
            ? " occurrence"
            : " occurrences");
    move(34);
    rect(40, -22, 1000, 32, i % 2 ? "#f4f8fa" : "#e8f2f1");
    [
      row.structure_index,
      row.source_structure_index,
      frame.structureIndex,
      frame.chemicalStateIndex,
      row.weight,
      status,
    ].forEach((v, j) => {
      const value = text(columns[j], v, missing ? "#844615" : navy, 15);
      if (j < 5 && String(v).length * 11 > columns[j + 1] - columns[j] - 12) {
        value.setAttribute(
          "textLength",
          String(columns[j + 1] - columns[j] - 12),
        );
        value.setAttribute("lengthAdjust", "spacingAndGlyphs");
      }
    });
    if (row.occurrence_indices.length)
      wrap("Occurrence indices · " + row.occurrence_indices.join(", "), 56);
  });
  move(42);
  text(
    40,
    "State = chemical state index. Weights follow the local structure axis.",
    muted,
    15,
  );
  move(30);
  text(40, "H5MSM SHA-256", teal, 14, true);
  text(224, source.generation, muted, 14);
  return finish();
}

// A blank observation on an evaluated side is evidence of absence for
// this group. It contributes no synthetic measurement to the second table.
export function comparisonCsv(report, table) {
  if (!["evidence", "measurements"].includes(table))
    throw Error("Unknown comparison table");
  const { analysis, frames, filter, groups } = report;
  const scope = {
    owner: analysis.owner,
    analysis: analysis.id,
    generation: analysis.generation,
    source_id: report.sourceId,
    method: report.method,
    molecular_context: report.molecularContext,
    reference_structure_index: frames[0].analysisIndex,
    other_structure_index: frames[1].analysisIndex,
    frames: JSON.stringify(frames),
    filter: JSON.stringify(filter),
    total_groups: report.totalGroups,
    listed_groups: groups.length,
  };
  const { add, finish } = csvTable();
  for (const group of groups) {
    for (const [i, rows] of group.observations.entries()) {
      const frame = frames[i];
      const identity = {
        ...scope,
        group_number: group.number,
        interaction_type: group.type,
        roles: JSON.stringify(group.roles),
        side: i === 0 ? "reference" : "other",
        structure_index: frame.analysisIndex,
        source_structure_index: frame.sourceIndex,
        stored_structure_index: frame.structureIndex,
        chemical_state_index: frame.chemicalStateIndex,
        evaluated_total: frame.total,
        status: rows.length ? "present" : "absent",
      };
      for (const row of rows.length ? rows : [null]) {
        const fields = {
          ...identity,
          occurrence_index: row?.occurrenceIndex,
          relation_index: row?.relationIndex,
          evidence: row?.evidence,
          participants: row ? JSON.stringify(row.participants) : null,
        };
        if (table === "evidence") add(fields);
        else if (row)
          for (const { field, value, unit } of row.measurements)
            add({ ...fields, field, value, unit });
      }
    }
  }
  return finish();
}

// A filtered comparison is a report of the listed groups. It carries
// the source identity, scope and original values without embedding hidden
// observations from the two pages.
export function comparisonFigure(report, doc, typeLabel) {
  const { analysis, frames, groups, filter } = report;
  const { navy, teal, muted, width, rect, text, wrap, move, finish } =
    figureCanvas(
      doc,
      "Structure comparison · " + analysis.id,
      "Two complete evaluated pages. Repeated observations are listed separately.",
      { schemaVersion: 1, kind: "structure-comparison-figure", report },
    );
  rect(0, 0, width, 76, navy);
  move(48);
  text(40, "Structure comparison", "white", 28, true);
  text(
    776,
    "Groups shown · " + groups.length + " / " + report.totalGroups,
    "white",
    18,
    true,
  );
  move(40);
  wrap(analysis.owner + " · " + analysis.id, 224, "Analysis");
  wrap(report.sourceId ?? "unspecified", 224, "Source");
  wrap(report.method, 224, "Method");
  wrap(
    "Original H5MSM" +
      (report.molecularContext === "historical"
        ? " · historical interactions before editing"
        : ""),
    224,
    "Context",
  );
  const presence = {
    all: "All groups",
    both: "Present in both",
    "left-only": "Reference only",
    "right-only": "Other only",
  };
  wrap(
    [
      presence[filter.presence],
      filter.role?.replaceAll("_", " ") ?? "any role",
      filter.sourceAtomIndex === null
        ? "any source atom"
        : "source atom " + filter.sourceAtomIndex,
    ].join(" · "),
    224,
    "Group filters",
  );
  wrap("Diagram visibility does not restrict these groups.");
  for (const [i, f] of frames.entries()) {
    move(32);
    rect(40, -20, 1000, 29, i ? "#e8eff7" : "#e1f1e9");
    text(52, i ? "Other" : "Reference", teal, 15, true);
    const label =
      "Structure " +
      f.analysisIndex +
      " · Source " +
      f.sourceIndex +
      " · Stored " +
      f.structureIndex +
      " · Chemical state " +
      f.chemicalStateIndex +
      " · Evaluated · " +
      f.total +
      (f.total === 1 ? " observation" : " observations");
    const line = text(224, label, navy, 15);
    if (label.length > 92) {
      line.setAttribute("textLength", "800");
      line.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  }
  move(22);
  if (!report.totalGroups)
    wrap("Both structures were evaluated with no observations.");
  for (const group of groups) {
    move(20);
    rect(40, -10, 1000, 1, "#c4d8dd");
    wrap(
      typeLabel(group.type) + " · " + presence[group.presence],
      224,
      "Group " + group.number,
    );
    for (const part of group.roles)
      wrap(
        part.role.replaceAll("_", " ") +
          " [" +
          part.sourceAtomIndices.join(", ") +
          "]",
        224,
        "Source atoms",
      );
    for (const [i, rows] of group.observations.entries()) {
      const label = "Structure " + frames[i].analysisIndex;
      if (!rows.length) wrap("Absent", 224, label);
      for (const row of rows) {
        wrap(
          "Occurrence " +
            row.occurrenceIndex +
            " · Relation " +
            row.relationIndex,
          224,
          label,
        );
        if (!row.measurements.length) wrap("No measurements supplied", 224);
        for (const m of row.measurements)
          wrap(
            m.field.replaceAll("_", " ") + " · " + m.value + " " + m.unit,
            224,
          );
      }
    }
  }
  move(38);
  text(40, "H5MSM SHA-256", teal, 14, true);
  text(224, analysis.generation, muted, 14);
  return finish();
}
