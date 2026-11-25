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

async function replace(entry, phase) {
  const result = await entry.view.replace(inputs[entry.kind][phase]);
  if (result.status !== "accepted")
    throw Error(`${entry.kind} refused ${phase}`);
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
  async arm({ scenario, operation, sequence }) {
    armed = undefined;
    this.completion = null;
    if (scenario !== currentScenario) {
      for (const { view } of active) view.dispose();
      const kinds = scenario === "combined" ? Object.keys(mounts) : [scenario];
      for (const [kind, mount] of Object.entries(mounts))
        mount.hidden = !kinds.includes(kind);
      active = kinds.map((kind) => ({
        kind,
        view: (kind === "molecular"
          ? createMolecularSvgView
          : createInteractionSvgView)(mounts[kind], {
          instanceId: `latency-${kind}`,
        }),
      }));
      currentScenario = scenario;
    }
    await Promise.all(active.map((entry) => replace(entry, "initial")));
    const ready = [
      25,
      30 + (sequence % 7) * 29,
      30 + Math.floor(sequence / 7) * 26,
    ];
    mark(ready);
    armed = operation;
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
};

for (const [name, action] of Object.entries(actions)) {
  document
    .querySelector(`#${name}`)
    .addEventListener("click", async (event) => {
      if (!event.isTrusted || armed !== name)
        throw Error("Expected the armed trusted click");
      armed = undefined;
      const inputMs = performance.timeOrigin + event.timeStamp;
      await Promise.all(active.map(action));
      mark(complete);
      window.frameLatency.completion = { inputMs, commitMs: epoch() };
    });
}
