import { SketcherError } from "./diagnostics.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import {
  describeInteractionWindowCounts,
  getInteractionPageStatus,
} from "./interaction-page.js";
import {
  buildInteractionTopology,
  inspectInteractionTopology,
} from "./interaction-topology.js";
import type {
  InteractionMembership,
  InteractionTopology,
  InteractionTopologyPick,
} from "./interaction-topology.js";
import {
  buildMolecularScene,
  createMolecularScenePick,
  hitTestMolecularScene,
  validateSceneOptions,
} from "./scene.js";
import type {
  MolecularScene,
  SceneOptions,
  ScenePick,
  TextMeasurer,
  Theme,
} from "./scene.js";
import {
  distanceToSegment,
  expandRect,
  transformPoint,
  unionRects,
  validateViewportTransform,
} from "./geometry.js";
import type { AffineTransform, Point, Rect } from "./geometry.js";
import { snapshotJson } from "./json.js";
import {
  DIAGRAM_ROUTING,
  panelsOverlap,
  prepareDiagramPins,
} from "./interaction-layout.js";
import type { InteractionDiagramPin } from "./interaction-layout.js";
import {
  routeDiagramConnections,
  routeSummaryLanes,
} from "./interaction-routing.js";
import type { DiagramRoutingQuality } from "./interaction-routing.js";
import { routeFragmentTerminal } from "./interaction-terminal-route.js";
import { prepareDiagramPresentation } from "./interaction-presentation.js";
import type { InteractionDiagramPresentation } from "./interaction-presentation.js";

import { prepareDiagramFilter } from "./interaction-filter.js";
import type { InteractionDiagramFilter } from "./interaction-filter.js";

export interface DiagramText {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
  readonly box: Rect;
}
export interface DiagramFragment {
  readonly parentIndex: number;
  readonly scene: MolecularScene | null;
  readonly offset: Point;
  readonly box: Rect;
  readonly title: DiagramText;
  readonly summary: { readonly id: string; readonly title: DiagramText } | null;
}
export interface DiagramIncidence {
  readonly id: string;
  readonly observationId: string;
  readonly nodeId: string;
  readonly member: InteractionMembership;
  readonly atoms: readonly Point[];
  readonly visibleAtoms: readonly Point[];
  readonly anchor: Point;
  readonly route: readonly Point[];
  readonly label: DiagramText;
  readonly row: Rect;
}
export interface DiagramObservation {
  readonly id: string;
  readonly occurrenceIndex: number;
  readonly box: Rect;
  readonly title: DiagramText;
  readonly known: boolean;
}
export interface DiagramGroup {
  readonly id: string;
  readonly box: Rect;
  readonly title: DiagramText;
}
export interface InteractionDiagramScene {
  readonly schemaVersion: 1;
  readonly kind: "interaction-diagram-scene";
  readonly instanceId: string;
  readonly generation: number;
  readonly theme: Theme;
  readonly document: InteractionDiagram;
  readonly topology: InteractionTopology;
  readonly fragments: readonly DiagramFragment[];
  readonly incidences: readonly DiagramIncidence[];
  readonly observations: readonly DiagramObservation[];
  readonly groups: readonly DiagramGroup[];
  readonly header: readonly DiagramText[];
  readonly bounds: Rect;
  readonly layout: "fixed-fragments-lanes@1" | "between-source-summaries@1";
  readonly pins: readonly InteractionDiagramPin[];
  readonly presentation: InteractionDiagramPresentation;
  readonly filter: InteractionDiagramFilter;
  readonly routing: typeof DIAGRAM_ROUTING;
  readonly routeQuality: DiagramRoutingQuality;
}
export interface InteractionDiagramAtomTarget {
  readonly parentIndex: number;
  readonly atomId: string;
}

export type InteractionDiagramPick =
  | {
      readonly kind: "parent-summary";
      readonly instanceId: string;
      readonly documentId: string;
      readonly sceneGeneration: number;
      readonly visualId: string;
      readonly parentIndex: number;
      readonly context: InteractionTopologyPick["parents"];
      readonly analysis: InteractionTopologyPick["analysis"];
      readonly structureIndex: number;
      readonly memberships: readonly InteractionMembership[];
      readonly visibleMemberships: readonly InteractionMembership[];
    }
  | {
      readonly kind: "molecular";
      readonly sceneGeneration: number;
      readonly parentIndex: number;
      readonly molecular: ScenePick;
      readonly context: InteractionTopologyPick["parents"];
      readonly memberships: readonly InteractionMembership[];
      readonly visibleMemberships: readonly InteractionMembership[];
    }
  | {
      readonly kind: "participant" | "observation" | "group";
      readonly sceneGeneration: number;
      readonly visualId: string;
      readonly native: InteractionTopologyPick;
      readonly member: InteractionMembership | null;
      readonly visibleMemberships: readonly InteractionMembership[];
    };

const NAMES: Readonly<Record<string, string>> = {
  geometric_contact: "Geometric contact",
  nonbonded_potential: "Nonbonded potential",
  ionic_contact: "Ionic contact",
  pi_pi: "Pi–pi observation",
  cation_pi: "Cation–π contact",
  hbond: "Hydrogen bond",
  water_bridge: "Water-mediated path",
};
export function interactionTypeLabel(type: string): string {
  return Object.hasOwn(NAMES, type) ? NAMES[type]! : "Unknown interaction";
}
function roleLabel(role: string): string {
  const leg = /^leg_(\d+)_(donor|hydrogen|acceptor)$/.exec(role);
  const labels: Record<string, string> = {
    ligand_atom: "Ligand atom",
    receptor_atom: "Receptor atom",
    region_atom: "Region atom",
    partner_atom: "Partner atom",
    donor: "Donor",
    hydrogen: "Hydrogen",
    acceptor: "Acceptor",
    ring_a: "Ring A",
    ring_b: "Ring B",
    cation: "Cation",
    ring: "Aromatic ring",
    positive: "Positive participant",
    negative: "Negative participant",
  };
  return leg
    ? `Leg ${leg[1]} · ${labels[leg[2]!]}`
    : Object.hasOwn(labels, role)
      ? labels[role]!
      : role;
}
const inside = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const centroid = (points: readonly Point[]): Point => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
});

/** A bounded reproducible schematic. Fragment coordinates are translated only. */
export function buildInteractionDiagramScene(
  input: unknown,
  measure: TextMeasurer,
  options: SceneOptions,
  layoutPins: readonly InteractionDiagramPin[] = [],
  detail: InteractionDiagramPresentation = { collapsedParents: [] },
  display: InteractionDiagramFilter = { occurrenceIndices: null },
): InteractionDiagramScene {
  return buildInteractionSceneWithRouting(
    input,
    measure,
    options,
    layoutPins,
    detail,
    display,
    routeDiagramConnections,
  );
}

/** Internal entry point used with the mounted view's geometry-only cache. */
export function buildInteractionSceneWithRouting(
  input: unknown,
  measure: TextMeasurer,
  options: SceneOptions,
  layoutPins: readonly InteractionDiagramPin[],
  detail: InteractionDiagramPresentation,
  display: InteractionDiagramFilter,
  route: typeof routeDiagramConnections,
): InteractionDiagramScene {
  const settings = snapshotJson(options) as unknown as SceneOptions;
  validateSceneOptions(settings);
  const document = prepareInteractionDiagram(input),
    theme = settings.theme ?? "light";
  const pins = prepareDiagramPins(layoutPins, document);
  const presentation = prepareDiagramPresentation(detail, document);
  const column = presentation.observationLayout === "between-source-summaries";
  const useLanes = column && pins.length === 0;
  const filter = prepareDiagramFilter(display, document);
  const topology = buildInteractionTopology(document.page, {
    instanceId: settings.instanceId,
    generation: settings.generation,
    groups: document.groups,
  });
  const visible = (index: number) =>
    filter.occurrenceIndices === null ||
    filter.occurrenceIndices.includes(index);
  const visibleObservations = topology.observations.filter((o) =>
    visible(o.occurrenceIndex),
  );
  function text(value: string, x: number, y: number, size = 14): DiagramText {
    const m = measure(value, size);
    if (
      ![m.x, m.y, m.width, m.height].every(Number.isFinite) ||
      m.width < 0 ||
      m.width > 4096 ||
      m.height <= 0 ||
      m.height > 256
    )
      throw new SketcherError(
        "invalid-input",
        "Unsupported diagram text metrics.",
      );
    return {
      text: value,
      x: x - m.x,
      y: y - m.y,
      fontSize: size,
      box: { x, y, width: m.width, height: m.height },
    };
  }
  const sizes = visibleObservations.map((o) => {
    const title = text(
      `${interactionTypeLabel(o.interactionType)} · ${o.occurrenceIndex}`,
      0,
      0,
    );
    const labels = o.participants.map((m) =>
      text(
        `${roleLabel(m.role)} · ${m.atoms.length} ${m.atoms.length === 1 ? "atom" : "atoms"}`,
        0,
        0,
        12,
      ),
    );
    return {
      title,
      labels,
      width: Math.max(
        190,
        title.box.width + 32,
        ...labels.map((l) => l.box.width + 40),
      ),
      height: 44 + o.participants.length * 24,
    };
  });
  const originals = document.parents.map((p) => {
    const scene =
      "molecule" in p
        ? buildMolecularScene(p.molecule, measure, {
            ...settings,
            instanceId: `${settings.instanceId.slice(0, 220)}:parent:${p.parentIndex}`,
          })
        : null;
    const title = text(p.label, 0, 0);
    const roles = topology.observations
      .flatMap((o) => o.participants)
      .filter((m) =>
        m.atoms.some((a) => a.parentIndex === p.parentIndex),
      ).length;
    const shownRoles = visibleObservations
      .flatMap((o) => o.participants)
      .filter((m) =>
        m.atoms.some((a) => a.parentIndex === p.parentIndex),
      ).length;
    const roleCount =
      filter.occurrenceIndices === null
        ? String(roles)
        : `${shownRoles}/${roles} shown/retained`;
    const atomCount =
      scene?.atoms.length ?? ("summary" in p ? p.summary.atomIds.length : 0);
    const summary =
      !scene || presentation.collapsedParents.includes(p.parentIndex)
        ? text(
            `${atomCount} ${scene ? "" : "source "}atom${atomCount === 1 ? "" : "s"} · ${roleCount} native role${roleCount === "1" ? "" : "s"}${scene ? "" : " · chemical detail unavailable"}`,
            0,
            0,
            12,
          )
        : null;
    return {
      parentIndex: p.parentIndex,
      scene,
      roles,
      width: Math.max(
        150,
        (summary?.box.width ?? scene!.bounds.width) + 32,
        title.box.width + 32,
      ),
      height: Math.max(
        (summary?.box.height ?? scene!.bounds.height) + title.box.height + 48,
        column ? (roles + 1) * DIAGRAM_ROUTING.trackSpacing + 28 : 0,
      ),
      title,
      summary,
    };
  });
  const fragments: DiagramFragment[] = [];
  function place(
    parent: number,
    x: number,
    y: number,
    fixed = false,
  ): DiagramFragment {
    const item = originals.find((f) => f.parentIndex === parent)!;
    const pin = pins.find(
      (p) => p.kind === "parent" && p.parentIndex === parent,
    );
    if (pin) ({ x, y } = pin.position);
    const box = { x, y, width: item.width, height: item.height };
    const title = text(
      item.title.text,
      x + (box.width - item.title.box.width) / 2,
      y + 12,
    );
    const offset =
      fixed || !item.scene
        ? { x: 0, y: 0 }
        : {
            x:
              x +
              (box.width - item.scene.bounds.width) / 2 -
              item.scene.bounds.x,
            y: y + item.title.box.height + 32 - item.scene.bounds.y,
          };
    const fragment = {
      parentIndex: parent,
      scene: item.scene,
      box,
      title,
      offset,
      summary: item.summary
        ? {
            id: JSON.stringify([
              settings.instanceId,
              settings.generation,
              "parent-summary",
              parent,
            ]),
            title: text(
              item.summary.text,
              x + 16,
              y + item.title.box.height + 28,
              12,
            ),
          }
        : null,
    };
    fragments.push(fragment);
    return fragment;
  }
  const composition = document.composition;
  const rightParent =
    column && composition.mode === "interface-centered"
      ? composition.right[0]
      : undefined;
  const lanes: number[][] =
    composition.mode === "interface-centered"
      ? [
          Array.from(composition.left),
          Array.from(composition.mediators),
          Array.from(composition.right),
        ]
      : [[], [composition.focusParentIndex], []];
  if (composition.mode === "ligand-centered")
    document.parents
      .filter((p) => p.parentIndex !== composition.focusParentIndex)
      .forEach((p, i) => lanes[i % 2 === 0 ? 2 : 0]!.push(p.parentIndex));
  const widths = lanes.map((rows) =>
    Math.max(
      150,
      ...rows.map((i) => originals.find((f) => f.parentIndex === i)!.width),
    ),
  );
  let xs = [-widths[0]! - 100, 0, widths[1]! + 100];
  const cardWidth = Math.max(190, ...sizes.map(({ width }) => width));
  if (column) {
    const gap =
      28 +
      (Math.max(...originals.map(({ roles }) => roles)) + 1) *
        DIAGRAM_ROUTING.trackSpacing;
    xs = [-cardWidth / 2 - gap - widths[0]!, 0, cardWidth / 2 + gap];
  }
  let centerY = 0;
  if (composition.mode === "ligand-centered") {
    const focus = originals.find(
      (f) => f.parentIndex === composition.focusParentIndex,
    )!;
    const x =
        focus.scene!.bounds.x - (focus.width - focus.scene!.bounds.width) / 2,
      y = focus.scene!.bounds.y - focus.title.box.height - 32;
    const fixed = place(composition.focusParentIndex, x, y, true);
    centerY = fixed.box.y + fixed.box.height / 2;
    xs = [x - 100 - widths[0]!, x, x + focus.width + 100];
  }
  lanes.forEach((rows, lane) => {
    if (composition.mode === "ligand-centered" && lane === 1) return;
    const height =
      rows.reduce(
        (sum, i) => sum + originals.find((f) => f.parentIndex === i)!.height,
        0,
      ) +
      Math.max(0, rows.length - 1) * 40;
    let y = centerY - height / 2;
    for (const i of rows) {
      const item = originals.find((f) => f.parentIndex === i)!;
      place(i, xs[lane]! + (widths[lane]! - item.width) / 2, y);
      y += item.height + 40;
    }
  });
  fragments.sort((a, b) => a.parentIndex - b.parentIndex);
  const parentBounds = unionRects(fragments.map((f) => f.box));
  const columnHeight =
    sizes.reduce((sum, size) => sum + size.height, 0) +
    Math.max(0, sizes.length - 1) * 36;
  let railY = column
    ? -columnHeight / 2
    : parentBounds.y + parentBounds.height + 100;
  const totalWidth =
    sizes.reduce((s, v) => s + v.width, 0) + Math.max(0, sizes.length - 1) * 48;
  let railX = parentBounds.x + (parentBounds.width - totalWidth) / 2;
  const observations: DiagramObservation[] = [],
    incidences: DiagramIncidence[] = [];
  visibleObservations.forEach((observation, i) => {
    const s = sizes[i]!,
      pin = pins.find(
        (p) =>
          p.kind === "observation" &&
          p.occurrenceIndex === observation.occurrenceIndex,
      ),
      box = {
        x: pin?.position.x ?? (column ? -cardWidth / 2 : railX),
        y: pin?.position.y ?? railY,
        width: column ? cardWidth : s.width,
        height: s.height,
      };
    observations.push({
      id: observation.id,
      occurrenceIndex: observation.occurrenceIndex,
      box,
      title: text(s.title.text, box.x + 16, box.y + 12),
      known: Object.hasOwn(NAMES, observation.interactionType),
    });
    observation.participants.forEach((member, j) => {
      const positions = member.atoms.map((binding) => {
        const f = fragments.find((f) => f.parentIndex === binding.parentIndex)!;
        const a = f.scene?.atoms.find((a) => a.semanticId === binding.atomId);
        return a
          ? { x: a.position.x + f.offset.x, y: a.position.y + f.offset.y }
          : null;
      });
      const atoms = positions.filter((p): p is Point => p !== null);
      const visibleAtoms = positions.flatMap((p, i) =>
        p &&
        !fragments.find((f) => f.parentIndex === member.atoms[i]!.parentIndex)!
          .summary
          ? [p]
          : [],
      );
      const anchor = centroid(
          member.atoms.map((binding, i) => {
            const f = fragments.find(
              (f) => f.parentIndex === binding.parentIndex,
            )!;
            return f.summary
              ? { x: f.box.x + f.box.width / 2, y: f.box.y + f.box.height / 2 }
              : positions[i]!;
          }),
        ),
        row = {
          x: box.x + 4,
          y: box.y + 38 + j * 24,
          width: box.width - 8,
          height: 24,
        };
      const right = member.atoms[0]!.parentIndex === rightParent;
      const start = { x: box.x + (right ? box.width - 12 : 12), y: row.y + 12 };
      incidences.push({
        id: `${observation.id}:participant:${member.participantIndex}`,
        observationId: observation.id,
        nodeId: member.nodeId,
        member,
        atoms,
        visibleAtoms,
        anchor,
        row,
        label: text(
          s.labels[j]!.text,
          box.x + (right ? 16 : 25),
          row.y + 5,
          12,
        ),
        route: [start, anchor],
      });
    });
    railX += s.width + 48;
    if (column) railY += s.height + 36;
  });
  const groups: DiagramGroup[] = [];
  const groupY =
    Math.max(
      parentBounds.y + parentBounds.height,
      ...observations.map((o) => o.box.y + o.box.height),
    ) + 36;
  let groupX = parentBounds.x;
  for (const node of topology.nodes.filter((n) => n.groupId !== null)) {
    const shown = node.memberships.filter((m) =>
      visible(m.occurrenceIndex),
    ).length;
    if (!shown) continue;
    const label = `${node.label} · ${filter.occurrenceIndices === null ? node.memberships.length : `${shown}/${node.memberships.length} shown/retained`} roles`,
      m = text(label, 0, 0, 12),
      box = { x: groupX, y: groupY, width: m.box.width + 28, height: 36 };
    groups.push({
      id: node.id,
      box,
      title: text(label, groupX + 14, groupY + 10, 12),
    });
    groupX += box.width + 16;
  }
  const panels = [
    ...fragments.map((f) => f.box),
    ...observations.map((o) => o.box),
    ...groups.map((g) => g.box),
  ];
  // Summary chips have their own 16-unit row gap; the movable bodies need ports.
  const bodies = [
    ...fragments.map((f) => f.box),
    ...observations.map((o) => o.box),
  ];
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++)
      if (panelsOverlap(bodies[i]!, bodies[j]!, DIAGRAM_ROUTING.panelGap))
        throw new SketcherError(
          "invalid-input",
          "Diagram panels need 28 drawing units of separation; revise the pins.",
        );
  const obstacles = panels.map((b) => expandRect(b, DIAGRAM_ROUTING.clearance));
  const destinations = incidences.map((incidence) => {
    const parent = fragments.find((f) => inside(incidence.anchor, f.box));
    if (
      parent &&
      !incidence.member.atoms.some((a) => a.parentIndex === parent.parentIndex)
    )
      throw new SketcherError(
        "unsupported-feature",
        "A compound participant anchor lies inside an unrelated panel; revise the pins.",
      );
    return parent;
  });
  const ports = new Map<number, Point>();
  for (const parent of fragments) {
    const right = parent.parentIndex === rightParent;
    const members = incidences
      .map((incidence, i) => ({ incidence, i }))
      .filter(({ i }) => destinations[i] === parent)
      .sort((a, b) =>
        useLanes
          ? a.incidence.route[0]!.y - b.incidence.route[0]!.y
          : a.incidence.anchor.x - b.incidence.anchor.x ||
            a.incidence.anchor.y - b.incidence.anchor.y ||
            a.i - b.i,
      );
    members.forEach(({ i }, rank) =>
      ports.set(
        i,
        useLanes
          ? {
              x: parent.box.x + (right ? 0 : parent.box.width),
              y:
                parent.box.y +
                14 +
                ((rank + 1) * (parent.box.height - 28)) / (members.length + 1),
            }
          : {
              x:
                parent.box.x +
                14 +
                ((rank + 1) * (parent.box.width - 28)) / (members.length + 1),
              y: parent.box.y + parent.box.height,
            },
      ),
    );
  }
  // Summary ports terminate at the frame, never through the summary's text.
  // Original atom coordinates and native constituent membership stay retained.
  incidences.forEach((incidence, i) => {
    if (destinations[i]?.summary && ports.has(i))
      incidences[i] = { ...incidence, anchor: ports.get(i)! };
  });
  const connections = incidences.map((incidence, i) => {
    const observation = observations.find(
        (o) => o.id === incidence.observationId,
      )!,
      start = incidence.route[0]!,
      right = incidence.member.atoms[0]!.parentIndex === rightParent,
      exit = {
        x: observation.box.x + (right ? observation.box.width + 14 : -14),
        y: start.y,
      },
      port = ports.get(i);
    const entry = port
      ? useLanes
        ? { x: port.x + (right ? -14 : 14), y: port.y }
        : { x: port.x, y: port.y + 14 }
      : incidence.anchor;
    return { start: exit, end: entry };
  });
  const { routes, quality: routeQuality } = useLanes
    ? routeSummaryLanes(connections)
    : route(connections, obstacles);
  incidences.forEach((incidence, i) => {
    const port = ports.get(i);
    const parent = destinations[i];
    const terminal = !port
      ? []
      : parent?.scene && !parent.summary
        ? routeFragmentTerminal(
            port,
            incidence.anchor,
            parent.offset,
            parent.scene,
          )
        : [port, incidence.anchor];
    incidences[i] = {
      ...incidence,
      route: [incidence.route[0]!, ...routes[i]!, ...terminal],
    };
  });
  const contentTop = Math.min(
    parentBounds.y,
    ...observations.map((o) => o.box.y),
  );
  const coverage = {
    "evaluated-empty": "evaluated, no observations",
    unevaluated: "not evaluated",
    "window-empty": "evaluated, no rows retained in this page window",
    observations: "evaluated",
  }[getInteractionPageStatus(document.page)];
  const heading =
    composition.mode === "ligand-centered"
      ? "Ligand-centered diagram"
      : "Interface-centered diagram";
  const header = [
    text(
      `${heading} · frame ${document.page.structureIndex} · ${coverage}${topology.partial ? " · partial page" : ""}`,
      parentBounds.x,
      contentTop - 70,
      16,
    ),
    text(
      "Schematic layout: connection lengths are not physical distances.",
      parentBounds.x,
      contentTop - 42,
      12,
    ),
  ];
  if (topology.partial || filter.occurrenceIndices !== null)
    header.push(
      text(
        `${filter.occurrenceIndices === null ? "" : "Visual filter: "}${describeInteractionWindowCounts(document.page, observations.length)}`,
        parentBounds.x,
        contentTop - 96,
        12,
      ),
    );
  if (routeQuality.status !== "clear")
    header.push(
      text(
        routeQuality.status === "limited"
          ? "Routing limit reached; use the role rows to inspect every connection."
          : "Some connections overlap or cross; use the role rows for exact inspection.",
        parentBounds.x,
        contentTop - 18,
        12,
      ),
    );
  const routeBounds = incidences.flatMap((r) =>
    r.route.map((p) => ({ x: p.x, y: p.y, width: 1, height: 1 })),
  );
  const bounds = expandRect(
    unionRects([
      ...fragments.map((f) => f.box),
      ...observations.map((o) => o.box),
      ...groups.map((g) => g.box),
      ...header.map((h) => h.box),
      ...routeBounds,
    ]),
    24,
  );
  if (bounds.width > 16384 || bounds.height > 16384)
    throw new SketcherError(
      "input-limit",
      "The diagram layout exceeds the finite canvas extent.",
    );
  return snapshotJson({
    schemaVersion: 1,
    kind: "interaction-diagram-scene",
    instanceId: settings.instanceId,
    generation: settings.generation,
    theme,
    document,
    topology,
    fragments,
    observations,
    incidences,
    groups,
    header,
    bounds,
    layout: column ? "between-source-summaries@1" : "fixed-fragments-lanes@1",
    pins,
    presentation,
    filter,
    routing: DIAGRAM_ROUTING,
    routeQuality,
  }) as unknown as InteractionDiagramScene;
}

export function inspectDiagramTarget(
  scene: InteractionDiagramScene,
  id: string,
): InteractionDiagramPick | null {
  const fragment = scene.fragments.find((f) => f.summary?.id === id);
  if (fragment)
    return Object.freeze({
      kind: "parent-summary",
      instanceId: scene.instanceId,
      documentId: scene.document.id,
      sceneGeneration: scene.generation,
      visualId: id,
      parentIndex: fragment.parentIndex,
      context: scene.document.page.document.parents,
      analysis: scene.document.page.analysis,
      structureIndex: scene.document.page.structureIndex,
      memberships: Object.freeze(
        scene.topology.observations
          .flatMap((o) => o.participants)
          .filter((m) =>
            m.atoms.some((a) => a.parentIndex === fragment.parentIndex),
          ),
      ),
      visibleMemberships: Object.freeze(
        scene.incidences
          .filter((i) =>
            i.member.atoms.some((a) => a.parentIndex === fragment.parentIndex),
          )
          .map((i) => i.member),
      ),
    });
  const incidence = scene.incidences.find((i) => i.id === id);
  const kind = incidence
    ? "participant"
    : scene.observations.some((o) => o.id === id)
      ? "observation"
      : scene.groups.some((g) => g.id === id)
        ? "group"
        : null;
  if (!kind) return null;
  const native = inspectInteractionTopology(
    scene.topology,
    incidence?.nodeId ?? id,
  )!;
  return Object.freeze({
    kind,
    sceneGeneration: scene.generation,
    visualId: id,
    native,
    member: incidence?.member ?? null,
    visibleMemberships: Object.freeze(
      native.memberships.filter((m) =>
        scene.observations.some((o) => o.occurrenceIndex === m.occurrenceIndex),
      ),
    ),
  });
}

function diagramMolecularPick(
  scene: InteractionDiagramScene,
  parentIndex: number,
  chemical: MolecularScene,
  molecular: ScenePick,
): InteractionDiagramPick {
  const atomIds =
    molecular.kind === "atom"
      ? [molecular.semanticId]
      : chemical.bonds
          .find((b) => b.semanticId === molecular.semanticId)!
          .atoms.map(
            (id) => chemical.atoms.find((a) => a.displayId === id)!.semanticId,
          );
  const memberships = scene.topology.observations
    .flatMap((o) => o.participants)
    .filter((m) =>
      m.atoms.some(
        (a) => a.parentIndex === parentIndex && atomIds.includes(a.atomId),
      ),
    );
  return Object.freeze({
    kind: "molecular",
    sceneGeneration: scene.generation,
    parentIndex,
    molecular,
    context: scene.document.page.document.parents,
    memberships: Object.freeze(memberships),
    visibleMemberships: Object.freeze(
      memberships.filter((m) =>
        scene.observations.some((o) => o.occurrenceIndex === m.occurrenceIndex),
      ),
    ),
  });
}

/** Resolve an atom in the exact visible chemical parent of a current diagram. */
export function inspectDiagramAtom(
  scene: InteractionDiagramScene,
  { parentIndex, atomId }: InteractionDiagramAtomTarget,
): InteractionDiagramPick | null {
  const fragment = scene.fragments.find((f) => f.parentIndex === parentIndex);
  if (!fragment?.scene || fragment.summary) return null;
  const chemical = fragment.scene;
  const atom = chemical.atoms.find((a) => a.semanticId === atomId);
  return atom
    ? diagramMolecularPick(
        scene,
        parentIndex,
        chemical,
        createMolecularScenePick(chemical, "atom", atom),
      )
    : null;
}

export function hitTestInteractionDiagramScene(
  scene: InteractionDiagramScene,
  point: Point,
  transform: AffineTransform,
): InteractionDiagramPick | null {
  const determinant = validateViewportTransform(transform);
  if (![point.x, point.y].every(Number.isFinite))
    throw new SketcherError("invalid-input", "Invalid diagram hit position.");
  const { a, b, c, d, e, f } = transform;
  const x = point.x - e;
  const y = point.y - f;
  const local =
    b === 0 && c === 0
      ? { x: x / a, y: y / d }
      : {
          x: (d * x - c * y) / determinant,
          y: (a * y - b * x) / determinant,
        };
  for (const g of scene.groups)
    if (inside(local, g.box)) return inspectDiagramTarget(scene, g.id);
  for (const r of scene.incidences)
    if (inside(local, r.row)) return inspectDiagramTarget(scene, r.id);
  for (const o of scene.observations)
    if (inside(local, o.box)) return inspectDiagramTarget(scene, o.id);
  for (const fragment of scene.fragments) {
    if (!inside(local, fragment.box)) continue;
    if (fragment.summary)
      return inspectDiagramTarget(scene, fragment.summary.id);
    if (!fragment.scene) continue;
    const chemical = fragment.scene;
    const origin = transformPoint(fragment.offset, transform);
    const molecular = hitTestMolecularScene(chemical, point, {
      a,
      b,
      c,
      d,
      e: origin.x,
      f: origin.y,
    });
    if (molecular)
      return diagramMolecularPick(
        scene,
        fragment.parentIndex,
        chemical,
        molecular,
      );
  }
  let nearest: DiagramIncidence | null = null,
    distance = 6;
  for (const r of scene.incidences) {
    if (r.route.length < 2) continue;
    let first = transformPoint(r.route[0]!, transform);
    for (let i = 1; i < r.route.length; i++) {
      const second = transformPoint(r.route[i]!, transform);
      const candidate = distanceToSegment(point, first, second, distance);
      // Equal distances follow SVG paint order: the last route is on top.
      if (candidate <= distance) {
        distance = candidate;
        nearest = r;
      }
      first = second;
    }
  }
  return nearest ? inspectDiagramTarget(scene, nearest.id) : null;
}
