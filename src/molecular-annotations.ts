import { SketcherError } from "./diagnostics.js";
import { expandRect, unionRects } from "./geometry.js";
import type { Point } from "./geometry.js";
import { placeAroundMarks } from "./molecular-labels.js";
import type { MolecularScene, TextMeasurer } from "./scene.js";
import { SVG_COLORS, textStyle } from "./svg.js";
import type { MolecularAnnotations } from "./types.js";

const NS = "http://www.w3.org/2000/svg";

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
  const reserved = annotations.marks.flatMap((mark) => {
    if (mark.kind === "region") return [bounds(mark.atomIds, 9)];
    if (mark.kind === "arrow") return [bounds([mark.from, mark.to], 4)];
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
      const from = atoms.get(mark.from)!,
        to = atoms.get(mark.to)!;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < 1e-6)
        throw new SketcherError(
          "invalid-input",
          "Arrow anchors share a drawing position.",
        );
      const dx = (to.x - from.x) / length,
        dy = (to.y - from.y) / length;
      const inset = Math.min(10, length * 0.2),
        head = Math.min(8, length * 0.18);
      const tail = { x: from.x + dx * inset, y: from.y + dy * inset };
      const tip = { x: to.x - dx * inset, y: to.y - dy * inset };
      const base = { x: tip.x - dx * head, y: tip.y - dy * head };
      const wing = head / 2;
      node.append(
        line(tail, base),
        element("polygon", {
          points: `${tip.x},${tip.y} ${base.x - dy * wing},${base.y + dx * wing} ${base.x + dy * wing},${base.y - dx * wing}`,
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
