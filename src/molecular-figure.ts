import { showMolecularAnnotations } from "./molecular-annotations.js";
import type { MolecularScene, TextMeasurer } from "./scene.js";
import { UNKNOWN_DOUBLE_STEREO_LEGEND } from "./scene.js";
import {
  renderMolecularSvg,
  showMolecularAtomLayer,
  SVG_COLORS,
  textStyle,
} from "./svg.js";
import type { MolecularAnnotations, MolecularAtomLayer } from "./types.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";

const NS = "http://www.w3.org/2000/svg";
const printText = (value: string) =>
  value.length <= 120 ? value : value.slice(0, 119) + "…";

/** Print the complete measured drawing with a visible source and science legend. */
export function renderMolecularFigure(
  scene: MolecularScene,
  document: Document,
  measure: TextMeasurer,
  layer: MolecularAtomLayer | null,
  annotations: MolecularAnnotations | null,
): SVGSVGElement {
  const create = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string | number> = {},
  ): SVGElementTagNameMap[K] => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes))
      node.setAttribute(key, String(value));
    return node;
  };
  const { width, height } = scene.bounds;
  const pageWidth = Math.max(480, width + 48);
  const colors = SVG_COLORS[scene.theme];
  const legend = create("g", { "data-layer": "figure-legend" });
  const description: string[] = [];
  const line = (value: string, y: number, x = 24, size = 14) => {
    const label = printText(value);
    const node = create("text", { x, y, fill: colors.foreground });
    const maxWidth = pageWidth - x - 24;
    textStyle(node, size, scene.font.family);
    node.textContent = label;
    if (measure(label, size).width > maxWidth) {
      node.setAttribute("textLength", String(maxWidth));
      node.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    legend.append(node);
    description.push(label);
  };

  const title = create("title");
  title.textContent = printText(`Molecule · ${scene.documentId}`);
  line(title.textContent, 30, 24, 19);
  const drawing = renderMolecularSvg(scene, document);
  showMolecularAtomLayer(drawing, scene, layer);
  showMolecularAnnotations(drawing, scene, annotations, measure);
  for (const [key, value] of Object.entries({
    x: (pageWidth - width) / 2,
    y: 46,
    width,
    height,
  }))
    drawing.setAttribute(key, String(value));
  drawing.removeAttribute("tabindex");
  drawing.setAttribute("aria-hidden", "true");
  for (const name of ["selection", "focus", "hover"])
    drawing.querySelector(`:scope > [data-layer="${name}"]`)?.remove();

  const metadata = drawing.querySelector(":scope > metadata")!;
  metadata.textContent = JSON.stringify({
    ...JSON.parse(metadata.textContent!),
    ...(layer && { atomLayer: layer }),
    ...(annotations && { annotations }),
    figure: { scope: "complete-molecule", bounds: scene.bounds },
  });

  let y = height + 74;
  line(
    `Source ${scene.source.id} · ${scene.provider.name} ${scene.provider.version}`,
    y,
  );
  line(
    `Preparation ${scene.coverage.status} · nonphysical drawing coordinates`,
    (y += 21),
  );
  if (scene.warnings.includes("overlapping-labels"))
    line("Some atom labels overlap.", (y += 21));
  if (scene.bonds.some((bond) => bond.dative))
    line("Dative bond arrows point from donor to acceptor.", (y += 21));
  if (scene.bonds.some(({ style }) => style === "crossed-double"))
    line(UNKNOWN_DOUBLE_STEREO_LEGEND, (y += 21));
  if (scene.covalentContinuations)
    line(scene.coverage.missing.join(" · "), (y += 21), 24, 13);
  for (const cut of scene.covalentContinuations?.declaration.cuts ?? [])
    line(describeCovalentContinuation(cut), (y += 21), 24, 13);
  if (layer) {
    const range = layer.scale ? ` · ${layer.scale.domain.join(" to ")}` : "";
    line(`${layer.label} (${layer.quantity.unit})${range}`, (y += 27));
    for (const entry of layer.legend) {
      y += 21;
      legend.append(
        create("circle", { cx: 30, cy: y - 4, r: 5, fill: entry.color }),
      );
      line(entry.label, y, 43, 13);
    }
    if (layer.atoms.some((row) => row.status === "missing")) {
      y += 21;
      legend.append(
        create("circle", {
          cx: 30,
          cy: y - 4,
          r: 5,
          fill: "none",
          stroke: colors.foreground,
          "stroke-dasharray": "2 3",
        }),
      );
      line("Value unavailable", y, 43, 13);
    }
  }
  const pageHeight = y + 24;
  const desc = create("desc");
  desc.textContent = description.slice(1).join(". ");
  const figure = create("svg", {
    viewBox: `0 0 ${pageWidth} ${pageHeight}`,
    width: pageWidth,
    height: pageHeight,
    role: "img",
    "data-molsyssketcher-figure": "molecular",
  });
  figure.append(
    title,
    desc,
    metadata,
    create("rect", {
      width: pageWidth,
      height: pageHeight,
      fill: colors.background,
    }),
    drawing,
    legend,
  );
  return figure;
}
