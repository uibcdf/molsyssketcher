import { SketcherError } from "./diagnostics.js";
import { expandRect, unionRects } from "./geometry.js";
import type { Point, Rect } from "./geometry.js";
import type { MolecularScene, SceneAtom, TextMeasurer } from "./scene.js";
import {
  ENHANCED_STEREO_LEGEND,
  RADICAL_ELECTRONS_LEGEND,
  UNKNOWN_DOUBLE_STEREO_LEGEND,
  UNKNOWN_TETRAHEDRAL_STEREO_LEGEND,
  validateFontFamily,
} from "./scene.js";
import type { MolecularAtomLayer } from "./types.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";

const SVG_NS = "http://www.w3.org/2000/svg";
let serial = 0;
export const SVG_COLORS = Object.freeze({
  light: Object.freeze({
    background: "#ffffff",
    foreground: "#17212b",
    selection: "#0868c9",
  }),
  dark: Object.freeze({
    background: "#15202b",
    foreground: "#f1f5f9",
    selection: "#78bfff",
  }),
});

export interface AtomOutlineStyle {
  readonly radius: number;
  readonly padding: number;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dash: string;
}

export function renderAtomOutline(
  document: Document,
  scene: MolecularScene,
  atom: SceneAtom,
  style: AtomOutlineStyle,
  offset: Point = { x: 0, y: 0 },
): SVGElement {
  const boxes = scene.glyphs
    .filter(({ displayId }) => displayId === atom.displayId)
    .map(({ box }) => box);
  const box = boxes.length
    ? expandRect(unionRects(boxes), style.padding)
    : null;
  const outline = document.createElementNS(SVG_NS, box ? "rect" : "circle");
  const geometry = box
    ? { ...box, x: box.x + offset.x, y: box.y + offset.y, rx: 2 }
    : {
        cx: atom.position.x + offset.x,
        cy: atom.position.y + offset.y,
        r: style.radius,
      };
  for (const [key, value] of Object.entries({
    ...geometry,
    fill: "none",
    stroke: style.stroke,
    "stroke-width": style.strokeWidth,
    "stroke-dasharray": style.dash,
    "data-atom-outline": atom.semanticId,
  }))
    outline.setAttribute(key, String(value));
  return outline;
}

const cssFontFamily = (family: string) =>
  family === "sans-serif" ? family : `"${family}"`;

export function textStyle(
  text: SVGTextElement,
  size: number,
  family = "sans-serif",
): void {
  for (const [name, value] of Object.entries({
    "font-family": cssFontFamily(family),
    "font-size": `${size}px`,
    "font-weight": "400",
    "font-style": "normal",
    "font-kerning": "normal",
    "text-rendering": "geometricPrecision",
    "letter-spacing": "0px",
    "word-spacing": "0px",
    "text-transform": "none",
    "text-anchor": "start",
    "dominant-baseline": "alphabetic",
    stroke: "none",
  }))
    text.style.setProperty(name, value, "important");
}

/** Bound visible captions. Exact source values remain in figure metadata. */
export function figureCaption(value: string): string {
  const visible =
    value.length <= 512
      ? value
      : value.slice(0, 511).replace(/[\uD800-\uDBFF]$/, "") + "…";
  return visible.replace(/\s+/gu, " ").trim();
}

/** Print measured legend text and return the last occupied baseline. */
export function appendFigureCaption(
  legend: SVGGElement,
  label: string,
  measure: TextMeasurer,
  style: {
    x: number;
    y: number;
    size: number;
    maxWidth: number;
    color: string;
    family?: string;
  },
): number {
  const { x, size, maxWidth, color, family } = style;
  let { y } = style;
  const doc = legend.ownerDocument;
  const node = doc.createElementNS(SVG_NS, "text");
  node.setAttribute("x", String(x));
  node.setAttribute("y", String(y));
  node.setAttribute("fill", color);
  textStyle(node, size, family);
  const fits = (text: string) => {
    const bounds = measure(text.trimEnd(), size);
    return bounds.width + Math.max(0, bounds.x) <= maxWidth;
  };
  if (fits(label)) node.textContent = label;
  else {
    const units =
      typeof Intl.Segmenter === "function"
        ? Array.from(
            new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
              label,
            ),
            ({ segment }) => segment,
          )
        : Array.from(label);
    const spacing = Math.ceil(size * 1.35);
    for (let start = 0; start < units.length; ) {
      let end = start + 1;
      let upper = units.length;
      while (end < upper) {
        const middle = Math.ceil((end + upper) / 2);
        if (fits(units.slice(start, middle).join(""))) end = middle;
        else upper = middle - 1;
      }
      if (end < units.length) {
        const space = units.lastIndexOf(" ", end - 1);
        if (space > start) end = space + 1;
      }
      const row = doc.createElementNS(SVG_NS, "tspan");
      row.setAttribute("x", String(x));
      row.setAttribute("y", String(y));
      row.textContent = units.slice(start, end).join("");
      node.append(row);
      start = end;
      if (start < units.length) y += spacing;
    }
  }
  legend.append(node);
  return y;
}

/** Expose the live keyboard target alongside the static drawing description. */
export function setSvgKeyboardTarget(
  svg: SVGSVGElement,
  label: string | null,
  selection: string | null = null,
) {
  const description = svg.querySelector(":scope > desc")!;
  const update = (attr: string, text: string | null) => {
    let node = svg.querySelector(`:scope > desc[data-${attr}]`);
    if (text === null) {
      node?.remove();
      return null;
    }
    if (!node) {
      node = svg.ownerDocument.createElementNS(SVG_NS, "desc");
      node.id = `${description.id}-${attr}`;
      node.setAttribute(`data-${attr}`, "");
      svg.append(node);
    }
    node.textContent = text;
    return node.id;
  };
  const focusId = update("keyboard-target", label && `Focused ${label}.`);
  const selectionId = update(
    "selection-target",
    selection && `Selected ${selection}.`,
  );
  svg.setAttribute(
    "aria-describedby",
    [focusId, description.id, selectionId].filter(Boolean).join(" "),
  );
}

export interface BrowserTextMeasurer {
  readonly ready: Promise<void>;
  readonly measure: TextMeasurer;
  readonly loadText?: (text: string) => Promise<void>;
  dispose(): void;
}

/** Actual SVG glyph bounds in the browser; no estimated character widths. */
export function createBrowserTextMeasurer(
  document: Document,
  family = "sans-serif",
): BrowserTextMeasurer {
  validateFontFamily(family);
  if (!document.fonts?.load || !document.documentElement)
    throw new SketcherError(
      "unsupported-feature",
      "This browser lacks the required SVG/font surface.",
    );
  const root = document.createElementNS(SVG_NS, "svg");
  root.dataset.molsyssketcherMeasurement = "true";
  root.setAttribute("aria-hidden", "true");
  root.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none";
  const node = document.createElementNS(SVG_NS, "text");
  node.setAttribute("x", "0");
  node.setAttribute("y", "0");
  root.append(node);
  (document.body ?? document.documentElement).append(root);
  const cache = new Map<string, Rect>();
  let disposed = false;
  const declared = family !== "sans-serif";
  const load = async (text: string) => {
    const faces = await document.fonts.load(
      `18px ${cssFontFamily(family)}`,
      text,
    );
    if (declared && !faces.length)
      throw new SketcherError(
        "unsupported-feature",
        "The declared browser font could not be loaded.",
      );
  };
  const ready = load("CHNO0123456789+-");
  void ready.catch(() => undefined);
  return {
    ready,
    ...(declared && {
      async loadText(text: string) {
        if (text) await load(text);
        cache.clear();
      },
    }),
    measure(text, size) {
      if (disposed)
        throw new SketcherError(
          "disposed",
          "The text measurer has been disposed.",
        );
      const key = `${size}:${text}`;
      const cached = cache.get(key);
      if (cached) return cached;
      textStyle(node, size, family);
      node.textContent = text;
      const box = node.getBBox();
      const result = Object.freeze({
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      });
      if (cache.size >= 512) cache.delete(cache.keys().next().value!);
      cache.set(key, result);
      return result;
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        cache.clear();
        root.remove();
      }
    },
  };
}

/** Project a complete immutable scene; text is always inserted as text nodes. */
export function renderMolecularSvg(
  scene: MolecularScene,
  document: Document,
): SVGSVGElement {
  const colors = SVG_COLORS[scene.theme],
    prefix = `mss-svg-${++serial}`;
  const create = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string> = {},
  ): SVGElementTagNameMap[K] => {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes))
      element.setAttribute(key, value);
    return element;
  };
  const bounds = scene.bounds;
  const root = create("svg", {
    viewBox: `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`,
    width: "100%",
    height: "100%",
    preserveAspectRatio: "xMidYMid meet",
    role: "group",
    tabindex: "0",
    "aria-labelledby": `${prefix}-title`,
    "aria-describedby": `${prefix}-description`,
    "data-molsyssketcher-view": "molecular",
    "data-scene-generation": String(scene.generation),
  });
  root.style.display = "block";
  root.style.background = colors.background;
  root.style.overflow = "hidden";
  const title = create("title", { id: `${prefix}-title` });
  title.textContent = `Molecule ${scene.documentId}: ${scene.atoms.length} atoms, ${scene.bonds.length} bonds.`;
  const description = create("desc", { id: `${prefix}-description` });
  description.textContent = `Read-only molecular drawing. When pointer navigation is enabled, drag to pan and wheel to zoom at the cursor. Arrow keys move between atoms and bonds; Enter selects; Escape clears selection. W/A/S/D pan; +/- zoom; Home fits the molecule. Preparation: ${scene.coverage.status}. ${scene.coverage.missing.join("; ")}`;
  if (scene.warnings.includes("overlapping-labels"))
    description.textContent +=
      " Some labels overlap. Use the keyboard to inspect exact atoms.";
  const continuations = scene.covalentContinuations?.declaration;
  if (continuations)
    description.textContent +=
      " Open covalent links end at bars. Select an attached atom to read its source linkage.";
  const dativeBonds = scene.bonds.flatMap((bond) =>
    bond.dative ? [{ bondId: bond.semanticId, ...bond.dative }] : [],
  );
  if (dativeBonds.length)
    description.textContent +=
      " Dative bond arrows point from donor to acceptor.";
  const assignedDoubleStereoBonds = scene.bonds.flatMap(
    ({ semanticId, assignedDoubleStereo }) =>
      assignedDoubleStereo
        ? [{ bondId: semanticId, assignment: assignedDoubleStereo }]
        : [],
  );
  if (assignedDoubleStereoBonds.length)
    description.textContent +=
      " Select a double bond to read its assigned stereochemistry.";
  const unknownDoubleStereoBonds = scene.bonds
    .filter(({ style }) => style === "crossed-double")
    .map(({ semanticId }) => semanticId);
  if (unknownDoubleStereoBonds.length)
    description.textContent += ` ${UNKNOWN_DOUBLE_STEREO_LEGEND}`;
  const unknownTetrahedralStereoBonds = scene.bonds.flatMap(
    ({ semanticId, unknownTetrahedralAtoms }) =>
      unknownTetrahedralAtoms
        ? [{ bondId: semanticId, atomIds: unknownTetrahedralAtoms }]
        : [],
  );
  if (unknownTetrahedralStereoBonds.length)
    description.textContent += ` ${UNKNOWN_TETRAHEDRAL_STEREO_LEGEND}`;
  const assignedTetrahedralAtoms = scene.atoms.flatMap(
    ({ semanticId, assignedTetrahedralStereo }) =>
      assignedTetrahedralStereo
        ? [{ atomId: semanticId, assignment: assignedTetrahedralStereo }]
        : [],
  );
  if (assignedTetrahedralAtoms.length)
    description.textContent +=
      " Select an atom to read its assigned tetrahedral CIP descriptor.";
  const radicalAtoms = scene.atoms.flatMap(
    ({ semanticId, radicalElectrons }) =>
      radicalElectrons ? [{ atomId: semanticId, radicalElectrons }] : [],
  );
  if (radicalAtoms.length)
    description.textContent += ` ${RADICAL_ELECTRONS_LEGEND}`;
  if (scene.stereoGroups)
    description.textContent += ` ${ENHANCED_STEREO_LEGEND}`;
  const atomMapNumbers = scene.atoms.flatMap(({ semanticId, atomMapNumber }) =>
    atomMapNumber ? [{ atomId: semanticId, atomMapNumber }] : [],
  );
  const metadata = create("metadata");
  metadata.textContent = JSON.stringify({
    schemaVersion: 1,
    kind: "molsyssketcher-figure-context",
    documentId: scene.documentId,
    source: scene.source,
    context: scene.context,
    provider: scene.provider,
    depictionGeneration: scene.depictionGeneration,
    sceneGeneration: scene.generation,
    coordinates: "nonphysical-drawing",
    coverage: scene.coverage,
    ...(continuations && { covalentContinuations: continuations }),
    ...(dativeBonds.length && { dativeBonds }),
    ...(assignedDoubleStereoBonds.length && { assignedDoubleStereoBonds }),
    ...(assignedTetrahedralAtoms.length && { assignedTetrahedralAtoms }),
    ...(unknownDoubleStereoBonds.length && { unknownDoubleStereoBonds }),
    ...(unknownTetrahedralStereoBonds.length && {
      unknownTetrahedralStereoBonds,
    }),
    ...(radicalAtoms.length && { radicalAtoms }),
    ...(scene.stereoGroups && { stereoGroups: scene.stereoGroups }),
    ...(atomMapNumbers.length && { atomMapNumbers }),
    font: scene.font,
    ...(scene.labelLayout && { labelLayout: scene.labelLayout }),
    theme: scene.theme,
    warnings: scene.warnings,
  });
  root.append(title, description, metadata);
  const definitions = create("defs"),
    mask = create("mask", {
      id: `${prefix}-labels`,
      maskUnits: "userSpaceOnUse",
      maskContentUnits: "userSpaceOnUse",
      x: String(bounds.x),
      y: String(bounds.y),
      width: String(bounds.width),
      height: String(bounds.height),
    });
  mask.style.maskType = "luminance";
  mask.append(
    create("rect", {
      x: String(bounds.x),
      y: String(bounds.y),
      width: String(bounds.width),
      height: String(bounds.height),
      fill: "white",
    }),
  );
  for (const glyph of scene.glyphs)
    mask.append(
      create("rect", {
        x: String(glyph.mask.x),
        y: String(glyph.mask.y),
        width: String(glyph.mask.width),
        height: String(glyph.mask.height),
        fill: "black",
        "data-label-mask": glyph.displayId,
      }),
    );
  definitions.append(mask);
  root.append(definitions);
  const background = create("rect", {
    x: String(bounds.x),
    y: String(bounds.y),
    width: String(bounds.width),
    height: String(bounds.height),
    fill: colors.background,
    "data-layer": "background",
  });
  background.style.pointerEvents = "none";
  root.append(background);
  const chemical = create("g", {
    mask: `url(#${prefix}-labels)`,
    "data-layer": "chemical-bonds",
  });
  chemical.style.pointerEvents = "none";
  for (const bond of scene.bonds) {
    const group = create("g", {
      "data-bond-id": bond.semanticId,
      "data-display-id": bond.displayId,
      "data-bond-style": bond.style,
    });
    for (const primitive of bond.primitives) {
      let element: SVGElement;
      if (primitive.kind === "line") {
        const [a, b] = primitive.points;
        element = create("line", {
          x1: String(a!.x),
          y1: String(a!.y),
          x2: String(b!.x),
          y2: String(b!.y),
        });
      } else
        element = create(primitive.kind, {
          points: primitive.points.map((p) => `${p.x},${p.y}`).join(" "),
        });
      element.setAttribute("stroke", colors.foreground);
      element.setAttribute(
        "fill",
        primitive.kind === "polygon" ? colors.foreground : "none",
      );
      element.setAttribute(
        "stroke-width",
        primitive.kind === "polygon" ? "0" : String(scene.strokeWidth),
      );
      element.setAttribute("stroke-linecap", "round");
      element.setAttribute("stroke-linejoin", "round");
      group.append(element);
    }
    chemical.append(group);
  }
  root.append(chemical);
  if (scene.covalentContinuations) {
    const { declaration, strokes } = scene.covalentContinuations;
    const layer = create("g", {
      "data-layer": "external-covalent-continuations",
      "pointer-events": "none",
      mask: `url(#${prefix}-labels)`,
      stroke: colors.selection,
      "stroke-width": String(scene.strokeWidth),
      "stroke-linecap": "round",
    });
    for (const [index, cut] of declaration.cuts.entries()) {
      const { from, to, cap } = strokes[index]!;
      const node = create("g", {
        "data-source-bond-index": String(cut.sourceBondIndex),
        "data-retained-atom-id": cut.atomId,
      });
      const label = create("title");
      label.textContent = describeCovalentContinuation(cut);
      node.append(label);
      for (const [a, b] of [[from, to], cap] as const)
        node.append(
          create("line", {
            x1: String(a.x),
            y1: String(a.y),
            x2: String(b.x),
            y2: String(b.y),
          }),
        );
      layer.append(node);
    }
    root.append(layer);
  }
  const labels = create("g", { "data-layer": "chemical-labels" });
  labels.style.pointerEvents = "none";
  for (const glyph of scene.glyphs) {
    const text = create("text", {
      x: String(glyph.x),
      y: String(glyph.y),
      fill: colors.foreground,
      "data-atom-id": glyph.semanticId,
      ...(glyph.stereoGroup && { "data-stereo-group": glyph.stereoGroup }),
      "data-display-id": glyph.displayId,
    });
    textStyle(text, glyph.fontSize, scene.font.family);
    text.textContent = glyph.text;
    labels.append(text);
  }
  root.append(
    labels,
    create("g", {
      "data-layer": "selection",
      "aria-hidden": "true",
      "pointer-events": "none",
    }),
    create("g", {
      "data-layer": "focus",
      "aria-hidden": "true",
      "pointer-events": "none",
    }),
    create("g", {
      "data-layer": "hover",
      "aria-hidden": "true",
      "pointer-events": "none",
    }),
  );
  return root;
}

/** Overlay supplied marks beneath chemical geometry without altering hit testing. */
export function showMolecularAtomLayer(
  svg: SVGSVGElement,
  scene: MolecularScene,
  layer: MolecularAtomLayer | null,
): void {
  const previous = svg.querySelector(
    ':scope > [data-layer="scientific-atoms"]',
  );
  if (layer === null) {
    previous?.remove();
    return;
  }
  const document = svg.ownerDocument;
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("data-layer", "scientific-atoms");
  group.setAttribute("aria-hidden", "true");
  group.setAttribute("pointer-events", "none");
  const rows = new Map(layer.atoms.map((row) => [row.displayId, row]));
  const colors = new Map(layer.legend.map(({ id, color }) => [id, color]));
  const stops = layer.scale
    ? layer.legend.map(({ color }) =>
        [1, 3, 5].map((start) =>
          Number.parseInt(color.slice(start, start + 2), 16),
        ),
      )
    : null;
  for (const { displayId, position } of scene.atoms) {
    const row = rows.get(displayId)!;
    const missing = row.status === "missing";
    let color: string = SVG_COLORS[scene.theme].foreground;
    if (!missing)
      color =
        row.fraction === undefined
          ? colors.get(row.category)!
          : `rgb(${stops![0]!.map((start, i) => Math.round(start + (stops![1]![i]! - start) * row.fraction!)).join(", ")})`;
    const mark = document.createElementNS(SVG_NS, "circle");
    for (const [key, value] of Object.entries({
      cx: position.x,
      cy: position.y,
      r: 10,
      fill: missing ? "none" : color,
      "fill-opacity": 0.18,
      stroke: color,
      "stroke-width": 2,
      "stroke-dasharray": missing ? "2 3" : "none",
      "data-layer-display-id": displayId,
      "data-status": row.status,
    }))
      mark.setAttribute(key, String(value));
    group.append(mark);
  }
  if (previous) previous.replaceWith(group);
  else
    svg.querySelector(':scope > [data-layer="chemical-bonds"]')!.before(group);
}
