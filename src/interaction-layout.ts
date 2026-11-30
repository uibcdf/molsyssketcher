import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import type { Point, Rect } from "./geometry.js";
import { sameJson, snapshotJson } from "./json.js";

/** Absolute panel top-left in nonphysical drawing units, never atom coordinates. */
export type InteractionDiagramPin =
  | {
      readonly kind: "parent";
      readonly parentIndex: number;
      readonly position: Point;
    }
  | {
      readonly kind: "observation";
      readonly occurrenceIndex: number;
      readonly position: Point;
    };

export const DIAGRAM_ROUTING = Object.freeze({
  algorithm: "rectilinear-congestion@2",
  clearance: 10,
  panelGap: 28,
  trackSpacing: 8,
  bendPenalty: 8,
  sharedLengthPenalty: 10,
  nearbyLengthPenalty: 2,
  crossingPenalty: 64,
  maxGridNodes: 65536,
  maxSearchStates: 4096,
  candidateOrders: 2,
  refinementLimit: 4,
  edgeCrossings: "bounded-heuristic",
} as const);

export function prepareDiagramPins(
  input: unknown,
  document: InteractionDiagram,
): readonly InteractionDiagramPin[] {
  const owned = snapshotJson(input);
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply unique current parent/occurrence pins with finite panel positions.",
    );
  };
  if (!Array.isArray(owned) || owned.length > 16) return fail();
  const seen = new Set<string>();
  for (const value of owned) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return fail();
    const key =
      value.kind === "parent"
        ? "parentIndex"
        : value.kind === "observation"
          ? "occurrenceIndex"
          : null;
    if (
      !key ||
      Object.keys(value).length !== 3 ||
      !(key in value) ||
      !("position" in value)
    )
      return fail();
    const index = value[key];
    if (!Number.isSafeInteger(index) || (index as number) < 0) return fail();
    const identity = `${value.kind}:${index}`;
    if (seen.has(identity)) return fail();
    seen.add(identity);
    if (value.kind === "parent") {
      if (
        !document.parents.some((p) => p.parentIndex === index) ||
        (document.composition.mode === "ligand-centered" &&
          document.composition.focusParentIndex === index)
      )
        return fail();
    } else if (
      !document.page.native.page.occurrence_indices.includes(index as number)
    )
      return fail();
    const p = value.position;
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      Object.keys(p).length !== 2 ||
      ![p.x, p.y].every(
        (n) =>
          typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 8192,
      )
    )
      return fail();
  }
  return owned as unknown as readonly InteractionDiagramPin[];
}

/** Retain pins only for the same exact scientific page, depiction and composition.
 * Parent display labels and explicit presentation summaries may change. */
export function sameDiagramLayoutContext(
  a: InteractionDiagram,
  b: InteractionDiagram,
): boolean {
  const scope = (d: InteractionDiagram) => ({
    id: d.id,
    page: d.page,
    composition: d.composition,
    covalentSourceMap: d.covalentSourceMap ?? null,
    parents: [...d.parents]
      .sort((x, y) => x.parentIndex - y.parentIndex)
      .map((p) =>
        "molecule" in p
          ? { parentIndex: p.parentIndex, molecule: p.molecule }
          : { parentIndex: p.parentIndex, summary: p.summary },
      ),
  });
  return sameJson(scope(a), scope(b));
}

export function panelsOverlap(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

const interior = (p: Point, r: Rect) =>
  p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;

/** Stable four-child heap shared by both visual routing searches. */
export function createRouteQueue(capacity: number) {
  const heap = new Int32Array(capacity),
    positions = new Int32Array(capacity).fill(-1),
    priorities = new Float64Array(capacity);
  let length = 0;
  const less = (a: number, b: number) =>
    priorities[a]! < priorities[b]! ||
    (priorities[a] === priorities[b] && a < b);
  const place = (index: number, id: number) => {
    heap[index] = id;
    positions[id] = index;
  };
  // Each state appears once. A better distance lowers its priority for the
  // same target; equal priorities are still ordered by state identity.
  const push = (id: number, cost: number) => {
    let index = positions[id]!;
    if (index === -1) index = length++;
    priorities[id] = cost;
    while (index) {
      const parent = (index - 1) >> 2;
      const parentId = heap[parent]!;
      if (!less(id, parentId)) break;
      place(index, parentId);
      index = parent;
    }
    place(index, id);
  };
  const pop = () => {
    const first = heap[0]!,
      last = heap[--length]!;
    positions[first] = -1;
    if (length) {
      let index = 0;
      while (4 * index + 1 < length) {
        const firstChild = 4 * index + 1;
        const afterLastChild = Math.min(firstChild + 4, length);
        let child = firstChild;
        for (let next = firstChild + 1; next < afterLastChild; next++)
          if (less(heap[next]!, heap[child]!)) child = next;
        const childId = heap[child]!;
        if (!less(childId, last)) break;
        place(index, childId);
        index = child;
      }
      place(index, last);
    }
    return first;
  };
  const clear = () => {
    for (let index = 0; index < length; index++) positions[heap[index]!] = -1;
    length = 0;
  };
  return { push, pop, clear, size: () => length };
}

/** Shortest rectilinear path on the obstacle-edge grid. Deterministic Manhattan
 * A*; open rectangle interiors are forbidden. Boundaries already include clearance.
 * Private visual primitive; no chemical or physical geometry is reconstructed. */
export function routeDiagramConnection(
  start: Point,
  end: Point,
  obstacles: readonly Rect[],
): readonly Point[] {
  if (obstacles.some((r) => interior(start, r) || interior(end, r)))
    throw new SketcherError(
      "unsupported-feature",
      "A diagram connection port is obstructed; move the conflicting panel.",
    );
  const xs = [
      ...new Set([
        start.x,
        end.x,
        ...obstacles.flatMap((r) => [r.x, r.x + r.width]),
      ]),
    ].sort((a, b) => a - b),
    ys = [
      ...new Set([
        start.y,
        end.y,
        ...obstacles.flatMap((r) => [r.y, r.y + r.height]),
      ]),
    ].sort((a, b) => a - b);
  const width = xs.length,
    size = width * ys.length,
    source = ys.indexOf(start.y) * width + xs.indexOf(start.x),
    target = ys.indexOf(end.y) * width + xs.indexOf(end.x);
  const point = (id: number): Point => ({
    x: xs[id % width]!,
    y: ys[Math.floor(id / width)]!,
  });
  const distances = new Float64Array(size).fill(Infinity),
    previous = new Int32Array(size).fill(-1),
    closed = new Uint8Array(size);
  const { push, pop, size: queued } = createRouteQueue(size);
  const clear = (a: Point, b: Point) =>
    !obstacles.some((r) =>
      a.y === b.y
        ? a.y > r.y &&
          a.y < r.y + r.height &&
          Math.max(a.x, b.x) > r.x &&
          Math.min(a.x, b.x) < r.x + r.width
        : a.x > r.x &&
          a.x < r.x + r.width &&
          Math.max(a.y, b.y) > r.y &&
          Math.min(a.y, b.y) < r.y + r.height,
    );
  distances[source] = 0;
  push(source, Math.abs(start.x - end.x) + Math.abs(start.y - end.y));
  while (queued()) {
    const id = pop();
    closed[id] = 1;
    if (id === target) break;
    const a = point(id),
      x = id % width,
      y = Math.floor(id / width);
    const next = [
      ...(x ? [id - 1] : []),
      ...(x + 1 < width ? [id + 1] : []),
      ...(y ? [id - width] : []),
      ...(y + 1 < ys.length ? [id + width] : []),
    ];
    for (const n of next) {
      if (closed[n]) continue;
      const b = point(n);
      if (!clear(a, b)) continue;
      const distance =
        distances[id]! + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (distance < distances[n]!) {
        distances[n] = distance;
        previous[n] = id;
        push(n, distance + Math.abs(b.x - end.x) + Math.abs(b.y - end.y));
      }
    }
  }
  if (!Number.isFinite(distances[target]))
    throw new SketcherError(
      "unsupported-feature",
      "No unobstructed connection route exists for these panel positions.",
    );
  const path: Point[] = [];
  for (let id = target; id !== -1; id = previous[id]!) path.push(point(id));
  path.reverse();
  const result: Point[] = [];
  for (const p of path) {
    const a = result.at(-2),
      b = result.at(-1);
    if (
      a &&
      b &&
      ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))
    )
      result.pop();
    result.push(p);
  }
  return result;
}
