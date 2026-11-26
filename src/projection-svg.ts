import type { InteractionDiagram } from "./interaction-diagram.js";
import { SVG_COLORS, textStyle } from "./svg.js";
import type { Theme } from "./scene.js";

const NS = "http://www.w3.org/2000/svg";

export const CARTESIAN_PANEL = Object.freeze({ width: 480, height: 198 });

/** Render the owner-supplied XY positions with the same scale along both axes. */
export function renderInteractionProjectionSvg(
  diagram: InteractionDiagram,
  document: Document,
  theme: Theme = "light",
): SVGSVGElement | null {
  const projection = diagram.cartesianProjection;
  if (!projection) return null;
  const { width, height } = CARTESIAN_PANEL;
  const create = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string | number>,
  ) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes))
      node.setAttribute(key, String(value));
    return node;
  };
  const { foreground, background } = SVG_COLORS[theme];
  const root = create("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": `Physical Cartesian XY projection in nanometers, frame ${projection.sourceFrame}`,
    "data-layer": "physical-projection",
  });
  const label = (text: string, x: number, y: number, size = 12) => {
    const node = create("text", { x, y, fill: foreground });
    textStyle(node, size);
    node.textContent = text;
    root.append(node);
  };
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    root.append(
      create("line", { x1, y1, x2, y2, stroke: foreground, opacity: 0.65 }),
    );

  const metadata = create("metadata", {});
  metadata.textContent = JSON.stringify(projection);
  root.append(
    metadata,
    create("rect", {
      x: 1,
      y: 1,
      width: width - 2,
      height: height - 2,
      rx: 6,
      fill: background,
      stroke: foreground,
      "stroke-opacity": 0.35,
    }),
  );
  label("Physical source projection · XY (nm)", 12, 20, 15);
  label(
    `Frame ${projection.sourceFrame} · chemical state ${projection.chemicalStateIndex} · rotation ${projection.angleDegrees}°`,
    12,
    38,
  );

  // Fit the display only. The owner has already produced all physical coordinates.
  const xExtent = Math.max(
    0.35,
    ...projection.points.map(({ coordinatesNm }) => Math.abs(coordinatesNm[0])),
  );
  const yExtent = Math.max(
    0.25,
    ...projection.points.map(({ coordinatesNm }) => Math.abs(coordinatesNm[1])),
  );
  const scale = Math.min(164 / xExtent, 41 / yExtent);
  const centerX = width / 2,
    centerY = 105;
  line(22, centerY, width - 22, centerY);
  line(centerX, 53, centerX, 156);
  label("X", width - 19, centerY + 4);
  label("Y", centerX + 6, 58);
  const increment = scale > 400 ? 0.1 : scale > 80 ? 0.25 : 1;
  const bar = scale * increment;
  line(24, 173, 24 + bar, 173);
  line(24, 169, 24, 177);
  line(24 + bar, 169, 24 + bar, 177);
  label(`${increment} nm`, 24, 190);
  projection.points.forEach(
    ({ sourceIndex, coordinatesNm: [x, y, depth] }, index) => {
      const cx = centerX + x * scale,
        cy = centerY - y * scale;
      const point = create("circle", {
        cx,
        cy,
        r: 4,
        fill: theme === "dark" ? "#79cdd7" : "#167a88",
        "data-source-atom": sourceIndex,
      });
      const title = create("title", {});
      title.textContent = `Source atom ${sourceIndex} · (${[x, y, depth].map((v) => v.toFixed(3)).join(", ")}) nm · Z is depth`;
      point.append(title);
      root.append(point);
      label(String(sourceIndex), cx + 6, cy + (index % 2 ? -6 : 13));
    },
  );
  return root;
}
