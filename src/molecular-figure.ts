import { showMolecularAnnotations } from "./molecular-annotations.js";
import type { MolecularScene, TextMeasurer } from "./scene.js";
import {
  ENHANCED_STEREO_LEGEND,
  RADICAL_ELECTRONS_LEGEND,
  ASSIGNED_DOUBLE_STEREO_LEGEND,
  ASSIGNED_TETRAHEDRAL_STEREO_LEGEND,
  UNKNOWN_DOUBLE_STEREO_LEGEND,
  UNKNOWN_TETRAHEDRAL_STEREO_LEGEND,
} from "./scene.js";
import {
  appendFigureCaption,
  figureCaption,
  renderMolecularSvg,
  showMolecularAtomLayer,
  SVG_COLORS,
} from "./svg.js";
import type { MolecularAnnotations, MolecularAtomLayer } from "./types.js";
import { describeCovalentContinuation } from "./covalent-continuations.js";

const NS = "http://www.w3.org/2000/svg";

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
  let y = 30;
  const line = (value: string, x = 24, size = 14) => {
    const label = figureCaption(value);
    y = appendFigureCaption(legend, label, measure, {
      x,
      y,
      size,
      maxWidth: pageWidth - x - 24,
      color: colors.foreground,
      family: scene.font.family,
    });
    description.push(label);
  };

  const title = create("title");
  const fromSystem = Object.hasOwn(scene.provider.options, "h5msm");
  title.textContent = figureCaption(
    `Molecule · ${fromSystem ? scene.context.molecule.id : scene.documentId}`,
  );
  line(title.textContent, 24, 19);
  const drawingTop = y + 16;
  const drawing = renderMolecularSvg(scene, document);
  showMolecularAtomLayer(drawing, scene, layer);
  const key = showMolecularAnnotations(drawing, scene, annotations, measure);
  for (const [key, value] of Object.entries({
    x: (pageWidth - width) / 2,
    y: drawingTop,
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

  y = height + drawingTop + 28;
  line(
    `Source ${scene.source.id} · ${scene.provider.name} ${scene.provider.version}`,
  );
  const detail = (label: string, size = 14) => {
    y += 21;
    line(label, 24, size);
  };
  detail(
    `Preparation ${scene.coverage.status} · nonphysical drawing coordinates`,
  );
  if (fromSystem)
    detail(
      `H5MSM · ${scene.context.structure} · ${scene.context.chemicalState.replace("chemical_states/", "chemical state ")}`,
    );
  if (scene.warnings.includes("overlapping-labels"))
    detail("Some atom labels overlap.");
  for (const entry of key) detail("Annotation · " + entry);
  // An authored arrow may sit beside a dative bond. Identify its exact
  // direction and distinguish a region's anchors from enclosed bystanders.
  for (const mark of annotations?.marks ?? []) {
    if (mark.kind === "arrow")
      detail(`Annotation arrow · ${mark.from} → ${mark.to}`);
    if (mark.kind === "region")
      detail("Region anchors · " + mark.atomIds.join(", "));
  }
  if (scene.bonds.some((bond) => bond.dative))
    detail("Dative bond arrows point from donor to acceptor.");
  if (scene.bonds.some(({ assignedDoubleStereo }) => assignedDoubleStereo))
    detail(ASSIGNED_DOUBLE_STEREO_LEGEND);
  if (
    scene.atoms.some(
      ({ assignedTetrahedralStereo }) => assignedTetrahedralStereo,
    )
  )
    detail(ASSIGNED_TETRAHEDRAL_STEREO_LEGEND);
  if (scene.bonds.some(({ style }) => style === "crossed-double"))
    detail(UNKNOWN_DOUBLE_STEREO_LEGEND);
  if (
    scene.bonds.some(({ unknownTetrahedralAtoms }) => unknownTetrahedralAtoms)
  )
    detail(UNKNOWN_TETRAHEDRAL_STEREO_LEGEND);
  if (scene.atoms.some(({ radicalElectrons }) => radicalElectrons))
    detail(RADICAL_ELECTRONS_LEGEND);
  if (scene.stereoGroups) detail(ENHANCED_STEREO_LEGEND);
  if (scene.covalentContinuations)
    detail(scene.coverage.missing.join(" · "), 13);
  for (const cut of scene.covalentContinuations?.declaration.cuts ?? [])
    detail(describeCovalentContinuation(cut), 13);
  if (layer) {
    const hasValues = layer.quantity.record !== null;
    const range =
      hasValues && layer.scale ? ` · ${layer.scale.domain.join(" to ")}` : "";
    y += 27;
    line(`${layer.label} (${layer.quantity.unit})${range}`);
    if (hasValues) {
      for (const entry of layer.legend) {
        y += 21;
        legend.append(
          create("circle", { cx: 30, cy: y - 4, r: 5, fill: entry.color }),
        );
        line(entry.label, 43, 13);
      }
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
      line(
        hasValues
          ? "Value unavailable"
          : "No values available for the depicted atoms",
        43,
        13,
      );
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
