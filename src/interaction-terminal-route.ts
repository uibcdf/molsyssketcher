import {
  distanceBetweenSegments,
  insidePolygon,
  rectPoints,
} from "./geometry.js";
import type { Point } from "./geometry.js";
import type { BondPrimitive, MolecularScene } from "./scene.js";

const clearance = 3;
const terminalRadius = 7;
type Segment = readonly [Point, Point];

function mix(a: Point, b: Point, fraction: number): Point {
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
}

const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const trimTerminal = (
  start: Point,
  anchor: Point,
  distance: number,
): Segment => [
  start,
  mix(start, anchor, Math.max(0, 1 - terminalRadius / distance)),
];

function touches([a, b]: Segment, mark: BondPrimitive): boolean {
  const { kind, points } = mark;
  const closed = kind === "polygon";
  if (closed && (insidePolygon(a, points) || insidePolygon(b, points)))
    return true;
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const c = points[(i + points.length - 1) % points.length]!,
      d = points[i]!;
    if (
      Math.max(a.x, b.x) + clearance < Math.min(c.x, d.x) ||
      Math.max(c.x, d.x) + clearance < Math.min(a.x, b.x) ||
      Math.max(a.y, b.y) + clearance < Math.min(c.y, d.y) ||
      Math.max(c.y, d.y) + clearance < Math.min(a.y, b.y)
    )
      continue;
    if (distanceBetweenSegments(a, b, c, d) < clearance) return true;
  }
  return false;
}

/** Route only inside the destination panel. Retain its port, anchor and chemistry. */
export function routeFragmentTerminal(
  port: Point,
  anchor: Point,
  offset: Point,
  scene: MolecularScene,
): readonly Point[] {
  const direct = [port, anchor];
  const rise = port.y - anchor.y;
  if (rise < 12) return direct;
  const start = { x: port.x - offset.x, y: port.y - offset.y };
  const target = { x: anchor.x - offset.x, y: anchor.y - offset.y };
  const directLength = length(start, target);
  const straight = trimTerminal(start, target, directLength);
  const marks: (readonly BondPrimitive[])[] = scene.bonds.map(
    (bond) => bond.primitives,
  );
  for (const cut of scene.covalentContinuations?.strokes ?? [])
    marks.push([
      { kind: "line", points: [cut.from, cut.to] },
      { kind: "line", points: cut.cap },
    ]);
  const contact = (segment: Segment, group: readonly BondPrimitive[]) =>
    group.some((mark) => touches(segment, mark));
  const original = marks.map((group) => contact(straight, group));
  let bestCount = original.filter(Boolean).length;
  if (!bestCount) return direct;

  const clearMasks: BondPrimitive[] = scene.glyphs
    .map(
      ({ mask }): BondPrimitive => ({
        kind: "polygon",
        points: rectPoints(mask),
      }),
    )
    .filter((mask) => !touches(straight, mask));
  let best: Point | undefined;
  let bestLength = directLength;
  const dx = target.x - start.x;
  for (const x of [start.x, start.x + dx / 3, target.x - dx / 3, target.x]) {
    for (const y of [start.y - 5, start.y - rise / 3, target.y + rise / 3]) {
      const pivot = { x, y };
      const lastLength = length(pivot, target);
      const candidateLength = length(start, pivot) + lastLength;
      if (lastLength < 12 || candidateLength > directLength * 1.35) continue;
      const first: Segment = [start, pivot],
        last = trimTerminal(pivot, target, lastLength);
      const touched = marks.map(
        (mark) => contact(first, mark) || contact(last, mark),
      );
      if (touched.some((hit, i) => hit && !original[i])) continue;
      const count = touched.filter(Boolean).length;
      if (
        count > bestCount ||
        (count === bestCount && (!best || candidateLength >= bestLength))
      )
        continue;
      if (
        clearMasks.some((mask) => touches(first, mask) || touches(last, mask))
      )
        continue;
      best = pivot;
      bestCount = count;
      bestLength = candidateLength;
    }
  }
  return best
    ? [port, { x: best.x + offset.x, y: best.y + offset.y }, anchor]
    : direct;
}
