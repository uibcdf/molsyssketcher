import { SketcherError } from "./diagnostics.js";
import { distanceBetweenSegments, expandRect, unionRects } from "./geometry.js";
import type { Point, Rect } from "./geometry.js";
import type { MolecularScene } from "./scene.js";

export interface MolecularLabelSize {
  readonly atomId: string;
  readonly width: number;
  readonly height: number;
}

export interface MolecularLabelPlacement {
  readonly atomId: string;
  readonly box: Rect;
  readonly from: Point;
  readonly to: Point;
}

type Segment = readonly [Point, Point];

// Separating axes of the box and segment. Include touching edges.
export function crosses([a, b]: Segment, r: Rect): boolean {
  if (
    Math.max(a.x, b.x) < r.x ||
    Math.min(a.x, b.x) > r.x + r.width ||
    Math.max(a.y, b.y) < r.y ||
    Math.min(a.y, b.y) > r.y + r.height
  )
    return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  return (
    Math.abs(
      dx * (2 * (r.y - a.y) + r.height) - dy * (2 * (r.x - a.x) + r.width),
    ) <=
    Math.abs(dx) * r.height + Math.abs(dy) * r.width
  );
}

// Both leaders and annotation arrows use the actual protected glyphs, wedges,
// bond strokes and covalent continuations of the accepted drawing.
export function drawingObstacles(scene: MolecularScene) {
  const strokes: Segment[] = [];
  // Protect the mass halos and the whole glyph group, including charge,
  // isotope, hydrogen count, radical electrons and stereo descriptors.
  const masks = new Map<string, Rect[]>();
  for (const { displayId, mask } of scene.glyphs) {
    const group = masks.get(displayId) ?? [];
    group.push(expandRect(mask, 3));
    masks.set(displayId, group);
  }
  const atoms = new Map(
    scene.atoms.map((atom) => {
      const p = atom.position;
      const box = unionRects([
        expandRect({ ...p, width: 0, height: 0 }, 11),
        ...(masks.get(atom.displayId) ?? []),
      ]);
      return [atom.semanticId, { p, box }];
    }),
  );
  const boxes = [...atoms.values()].map((a) => a.box);
  for (const bond of scene.bonds)
    for (const { kind, points } of bond.primitives) {
      if (kind === "polygon") {
        // Keep the interior of a filled wedge or arrowhead clear too.
        boxes.push(
          unionRects(points.map((p) => ({ ...p, width: 0, height: 0 }))),
        );
      } else {
        for (let i = 1; i < points.length; i++)
          strokes.push([points[i - 1]!, points[i]!]);
      }
    }
  for (const { from, to, cap } of scene.covalentContinuations?.strokes ?? [])
    strokes.push([from, to], cap);
  const gap = Math.max(3, scene.strokeWidth / 2 + 2);
  return { atoms, boxes, strokes, gap };
}

const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(x, hi));
const directions = [
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** Place measured boxes on a single accepted scene in drawing units. A null
 * entry means the caller should keep that label in a separate key. */
export function placeMolecularLabels(
  scene: MolecularScene,
  labels: readonly MolecularLabelSize[],
): readonly (MolecularLabelPlacement | null)[] {
  return placeAroundMarks(scene, labels, []);
}

// Reserve the authored overlays when rendering a complete annotation set.
export function placeAroundMarks(
  scene: MolecularScene,
  labels: readonly MolecularLabelSize[],
  reserved: readonly Rect[],
): readonly (MolecularLabelPlacement | null)[] {
  if (!Array.isArray(labels))
    throw new SketcherError(
      "invalid-input",
      "Supply a list of molecular labels.",
    );
  if (labels.length > 32)
    throw new SketcherError("input-limit", "Supply up to 32 molecular labels.");
  if (!labels.length) return [];
  const bounds = expandRect(scene.bounds, -1);
  const { atoms, boxes, strokes, gap } = drawingObstacles(scene);
  boxes.push(...reserved);
  return Array.from(labels, (label) => {
    const anchor = atoms.get(label?.atomId);
    if (
      !anchor ||
      !Number.isFinite(label.width) ||
      !Number.isFinite(label.height) ||
      label.width <= 0 ||
      label.height <= 0
    )
      throw new SketcherError(
        "invalid-input",
        "A label needs a depicted atom and positive finite dimensions.",
      );
    const { width, height, atomId } = label;
    if (width > bounds.width || height > bounds.height) return null;
    const { p, box: home } = anchor;
    for (const distance of [17, 26, 38, 51, 68])
      for (const [u, v] of directions) {
        const x = clamp(
          p.x + u * (distance + width / 2) - width / 2,
          bounds.x,
          bounds.x + bounds.width - width,
        );
        const y = clamp(
          p.y + v * (distance + height / 2) - height / 2,
          bounds.y,
          bounds.y + bounds.height - height,
        );
        const box = { x, y, width, height };
        const area = expandRect(box, gap);
        if (
          boxes.some(
            (r) =>
              r.x <= area.x + area.width &&
              r.x + r.width >= area.x &&
              r.y <= area.y + area.height &&
              r.y + r.height >= area.y,
          ) ||
          strokes.some((line) => crosses(line, area))
        )
          continue;
        // Start at the edge of the atom's protected area, even when an
        // asymmetric label or the edge of the drawing deflects the leader.
        const to = {
          x: clamp(p.x, x, x + width),
          y: clamp(p.y, y, y + height),
        };
        const dx = to.x - p.x,
          dy = to.y - p.y;
        const exit = Math.min(
          dx === 0
            ? Infinity
            : ((dx > 0 ? home.x + home.width : home.x) - p.x) / dx,
          dy === 0
            ? Infinity
            : ((dy > 0 ? home.y + home.height : home.y) - p.y) / dy,
        );
        const from = { x: p.x + dx * exit, y: p.y + dy * exit };
        const leader: Segment = [from, to];
        if (
          boxes.some((r) => r !== home && crosses(leader, expandRect(r, 2))) ||
          strokes.some(
            ([a, b]) => distanceBetweenSegments(from, to, a, b) <= gap,
          )
        )
          continue;
        boxes.push(box);
        strokes.push(leader);
        return { atomId, box, from, to };
      }
    return null;
  });
}
