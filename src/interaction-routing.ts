import type { Point, Rect } from "./geometry.js";
import {
  createRouteQueue,
  DIAGRAM_ROUTING,
  routeDiagramConnection,
} from "./interaction-layout.js";

export interface DiagramConnectionRequest {
  readonly start: Point;
  readonly end: Point;
}
export interface DiagramRouteMetrics {
  readonly sharedLength: number;
  readonly nearbyLength: number;
  readonly crossings: number;
  readonly length: number;
  readonly bends: number;
  readonly score: number;
}
export interface DiagramRoutingQuality {
  readonly scope: "external-incidence-paths";
  readonly status: "clear" | "crowded" | "limited";
  readonly baseline: DiagramRouteMetrics;
  readonly coordinated: DiagramRouteMetrics;
  readonly received: DiagramRouteMetrics;
  readonly searchesLimited: number;
  readonly candidates: number;
  readonly refinementAttempts: number;
  readonly refinementsAccepted: number;
}
interface Grid {
  xs: number[];
  ys: number[];
  horizontal: Float64Array;
  vertical: Float64Array;
  costH: Float64Array;
  costV: Float64Array;
}
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const between = (v: number, a: number, b: number) =>
  v >= Math.min(a, b) && v <= Math.max(a, b);
const overlap = (a: number, b: number, c: number, d: number) =>
  Math.max(
    0,
    Math.min(Math.max(a, b), Math.max(c, d)) -
      Math.max(Math.min(a, b), Math.min(c, d)),
  );
const segments = (points: readonly Point[]) =>
  points
    .slice(1)
    .map((b, i) => ({ a: points[i]!, b, h: points[i]!.y === b.y }))
    .filter((s) => !same(s.a, s.b));

type RouteTotals = {
  -readonly [Key in Exclude<
    keyof DiagramRouteMetrics,
    "score"
  >]: DiagramRouteMetrics[Key];
};
type ScoringPath = {
  points: readonly Point[];
  segments: ReturnType<typeof segments>;
};

/** Shared endpoint convergence is allowed. Crossings at bends count once per
 * route pair and position. Apply each term to all sets containing the pair. */
function addRoutePair(
  first: ScoringPath,
  second: ScoringPath,
  included: readonly RouteTotals[],
): void {
  const contacts = new Set<string>();
  for (const a of first.segments)
    for (const b of second.segments) {
      if (a.h === b.h) {
        const gap = Math.abs(a.h ? a.a.y - b.a.y : a.a.x - b.a.x);
        if (!(gap < DIAGRAM_ROUTING.trackSpacing)) continue;
        const common = a.h
          ? overlap(a.a.x, a.b.x, b.a.x, b.b.x)
          : overlap(a.a.y, a.b.y, b.a.y, b.b.y);
        if (common === 0) continue;
        if (gap === 0) {
          for (const totals of included) totals.sharedLength += common;
        } else {
          const nearby = common * (1 - gap / DIAGRAM_ROUTING.trackSpacing);
          for (const totals of included) totals.nearbyLength += nearby;
        }
      } else {
        const h = a.h ? a : b,
          v = a.h ? b : a,
          p = { x: v.a.x, y: h.a.y };
        if (!between(p.x, h.a.x, h.b.x) || !between(p.y, v.a.y, v.b.y))
          continue;
        if (
          (same(p, first.points[0]!) || same(p, first.points.at(-1)!)) &&
          (same(p, second.points[0]!) || same(p, second.points.at(-1)!))
        )
          continue;
        contacts.add(`${p.x},${p.y}`);
      }
    }
  for (const totals of included) totals.crossings += contacts.size;
}

function measureRouteSets(
  routes: readonly (readonly Point[])[],
  omissions: readonly (number | null)[],
): DiagramRouteMetrics[] {
  const sets = omissions.map((omitted) => ({
    omitted,
    totals: {
      sharedLength: 0,
      nearbyLength: 0,
      crossings: 0,
      length: 0,
      bends: 0,
    },
  }));
  const paths = routes.map((points) => ({
    points,
    segments: segments(points),
  }));
  for (const [index, path] of paths.entries()) {
    const bends = Math.max(0, path.segments.length - 1);
    const lengths = path.segments.map(
      ({ a, b }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
    );
    for (const { omitted, totals } of sets) {
      if (omitted === index) continue;
      totals.bends += bends;
      for (const length of lengths) totals.length += length;
    }
  }
  // Broadcast individual terms in the same order as scoring each subset. Pair
  // sums or subtraction from the whole score can change floating-point ties.
  const included: RouteTotals[] = [];
  for (let i = 0; i < paths.length; i++)
    for (let j = i + 1; j < paths.length; j++) {
      included.length = 0;
      for (const { omitted, totals } of sets)
        if (omitted !== i && omitted !== j) included.push(totals);
      if (included.length) addRoutePair(paths[i]!, paths[j]!, included);
    }
  return sets.map(({ totals }) => ({
    ...totals,
    score:
      totals.sharedLength * DIAGRAM_ROUTING.sharedLengthPenalty +
      totals.nearbyLength * DIAGRAM_ROUTING.nearbyLengthPenalty +
      totals.crossings * DIAGRAM_ROUTING.crossingPenalty +
      totals.bends * DIAGRAM_ROUTING.bendPenalty +
      totals.length * 0.01,
  }));
}

/** Pairwise nonphysical external-path metrics for the complete route set. */
export function measureDiagramRoutes(
  routes: readonly (readonly Point[])[],
): DiagramRouteMetrics {
  return measureRouteSets(routes, [null])[0]!;
}

function gridFor(
  requests: readonly DiagramConnectionRequest[],
  obstacles: readonly Rect[],
): Grid | null {
  const gap = DIAGRAM_ROUTING.trackSpacing;
  const xs = [
      ...new Set([
        ...requests.flatMap((r) => [r.start.x, r.end.x]),
        ...obstacles.flatMap((r) => [
          r.x - gap,
          r.x,
          r.x + r.width,
          r.x + r.width + gap,
        ]),
      ]),
    ].sort((a, b) => a - b),
    ys = [
      ...new Set([
        ...requests.flatMap((r) => [r.start.y, r.end.y]),
        ...obstacles.flatMap((r) => [
          r.y - gap,
          r.y,
          r.y + r.height,
          r.y + r.height + gap,
        ]),
      ]),
    ].sort((a, b) => a - b);
  const size = xs.length * ys.length;
  if (size > DIAGRAM_ROUTING.maxGridNodes) return null;
  const horizontal = new Float64Array(size),
    vertical = new Float64Array(size);
  const blocks = (a: Point, b: Point) =>
    obstacles.some((r) =>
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
  for (let y = 0; y < ys.length; y++)
    for (let x = 0; x < xs.length; x++) {
      const id = y * xs.length + x,
        a = { x: xs[x]!, y: ys[y]! };
      if (x + 1 < xs.length)
        horizontal[id] = blocks(a, { x: xs[x + 1]!, y: a.y })
          ? Infinity
          : xs[x + 1]! - a.x;
      if (y + 1 < ys.length)
        vertical[id] = blocks(a, { x: a.x, y: ys[y + 1]! })
          ? Infinity
          : ys[y + 1]! - a.y;
    }
  return {
    xs,
    ys,
    horizontal,
    vertical,
    costH: new Float64Array(size),
    costV: new Float64Array(size),
  };
}

/** Add one accepted external path to the shared cost grid. Shared/nearby lengths
 * and orthogonal contacts are soft costs; foreign panel interiors stay forbidden. */
function occupy(grid: Grid, route: readonly Point[]): void {
  const { xs, ys, costH, costV } = grid,
    w = xs.length,
    gap = DIAGRAM_ROUTING.trackSpacing;
  for (const s of segments(route)) {
    if (s.h) {
      for (let y = 0; y < ys.length; y++) {
        const d = Math.abs(ys[y]! - s.a.y);
        if (d >= gap) continue;
        for (let x = 0; x + 1 < w; x++) {
          const length = overlap(xs[x]!, xs[x + 1]!, s.a.x, s.b.x);
          if (!length) continue;
          costH[y * w + x]! +=
            length *
            (d === 0
              ? DIAGRAM_ROUTING.sharedLengthPenalty
              : DIAGRAM_ROUTING.nearbyLengthPenalty * (1 - d / gap));
        }
      }
      const y = ys.indexOf(s.a.y);
      for (let x = 0; x < w; x++)
        if (between(xs[x]!, s.a.x, s.b.x)) {
          if (y) costV[(y - 1) * w + x]! += DIAGRAM_ROUTING.crossingPenalty / 2;
          if (y + 1 < ys.length)
            costV[y * w + x]! += DIAGRAM_ROUTING.crossingPenalty / 2;
        }
    } else {
      for (let x = 0; x < w; x++) {
        const d = Math.abs(xs[x]! - s.a.x);
        if (d >= gap) continue;
        for (let y = 0; y + 1 < ys.length; y++) {
          const length = overlap(ys[y]!, ys[y + 1]!, s.a.y, s.b.y);
          if (!length) continue;
          costV[y * w + x]! +=
            length *
            (d === 0
              ? DIAGRAM_ROUTING.sharedLengthPenalty
              : DIAGRAM_ROUTING.nearbyLengthPenalty * (1 - d / gap));
        }
      }
      const x = xs.indexOf(s.a.x);
      for (let y = 0; y < ys.length; y++)
        if (between(ys[y]!, s.a.y, s.b.y)) {
          if (x) costH[y * w + x - 1]! += DIAGRAM_ROUTING.crossingPenalty / 2;
          if (x + 1 < w)
            costH[y * w + x]! += DIAGRAM_ROUTING.crossingPenalty / 2;
        }
    }
  }
}

function search(
  grid: Grid,
  request: DiagramConnectionRequest,
): readonly Point[] | null {
  const { xs, ys, horizontal, vertical, costH, costV } = grid,
    w = xs.length;
  const node = (p: Point) => ys.indexOf(p.y) * w + xs.indexOf(p.x),
    source = node(request.start),
    target = node(request.end),
    point = (id: number): Point => ({
      x: xs[id % w]!,
      y: ys[Math.floor(id / w)]!,
    });
  // Incoming axis is part of state, so a turn cost cannot discard a better arrival.
  const size = horizontal.length * 3,
    distances = new Float64Array(size).fill(Infinity),
    previous = new Int32Array(size).fill(-1),
    closed = new Uint8Array(size);
  const { push, pop, size: queued } = createRouteQueue();
  const relax = (
    state: number,
    axis: number,
    neighbor: number,
    direction: 1 | 2,
    cost: number,
  ): void => {
    const value =
        distances[state]! +
        cost +
        (axis && axis !== direction ? DIAGRAM_ROUTING.bendPenalty : 0),
      nextState = neighbor * 3 + direction;
    if (
      !Number.isFinite(value) ||
      closed[nextState] ||
      value >= distances[nextState]!
    )
      return;
    distances[nextState] = value;
    previous[nextState] = state;
    push(
      nextState,
      value +
        Math.abs(xs[neighbor % w]! - request.end.x) +
        Math.abs(ys[Math.floor(neighbor / w)]! - request.end.y),
    );
  };
  const first = source * 3;
  distances[first] = 0;
  push(first, 0);
  let expanded = 0,
    found = -1;
  while (queued()) {
    const state = pop();
    if (closed[state]) continue;
    closed[state] = 1;
    if (++expanded > DIAGRAM_ROUTING.maxSearchStates) return null;
    const id = Math.floor(state / 3),
      axis = state % 3;
    if (id === target) {
      found = state;
      break;
    }
    const x = id % w,
      y = Math.floor(id / w);
    // Keep the same relaxation order and priority arithmetic without building
    // a list of neighbors for each expanded state.
    if (x) relax(state, axis, id - 1, 1, horizontal[id - 1]! + costH[id - 1]!);
    if (x + 1 < w) relax(state, axis, id + 1, 1, horizontal[id]! + costH[id]!);
    if (y) relax(state, axis, id - w, 2, vertical[id - w]! + costV[id - w]!);
    if (y + 1 < ys.length)
      relax(state, axis, id + w, 2, vertical[id]! + costV[id]!);
  }
  if (found < 0) return null;
  const path: Point[] = [];
  for (let state = found; state !== -1; state = previous[state]!)
    path.push(point(Math.floor(state / 3)));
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

/** Bounded coordinated visual routing. Always retain the complete valid baseline
 * if grid/search budget is exhausted or candidate quality is worse. */
export function routeDiagramConnections(
  requests: readonly DiagramConnectionRequest[],
  obstacles: readonly Rect[],
): { routes: readonly (readonly Point[])[]; quality: DiagramRoutingQuality } {
  const baseline = requests.map((r) =>
      routeDiagramConnection(r.start, r.end, obstacles),
    ),
    before = measureDiagramRoutes(baseline);
  let routes = baseline,
    received = before,
    limited = 0,
    candidates = 1,
    refinementAttempts = 0,
    refinementsAccepted = 0;
  let coordinated = before;
  if (requests.length) {
    const grid = gridFor(requests, obstacles);
    if (!grid) limited = requests.length;
    else {
      for (const reverse of [false, true]) {
        grid.costH.fill(0);
        grid.costV.fill(0);
        const candidate = baseline.slice(),
          order = requests.map((_, i) => i);
        if (reverse) order.reverse();
        for (const i of order) {
          const path = search(grid, requests[i]!);
          if (!path) limited++;
          candidate[i] = path ?? baseline[i]!;
          occupy(grid, candidate[i]!);
        }
        const metrics = measureDiagramRoutes(candidate);
        candidates++;
        if (metrics.score < received.score - 1e-8) {
          routes = candidate;
          received = metrics;
        }
      }
      coordinated = received;
      // Reroute a bounded number of expensive paths against all other accepted
      // routes. Whole-scene comparison prevents local gains hiding regressions.
      const remainder = measureRouteSets(
        routes,
        routes.map((_, i) => i),
      );
      const order = routes
        .map((_, i) => i)
        .sort((a, b) => remainder[a]!.score - remainder[b]!.score || a - b)
        .slice(0, DIAGRAM_ROUTING.refinementLimit);
      for (const i of order) {
        grid.costH.fill(0);
        grid.costV.fill(0);
        routes.forEach((route, j) => {
          if (i !== j) occupy(grid, route);
        });
        refinementAttempts++;
        const path = search(grid, requests[i]!);
        if (!path) {
          limited++;
          continue;
        }
        const candidate = routes.slice();
        candidate[i] = path;
        const metrics = measureDiagramRoutes(candidate);
        if (
          metrics.score < received.score - 1e-8 &&
          metrics.crossings <= received.crossings &&
          metrics.sharedLength <= received.sharedLength + 1e-8
        ) {
          routes = candidate;
          received = metrics;
          refinementsAccepted++;
        }
      }
    }
  }
  const crowded =
    received.sharedLength > 1e-6 ||
    received.nearbyLength > 1e-6 ||
    received.crossings > 0;
  return {
    routes,
    quality: {
      scope: "external-incidence-paths",
      status: limited ? "limited" : crowded ? "crowded" : "clear",
      baseline: before,
      coordinated,
      received,
      searchesLimited: limited,
      candidates,
      refinementAttempts,
      refinementsAccepted,
    },
  };
}
