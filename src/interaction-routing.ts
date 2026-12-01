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
interface GridAxis {
  readonly values: readonly number[];
  readonly indices: ReadonlyMap<number, number>;
  readonly nearFrom: Int32Array;
  readonly nearTo: Int32Array;
}
interface Grid {
  xAxis: GridAxis;
  yAxis: GridAxis;
  horizontal: Float64Array;
  vertical: Float64Array;
  costH: Float64Array;
  costV: Float64Array;
}
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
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
/** Measure axis ranges once before comparing each path with its peers. */
function scoringPath(points: readonly Point[]) {
  return {
    start: points[0],
    end: points.at(-1),
    segments: segments(points).map(({ a, b, h }) => ({
      h,
      fixed: h ? a.y : a.x,
      from: h ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
      to: h ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
      length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
    })),
  };
}
type ScoringPath = ReturnType<typeof scoringPath>;
const atEndpoint = ({ start, end }: ScoringPath, x: number, y: number) =>
  (x === start?.x && y === start.y) || (x === end?.x && y === end.y);

/** Shared endpoint convergence is allowed. Crossings at bends count once per
 * route pair and position. Apply each term to all sets containing the pair. */
function addRoutePair(
  first: ScoringPath,
  second: ScoringPath,
  included: readonly RouteTotals[],
): void {
  let contacts: Set<string> | undefined;
  for (const a of first.segments)
    for (const b of second.segments) {
      if (a.h === b.h) {
        const gap = Math.abs(a.fixed - b.fixed);
        if (!(gap < DIAGRAM_ROUTING.trackSpacing)) continue;
        const common = Math.max(
          0,
          Math.min(a.to, b.to) - Math.max(a.from, b.from),
        );
        if (common === 0) continue;
        if (gap === 0) {
          for (const totals of included) totals.sharedLength += common;
        } else {
          const nearby = common * (1 - gap / DIAGRAM_ROUTING.trackSpacing);
          for (const totals of included) totals.nearbyLength += nearby;
        }
      } else {
        const h = a.h ? a : b,
          v = a.h ? b : a;
        const x = v.fixed,
          y = h.fixed;
        if (!(x >= h.from && x <= h.to && y >= v.from && y <= v.to)) continue;
        if (atEndpoint(first, x, y) && atEndpoint(second, x, y)) continue;
        (contacts ??= new Set()).add(`${x},${y}`);
      }
    }
  if (contacts)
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
  const paths = routes.map(scoringPath);
  for (const [index, path] of paths.entries()) {
    const bends = Math.max(0, path.segments.length - 1);
    for (const { omitted, totals } of sets) {
      if (omitted === index) continue;
      totals.bends += bends;
      for (const { length } of path.segments) totals.length += length;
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

/** Each side occupies its own horizontal corridor. Starts and ends share a
 * vertical order. Routes going up turn nearest the parent first. Routes going
 * down use the reverse order, so vertical spans never cut neighboring paths. */
export function routeSummaryLanes(
  requests: readonly DiagramConnectionRequest[],
): ReturnType<typeof routeDiagramConnections> {
  const routes = new Array<readonly Point[]>(requests.length);
  for (const side of [-1, 1]) {
    const indices = requests
      .map((_, index) => index)
      .filter(
        (index) =>
          Math.sign(requests[index]!.start.x - requests[index]!.end.x) === side,
      )
      .sort((a, b) => requests[a]!.start.y - requests[b]!.start.y);
    indices.forEach((index, rank) => {
      const { start, end } = requests[index]!;
      const track = start.y < end.y ? rank + 1 : indices.length - rank;
      const x = end.x + side * DIAGRAM_ROUTING.trackSpacing * track;
      routes[index] =
        start.y === end.y
          ? [start, end]
          : [start, { x, y: start.y }, { x, y: end.y }, end];
    });
  }
  const metrics = measureDiagramRoutes(routes);
  return {
    routes,
    quality: {
      scope: "external-incidence-paths",
      status:
        metrics.sharedLength || metrics.nearbyLength || metrics.crossings
          ? "crowded"
          : "clear",
      baseline: metrics,
      coordinated: metrics,
      received: metrics,
      searchesLimited: 0,
      candidates: 1,
      refinementAttempts: 0,
      refinementsAccepted: 0,
    },
  };
}

function prepareGridAxis(values: readonly number[]): GridAxis {
  const nearFrom = new Int32Array(values.length),
    nearTo = new Int32Array(values.length);
  const gap = DIAGRAM_ROUTING.trackSpacing;
  let first = 0,
    afterLast = 0;
  for (let i = 0; i < values.length; i++) {
    const center = values[i]!;
    while (center - values[first]! >= gap) first++;
    while (afterLast < values.length && values[afterLast]! - center < gap)
      afterLast++;
    nearFrom[i] = first;
    nearTo[i] = afterLast;
  }
  return {
    values,
    indices: new Map(values.map((value, index) => [value, index])),
    nearFrom,
    nearTo,
  };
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
  const xAxis = prepareGridAxis(xs),
    yAxis = prepareGridAxis(ys),
    width = xs.length;
  const horizontal = new Float64Array(size),
    vertical = new Float64Array(size);
  const stepsX = xs.slice(1).map((end, x) => end - xs[x]!);
  for (let y = 0; y < ys.length; y++) {
    const row = y * width;
    horizontal.set(stepsX, row);
    if (y + 1 < ys.length) vertical.fill(ys[y + 1]! - ys[y]!, row, row + width);
  }
  // Each obstacle edge is already a grid axis. Only steps inside the open
  // panel interior are blocked, so paths may follow the clearance boundary.
  for (const rect of obstacles) {
    const left = xAxis.indices.get(rect.x)!,
      right = xAxis.indices.get(rect.x + rect.width)!,
      top = yAxis.indices.get(rect.y)!,
      bottom = yAxis.indices.get(rect.y + rect.height)!;
    if (left >= right || top >= bottom) continue;
    for (let y = top + 1; y < bottom; y++)
      horizontal.fill(Infinity, y * width + left, y * width + right);
    for (let y = top; y < bottom; y++)
      vertical.fill(Infinity, y * width + left + 1, y * width + right);
  }
  return {
    xAxis,
    yAxis,
    horizontal,
    vertical,
    costH: new Float64Array(size),
    costV: new Float64Array(size),
  };
}

/** Add one accepted external path to the shared cost grid. Shared/nearby lengths
 * and orthogonal contacts are soft costs; foreign panel interiors stay forbidden. */
function occupy(
  { xAxis, yAxis, costH, costV }: Grid,
  route: readonly Point[],
): void {
  const w = xAxis.values.length,
    gap = DIAGRAM_ROUTING.trackSpacing,
    crossing = DIAGRAM_ROUTING.crossingPenalty / 2;
  for (const { a, b, h } of segments(route)) {
    const along = h ? xAxis : yAxis,
      across = h ? yAxis : xAxis;
    const first = along.indices.get(h ? a.x : a.y)!,
      last = along.indices.get(h ? b.x : b.y)!;
    const start = Math.min(first, last),
      end = Math.max(first, last),
      track = across.indices.get(h ? a.y : a.x)!;
    // Ports and obstacle edges are on the grid. Only steps between the segment
    // endpoints can overlap it, and each such step overlaps in full.
    const costs = h ? costH : costV,
      stride = h ? 1 : w;
    for (
      let nearby = across.nearFrom[track]!;
      nearby < across.nearTo[track]!;
      nearby++
    ) {
      const d = Math.abs(across.values[nearby]! - across.values[track]!);
      const penalty =
        d === 0
          ? DIAGRAM_ROUTING.sharedLengthPenalty
          : DIAGRAM_ROUTING.nearbyLengthPenalty * (1 - d / gap);
      let edge = h ? nearby * w + start : start * w + nearby;
      for (let step = start; step < end; step++, edge += stride)
        costs[edge]! +=
          (along.values[step + 1]! - along.values[step]!) * penalty;
    }
    const crossings = h ? costV : costH,
      crossStride = h ? w : 1;
    let edge = h ? track * w + start : start * w + track;
    for (let step = start; step <= end; step++, edge += stride) {
      if (track > 0) crossings[edge - crossStride]! += crossing;
      if (track + 1 < across.values.length) crossings[edge]! += crossing;
    }
  }
}

function createCoordinatedSearch(grid: Grid) {
  const { xAxis, yAxis, horizontal, vertical, costH, costV } = grid,
    xs = xAxis.values,
    ys = yAxis.values,
    w = xs.length;
  const node = (p: Point) =>
    yAxis.indices.get(p.y)! * w + xAxis.indices.get(p.x)!;
  const point = (id: number): Point => ({
    x: xs[id % w]!,
    y: ys[Math.floor(id / w)]!,
  });
  // Incoming axis is part of state, so a turn cost cannot discard a better arrival.
  const size = horizontal.length * 3,
    distances = new Float64Array(size),
    previous = new Int32Array(size),
    closed = new Uint8Array(size),
    dx = new Float64Array(w),
    dy = new Float64Array(ys.length);
  const { push, pop, clear, size: queued } = createRouteQueue(size);
  const relax = (
    state: number,
    axis: number,
    neighbor: number,
    direction: 1 | 2,
    cost: number,
    x: number,
    y: number,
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
    // Preserve the original addition order, including floating-point ties.
    push(nextState, value + dx[x]! + dy[y]!);
  };
  return function search(
    request: DiagramConnectionRequest,
  ): readonly Point[] | null {
    clear();
    distances.fill(Infinity);
    closed.fill(0);
    for (let x = 0; x < w; x++) dx[x] = Math.abs(xs[x]! - request.end.x);
    for (let y = 0; y < ys.length; y++)
      dy[y] = Math.abs(ys[y]! - request.end.y);
    const target = node(request.end);
    const first = node(request.start) * 3;
    distances[first] = 0;
    previous[first] = -1;
    push(first, 0);
    let expanded = 0,
      found = -1;
    while (queued()) {
      const state = pop();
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
      // Keep the same relaxation order without allocating neighbors.
      if (x)
        relax(
          state,
          axis,
          id - 1,
          1,
          horizontal[id - 1]! + costH[id - 1]!,
          x - 1,
          y,
        );
      if (x + 1 < w)
        relax(state, axis, id + 1, 1, horizontal[id]! + costH[id]!, x + 1, y);
      if (y)
        relax(
          state,
          axis,
          id - w,
          2,
          vertical[id - w]! + costV[id - w]!,
          x,
          y - 1,
        );
      if (y + 1 < ys.length)
        relax(state, axis, id + w, 2, vertical[id]! + costV[id]!, x, y + 1);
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
  };
}

/** A view can revisit two measured layouts. Keep ordered routing inputs and
 * path quality only. Scientific data and scene generations stay with the view. */
export function createDiagramRouteCache() {
  const entries = new Map<string, ReturnType<typeof routeDiagramConnections>>();
  const route: typeof routeDiagramConnections = (requests, obstacles) => {
    const key = JSON.stringify([
      requests.map(({ start, end }) => [start.x, start.y, end.x, end.y]),
      obstacles.map(({ x, y, width, height }) => [x, y, width, height]),
    ]);
    const saved = entries.get(key);
    if (saved) {
      entries.delete(key);
      entries.set(key, saved);
      return saved;
    }
    const result = routeDiagramConnections(requests, obstacles);
    if (entries.size === 2) entries.delete(entries.keys().next().value!);
    entries.set(key, result);
    return result;
  };
  return { route, clear: () => entries.clear() };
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
      const search = createCoordinatedSearch(grid);
      for (const reverse of [false, true]) {
        grid.costH.fill(0);
        grid.costV.fill(0);
        const candidate = baseline.slice(),
          order = requests.map((_, i) => i);
        if (reverse) order.reverse();
        for (const i of order) {
          const path = search(requests[i]!);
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
        const path = search(requests[i]!);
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
