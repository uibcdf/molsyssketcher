import type {
  InteractionDiagramScene,
  DiagramText,
  InteractionDiagramPick,
} from "./interaction-scene.js";
import { interactionTypeLabel } from "./interaction-scene.js";
import {
  appendFigureCaption,
  figureCaption,
  renderAtomOutline,
  renderMolecularSvg,
  showMolecularAtomLayer,
  SVG_COLORS,
  textStyle,
} from "./svg.js";
import type { AtomOutlineStyle } from "./svg.js";
import type { InteractionNotes } from "./interaction-notes.js";
import type { InteractionAtomLayers } from "./interaction-atom-layers.js";
import type {
  InteractionPharmacophore,
  ObservedFeatureFamily,
} from "./interaction-pharmacophore.js";

import {
  inspectInteractionDiagram,
  participantLabels,
} from "./interaction-inspection.js";
import type { InteractionDiagramInspection } from "./interaction-inspection.js";
import {
  getInteractionObservationMeasurements,
  getInteractionPageStatus,
  describeInteractionLimits,
  describeInteractionMeasurementField,
  describeAromaticContactCriteria,
  describeInteractionChemicalStates,
} from "./interaction-page.js";
import type { TextMeasurer } from "./scene.js";
import {
  ENHANCED_STEREO_LEGEND,
  ASSIGNED_DOUBLE_STEREO_LEGEND,
  ASSIGNED_TETRAHEDRAL_STEREO_LEGEND,
  UNKNOWN_DOUBLE_STEREO_LEGEND,
  UNKNOWN_TETRAHEDRAL_STEREO_LEGEND,
  RADICAL_ELECTRONS_LEGEND,
} from "./scene.js";
import { describeInteractionPeptides } from "./interaction-peptide.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";
import { inspectNonbondedEnergy } from "./interaction-energy.js";
import type { InteractionMembership } from "./interaction-topology.js";
import {
  CARTESIAN_PANEL,
  renderInteractionProjectionSvg,
} from "./projection-svg.js";

const NS = "http://www.w3.org/2000/svg";
type DiagramAtomBinding = Pick<
  InteractionMembership["atoms"][number],
  "parentIndex" | "atomId"
>;

function renderFragmentAtomOutlines(
  document: Document,
  scene: InteractionDiagramScene,
  bindings: readonly DiagramAtomBinding[],
  style: AtomOutlineStyle,
): SVGElement[] {
  return bindings.flatMap(({ parentIndex, atomId }) => {
    const fragment = scene.fragments.find(
      (item) => item.parentIndex === parentIndex,
    );
    if (!fragment?.scene || fragment.summary) return [];
    const atom = fragment.scene.atoms.find(
      ({ semanticId }) => semanticId === atomId,
    );
    if (!atom) return [];
    const outline = renderAtomOutline(
      document,
      fragment.scene,
      atom,
      style,
      fragment.offset,
    );
    outline.dataset.parentIndex = String(parentIndex);
    return [outline];
  });
}
let serial = 0;

function svgElements(document: Document) {
  return <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string> = {},
  ) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, value);
    return node;
  };
}

const SYMBOLS: Readonly<Record<string, string>> = {
  geometric_contact: "M-4-3v6m8-6v6m-8-3h8",
  nonbonded_potential: "M-5 2h3l2-4 2 4h3",
  ionic_contact: "M-5 0h4m-2-2v4m4-2h4",
  pi_pi: "M-5 0l2-3h3l2 3-2 3h-3z M2 0l2-3h2l2 3-2 3h-2z",
  cation_pi: "M-6 0h4m-2-2v4 M0 0l2-3h3l2 3-2 3h-3z",
  hbond: "M-5 0h2m2 0h2m2 0h2m-2-2 2 2-2 2",
  water_bridge: "M-5 0h2l3-4 3 4-3 4-3-4m6 0h2",
};
function interactionGlyph(
  document: Document,
  type: string,
  x: number,
  y: number,
  color: string,
): SVGPathElement {
  const path = document.createElementNS(NS, "path");
  for (const [key, value] of Object.entries({
    d: Object.hasOwn(SYMBOLS, type) ? SYMBOLS[type]! : "M0-4l4 4-4 4-4-4z",
    transform: `translate(${x} ${y})`,
    "data-interaction-symbol": type,
    "aria-hidden": "true",
    "pointer-events": "none",
    stroke: color,
    "stroke-width": "1.25",
    "stroke-linecap": "round",
    fill: "none",
  }))
    path.setAttribute(key, value);
  return path;
}

export function showInteractionAtomLayers(
  svg: SVGSVGElement,
  scene: InteractionDiagramScene,
  layers: InteractionAtomLayers | null,
): void {
  const byParent = new Map(
    layers?.layers.map(({ parentIndex, layer }) => [parentIndex, layer]),
  );
  const molecules = svg.querySelector(
    ':scope > [data-layer="molecular-fragments"]',
  )!;
  for (const fragment of scene.fragments) {
    if (!fragment.scene || fragment.summary) continue;
    const nested = molecules.querySelector<SVGSVGElement>(
      `:scope > svg[data-parent-index="${fragment.parentIndex}"]`,
    )!;
    showMolecularAtomLayer(
      nested,
      fragment.scene,
      byParent.get(fragment.parentIndex) ?? null,
    );
  }
}

const FEATURE_SYMBOLS: Record<ObservedFeatureFamily, string> = {
  hydrophobicity: "M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0Z",
  "hb donor": "M0-7L7 5H-7Z",
  "hb acceptor": "M0-6L6 0L0 6L-6 0Z",
  "aromatic ring": "M-6-3L0-7L6-3V3L0 7L-6 3Z",
  "positive charge": "M-10 0H10M0-10V10",
  "negative charge": "M-9 0H9",
};

function featureMark(
  document: Document,
  kind: ObservedFeatureFamily,
  x: number,
  y: number,
  color: string,
  hypothesis = false,
): SVGPathElement {
  return svgElements(document)("path", {
    d: `${FEATURE_SYMBOLS[kind]}${hypothesis ? " M-12-8v-4h4m16 0h4v4m0 16v4h-4m-16 0h-4v-4" : ""}`,
    transform: `translate(${x} ${y})`,
    stroke: color,
    "stroke-width": "1.5",
    "stroke-linejoin": "round",
    fill: "none",
  });
}

export function showInteractionPharmacophore(
  svg: SVGSVGElement,
  scene: InteractionDiagramScene,
  layer: InteractionPharmacophore | null,
): void {
  svg.querySelector("[data-pharmacophore-display]")?.remove();
  if (!layer) return;
  const index = layer.target.parentIndex;
  const fragment = scene.fragments.find(
    ({ parentIndex }) => parentIndex === index,
  );
  if (!fragment?.scene || fragment.summary) return;
  const nested = svg.querySelector<SVGSVGElement>(
    `:scope > [data-layer="molecular-fragments"] > svg[data-parent-index="${index}"]`,
  )!;
  const byAtom = new Map(
    fragment.scene.atoms.map((atom) => [atom.semanticId, atom.position]),
  );
  const bySource = new Map(
    scene.document.page.correspondence.atoms
      .filter(({ parentIndex }) => parentIndex === index)
      .map(({ sourceIndex, atomId }) => [sourceIndex, byAtom.get(atomId)]),
  );
  const document = svg.ownerDocument;
  const hypothesis =
    layer.schemaVersion === 2 && layer.display === "hypothesis";
  const group = svgElements(document)("g", {
    "data-layer": hypothesis ? "hypothesis-sites" : "observed-features",
    "data-pharmacophore-display": hypothesis ? "hypothesis" : "observed",
    "aria-hidden": "true",
    "pointer-events": "none",
  });
  const color = hypothesis
    ? scene.theme === "dark"
      ? "#ffe492"
      : "#8a5300"
    : scene.theme === "dark"
      ? "#e9a8ff"
      : "#84269d";
  layer.native.payload.inventory.features.forEach((feature, ordinal) => {
    const points = feature.geometry_atom_indices.flatMap((atom) => {
      const point = bySource.get(atom);
      return point ? [point] : [];
    });
    if (!points.length) return;
    // The glyph locates visible atom anchors in schematic space. Native physical
    // centers, directions and normals remain available in the retained inventory.
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    const mark = featureMark(document, feature.kind, x, y, color, hypothesis);
    mark.setAttribute("data-feature-ordinal", String(ordinal));
    mark.setAttribute("data-feature-family", feature.kind);
    mark.setAttribute(
      "data-anchor-coverage",
      points.length === feature.geometry_atom_indices.length
        ? "complete"
        : "partial",
    );
    if (points.length !== feature.geometry_atom_indices.length)
      mark.setAttribute("stroke-dasharray", "2 2");
    group.append(mark);
  });
  if (group.childElementCount)
    nested
      .querySelector(':scope > [data-layer="chemical-bonds"]')!
      .before(group);
}

/** Render the accepted scene; all source/user labels remain text nodes. */
export function renderInteractionDiagramSvg(
  scene: InteractionDiagramScene,
  document: Document,
): SVGSVGElement {
  const create = svgElements(document);
  const colors = SVG_COLORS[scene.theme],
    accent = scene.theme === "dark" ? "#79cdd7" : "#167a88",
    muted = scene.theme === "dark" ? "#b9cbd5" : "#516574";
  const prefix = `mss-interactions-${++serial}`,
    b = scene.bounds;
  const root = create("svg", {
    viewBox: `${b.x} ${b.y} ${b.width} ${b.height}`,
    width: "100%",
    height: "100%",
    preserveAspectRatio: "xMidYMid meet",
    role: "group",
    tabindex: "0",
    "aria-labelledby": `${prefix}-title`,
    "aria-describedby": `${prefix}-description`,
    "data-molsyssketcher-view": "interactions",
    "data-scene-generation": String(scene.generation),
  });
  root.style.display = "block";
  root.style.background = colors.background;
  root.style.touchAction = "none";
  const title = create("title", { id: `${prefix}-title` });
  title.textContent = `${scene.document.composition.mode}: ${scene.observations.length} displayed / ${scene.topology.observations.length} retained native observations.`;
  if (scene.topology.partial)
    title.textContent += ` ${scene.document.page.native.page.total_count} in the original query.`;
  const description = create("desc", { id: `${prefix}-description` });
  description.textContent = `Read-only schematic interaction diagram. When pointer navigation is enabled, drag to pan and wheel to zoom at the cursor. W/A/S/D pan, +/- zoom, Home fits. Arrow keys choose native observations, roles and fragment summaries; Enter or Space selects; Escape clears. Displayed observations retain every participant; lengths are nonphysical. Coverage: ${scene.topology.coverage}${scene.topology.partial ? ", partial page" : ""}. Native measurement columns retain their units. Method: ${scene.document.page.native.page.method}.`;
  if (scene.routeQuality.status !== "clear")
    description.textContent +=
      " Connections may overlap or cross. Use the role rows to inspect each complete connection.";
  if (getInteractionPageStatus(scene.document.page) === "window-empty")
    description.textContent +=
      " The native query includes observations outside this retained window.";
  if (scene.topology.observations.length && !scene.observations.length)
    description.textContent +=
      " The display filter hides all retained observations.";
  if (
    scene.fragments.some((fragment) =>
      fragment.scene?.bonds.some(({ style }) => style === "crossed-double"),
    )
  )
    description.textContent += ` ${UNKNOWN_DOUBLE_STEREO_LEGEND}`;
  if (
    scene.fragments.some((fragment) =>
      fragment.scene?.bonds.some(
        ({ unknownTetrahedralAtoms }) => unknownTetrahedralAtoms,
      ),
    )
  )
    description.textContent += ` ${UNKNOWN_TETRAHEDRAL_STEREO_LEGEND}`;
  if (
    scene.fragments.some(
      (fragment) => !fragment.summary && fragment.scene?.stereoGroups,
    )
  )
    description.textContent += ` ${ENHANCED_STEREO_LEGEND}`;
  const metadata = create("metadata");
  const inspection = inspectInteractionDiagram(scene);
  metadata.textContent = JSON.stringify({
    schemaVersion: 1,
    kind: "molsyssketcher-interaction-figure-context",
    documentId: scene.document.id,
    sceneGeneration: scene.generation,
    analysis: scene.document.page.analysis,
    parents: scene.document.page.document.parents,
    composition: scene.document.composition,
    groups: scene.document.groups,
    method: scene.document.page.native.page.method,
    parameters: scene.document.page.native.page.parameters,
    producer: scene.document.page.native.page.software,
    reader: scene.document.page.reader,
    structureIndex: scene.document.page.structureIndex,
    sourceStructureIndex: inspection.sourceStructureIndex,
    systemFrame: inspection.systemFrame,
    coverage: scene.topology.coverage,
    evaluationScope: scene.document.page.native.evaluationScope,
    partial: scene.topology.partial,
    pagination: {
      offset: scene.document.page.native.page.offset,
      limit: scene.document.page.native.page.limit,
      total: scene.document.page.native.page.total_count,
    },
    measureUnits: scene.document.page.native.page.measure_units,
    quantities: "opaque",
    inspection,
    filter: scene.filter,
    layout: scene.layout,
    pins: scene.pins,
    presentation: scene.presentation,
    routing: scene.routing,
    routeQuality: scene.routeQuality,
    coordinates: "nonphysical-drawing",
    theme: scene.theme,
    depictions: inspection.depictions,
    ...(scene.document.cartesianProjection && {
      cartesianProjection: scene.document.cartesianProjection,
    }),
  });
  root.append(
    title,
    description,
    metadata,
    create("rect", {
      x: String(b.x),
      y: String(b.y),
      width: String(b.width),
      height: String(b.height),
      fill: colors.background,
      "data-layer": "background",
    }),
  );
  const text = (glyph: DiagramText, fill: string = colors.foreground) => {
    const element = create("text", {
      x: String(glyph.x),
      y: String(glyph.y),
      fill,
    });
    textStyle(element, glyph.fontSize);
    element.textContent = glyph.text;
    return element;
  };
  const frame = create("g", { "data-layer": "parent-frames" });
  for (const fragment of scene.fragments) {
    const box = fragment.box;
    const group = create("g", {
      "data-parent-index": String(fragment.parentIndex),
      "data-parent-detail": fragment.scene
        ? fragment.summary
          ? "summary"
          : "chemical"
        : "source-summary",
    });
    group.append(
      create("rect", {
        x: String(box.x),
        y: String(box.y),
        width: String(box.width),
        height: String(box.height),
        rx: "12",
        fill: colors.background,
        stroke: muted,
        "stroke-width": "1",
      }),
      text(fragment.title),
    );
    if (fragment.summary) {
      group.setAttribute("data-summary-id", fragment.summary.id);
      const info = create("title");
      const parent = scene.document.parents.find(
        (p) => p.parentIndex === fragment.parentIndex,
      )!;
      info.textContent =
        "summary" in parent
          ? `${fragment.title.text}. Chemical detail unavailable: ${parent.summary.reason}. Exact native source membership remains inspectable.`
          : `${fragment.title.text}. ${fragment.summary.title.text}. Chemical detail is summarized; every native role remains available. Expand this exact parent to restore its prepared chemistry.`;
      group.append(text(fragment.summary.title, muted), info);
    }
    frame.append(group);
  }
  root.append(frame);
  const edges = create("g", { "data-layer": "native-connections" });
  if (
    scene.fragments.some(
      ({ summary, scene }) => !summary && scene?.glyphs.length,
    )
  ) {
    const defs = create("defs"),
      maskId = `${prefix}-chemical-labels`,
      extent = {
        x: String(b.x),
        y: String(b.y),
        width: String(b.width),
        height: String(b.height),
      },
      mask = create("mask", {
        id: maskId,
        maskUnits: "userSpaceOnUse",
        ...extent,
      });
    mask.style.maskType = "luminance";
    mask.append(create("rect", { ...extent, fill: "white" }));
    for (const f of scene.fragments.filter((f) => !f.summary))
      for (const g of f.scene?.glyphs ?? [])
        mask.append(
          create("rect", {
            x: String(g.mask.x + f.offset.x),
            y: String(g.mask.y + f.offset.y),
            width: String(g.mask.width),
            height: String(g.mask.height),
            fill: "black",
          }),
        );
    defs.append(mask);
    root.append(defs);
    edges.setAttribute("mask", `url(#${maskId})`);
  }
  edges.style.pointerEvents = "none";
  for (const incidence of scene.incidences) {
    const line = create("polyline", {
      points: incidence.route.map((p) => `${p.x},${p.y}`).join(" "),
      fill: "none",
      stroke: accent,
      "stroke-width": "1.5",
      "stroke-dasharray": "4 4",
      "data-incidence-id": incidence.id,
      "data-role": incidence.member.role,
      "data-constituents": String(incidence.member.atoms.length),
    });
    edges.append(line);
  }
  root.append(edges);
  const molecules = create("g", { "data-layer": "molecular-fragments" });
  for (const fragment of scene.fragments.filter((f) => !f.summary)) {
    if (!fragment.scene) continue;
    const nested = renderMolecularSvg(fragment.scene, document),
      box = fragment.scene.bounds;
    nested.dataset.parentIndex = String(fragment.parentIndex);
    nested.setAttribute("x", String(box.x + fragment.offset.x));
    nested.setAttribute("y", String(box.y + fragment.offset.y));
    nested.setAttribute("width", String(box.width));
    nested.setAttribute("height", String(box.height));
    nested.setAttribute("tabindex", "-1");
    nested.style.setProperty("width", `${box.width}px`, "important");
    nested.style.setProperty("height", `${box.height}px`, "important");
    nested.style.background = "transparent";
    nested
      .querySelector('[data-layer="background"]')!
      .setAttribute("fill", "none");
    molecules.append(nested);
  }
  root.append(molecules);
  const atoms = create("g", {
    "data-layer": "participant-anchors",
    "pointer-events": "none",
  });
  const anchorStyle = {
    radius: 7,
    padding: 2,
    stroke: accent,
    strokeWidth: 1,
    dash: "2 2",
  };
  for (const incidence of scene.incidences) {
    const group = create("g", { "data-incidence-id": incidence.id });
    group.append(
      ...renderFragmentAtomOutlines(
        document,
        scene,
        incidence.member.atoms,
        anchorStyle,
      ),
    );
    if (incidence.visibleAtoms.length > 1)
      group.append(
        create("circle", {
          cx: String(incidence.anchor.x),
          cy: String(incidence.anchor.y),
          r: "3",
          fill: accent,
        }),
      );
    atoms.append(group);
  }
  root.append(atoms);
  const cards = create("g", { "data-layer": "native-observations" });
  for (const observation of scene.observations) {
    const box = observation.box,
      group = create("g", { "data-observation-id": observation.id });
    const detail = create("title");
    const native = scene.topology.observations.find(
      (o) => o.id === observation.id,
    )!;
    const measurements = getInteractionObservationMeasurements(
      scene.document.page,
      native.occurrenceIndex,
    )!;
    const values = measurements.map(
      ({ field, value, unit }) =>
        `${field.replaceAll("_", " ")} ${value} ${unit}`,
    );
    detail.textContent = `${interactionTypeLabel(native.interactionType)}. ${native.participants.length} roles. Evidence: ${native.evidence.replaceAll("_", " ")}. Original occurrence ${native.occurrenceIndex}, relation ${native.relationIndex}. ${values.join("; ")}`;
    group.append(
      create("rect", {
        x: String(box.x),
        y: String(box.y),
        width: String(box.width),
        height: String(box.height),
        rx: "10",
        fill: colors.background,
        stroke: observation.known ? accent : muted,
        "stroke-width": "1.5",
      }),
      text(observation.title),
      interactionGlyph(
        document,
        native.interactionType,
        box.x + box.width - 10,
        box.y + 19,
        observation.known ? accent : muted,
      ),
      detail,
    );
    for (const incidence of scene.incidences.filter(
      (i) => i.observationId === observation.id,
    )) {
      const row = create("g", { "data-incidence-id": incidence.id });
      const info = create("title");
      info.textContent = `${incidence.member.role}: ${incidence.member.atoms.length} constituent atom(s); original relation ${incidence.member.relationIndex}.`;
      row.append(
        create("circle", {
          cx: String(incidence.route[0]!.x),
          cy: String(incidence.route[0]!.y),
          r: "3",
          fill: accent,
        }),
        text(incidence.label, muted),
        info,
      );
      group.append(row);
    }
    cards.append(group);
  }
  for (const group of scene.groups) {
    const box = group.box;
    const node = create("g", { "data-group-id": group.id });
    node.append(
      create("rect", {
        x: String(box.x),
        y: String(box.y),
        width: String(box.width),
        height: String(box.height),
        rx: "8",
        fill: colors.background,
        stroke: accent,
      }),
      text(group.title, accent),
    );
    cards.append(node);
  }
  root.append(cards);
  const header = create("g", { "data-layer": "diagram-header" });
  scene.header.forEach((t) => header.append(text(t, muted)));
  root.append(header);
  root.append(
    create("g", {
      "data-layer": "diagram-selection",
      "pointer-events": "none",
      "aria-hidden": "true",
    }),
    create("g", {
      "data-layer": "diagram-focus",
      "pointer-events": "none",
      "aria-hidden": "true",
    }),
  );
  return root;
}

/** Each column is a native occurrence, even when several share a relation.
 * Leave room for font substitution when a printed SVG moves to another host.
 * Never shorten a number, split its digits or print just part of the sample. */
function appendMeasurementTable(
  legend: SVGGElement,
  visible: InteractionDiagramInspection["observations"],
  measure: TextMeasurer,
  pageWidth: number,
  color: string,
  y: number,
): number | null {
  const fields = visible[0]!.measurements;
  if (fields.length * visible.length > 128) return null;
  const labels = fields.map(
    ({ field, unit }) =>
      `${describeInteractionMeasurementField(field)} (${unit})`,
  );
  if (
    labels.some((s) => s !== figureCaption(s)) ||
    new Set(labels).size !== labels.length
  )
    return null;
  const columns = visible.map(
    ({ occurrenceIndex, relationIndex, measurements }) => ({
      occurrence: "Occurrence " + occurrenceIndex,
      relation: "Relation " + relationIndex,
      values: measurements.map(({ value }) => String(value)),
    }),
  );
  const width = (text: string) => {
    const box = measure(text, 13);
    return box.width + Math.max(0, box.x);
  };
  const fieldWidth = Math.ceil(Math.max(140, ...labels.map(width)) * 1.1) + 24;
  const numericWidth =
    Math.ceil(
      Math.max(
        ...columns.flatMap(({ occurrence, relation, values }) =>
          [occurrence, relation, ...values].map(width),
        ),
      ) * 1.1,
    ) + 24;
  const perBlock = Math.floor((pageWidth - 48 - fieldWidth) / numericWidth);
  if (perBlock < 1) return null;

  const create = svgElements(legend.ownerDocument);
  for (let start = 0; start < columns.length; start += perBlock) {
    const group = create("g", { "data-layer": "measurement-table" });
    const block = columns.slice(start, start + perBlock);
    const right = (i: number) => 24 + fieldWidth + (i + 1) * numericWidth - 8;
    const cell = (label: string, column?: number) => {
      const node = create("text", {
        x: String(column === undefined ? 32 : right(column)),
        y: String(y),
        fill: color,
      });
      textStyle(node, 13);
      if (column !== undefined)
        node.style.setProperty("text-anchor", "end", "important");
      node.textContent = label;
      group.append(node);
    };
    const stripe = (height: number, opacity: string) =>
      group.append(
        create("rect", {
          x: "24",
          y: String(y - 16),
          width: String(fieldWidth + block.length * numericWidth),
          height: String(height),
          fill: color,
          opacity,
        }),
      );
    y += 30;
    stripe(38, "0.1");
    block.forEach(({ occurrence }, i) => cell(occurrence, i));
    y += 17;
    cell("Measurement (unit)");
    block.forEach(({ relation }, i) => cell(relation, i));
    labels.forEach((label, row) => {
      y += 22;
      if (row % 2) stripe(22, "0.05");
      cell(label);
      block.forEach(({ values }, i) => cell(values[row]!, i));
    });
    legend.append(group);
  }
  return y;
}

/** Place the whole accepted drawing and a visible source legend on one SVG page. */
export function renderInteractionFigure(
  scene: InteractionDiagramScene,
  document: Document,
  measure: TextMeasurer,
  atomLayers: InteractionAtomLayers | null,
  pharmacophore: InteractionPharmacophore | null,
  pageVerifiedByHost: boolean,
  draftContext?: "historical",
  authorNotes: InteractionNotes | null = null,
): SVGSVGElement {
  const create = svgElements(document);
  const { width, height } = scene.bounds;
  const pageWidth = Math.max(760, width + 48);
  const figures = inspectInteractionDiagram(scene);
  const colors = SVG_COLORS[scene.theme];
  const title = create("title");
  const description = create("desc");
  title.textContent = figureCaption(
    `Interaction diagram · ${scene.document.id}`,
  );
  const print = create("g", { "data-layer": "figure-legend" });
  let y = 30;
  function line(label: string, x: number, size: number) {
    y = appendFigureCaption(print, figureCaption(label), measure, {
      x,
      y,
      size,
      maxWidth: pageWidth - x - 24,
      color: colors.foreground,
    });
  }
  line(title.textContent, 24, 19);
  const warning =
    "Unverified page measurements · check the original quantity records before use.";
  const hasMeasurements = Object.values(
    scene.document.page.native.page.measurements,
  ).some((values) => values.length > 0);
  if (!pageVerifiedByHost && hasMeasurements) {
    y += 18;
    line(warning, 24, 15);
  }
  if (draftContext === "historical") {
    y += 16;
    line("Historical interactions · original molecular context", 24, 14);
  }
  const drawingTop = y + 16;
  const diagram = renderInteractionDiagramSvg(scene, document);
  if (atomLayers) showInteractionAtomLayers(diagram, scene, atomLayers);
  if (pharmacophore)
    showInteractionPharmacophore(diagram, scene, pharmacophore);
  for (const [key, value] of Object.entries({
    x: (pageWidth - width) / 2,
    y: drawingTop,
    width,
    height,
  })) {
    diagram.setAttribute(key, String(value));
    if (key === "width" || key === "height")
      diagram.style.setProperty(key, `${value}px`);
  }
  diagram.removeAttribute("tabindex");
  diagram.querySelectorAll("[tabindex]").forEach((target) => {
    target.removeAttribute("tabindex");
  });
  diagram.setAttribute("aria-hidden", "true");
  const metadata = diagram.querySelector(":scope > metadata")!;
  metadata.textContent = JSON.stringify({
    ...JSON.parse(metadata.textContent!),
    ...(atomLayers && { atomLayers }),
    ...(pharmacophore && { pharmacophore }),
    figure: {
      scope: "complete-visible-diagram",
      ...(authorNotes && { authorNotes }),
      bounds: scene.bounds,
      ...(draftContext === "historical" && { draftContext }),
    },
  });
  const projection = renderInteractionProjectionSvg(
    scene.document,
    document,
    scene.theme,
  );
  if (projection) {
    projection.setAttribute(
      "x",
      String((pageWidth - CARTESIAN_PANEL.width) / 2),
    );
    projection.setAttribute("y", String(height + drawingTop + 13));
  }
  y = height + drawingTop + 31 + (projection ? CARTESIAN_PANEL.height + 12 : 0);
  line("Legend and source scope", 24, 16);
  const visible = figures.observations.filter((o) => o.visible);
  for (const type of new Set(visible.map((o) => o.interactionType))) {
    y += 21;
    print.append(
      interactionGlyph(document, type, 30, y - 4, colors.foreground),
    );
    const name = interactionTypeLabel(type);
    line(name === "Unknown interaction" ? `${name} (${type})` : name, 45, 14);
  }
  const { pagination, coverage, structureIndex, display, method } = figures;
  const physical = Object.entries(figures.quantities.measureUnits).map(
    ([field, unit]) => `${field.replaceAll("_", " ")} (${unit})`,
  );
  const details = [
    `${display.visibleCount} shown of ${display.retainedCount} retained · ${pagination.total} in native query · frame ${structureIndex} · ${coverage}`,
    ...(display.hiddenOccurrenceIndices.length
      ? ["SVG metadata includes observations hidden by the filter."]
      : []),
    `Method: ${method}`,
    ...figures.scope,
    describeInteractionChemicalStates(scene.document.page),
    "Schematic connection lengths are nonphysical. The figure retains the exact source criteria and scope.",
    ...describeInteractionPeptides(scene.document),
  ];
  if (
    scene.fragments.some((fragment) =>
      fragment.scene?.bonds.some((bond) => bond.dative),
    )
  )
    details.push("Dative bond arrows point from donor to acceptor.");
  if (
    scene.fragments.some(
      ({ summary, scene: fragment }) =>
        !summary &&
        fragment?.bonds.some(
          ({ assignedDoubleStereo }) => assignedDoubleStereo,
        ),
    )
  )
    details.push(ASSIGNED_DOUBLE_STEREO_LEGEND);
  if (
    scene.fragments.some(
      ({ summary, scene: fragment }) =>
        !summary &&
        fragment?.atoms.some(
          ({ assignedTetrahedralStereo }) => assignedTetrahedralStereo,
        ),
    )
  )
    details.push(ASSIGNED_TETRAHEDRAL_STEREO_LEGEND);
  if (
    scene.fragments.some((fragment) =>
      fragment.scene?.bonds.some(({ style }) => style === "crossed-double"),
    )
  )
    details.push(UNKNOWN_DOUBLE_STEREO_LEGEND);
  if (
    scene.fragments.some((fragment) =>
      fragment.scene?.bonds.some(
        ({ unknownTetrahedralAtoms }) => unknownTetrahedralAtoms,
      ),
    )
  )
    details.push(UNKNOWN_TETRAHEDRAL_STEREO_LEGEND);
  if (
    scene.fragments.some(
      (fragment) =>
        !fragment.summary &&
        fragment.scene?.atoms.some(({ radicalElectrons }) => radicalElectrons),
    )
  )
    details.push(RADICAL_ELECTRONS_LEGEND);
  if (
    scene.fragments.some(
      (fragment) => !fragment.summary && fragment.scene?.stereoGroups,
    )
  )
    details.push(ENHANCED_STEREO_LEGEND);
  for (const fragment of scene.fragments)
    if (!fragment.summary && fragment.scene?.covalentContinuations) {
      details.push(
        `${fragment.title.text} · ${fragment.scene.coverage.missing.join(" · ")}`,
      );
      for (const cut of fragment.scene.covalentContinuations.declaration.cuts)
        details.push(
          `${fragment.title.text} · ${describeCovalentContinuation(cut)}`,
        );
    }
  const notes = new Set<string>();
  for (const parent of scene.document.parents)
    if ("summary" in parent) {
      const { h5msmAtoms, preparationNote } = parent.summary.provenance;
      if (h5msmAtoms && typeof preparationNote === "string")
        notes.add(preparationNote);
      details.push(`${parent.label} · ${parent.summary.reason}`);
    }
  details.push(...notes);
  const parameters: unknown = scene.document.page.native.page.parameters;
  const nativeCriteria =
    describeInteractionLimits(scene.document.page) ??
    describeAromaticContactCriteria(scene.document.page);
  if (nativeCriteria) details.splice(2, 0, nativeCriteria);
  if (
    method === "molsysmt.structure.get_contacts" &&
    parameters &&
    typeof parameters === "object" &&
    "profile" in parameters &&
    parameters.profile === "paired_heavy_atoms" &&
    "cutoff_nm" in parameters &&
    typeof parameters.cutoff_nm === "number"
  )
    details.splice(
      2,
      0,
      `Cutoff ${parameters.cutoff_nm} nm · paired heavy atoms · geometric proximity`,
    );
  if (figures.query)
    details.splice(
      2,
      0,
      `Native atom query: ${figures.query.mode.replaceAll("_", " ")} · ${figures.query.atomIndices.length} selected atom indices`,
    );
  const energy = inspectNonbondedEnergy(scene.document);
  if (energy)
    details.splice(
      2,
      0,
      "MolSysMT · OpenMM Reference · NonbondedForce / NoCutoff",
      `E(A ∪ B) − E(A) − E(B) · source atoms A ${energy.sourceAtomIndices[0]}, B ${energy.sourceAtomIndices[1]} · state ${energy.chemicalState}`,
      `Cross-set potential · ${energy.value === 0 ? "0" : energy.value.toPrecision(7)} ${energy.unit} · ${energy.exclusion === "excluded" ? "explicit pair exclusion" : "standard pair terms"}`,
    );
  for (const text of details) {
    y += 21;
    line(text, 24, 13);
  }
  let tablePrinted = false;
  if (visible.length && hasMeasurements) {
    const heading = pageVerifiedByHost
      ? "Visible measurements · Page quantities verified by host"
      : "Visible measurements · Page quantities unverified";
    y += 28;
    line(heading, 24, 16);
    details.push(heading);
    const bottom = appendMeasurementTable(
      print,
      visible,
      measure,
      pageWidth,
      colors.foreground,
      y,
    );
    if (bottom === null) {
      const notice =
        "The complete table does not fit. Filter the observations or inspect the original measurements in the SVG metadata.";
      y += 22;
      line(notice, 24, 13);
      details.push(notice);
    } else {
      y = bottom;
      tablePrinted = true;
    }
  } else if (display.status === "filtered-empty" && display.retainedCount) {
    const notice = "The filter hides all retained observations.";
    y += 22;
    line(notice, 24, 13);
    details.push(notice);
  }
  details.push(...physical);
  if (!tablePrinted)
    for (const text of physical) {
      y += 21;
      line(text, 24, 13);
    }
  if (visible.length) {
    const heading = "Visible participants · occurrence and role";
    y += 28;
    line(heading, 24, 16);
    details.push(heading);
    for (const row of visible) {
      const name =
        "Occurrence " +
        row.occurrenceIndex +
        " · " +
        interactionTypeLabel(row.interactionType);
      y += 24;
      line(name, 24, 14);
      details.push(name);
      for (const member of row.participants) {
        const role =
          member.participantIndex + " · " + member.role.replaceAll("_", " ");
        const atoms = participantLabels(scene, member.atoms);
        // Keep each atom in a group addressable even when the combined
        // label would exceed the caption limit.
        for (const [position, atom] of atoms.entries()) {
          const prefix =
            atoms.length === 1
              ? role
              : role + " · atom " + (position + 1) + " of " + atoms.length;
          const label = prefix + " · " + atom;
          y += 21;
          line(label, 40, 13);
          const entry = print.lastElementChild!;
          entry.setAttribute("data-occurrence", String(row.occurrenceIndex));
          entry.setAttribute(
            "data-participant",
            String(member.participantIndex),
          );
          entry.setAttribute("data-atom-position", String(position));
          details.push(label);
        }
      }
    }
  }
  if (authorNotes) {
    const notes = authorNotes.notes.filter((note) =>
      display.visibleOccurrenceIndices.includes(note.occurrenceIndex),
    );
    const heading =
      "Author notes · " +
      notes.length +
      " visible of " +
      authorNotes.notes.length +
      " retained";
    y += 28;
    line(heading, 24, 16);
    details.push(heading);
    for (const note of notes) {
      const row = visible.find(
        (o) => o.occurrenceIndex === note.occurrenceIndex,
      )!;
      const member =
        note.participantIndex === null
          ? null
          : row.participants[note.participantIndex]!;
      const anchor =
        "Occurrence " +
        note.occurrenceIndex +
        (member
          ? " · " +
            member.participantIndex +
            " · " +
            member.role.replaceAll("_", " ")
          : " · whole contact");
      y += 24;
      line(anchor, 24, 14);
      y += 21;
      line(note.text, 40, 13);
      const entry = print.lastElementChild!;
      entry.setAttribute("data-author-note", String(note.occurrenceIndex));
      if (member)
        entry.setAttribute(
          "data-note-participant",
          String(member.participantIndex),
        );
      details.push(anchor, note.text);
    }
  }
  if (pharmacophore) {
    const { evaluated_families, coverage } = pharmacophore.native.payload;
    const model =
      pharmacophore.schemaVersion === 2 &&
      pharmacophore.display === "hypothesis"
        ? pharmacophore.hypothesis
        : null;
    const heading = model
      ? "PharmacophoreMT reference hypothesis · schematic site anchors"
      : "PharmacophoreMT observed features · schematic atom anchors";
    y += 27;
    line(heading, 24, 14);
    details.push(heading);
    for (const family of evaluated_families) {
      const count = coverage[family]!.count;
      const legend = `${family} · ${count || "evaluated empty"}`;
      y += 21;
      if (count)
        print.append(
          featureMark(
            document,
            family,
            34,
            y - 4,
            colors.foreground,
            model !== null,
          ),
        );
      line(legend, 52, 13);
      details.push(legend);
    }
    const notes = model
      ? [
          `Positional radii · ${[...new Set(model.sites.map(({ radiusNm }) => radiusNm))].sort((a, b) => a - b).join(", ")} nm`,
          `Orientation threshold · ${model.directionTolerance.value}° for directed donor vectors and unoriented ring normals`,
          "Corner marks identify constraints. Dashed marks have missing drawing anchors. Physical geometry and criteria are retained in metadata.",
        ]
      : [
          "Dashed marks have missing drawing anchors. Native 3D geometry is retained in metadata. Tolerance is unavailable for this inventory.",
        ];
    for (const note of notes) {
      y += 21;
      line(note, 24, 13);
      details.push(note);
    }
  }
  if (atomLayers?.schemaVersion === 2) {
    const { surface } = atomLayers;
    const lines = [
      "BindingMT · Shrake–Rupley surface calculation",
      `Probe ${surface.probeRadiusNm} nm · ${surface.spherePoints} sphere points · supplied atom inventory`,
      ...surface.sides.map(
        ({ parentIndex, areaNm2 }) =>
          `${scene.document.parents[parentIndex]!.label} · ${areaNm2.toPrecision(6)} nm²`,
      ),
    ];
    for (const text of lines) {
      y += 21;
      line(text, 24, 13);
    }
    details.push(...lines);
  }
  const layer = atomLayers?.layers[0]?.layer;
  if (layer) {
    y += 27;
    const domain = layer.scale ? ` · ${layer.scale.domain.join(" to ")}` : "";
    const label = `${layer.label} (${layer.quantity.unit})${domain}`;
    details.push(label);
    line(label, 24, 14);
    for (const entry of layer.legend) {
      y += 21;
      print.append(
        create("rect", {
          x: "25",
          y: String(y - 10),
          width: "11",
          height: "11",
          fill: entry.color,
        }),
      );
      line(entry.label, 45, 13);
    }
  }
  if (!pageVerifiedByHost && hasMeasurements) details.push(warning);
  description.textContent = details.map(figureCaption).join(". ");
  const pageHeight = y + 24;
  const figure = create("svg", {
    viewBox: `0 0 ${pageWidth} ${pageHeight}`,
    width: String(pageWidth),
    height: String(pageHeight),
    role: "img",
    "data-molsyssketcher-figure": "interactions",
  });
  figure.append(
    title,
    description,
    metadata,
    create("rect", {
      width: String(pageWidth),
      height: String(pageHeight),
      fill: colors.background,
    }),
    diagram,
    ...(projection ? [projection] : []),
    print,
  );
  return figure;
}

export function drawDiagramIndicator(
  root: SVGSVGElement,
  scene: InteractionDiagramScene,
  pick: InteractionDiagramPick | null,
  role: "selection" | "focus",
): void {
  const layer = root.querySelector(`[data-layer="diagram-${role}"]`)!;
  layer.replaceChildren();
  if (!pick) return;
  const incidences =
    pick.kind === "molecular"
      ? []
      : scene.incidences.filter((i) =>
          pick.kind === "participant"
            ? i.id === pick.visualId
            : pick.kind === "observation"
              ? i.observationId === pick.visualId
              : pick.kind === "parent-summary"
                ? i.member.atoms.some((a) => a.parentIndex === pick.parentIndex)
                : i.nodeId === pick.visualId,
        );
  const traceMask = root
    .querySelector('[data-layer="native-connections"]')!
    .getAttribute("mask");
  for (const incidence of incidences) {
    const line = root.ownerDocument.createElementNS(NS, "polyline");
    for (const [key, value] of Object.entries({
      points: incidence.route.map((p) => `${p.x},${p.y}`).join(" "),
      fill: "none",
      stroke: SVG_COLORS[scene.theme].selection,
      "stroke-width": role === "focus" ? "3" : "4",
      "stroke-dasharray": role === "focus" ? "2 2" : "none",
      ...(traceMask && { mask: traceMask }),
      "data-incidence-id": incidence.id,
    }))
      line.setAttribute(key, value);
    layer.append(line);
  }
  let bindings: DiagramAtomBinding[] = incidences.flatMap(
    ({ member }) => member.atoms,
  );
  // A highlighted route can overlap other routes. Mark its exact row even
  // on cards with repeated roles, and the whole card for an observation.
  const box =
    pick.kind === "participant"
      ? incidences[0]?.row
      : pick.kind === "observation"
        ? scene.observations.find((o) => o.id === pick.visualId)?.box
        : pick.kind === "group"
          ? scene.groups.find((g) => g.id === pick.visualId)?.box
          : null;
  if (box && "visualId" in pick) {
    const outline = root.ownerDocument.createElementNS(NS, "rect");
    const color = SVG_COLORS[scene.theme].selection;
    const row = pick.kind === "participant";
    for (const [key, value] of Object.entries({
      ...box,
      rx: row ? 4 : 9,
      stroke: color,
      "stroke-width": row ? 2 : 3,
      "stroke-dasharray": role === "focus" ? "3 2" : "none",
      fill: color,
      "fill-opacity": row && role === "selection" ? 0.09 : 0,
      "data-target-outline": pick.visualId,
    }))
      outline.setAttribute(key, String(value));
    layer.append(outline);
  }
  if (pick.kind === "molecular") {
    const { parentIndex, molecular } = pick;
    if (molecular.kind === "atom")
      bindings = [{ parentIndex, atomId: molecular.semanticId }];
    else {
      const fragment = scene.fragments.find(
        (item) => item.parentIndex === parentIndex,
      )?.scene;
      const bond = fragment?.bonds.find(
        ({ semanticId }) => semanticId === molecular.semanticId,
      );
      bindings =
        fragment?.atoms
          .filter(({ displayId }) => bond?.atoms.includes(displayId))
          .map(({ semanticId: atomId }) => ({ parentIndex, atomId })) ?? [];
    }
  }
  for (const f of scene.fragments.filter(
    (f) =>
      f.summary &&
      ((pick.kind === "parent-summary" && pick.parentIndex === f.parentIndex) ||
        incidences.some((i) =>
          i.member.atoms.some((a) => a.parentIndex === f.parentIndex),
        )),
  )) {
    const outline = root.ownerDocument.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({
      x: f.box.x,
      y: f.box.y,
      width: f.box.width,
      height: f.box.height,
      rx: 12,
      fill: "none",
      stroke: SVG_COLORS[scene.theme].selection,
      "stroke-width": 3,
      "data-summary-parent-index": f.parentIndex,
    }))
      outline.setAttribute(k, String(v));
    layer.append(outline);
  }
  layer.append(
    ...renderFragmentAtomOutlines(root.ownerDocument, scene, bindings, {
      radius: role === "focus" ? 11 : 9,
      padding: role === "focus" ? 6 : 4,
      stroke: SVG_COLORS[scene.theme].selection,
      strokeWidth: 2,
      dash: role === "focus" ? "2 2" : "none",
    }),
  );
}
