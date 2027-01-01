import { SketcherError } from "./diagnostics.js";
import { distanceBetweenSegments, expandRect, unionRects } from "./geometry.js";
import type { Point } from "./geometry.js";
import {
  crosses,
  drawingObstacles,
  placeAroundMarks,
} from "./molecular-labels.js";
import type { MolecularScene, TextMeasurer } from "./scene.js";
import { SVG_COLORS, textStyle } from "./svg.js";
import type { MolecularAnnotations } from "./types.js";

const NS = "http://www.w3.org/2000/svg";

// Check exactly the segments we draw. The first candidate is straight. The
// other candidates follow sampled quadratic arcs on either side of the chord.
function arrowPath(
  scene: MolecularScene,
  obstacles: ReturnType<typeof drawingObstacles>,
  from: Point,
  to: Point,
): Point[] | null {
  const x = to.x - from.x,
    y = to.y - from.y;
  const length = Math.hypot(x, y);
  if (length < 1e-6)
    throw new SketcherError(
      "invalid-input",
      "Arrow anchors share a drawing position.",
    );
  const { boxes, strokes, gap } = obstacles;
  const clear = (a: Point, b: Point, pad: number) => {
    const r = expandRect(scene.bounds, -pad);
    return (
      [a, b].every(
        (p) =>
          p.x >= r.x &&
          p.x <= r.x + r.width &&
          p.y >= r.y &&
          p.y <= r.y + r.height,
      ) &&
      !boxes.some((box) => crosses([a, b], expandRect(box, pad))) &&
      !strokes.some(
        ([u, v]) => distanceBetweenSegments(a, b, u, v) <= gap + pad,
      )
    );
  };
  for (const bow of [0, 10, -10, 16, -16, 23, -23]) {
    const speed = Math.hypot(length, 4 * bow);
    const inset = 18 / speed;
    if (inset >= 0.4) continue;
    const point = (t: number) => {
      const offset = (4 * bow * t * (1 - t)) / length;
      return { x: from.x + x * t - y * offset, y: from.y + y * t + x * offset };
    };
    const tip = point(1 - inset);
    const end = 1 - inset - 8 / speed;
    if (
      end <= inset ||
      Math.hypot(tip.x - point(inset).x, tip.y - point(inset).y) < 13
    )
      continue;
    const steps = bow ? 12 : 1;
    const points = Array.from({ length: steps + 1 }, (_, i) =>
      point(inset + ((end - inset) * i) / steps),
    );
    if (
      !clear(points.at(-1)!, tip, 4) ||
      points.some((p, i) => i > 0 && !clear(points[i - 1]!, p, 1))
    )
      continue;
    return [...points, tip];
  }
  return null;
}

export function showMolecularAnnotations(
  svg: SVGSVGElement,
  scene: MolecularScene,
  annotations: MolecularAnnotations | null,
  measure: TextMeasurer,
): string[] {
  const previous = svg.querySelector(
    ':scope > [data-layer="molecular-annotations"]',
  );
  if (!annotations) {
    previous?.remove();
    return [];
  }
  const element = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
  ): SVGElementTagNameMap[K] => {
    const node = svg.ownerDocument.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttribute(key, String(value));
    return node;
  };
  const group = element("g", {
    "data-layer": "molecular-annotations",
    "pointer-events": "none",
  });
  const atoms = new Map(
    scene.atoms.map(({ semanticId, position }) => [semanticId, position]),
  );
  const colors = SVG_COLORS[scene.theme];
  const line = (first: Point, last: Point) =>
    element("line", {
      x1: first.x,
      y1: first.y,
      x2: last.x,
      y2: last.y,
      stroke: colors.selection,
      "stroke-width": 1.6,
    });
  const fontSize = 12;
  const sizes = annotations.marks
    .filter((mark) => mark.kind === "label")
    .map((mark) => {
      const textBox = measure(mark.text, fontSize);
      const width = textBox.width + 8,
        height = textBox.height + 6;
      if (width > scene.bounds.width || height > scene.bounds.height)
        throw new SketcherError(
          "input-limit",
          "The annotation label does not fit this drawing.",
        );
      return { atomId: mark.atomId, width, height, textBox };
    });
  const bounds = (ids: readonly string[], padding: number) =>
    expandRect(
      unionRects(ids.map((id) => ({ ...atoms.get(id)!, width: 0, height: 0 }))),
      padding,
    );
  const arrows = new Map<string, Point[]>();
  let obstacles: ReturnType<typeof drawingObstacles> | undefined;
  const reserved = annotations.marks.flatMap((mark) => {
    if (mark.kind === "region") return [bounds(mark.atomIds, 9)];
    if (mark.kind === "arrow") {
      obstacles ??= drawingObstacles(scene);
      const path = arrowPath(
        scene,
        obstacles,
        atoms.get(mark.from)!,
        atoms.get(mark.to)!,
      );
      if (path) {
        arrows.set(mark.id, path);
        return [
          expandRect(
            unionRects(path.map((p) => ({ ...p, width: 0, height: 0 }))),
            4,
          ),
        ];
      }
    }
    return [];
  });
  const placements = placeAroundMarks(scene, sizes, reserved);
  const key: string[] = [];
  let index = 0;
  for (const mark of annotations.marks) {
    const node = element("g", {
      "data-annotation-id": mark.id,
      "data-annotation-kind": mark.kind,
    });
    if (mark.kind === "region") {
      const box = bounds(mark.atomIds, 9);
      node.append(
        element("rect", {
          ...box,
          rx: 6,
          fill: colors.selection,
          "fill-opacity": 0.08,
          stroke: colors.selection,
          "stroke-width": 1.5,
          "stroke-dasharray": "4 3",
        }),
      );
      group.prepend(node);
    } else if (mark.kind === "arrow") {
      const path = arrows.get(mark.id);
      if (!path) {
        // The workspace key locates the tip. The complete figure always
        // lists both anchors, even when no shaft can clear the chemistry.
        const title = element("title", {});
        title.textContent = "arrow " + mark.from + " → " + mark.to;
        node.dataset.annotationKey = "";
        node.dataset.annotationAtom = mark.to;
        node.append(title);
        group.append(node);
        continue;
      }
      const tip = path.at(-1)!,
        base = path.at(-2)!;
      const dx = (tip.x - base.x) / 2,
        dy = (tip.y - base.y) / 2;
      const points = (items: Point[]) =>
        items.map((p) => p.x + "," + p.y).join(" ");
      node.append(
        element("polyline", {
          points: points(path.slice(0, -1)),
          stroke: colors.selection,
          "stroke-width": 1.6,
          "stroke-linejoin": "round",
          fill: "none",
        }),
        element("polygon", {
          points: points([
            tip,
            { x: base.x - dy, y: base.y + dx },
            { x: base.x + dy, y: base.y - dx },
          ]),
          fill: colors.selection,
        }),
      );
      group.append(node);
    } else {
      const { textBox } = sizes[index]!;
      const slot = placements[index++];
      node.dataset.annotationAtom = mark.atomId;
      if (!slot) {
        const title = element("title", {});
        title.textContent = `${mark.atomId} · ${mark.text}`;
        key.push(title.textContent);
        node.dataset.annotationKey = "";
        node.append(title);
        group.append(node);
        continue;
      }
      const { x, y, width, height } = slot.box;
      const text = element("text", {
        x: x + 4 - textBox.x,
        y: y + 3 - textBox.y,
        fill: colors.foreground,
      });
      textStyle(text, fontSize, scene.font.family);
      text.textContent = mark.text;
      node.append(
        line(slot.from, slot.to),
        element("rect", {
          x,
          y,
          width,
          height,
          rx: 3,
          fill: colors.background,
          stroke: colors.selection,
        }),
        text,
      );
      group.append(node);
    }
  }
  if (previous) previous.replaceWith(group);
  else svg.querySelector(':scope > [data-layer="selection"]')!.before(group);
  return key;
}
