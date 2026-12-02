import {
  createInteractionSvgView,
  createMolecularSvgView,
  hitTestInteractionDiagramScene,
  hitTestMolecularScene,
} from "./assets/share/molsyssketcher/dist/index.js";

const inputs = await (await fetch("./inputs.json")).json();
const mounts = Object.fromEntries(
  ["molecular", "interaction"].map((kind) => [
    kind,
    document.querySelector(`#${kind}`),
  ]),
);
const marker = document.querySelector("#marker");
const completeColor = [230, 32, 160];
const mark = (color) => {
  marker.style.backgroundColor = `rgb(${color.join(",")})`;
};
const epoch = () => performance.timeOrigin + performance.now();
const readyFrame = (color) => {
  mark(color);
  return epoch();
};
const bounds = (element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};
let active = [];
let currentScenario;
let armed;
let retainedPointerRoot;
let clickObserver;
const clickTimings = new Map();

function recordClickTimings(entries) {
  for (const entry of entries) {
    if (entry.name !== "click") continue;
    clickTimings.set(performance.timeOrigin + entry.startTime, {
      inputToNextPaintMs: entry.duration,
      inputDelayMs: entry.processingStart - entry.startTime,
      processingMs: entry.processingEnd - entry.processingStart,
    });
  }
}

function mountScenario(scenario) {
  const kinds = scenario === "combined" ? Object.keys(mounts) : [scenario];
  for (const [kind, mount] of Object.entries(mounts))
    mount.hidden = !kinds.includes(kind);
  return kinds.map((kind) => ({
    kind,
    view: (kind === "molecular"
      ? createMolecularSvgView
      : createInteractionSvgView)(mounts[kind], {
      instanceId: `latency-${kind}`,
    }),
  }));
}

async function replace(entry, phase) {
  const document = inputs[entry.kind][phase];
  const layout = entry.kind === "interaction" && inputs.interaction.layout;
  const result = await entry.view.replace(
    layout
      ? {
          schemaVersion: 3,
          kind: "interaction-diagram-snapshot",
          coordinateSystem: "nonphysical-drawing-units",
          routingAlgorithm: "rectilinear-congestion@2",
          document,
          pins: [],
          presentation: {
            collapsedParents: [],
            ...(layout === "column" && {
              observationLayout: "between-source-summaries",
            }),
          },
          filter: { occurrenceIndices: null },
        }
      : document,
  );
  if (result.status !== "accepted")
    throw Error(`${entry.kind} refused ${phase}`);
  if (
    layout &&
    result.accepted.scene.layout !==
      (layout === "column"
        ? "between-source-summaries@1"
        : "fixed-fragments-lanes@1")
  )
    throw Error(
      "The accepted interaction layout differs from the staged profile",
    );
  return result.accepted.scene.generation;
}

const actions = {
  select: ({ kind, view }) => {
    const { scene } = view.state.accepted;
    if (kind === "molecular") {
      const atom = scene.atoms[0].semanticId;
      view.setSelection({ kind: "atom", semanticId: atom }, scene.generation);
      if (view.state.selection?.semanticId !== atom)
        throw Error("Atom mismatch");
    } else {
      const role = scene.incidences[0].id;
      view.setSelection(role, scene.generation);
      if (view.state.selection?.visualId !== role) throw Error("Role mismatch");
    }
  },
  zoom: ({ view }) => {
    view.zoomBy(1.25);
    if (view.state.viewport.zoom !== 1.25) throw Error("Camera mismatch");
  },
  replace: async (entry) => {
    const old = entry.view.state.accepted.scene.generation;
    if ((await replace(entry, "next")) !== old + 1)
      throw Error("Generation mismatch");
    const document = entry.view.state.accepted.document;
    if (document.id !== inputs[entry.kind].next.id)
      throw Error("Document mismatch");
  },
};

function complete(event, timingBreakdown) {
  mark(completeColor);
  const completion = {
    inputMs: performance.timeOrigin + event.timeStamp,
    commitMs: epoch(),
  };
  window.frameLatency.completion = completion;
  if (timingBreakdown)
    requestAnimationFrame(() => {
      completion.animationFrameMs = epoch();
    });
}

function connectorTarget(scene, svg) {
  const matrix = svg.getScreenCTM();
  const inverse = matrix.inverse();
  const boxes = [
    ...scene.groups.map(({ box }) => box),
    ...scene.incidences.map(({ row }) => row),
    ...scene.observations.map(({ box }) => box),
    ...scene.fragments.map(({ box }) => box),
  ];
  const segments = scene.incidences.flatMap((role) =>
    role.route.slice(1).map((end, index) => {
      const start = role.route[index];
      return {
        role,
        start,
        end,
        first: new DOMPoint(start.x, start.y).matrixTransform(matrix),
        last: new DOMPoint(end.x, end.y).matrixTransform(matrix),
      };
    }),
  );
  function separation(p, { first, last }) {
    const dx = last.x - first.x,
      dy = last.y - first.y;
    const length = Math.hypot(dx, dy);
    if (!length) return Math.hypot(p.x - first.x, p.y - first.y);
    const ux = dx / length,
      uy = dy / length;
    const x = p.x - first.x,
      y = p.y - first.y;
    const along = Math.max(0, Math.min(length, x * ux + y * uy));
    return Math.hypot(x - along * ux, y - along * uy);
  }
  for (const { start, end, role } of segments) {
    const center = new DOMPoint(
      (start.x + end.x) / 2,
      (start.y + end.y) / 2,
    ).matrixTransform(matrix);
    const position = new DOMPoint(Math.round(center.x), Math.round(center.y));
    const { x, y } = position.matrixTransform(inverse);
    if (
      boxes.some(
        (box) =>
          x >= box.x &&
          y >= box.y &&
          x <= box.x + box.width &&
          y <= box.y + box.height,
      )
    )
      continue;
    if (
      position.x < 10 ||
      position.x > innerWidth - 10 ||
      position.y < 10 ||
      position.y > innerHeight - 10
    )
      continue;
    if (
      segments.every(
        (other) => other.role === role || separation(position, other) > 8,
      )
    )
      return { position, role };
  }
  throw Error("Expected an isolated, visible native connector target");
}

function pointerFailureContext(event, kind, svg, armedScene, state, pick) {
  const { scene } = state.accepted ?? {};
  const matrix = svg.getScreenCTM();
  let geometricHit = null;
  let hitTestError = null;
  if (scene && matrix) {
    const hitTest =
      kind === "molecular"
        ? hitTestMolecularScene
        : hitTestInteractionDiagramScene;
    try {
      const hit = hitTest(
        scene,
        { x: event.clientX, y: event.clientY },
        matrix,
      );
      geometricHit = hit?.semanticId ?? hit?.visualId ?? hit?.kind ?? null;
    } catch (error) {
      hitTestError = String(error);
    }
  }
  return {
    trusted: event.isTrusted,
    button: event.button,
    modifiers: {
      alt: event.altKey,
      control: event.ctrlKey,
      meta: event.metaKey,
      shift: event.shiftKey,
    },
    focused: svg.ownerDocument.activeElement === svg,
    svgBounds: bounds(svg),
    screenTransform: matrix && [
      matrix.a,
      matrix.b,
      matrix.c,
      matrix.d,
      matrix.e,
      matrix.f,
    ],
    armedGeneration: armedScene.generation,
    activeGeneration: scene?.generation ?? null,
    selectedGeneration: pick?.sceneGeneration ?? null,
    geometricHit,
    hitTestError,
  };
}

function pointerTarget(
  operation,
  { kind, view },
  timingBreakdown,
  pointerConnector,
) {
  const { scene } = view.state.accepted;
  const atom = kind === "molecular" && scene.atoms[0];
  const svg = mounts[kind].querySelector(":scope > svg");
  if (operation === "pointer-select") svg.focus({ preventScroll: true });
  const connector = pointerConnector ? connectorTarget(scene, svg) : null;
  const role =
    kind === "interaction" && (connector?.role ?? scene.incidences[0]);
  const point = atom
    ? atom.position
    : { x: role.row.x + 22, y: role.row.y + role.row.height / 2 };
  const position =
    connector?.position ??
    new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM());
  const hover = operation === "hover";
  svg.addEventListener(
    hover ? "pointermove" : "click",
    (event) => {
      const state = view.state;
      const pick = hover ? state.hover : state.selection;
      if (
        !event.isTrusted ||
        pick?.sceneGeneration !== scene.generation ||
        (atom
          ? pick.semanticId !== atom.semanticId
          : pick.visualId !== role.id) ||
        (hover && state.selection)
      ) {
        const context = pointerFailureContext(
          event,
          kind,
          svg,
          scene,
          state,
          pick,
        );
        throw Error(
          `Expected pointer ${atom?.semanticId ?? role.id} at ${position.x},${position.y}; selected ${pick?.semanticId ?? pick?.visualId ?? pick?.kind ?? "none"} at ${event.clientX},${event.clientY}\nPointer context ${JSON.stringify(context)}`,
        );
      }
      complete(event, timingBreakdown);
    },
    { once: true },
  );
  return {
    x: position.x,
    y: position.y,
    target: atom
      ? { kind: "atom", semanticId: atom.semanticId }
      : {
          kind: "participant",
          role: role.member.role,
          occurrenceIndex: role.member.occurrenceIndex,
          ...(connector && { surface: "connector" }),
        },
  };
}

window.frameLatency = {
  completion: null,
  interactionProfile: inputs.interaction.profile,
  interactionLayout: inputs.interaction.layout ?? null,
  readyFrame,
  clickTiming(inputMs) {
    if (!clickObserver) return { status: "unsupported" };
    recordClickTimings(clickObserver.takeRecords());
    const timing = clickTimings.get(inputMs);
    return timing
      ? { status: "recorded", ...timing }
      : { status: "unreported" };
  },
  async arm({
    scenario,
    operation,
    sequence,
    freshLayout,
    timingBreakdown,
    retainPointerScene,
    pointerConnector,
  }) {
    armed = undefined;
    this.completion = null;
    if (
      timingBreakdown &&
      operation === "pointer-select" &&
      !clickObserver &&
      window.PerformanceObserver?.supportedEntryTypes.includes("event")
    ) {
      clickObserver = new PerformanceObserver((list) =>
        recordClickTimings(list.getEntries()),
      );
      clickObserver.observe({ type: "event", durationThreshold: 16 });
    }
    if (freshLayout || scenario !== currentScenario) {
      for (const { view } of active) view.dispose();
      active = mountScenario(scenario);
      currentScenario = scenario;
      retainedPointerRoot = undefined;
    }
    if (retainPointerScene && retainedPointerRoot) {
      const { accepted } = active[0].view.state;
      active[0].view.setSelection(null, accepted.scene.generation);
    } else {
      await Promise.all(active.map((entry) => replace(entry, "initial")));
    }
    let pointerSceneGeneration;
    if (retainPointerScene) {
      const { kind, view } = active[0];
      const root = mounts[kind].querySelector(":scope > svg");
      retainedPointerRoot ??= root;
      if (!root || root !== retainedPointerRoot || view.state.selection)
        throw Error("Expected the original SVG with cleared selection");
      pointerSceneGeneration = view.state.accepted.scene.generation;
    } else {
      retainedPointerRoot = undefined;
    }
    const ready = [
      25,
      30 + (sequence % 7) * 29,
      30 + Math.floor(sequence / 7) * 26,
    ];
    const pointer = operation === "hover" || operation === "pointer-select";
    let position;
    if (pointer) {
      position = pointerTarget(
        operation,
        active[0],
        timingBreakdown,
        pointerConnector,
      );
    } else {
      armed = { operation, timingBreakdown };
      const button = bounds(document.querySelector(`#${operation}`));
      position = {
        x: button.x + button.width / 2,
        y: button.y + button.height / 2,
      };
    }
    return {
      ...position,
      readyMs: operation === "pointer-select" ? null : readyFrame(ready),
      marker: bounds(marker),
      views: active.map(({ kind }) => bounds(mounts[kind])),
      viewport: { width: innerWidth, height: innerHeight },
      colors: { ready, complete: completeColor },
      ...(retainPointerScene && { pointerSceneGeneration }),
    };
  },
  inspectDenseReplacement() {
    if (
      currentScenario !== "interaction" ||
      active[0].view.state.accepted.document.id !== inputs.interaction.next.id
    )
      throw Error("Expected the dense interaction extent");
    const { scene } = active[0].view.state.accepted;
    if (
      inputs.interaction.layout &&
      JSON.stringify(scene.document.page) !==
        JSON.stringify(inputs.interaction.next.page)
    )
      throw Error("The measured layout changed the native page");
    return {
      occurrences: scene.observations.map(
        ({ occurrenceIndex }) => occurrenceIndex,
      ),
      incidences: scene.incidences.map(({ member, route }) => ({
        member,
        route,
      })),
      routeQuality: scene.routeQuality,
      ...(inputs.interaction.layout && { layout: scene.layout }),
      paths: Array.from(
        mounts.interaction.querySelectorAll(
          '[data-layer="native-connections"] polyline',
        ),
        (element) => element.getAttribute("points"),
      ),
    };
  },
  async exerciseLifecycle({ scenario, cycles }) {
    if (active.length) throw Error("Use a fresh page for lifecycle receiving");
    const root = ({ kind }) => mounts[kind].querySelector(":scope > svg");
    for (let i = 0; i < cycles; i++) {
      const entries = mountScenario(scenario);
      try {
        const initial = await Promise.all(
          entries.map((entry) => replace(entry, "initial")),
        );
        const previous = entries.map(root);
        if (
          initial.some((generation) => generation !== 1) ||
          previous.some((svg) => !svg?.getBoundingClientRect().width)
        )
          throw Error("Expected a fresh laid-out generation");
        const next = await Promise.all(
          entries.map((entry) => replace(entry, "next")),
        );
        if (
          next.some((generation) => generation !== 2) ||
          previous.some((svg) => svg.isConnected) ||
          entries.map(root).some((svg) => !svg?.getBoundingClientRect().width)
        )
          throw Error("Expected a fresh laid-out replacement");
      } finally {
        for (const { view } of entries) view.dispose();
      }
      if (
        entries.some(
          ({ kind, view }) =>
            view.state.lifecycle !== "disposed" ||
            view.state.accepted !== null ||
            mounts[kind].childElementCount,
        ) ||
        document.querySelector("[data-molsyssketcher-measurement]")
      )
        throw Error("Disposal left an accepted view or owned SVG");
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
    return cycles;
  },
};

for (const [name, action] of Object.entries(actions)) {
  document
    .querySelector(`#${name}`)
    .addEventListener("click", async (event) => {
      if (!event.isTrusted || armed?.operation !== name)
        throw Error("Expected the armed trusted click");
      const { timingBreakdown } = armed;
      armed = undefined;
      await Promise.all(active.map(action));
      complete(event, timingBreakdown);
    });
}
