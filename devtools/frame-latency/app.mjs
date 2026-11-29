import {
  createInteractionSvgView,
  createMolecularSvgView,
} from "./assets/share/molsyssketcher/dist/index.js";

const inputs = await (await fetch("./inputs.json")).json();
const mounts = Object.fromEntries(
  ["molecular", "interaction"].map((kind) => [
    kind,
    document.querySelector(`#${kind}`),
  ]),
);
const marker = document.querySelector("#marker");
const complete = [230, 32, 160];
const mark = (color) => {
  marker.style.backgroundColor = `rgb(${color.join(",")})`;
};
const epoch = () => performance.timeOrigin + performance.now();
const bounds = (element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};
let active = [];
let currentScenario;
let armed;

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

window.frameLatency = {
  completion: null,
  interactionProfile: inputs.interaction.profile,
  interactionLayout: inputs.interaction.layout ?? null,
  async arm({ scenario, operation, sequence, freshLayout, timingBreakdown }) {
    armed = undefined;
    this.completion = null;
    if (freshLayout || scenario !== currentScenario) {
      for (const { view } of active) view.dispose();
      active = mountScenario(scenario);
      currentScenario = scenario;
    }
    await Promise.all(active.map((entry) => replace(entry, "initial")));
    const ready = [
      25,
      30 + (sequence % 7) * 29,
      30 + Math.floor(sequence / 7) * 26,
    ];
    mark(ready);
    armed = { operation, timingBreakdown };
    const button = bounds(document.querySelector(`#${operation}`));
    return {
      x: button.x + button.width / 2,
      y: button.y + button.height / 2,
      readyMs: epoch(),
      marker: bounds(marker),
      views: active.map(({ kind }) => bounds(mounts[kind])),
      viewport: { width: innerWidth, height: innerHeight },
      colors: { ready, complete },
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
      const inputMs = performance.timeOrigin + event.timeStamp;
      await Promise.all(active.map(action));
      mark(complete);
      const completion = { inputMs, commitMs: epoch() };
      window.frameLatency.completion = completion;
      if (timingBreakdown)
        requestAnimationFrame(() => {
          completion.animationFrameMs = epoch();
        });
    });
}
