import { measurementProblem, requestQt } from "./workspace-provider.mjs";
import {
  checkDrawing,
  checkTargets,
  mountSystemMolecules,
} from "./system-molecules.mjs";
import {
  checkAxes,
  checkRecords,
  linkDrawing,
  mountComparison,
  RecordConflict,
  sameField,
} from "./system-links.mjs";
import { mountPresence, pageSize } from "./system-presence.mjs";
import {
  chooseSessionSource,
  prepareSessionReplay,
} from "./system-session.mjs";

const limit = 8 * 1024 ** 2;
const failures = new Map([
  [
    "MSS-MSM-CORRESPONDENCE",
    "The analysis, structure or atom mapping has changed. Reopen the original file.",
  ],
  [
    "MSS-MSM-QUANTITY",
    "The measurements or their units could not be verified.",
  ],
  [
    "unattached",
    "The selected analysis has no complete link to a prepared structure and chemical state.",
  ],
  [
    "invalid-structure",
    "The returned page does not match the requested structure.",
  ],
  [
    "changed-measurements",
    "The measurements or their original records changed for this observation page.",
  ],
  [
    "invalid-presence",
    "The analysis results disagree about their source or observations.",
  ],
  [
    "unsupported-structure",
    "The analysis or its participants are outside the supported diagram limits. Try a different analysis.",
  ],
  ["MSS-MSM-MISSING", "MolSysMT is unavailable in the Python host."],
  [
    "MSS-MSM-UNSUPPORTED",
    "This file is outside the supported H5MSM profile. Check the file version and the limit of 64 analysis names of up to 256 Unicode characters each.",
  ],
  ["provider-timeout", "Reading timed out."],
  ["provider-busy", "The Python host is busy. Try again."],
  ["provider-unavailable", "The Python host is unavailable."],
  ["input-limit", "Choose a nonempty H5MSM file of at most 8 MiB."],
  [
    "unsupported-version",
    "The provider version could not be compared. Cancel and use the original software.",
  ],
  [
    "reader-changed",
    "The MolSysMT reader changed during verification. Try again with one reader.",
  ],
]);

function explain(error) {
  if (error.path === "$.native.page.measurements") return error.message;
  return error instanceof RecordConflict
    ? error.description
    : (measurementProblem(error.message) ?? failures.get(error.message));
}

function asBase64(buffer) {
  // Encode only for the Qt string transport. Each interior chunk is a multiple of three.
  const bytes = new Uint8Array(buffer);
  let text = "";
  const size = 3 * 8192;
  for (let i = 0; i < bytes.length; i += size)
    text += btoa(String.fromCharCode(...bytes.subarray(i, i + size)));
  return text;
}

async function readCatalogue(buffer, signal, request) {
  let body = buffer;
  if (request) {
    const header = new TextEncoder().encode(JSON.stringify(request) + "\n");
    if (header.byteLength > 4096) throw Error("invalid-structure");
    const bytes = new Uint8Array(header.length + buffer.byteLength);
    bytes.set(header);
    bytes.set(new Uint8Array(buffer), header.length);
    body = bytes.buffer;
  }
  if (window.molsyssketcherProvider)
    return requestQt(
      window.molsyssketcherProvider,
      request ? "inspectStructure" : "inspectSystem",
      "inventory-" + crypto.randomUUID(),
      asBase64(body),
      signal,
    );
  if (location.protocol !== "http:" && location.protocol !== "https:")
    throw Error("provider-unavailable");
  const response = await fetch(
    request ? "./system-structure" : "./system-inventory",
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body,
      signal,
      redirect: "error",
    },
  );
  if ([404, 405].includes(response.status)) throw Error("provider-unavailable");
  const result = await response.json();
  if (!response.ok) throw Error(result?.code);
  return result;
}

async function sourceBytes(file, signal) {
  if (!file.size || file.size > limit) throw Error("input-limit");
  const buffer = await file.arrayBuffer();
  signal.throwIfAborted();
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  const digest = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  signal.throwIfAborted();
  return { buffer, digest };
}

const count = (n) => Number.isSafeInteger(n) && n >= 0;
// The Python inventory counts Unicode code points. Keep the literal name
// as the value even when a native picker collapses spaces in its label.
const label = (s) =>
  typeof s === "string" && s.trim() && Array.from(s).length <= 256;

export function checkCatalogue(result, digest) {
  if (result?.status === "failed") throw Error(result.code);
  const rows = result?.analyses;
  if (
    result?.kind !== "h5msm-analysis-inventory" ||
    result.schemaVersion !== 1 ||
    result.fileSha256 !== digest ||
    result.reader?.name !== "MolSysMT" ||
    !label(result.reader.version) ||
    !Array.isArray(rows) ||
    rows.length > 64 ||
    (rows.length
      ? result.interactionLayer !== "named"
      : !["empty", "absent"].includes(result.interactionLayer))
  )
    throw Error("invalid-catalogue");
  const names = new Set();
  for (const row of rows) {
    const ref = row?.analysis;
    if (
      ref?.owner !== "MolSysMT" ||
      ref.generation !== digest ||
      !label(ref.id) ||
      names.has(ref.id) ||
      !count(row.nAtoms) ||
      !count(row.nStructures)
    )
      throw Error("invalid-catalogue");
    names.add(ref.id);
  }
}

// Bind the reply to the exact client file and prepared frame. The interaction
// view then checks the complete native page and its quantity records.
function checkWindow(result, entry, request) {
  const { analysis } = request;
  checkCatalogue(result, entry.analysis.generation);
  const matches = (ref) =>
    ref?.owner === analysis.owner &&
    ref.id === analysis.id &&
    ref.generation === analysis.generation;
  const axis = result.analyses.find((row) => matches(row.analysis));
  const window = result.window;
  if (
    !matches(entry.analysis) ||
    !matches(window?.analysis) ||
    axis?.nAtoms !== entry.nAtoms ||
    axis.nStructures !== entry.nStructures ||
    !Array.isArray(window.structures)
  )
    throw Error("invalid-structure");
  const { attachment } = window;
  if (attachment?.status === "unattached") throw Error("unattached");
  const prepared = (ref, frame) =>
    ref?.owner === "MolSysMT" &&
    ref.generation === analysis.generation &&
    ref.id === "chemical_states/" + frame.chemicalStateIndex;
  if (
    attachment?.status !== "attached" ||
    attachment.frames?.length !== window.structures.length ||
    !window.structures.every((row, i) => {
      const frame = attachment.frames[i];
      return (
        count(row.index) &&
        row.index < entry.nStructures &&
        frame?.analysisIndex === row.index &&
        count(frame.structureIndex) &&
        count(frame.chemicalStateIndex) &&
        frame.sourceIndex === row.sourceIndex &&
        count(row.sourceIndex) &&
        prepared(frame.preparation, frame)
      );
    })
  )
    throw Error("invalid-structure");
  checkAxes(attachment.atoms, entry.nAtoms);
  return { window, attachment, matches, prepared };
}

function checkFrame(result, entry, request) {
  const checked = checkWindow(result, entry, request);
  const { window, attachment, prepared } = checked;
  const [row] = window.structures;
  if (window.structures.length !== 1 || row.index !== request.offset)
    throw Error("invalid-structure");
  const [frame] = attachment.frames;
  return {
    ...checked,
    frame,
    row,
    matchesPreparation: (ref) => prepared(ref, frame),
  };
}

// A live check belongs to the returned page only. Resolve native relation
// indices through the compact catalogue before comparing stored atom indices.
function coordinateReadings(check, diagram, frame, atoms) {
  if (check == null) return;
  const raw = diagram.page.native.page;
  if (
    !sameField(check.frame, frame) ||
    check.method !== raw.method ||
    raw.parameters?.pbc !== false ||
    !sameField(check.measurements, raw.measurements) ||
    !sameField(check.measureUnits, raw.measure_units) ||
    !Array.isArray(check.observations) ||
    !check.observations.length ||
    check.observations.length > pageSize ||
    check.observations.length !== raw.occurrence_indices.length
  )
    throw Error("invalid-structure");
  const names = new Map(
    diagram.parents.flatMap((parent) =>
      parent.summary.provenance.h5msmAtoms.map((atom) => [
        atoms.structureAtomIndices[atom.index],
        atom.name,
      ]),
    ),
  );
  const readings = new Map();
  for (const [i, row] of check.observations.entries()) {
    const relation = raw.relation_catalog_indices.indexOf(
      raw.relation_indices[i],
    );
    if (
      relation < 0 ||
      row?.occurrenceIndex !== raw.occurrence_indices[i] ||
      row.relationIndex !== raw.relation_indices[i]
    )
      throw Error("invalid-structure");
    const [start, stop] = raw.relation_participant_offsets.slice(
      relation,
      relation + 2,
    );
    if (
      !count(start) ||
      !count(stop) ||
      start >= stop ||
      stop > raw.participant_roles.length
    )
      throw Error("invalid-structure");
    const roles = Object.create(null);
    for (let j = start; j < stop; j++) {
      const [a, b] = raw.participant_atom_offsets.slice(j, j + 2);
      roles[raw.participant_roles[j]] = raw.participant_atoms
        .slice(a, b)
        .map((index) => atoms.structureAtomIndices[index]);
    }
    if (!sameField(row.roles, roles)) throw Error("invalid-structure");
    let description =
      "Coordinates checked · Stored structure " + frame.structureIndex;
    if (raw.relation_types[relation] === "ionic_contact") {
      const pair = row.minimumPair;
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !roles.positive?.includes(pair[0]) ||
        !roles.negative?.includes(pair[1])
      )
        throw Error("invalid-structure");
      const label = (index) =>
        (names.get(index) || "Atom") + " (" + index + ")";
      description +=
        " · Closest pair (stored indices) · " + pair.map(label).join(" – ");
    }
    readings.set(row.occurrenceIndex, description);
  }
  return readings;
}

export function checkStructure(result, entry, request) {
  const { window, frame, row, attachment, matches, matchesPreparation } =
    checkFrame(result, entry, request);
  const { offset, pageOffset } = request;
  const diagram = window.diagram;
  const page = diagram?.page;
  const raw = page?.native?.page;
  if (
    !count(pageOffset) ||
    !matches(page?.analysis) ||
    page.structureIndex !== offset ||
    page.query !== undefined ||
    raw?.n_atoms !== entry.nAtoms ||
    raw.n_structures !== entry.nStructures ||
    raw.structure_source_indices?.[offset] !== row.sourceIndex ||
    raw.offset !== pageOffset ||
    raw.limit !== pageSize ||
    raw.total_count !== row.occurrenceCount ||
    raw.method !== window.method ||
    raw.source_id !== window.sourceId ||
    !sameField(raw.measure_units, window.measureUnits) ||
    !sameField(raw.parameters, window.parameters) ||
    !sameField(raw.software, window.software) ||
    !sameField(page.native.evaluationScope, window.evaluationScope) ||
    page.reader?.version !== result.reader.version ||
    raw.atom_source_indices?.length !== entry.nAtoms ||
    attachment.atoms?.sourceIndices?.length !== entry.nAtoms ||
    raw.atom_source_indices.some(
      (v, i) => v !== attachment.atoms.sourceIndices[i],
    ) ||
    !page.document.parents.every(
      (p) =>
        matchesPreparation(p.preparation) &&
        p.chemicalState === frame.preparation.id &&
        p.structure ===
          `structure ${offset} · source ${row.sourceIndex} · stored ${frame.structureIndex}`,
    ) ||
    !diagram.parents.every((p) => {
      const origin = p.summary?.provenance;
      const bindings = page.correspondence.atoms.filter(
        (a) => a.parentIndex === p.parentIndex,
      );
      return (
        origin?.frame?.analysisIndex === offset &&
        origin.frame.sourceIndex === row.sourceIndex &&
        origin.frame.structureIndex === frame.structureIndex &&
        origin.frame.chemicalStateIndex === frame.chemicalStateIndex &&
        matchesPreparation(origin.frame.preparation) &&
        origin.stateEvidence === attachment.stateEvidence &&
        origin.h5msmAtoms?.length === bindings.length &&
        origin.topologyIndices?.length === bindings.length &&
        bindings.every(
          (atom, i) =>
            count(origin.topologyIndices[i]) &&
            origin.h5msmAtoms[i].index === atom.index &&
            origin.h5msmAtoms[i].sourceIndex ===
              attachment.atoms.sourceIndices[atom.index] &&
            origin.h5msmAtoms[i].topologyIndex === origin.topologyIndices[i] &&
            origin.topologyIndices[i] ===
              attachment.atoms.topologyIndices[atom.index],
        )
      );
    }) ||
    !page.native.quantityRecordsText
  )
    throw Error("invalid-structure");
  const evaluated = raw.evaluated_structure_indices.includes(offset);
  const coverage = evaluated
    ? raw.total_count
      ? "evaluated"
      : "evaluated-empty"
    : "unevaluated";
  if (row.coverage !== coverage) throw Error("invalid-structure");
  const readings = coordinateReadings(
    window.coordinateCheck,
    diagram,
    frame,
    attachment.atoms,
  );
  return { diagram, row, frame, atoms: attachment.atoms, readings };
}

// The file and analysis fix the axes and criteria across all structures.
// Preparation and evaluated coverage can change from one frame to the next.
export function checkPageTurn(current, { diagram, atoms, frame }) {
  if (!current) return;
  const before = current.diagram.page.native.page;
  const after = diagram.page.native.page;
  const changed = (key) => !sameField(before[key], after[key]);
  if (
    !sameField(current.atoms, atoms) ||
    !sameField(current.diagram.page.analysis, diagram.page.analysis) ||
    !sameField(
      current.diagram.page.native.evaluationScope,
      diagram.page.native.evaluationScope,
    ) ||
    [
      "structure_source_indices",
      "source_id",
      "source_n_atoms",
      "source_n_structures",
      "method",
      "parameters",
      "measure_units",
      "software",
    ].some(changed)
  )
    throw Error("invalid-structure");
  checkRecords(diagram.page, current.diagram.page, "invalid-structure");
  if (current.index !== diagram.page.structureIndex) return;
  if (before.offset === after.offset) {
    if (
      changed("measurements") ||
      current.diagram.page.native.quantityRecordsText !==
        diagram.page.native.quantityRecordsText
    )
      throw Error("changed-measurements");
    if (
      !sameField(current.diagram, diagram) ||
      !sameField(current.frame, frame)
    )
      throw Error("invalid-structure");
    return;
  }

  // Windows of one structure can display different participants.
  const origin = current.diagram.parents[0].summary.provenance;
  const incoming = diagram.parents[0].summary.provenance;
  if (
    !sameField(current.frame, frame) ||
    !sameField(origin.preparationNote, incoming.preparationNote) ||
    !sameField(origin.depositedSource, incoming.depositedSource) ||
    changed("total_count") ||
    changed("evaluated_structure_indices")
  )
    throw Error("invalid-structure");
  const identities = (d) =>
    d.parents.flatMap((p) => p.summary.provenance.h5msmAtoms);
  const retained = new Map(
    identities(current.diagram).map((a) => [a.index, a]),
  );
  for (const atom of identities(diagram)) {
    if (retained.has(atom.index) && !sameField(retained.get(atom.index), atom))
      throw Error("invalid-structure");
  }
}

export function mountCatalogue({
  publish,
  prepareSession,
  describeSystemFrame,
  viewer,
  openMolecule,
  compare,
  renderMeasurements,
  inspectSummary,
  renderSummary,
  exportSummary,
  exportComparison,
  typeLabel,
  refresh,
  inspect,
}) {
  const field = (name) => document.getElementById("system-" + name);
  const input = field("file");
  const stop = field("cancel");
  const status = field("status");
  const select = field("analysis");
  const panel = field("catalogue");
  const saveSession = document.getElementById("save-session");
  let active;
  let accepted;
  let source;
  let sourceName;
  let rebuilt = false;
  let readingPage = false;
  let readingMolecule = false;
  let readingPresence = false;
  let current;
  let drawing;
  // Portable JSON, including a copy of the same diagram, has no live
  // coordinate evidence. Keep the result for the accepted object only.
  const coordinateChecks = new WeakMap();
  let visitRequest;
  const comparison = mountComparison(
    field,
    compare,
    typeLabel,
    visit,
    (page, id, options) =>
      renderMeasurements(page, id, {
        ...options,
        coordinates: coordinateChecks.get(page)?.get(id),
      }),
    () => {
      if (visitRequest && active === visitRequest) cancel("");
    },
    exportComparison,
  );
  const presence = mountPresence(
    field,
    inspectSummary,
    renderSummary,
    readPresence,
    (i, offset, occurrence) =>
      navigate(i, offset, { fromSummary: true, occurrence }),
    () => {
      if (readingPresence) cancel("");
    },
    exportSummary,
  );
  function resetFrame() {
    saveSession.hidden = true;
    viewer?.bind(null);
    current = undefined;
    comparison.show();
    presence.reset(selected());
    refresh();
  }
  function visit(target, occurrence, participant) {
    if (active || !current) return;
    if (current === target) inspect(current.diagram, occurrence, participant);
    else
      void navigate(target.index, target.offset, {
        target,
        occurrence,
        participant,
      });
  }
  async function loadModel(signal) {
    if (active || !current) throw Error("provider-busy");
    const entry = selected();
    const request = {
      analysis: entry.analysis,
      offset: current.index,
      viewer: true,
      preparation: current.frame.preparation,
    };
    const result = await readCatalogue(source, signal, request);
    signal.throwIfAborted();
    const { window, attachment, frame } = checkFrame(result, entry, request);
    return {
      model: window.viewer,
      atoms: attachment.atoms,
      frame,
      analysis: window.analysis,
    };
  }
  const index = field("index");
  const position = field("position");
  const selected = () => accepted?.analyses[select.selectedIndex];
  field("hint").textContent =
    "Choose a trusted file up to 8 MiB. Browse molecules to choose a drawing, or open a structure to see its interactions.";
  field("controls").hidden = false;

  async function readPresence(sample) {
    const entry = selected();
    if (!entry) return;
    cancel("");
    const request = { analysis: entry.analysis, presence: sample };
    const job = new AbortController();
    active = job;
    readingPresence = true;
    stop.disabled = false;
    status.textContent = "Reading temporal presence from MolSysMT…";
    const timer = setTimeout(() => {
      if (active === job) cancel(failures.get("provider-timeout"));
    }, 25000);
    try {
      const result = await readCatalogue(source, job.signal, request);
      if (active !== job) return;
      const { window } = checkWindow(result, entry, request);
      presence.accept(window, sample, current, comparison.alternate);
      document.getElementById("systems").open = false;
      status.textContent = "";
    } catch (error) {
      if (active === job) {
        status.textContent = "";
        presence.refuse(error.message, explain(error));
      }
    } finally {
      clearTimeout(timer);
      if (active === job) {
        active = null;
        readingPresence = false;
        stop.disabled = true;
      }
    }
  }

  const molecules = mountSystemMolecules(field, readMolecule, () => {
    if (readingMolecule) cancel("");
    else if (!active) status.textContent = "";
  });
  async function readMolecule(choice) {
    if (readingPage) cancel("");
    const entry = selected();
    const offset = index.valueAsNumber;
    if (
      !entry ||
      !index.reportValidity() ||
      !count(offset) ||
      offset >= entry.nStructures
    )
      return;
    cancel("");
    const request = {
      analysis: entry.analysis,
      offset,
      ...(choice
        ? {
            target: { kind: choice.target.kind, index: choice.target.index },
            preparation: choice.frame.preparation,
          }
        : { targets: true }),
    };
    const job = new AbortController();
    active = job;
    readingMolecule = true;
    stop.disabled = false;
    status.textContent = choice
      ? "Preparing molecular drawing…"
      : "Reading molecules, chains and residues…";
    const timer = setTimeout(() => {
      if (active === job) cancel(failures.get("provider-timeout"));
    }, 15000);
    let documentToOpen;
    try {
      const response = await readCatalogue(source, job.signal, request);
      if (active !== job) return;
      const { window: result, frame } = checkFrame(response, entry, request);
      if (choice) documentToOpen = molecules.receive(result, choice);
      else {
        molecules.show(result.targets, frame, result.attachment.atoms);
        document.getElementById("systems").open = false;
      }
      status.textContent = "";
    } catch (error) {
      if (active === job)
        status.textContent =
          (failures.get(error.message) ?? molecules.reason(error.message)) +
          " The current views are unchanged.";
    } finally {
      clearTimeout(timer);
      if (active === job) {
        active = null;
        readingMolecule = false;
        stop.disabled = true;
      }
    }
    if (documentToOpen) {
      const acceptedDocument = await openMolecule(documentToOpen);
      if (acceptedDocument && selected() === entry) {
        drawing = acceptedDocument;
        refresh();
      }
    }
  }

  function showCounts() {
    molecules.clear();
    const row = selected();
    drawing = undefined;
    resetFrame();
    position.textContent = "";
    field("navigation").hidden = !row?.nStructures;
    index.max = String((row?.nStructures ?? 1) - 1);
    field("range").textContent = "(0–" + index.max + ")";
    index.value = "0";
    updateButtons();
    field("identifier").textContent = row?.analysis.id ?? "";
    field("exact").hidden = !row;
    field("counts").textContent = row
      ? row.nAtoms +
        (row.nAtoms === 1 ? " atom" : " atoms") +
        " · " +
        row.nStructures +
        (row.nStructures === 1 ? " structure" : " structures")
      : accepted.interactionLayer === "empty"
        ? "The interactions layer contains no analyses."
        : "No interactions layer in this file.";
  }
  function updateButtons() {
    const i = index.valueAsNumber;
    molecules.updateFrame(i);
    field("previous").disabled = !index.validity.valid || i <= 0;
    field("next").disabled = !index.validity.valid || i >= Number(index.max);
    field("pages").hidden =
      !current || i !== current.index || current.total <= current.limit;
    field("earlier").disabled = !current?.offset;
    field("later").disabled = current?.next == null;
  }
  function resetIndex() {
    index.value = String(current?.index ?? 0);
    updateButtons();
  }
  index.oninput = () => {
    if (readingMolecule) cancel("");
    if (readingPage) {
      const typed = index.value;
      cancel("Structure request canceled.");
      index.value = typed;
    }
    updateButtons();
  };
  select.onchange = () => {
    cancel("");
    status.textContent = "";
    showCounts();
  };

  function showPage(result, atoms, frame, row, readings, revisit) {
    if (readings) coordinateChecks.set(result.page, readings);
    const i = frame.analysisIndex;
    saveSession.hidden = false;
    const raw = result.page.native.page;
    current = {
      diagram: result,
      atoms,
      frame,
      index: i,
      offset: raw.offset,
      limit: raw.limit,
      total: raw.total_count,
      next: raw.next_offset,
    };
    viewer?.bind(current, loadModel);
    const coverage =
      row.coverage === "unevaluated"
        ? "Not evaluated"
        : row.coverage === "evaluated-empty"
          ? "Evaluated · no observations"
          : `Evaluated · ${raw.total_count} observation${raw.total_count === 1 ? "" : "s"}`;
    position.textContent = `${describeSystemFrame(frame)} · ${coverage}`;
    if (raw.total_count > raw.limit)
      position.textContent += ` · Showing ${raw.offset + 1}–${raw.offset + raw.occurrence_indices.length}`;
    document.getElementById("systems").open = false;
    status.textContent = "";
    comparison.show(current);
    presence.showFrame(i, revisit?.fromSummary);
    refresh();
    if (revisit?.occurrence !== undefined)
      inspect(current.diagram, revisit.occurrence, revisit.participant);
  }

  async function navigate(i, pageOffset = 0, revisit) {
    const entry = selected();
    if (!entry || !count(i) || i >= entry.nStructures || !count(pageOffset))
      return;
    cancel("");
    const job = new AbortController();
    active = job;
    if (revisit?.target) visitRequest = job;
    readingPage = true;
    stop.disabled = false;
    index.value = String(i);
    updateButtons();
    status.textContent =
      "Reading structure " + i + " and checking measurements…";
    const timer = setTimeout(() => {
      if (active === job) cancel(failures.get("provider-timeout"));
    }, 25000);
    try {
      const request = { analysis: entry.analysis, offset: i, pageOffset };
      const response = await readCatalogue(source, job.signal, request);
      if (active !== job) return;
      const { diagram, row, frame, atoms, readings } = checkStructure(
        response,
        entry,
        request,
      );
      const candidate = { diagram, atoms, frame };
      checkPageTurn(current, candidate);
      checkPageTurn(comparison.alternate, candidate);
      presence.checkPage(diagram, atoms, frame);
      const samePage =
        revisit?.occurrence !== undefined &&
        current?.index === i &&
        current.offset === pageOffset;
      const target = revisit?.target ?? (samePage ? current : undefined);
      if (
        target &&
        (!sameField(target.diagram, diagram) || !sameField(target.atoms, atoms))
      )
        throw Error("invalid-structure");
      const result = await publish(
        diagram,
        job.signal,
        samePage
          ? { previous: current.diagram, occurrence: revisit.occurrence }
          : undefined,
      );
      if (active !== job) return;
      if (!result) throw Error("provider-busy");
      showPage(result, atoms, frame, row, readings, revisit);
    } catch (error) {
      if (active === job)
        status.textContent =
          ((error.message === "MSS-MSM-UNSUPPORTED"
            ? failures.get("unsupported-structure")
            : explain(error)) ?? "Could not verify or open this structure.") +
          " The current views are unchanged.";
    } finally {
      clearTimeout(timer);
      if (active === job) {
        active = null;
        visitRequest = undefined;
        readingPage = false;
        stop.disabled = true;
        resetIndex();
      }
    }
  }
  field("navigation").onsubmit = (event) => {
    event.preventDefault();
    void navigate(index.valueAsNumber);
  };
  field("previous").onclick = () => navigate(index.valueAsNumber - 1);
  field("next").onclick = () => navigate(index.valueAsNumber + 1);
  field("earlier").onclick = () =>
    navigate(current.index, Math.max(0, current.offset - current.limit));
  field("later").onclick = () => navigate(current.index, current.next);

  function cancel(message = "Reading canceled.") {
    viewer?.cancelPending();
    if (!active) return;
    const previous = active;
    active = null;
    if (readingPage) resetIndex();
    readingPage = false;
    readingMolecule = false;
    readingPresence = false;
    visitRequest = undefined;
    previous.abort();
    stop.disabled = true;
    status.textContent = message;
  }
  stop.onclick = () => cancel();
  field("close").onclick = () => {
    cancel();
    molecules.clear();
    panel.hidden = true;
    accepted = null;
    source = null;
    sourceName = undefined;
    drawing = undefined;
    resetFrame();
    field("navigation").hidden = true;
    field("active-file").textContent = "";
    position.textContent = "";
    select.replaceChildren();
    for (const item of [
      "name",
      "counts",
      "reader",
      "sha",
      "status",
      "identifier",
    ])
      field(item).textContent = "";
  };

  function install(
    result,
    buffer,
    name,
    selectedIndex = 0,
    newSession = false,
  ) {
    const options = result.analyses.map(
      ({ analysis }, index) =>
        new Option(
          result.analyses.length > 1
            ? `${index + 1} · ${analysis.id}`
            : analysis.id,
          analysis.id,
        ),
    );
    accepted = result;
    source = buffer;
    sourceName = name;
    rebuilt = newSession;
    field("name").textContent = name;
    field("active-file").textContent = " · " + name;
    field("reader").textContent = "MolSysMT " + result.reader.version;
    field("sha").textContent = "SHA-256 " + result.fileSha256;
    select.replaceChildren(...options);
    select.selectedIndex = selectedIndex;
    field("choice").hidden = !options.length;
    showCounts();
    panel.hidden = false;
  }

  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    cancel();
    const job = new AbortController();
    active = job;
    stop.disabled = false;
    status.textContent = "Reading " + file.name + "…";
    const timeout = setTimeout(() => {
      if (active === job) cancel(failures.get("provider-timeout"));
    }, 15_000);
    try {
      const { buffer, digest } = await sourceBytes(file, job.signal);
      const result = await readCatalogue(buffer, job.signal);
      if (active !== job) return;
      checkCatalogue(result, digest);
      install(result, buffer, file.name);
      status.textContent = "Catalogue opened.";
    } catch (error) {
      if (active === job)
        status.textContent =
          failures.get(error.message) ?? "Could not read the H5MSM catalogue.";
    } finally {
      clearTimeout(timeout);
      if (active === job) {
        active = null;
        stop.disabled = true;
      }
    }
  };
  // A session can refer to a drawing prepared at a different structure.
  // Resolve its own original frame and exact membership before linking it.
  async function replayDrawing(info, entry, read) {
    const request = {
      analysis: entry.analysis,
      offset: info.frame.analysisIndex,
    };
    const targets = { ...request, targets: true };
    const {
      window: inventory,
      frame,
      attachment,
    } = checkFrame(await read(targets), entry, targets);
    checkTargets(inventory.targets);
    const target = inventory.targets.find(
      (row) => row.kind === info.kind && row.index === info.index,
    );
    if (!target) throw Error("invalid-target");
    const draw = {
      ...request,
      target: { kind: target.kind, index: target.index },
      preparation: frame.preparation,
    };
    const { window: prepared } = checkFrame(await read(draw), entry, draw);
    return checkDrawing(prepared, { target, frame, axes: attachment.atoms });
  }

  // This path does not touch the accepted catalogue, page or summary until
  // the workspace has also prepared, verified and published its candidate.
  async function stageSession(snapshot, file, signal) {
    const { buffer, digest } = await sourceBytes(file, signal);
    if (digest !== snapshot.source.sha256)
      throw new Error("wrong-file", { cause: digest });
    const { page } = snapshot.interaction.document;
    let readerVersion;
    const read = async (request) => {
      signal.throwIfAborted();
      const result = await readCatalogue(buffer, signal, request);
      signal.throwIfAborted();
      if (
        readerVersion !== undefined &&
        result?.reader &&
        result.reader.version !== readerVersion
      )
        throw Error("reader-changed");
      return result;
    };
    const request = {
      analysis: page.analysis,
      offset: page.structureIndex,
      pageOffset: page.native.page.offset,
    };
    const result = await read(request);
    checkCatalogue(result, digest);
    readerVersion = result.reader.version;
    const selectedIndex = result.analyses.findIndex(
      (row) => row.analysis.id === page.analysis.id,
    );
    const entry = result.analyses[selectedIndex];
    if (!entry) throw Error("invalid-structure");
    const { diagram, atoms, frame, row, readings } = checkStructure(
      result,
      entry,
      request,
    );
    const fresh = snapshot.systemDrawing
      ? await replayDrawing(
          snapshot.molecular.document.provider.options.h5msm,
          entry,
          read,
        )
      : null;
    const candidate = prepareSessionReplay(
      snapshot,
      { diagram, drawing: fresh, frame },
      prepareSession,
    );
    let restoreSummary;
    if (snapshot.summary) {
      const summary = { analysis: entry.analysis, presence: snapshot.summary };
      const { window } = checkWindow(await read(summary), entry, summary);
      restoreSummary = presence.stage(window, snapshot.summary, {
        diagram,
        atoms,
        frame,
        index: page.structureIndex,
      });
    }
    const { window: unused, ...inventory } = result;
    function commit(views) {
      install(
        inventory,
        buffer,
        file.name,
        selectedIndex,
        candidate.changes.length > 0,
      );
      if (snapshot.systemDrawing)
        drawing = views.molecular.state.accepted.document;
      showPage(
        views.interaction.state.accepted.document,
        atoms,
        frame,
        row,
        readings,
      );
      resetIndex();
      restoreSummary?.(true);
      field("temporal").open = snapshot.presentation.summaryOpen;
    }
    return { ...candidate, commit };
  }
  return {
    cancel,
    get sessionFilename() {
      return rebuilt ? "new-system-session.json" : "system-session.json";
    },
    saveSession(views, presentation) {
      const { molecular, interaction } = views;
      const page = interaction.state.accepted;
      if (
        !current ||
        current.diagram !== page?.document ||
        !page.pageVerifiedByHost
      )
        throw Error("invalid-structure");
      return prepareSession({
        kind: "sketcher-system-session",
        schemaVersion: 1,
        source: {
          name: sourceName,
          sha256: accepted.fileSha256,
        },
        frame: current.frame,
        molecular: molecular.state.accepted ? molecular.exportSnapshot() : null,
        systemDrawing:
          !!drawing && drawing === molecular.state.accepted?.document,
        interaction: interaction.exportSnapshot(),
        summary: presence.request,
        presentation: {
          ...presentation,
          summaryOpen: !field("temporal").hidden && field("temporal").open,
        },
      });
    },
    async openSession(snapshot, signal) {
      cancel("");
      const reuse =
        source && accepted?.fileSha256 === snapshot.source.sha256
          ? () => new File([source], sourceName)
          : null;
      return chooseSessionSource(
        snapshot,
        signal,
        stageSession,
        explain,
        reuse,
      );
    },
    selection: comparison.selection,
    coordinates(page, id) {
      return coordinateChecks.get(page)?.get(id);
    },
    binding(molecule, diagram) {
      if (
        !current ||
        current.diagram !== diagram ||
        !drawing ||
        drawing !== molecule
      )
        return;
      return linkDrawing(drawing, current);
    },
    cancelStructure() {
      if (readingPage || readingMolecule || readingPresence)
        cancel("Structure request canceled.");
    },
    resetPosition() {
      resetFrame();
      position.textContent = "";
      updateButtons();
      if (!active) status.textContent = "";
    },
  };
}
