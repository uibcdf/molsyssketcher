import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";
import { startBrowserServer } from "./browser-server.mjs";

const [output] = process.argv.slice(2);
assert.ok(output, "Usage: node devtools/benchmark-svg-browser.mjs OUTPUT.json");
const fixture = (path) => {
  const bytes = readFileSync(new URL(`../${path}`, import.meta.url));
  return {
    identity: {
      path,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    },
    value: JSON.parse(bytes),
  };
};

const bts = fixture("examples/data/bts-prepared.json");
const realInterface = fixture("tests/data/real-interface.json");
const diagrams = fixture("tests/data/interaction-diagrams.json");
const real = realInterface.value.cases.find(
  (entry) => entry.id === "barnase-barstar-interface-page-0",
).input;
const dense = createSyntheticInteractionExtent(
  diagrams.value.cases.find(
    (entry) => entry.id === "one-water-interface-centered",
  ).input,
);
const molecular = { kind: "molecular", input: bts.value.document };
const interaction = { kind: "interactions", input: real };
const scenarios = {
  molecular: [molecular],
  interface: [interaction],
  denseSynthetic: [{ kind: "interactions", input: dense }],
  combined: [molecular, interaction],
};

const dist = new URL("../dist/", import.meta.url);
const moduleHash = createHash("sha256");
let moduleBytes = 0;
for (const name of readdirSync(dist)
  .filter((n) => n.endsWith(".js"))
  .sort()) {
  const bytes = readFileSync(new URL(name, dist));
  moduleBytes += bytes.length;
  moduleHash.update(`${name}\0${bytes.length}\0`).update(bytes);
}

const measurementCount = 12;
const warmupCount = 2;
const viewport = { width: 1200, height: 900 };
const server = await startBrowserServer();
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
  });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === server.url
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${server.url}/tests/browser/harness.html`);
  await page.waitForFunction(() => window.ready);
  const results = {};
  for (const [name, inputs] of Object.entries(scenarios)) {
    const samples = [];
    let counts;
    for (let index = 0; index < warmupCount + measurementCount; index++) {
      const sample = await page.evaluate(
        async ({ inputs, name }) => {
          // Let pending browser work settle before opening a fresh pair of mounts.
          await new Promise(requestAnimationFrame);
          const mounts = [...document.querySelectorAll(".host")].slice(
            0,
            inputs.length,
          );
          const start = performance.now();
          const views = inputs.map(({ kind }, i) =>
            (kind === "molecular"
              ? api.createMolecularSvgView
              : api.createInteractionSvgView)(mounts[i], {
              instanceId: `benchmark-${i}`,
            }),
          );
          const layout = () =>
            mounts.map((mount) => {
              const svg = mount.querySelector(":scope > svg");
              const { width, height } = svg.getBoundingClientRect();
              if (width !== 440 || height !== 300)
                throw new Error(`Unexpected SVG bounds ${width} × ${height}`);
              return svg;
            });
          const replace = async () => {
            const received = await Promise.all(
              views.map((view, i) => view.replace(inputs[i].input)),
            );
            const refused = received.find(
              ({ status }) => status !== "accepted",
            );
            if (refused)
              throw new Error(
                `${name} fixture was refused: ${JSON.stringify(refused)}`,
              );
            return layout();
          };
          try {
            await replace();
            const firstSvgLayoutMs = performance.now() - start;
            const initial = views.map((view) => view.state.accepted.scene);

            let mark = performance.now();
            const roots = await replace();
            const warmReplacementMs = performance.now() - mark;
            const scenes = views.map((view) => view.state.accepted.scene);
            if (
              scenes.some(
                (scene, i) => scene.generation <= initial[i].generation,
              )
            )
              throw new Error(
                "Warm replacement did not advance the generation",
              );

            const targets = scenes.map((scene) =>
              scene.atoms
                ? { kind: "atom", semanticId: scene.atoms[0].semanticId }
                : scene.incidences[0].id,
            );
            mark = performance.now();
            views.forEach((view, i) =>
              view.setSelection(targets[i], scenes[i].generation),
            );
            layout();
            const selectionMs = performance.now() - mark;
            if (
              views.some((view, i) => {
                const pick = view.state.selection;
                return typeof targets[i] === "string"
                  ? pick?.visualId !== targets[i]
                  : pick?.semanticId !== targets[i].semanticId;
              })
            )
              throw new Error("Selection did not resolve the exact target");

            mark = performance.now();
            views.forEach((view) => view.zoomBy(1.25));
            layout();
            const zoomMs = performance.now() - mark;
            if (views.some((view) => view.state.viewport.zoom !== 1.25))
              throw new Error("Expected an actual camera update");

            mark = performance.now();
            const exports = views.map((view) => view.exportSvg());
            const exportMs = performance.now() - mark;
            if (exports.some((svg) => !svg.startsWith("<svg")))
              throw new Error("Expected a serialized SVG");

            const counts = scenes.map((scene, i) => ({
              svgElements: roots[i].querySelectorAll("*").length + 1,
              ...(scene.atoms
                ? { atoms: scene.atoms.length, bonds: scene.bonds.length }
                : {
                    parents: scene.fragments.length,
                    observations: scene.observations.length,
                    roles: scene.incidences.length,
                  }),
            }));
            mark = performance.now();
            views.forEach((view) => view.dispose());
            const disposalMs = performance.now() - mark;
            if (
              mounts.some((mount) => mount.childElementCount) ||
              document.querySelector("[data-molsyssketcher-measurement]")
            )
              throw new Error(
                "A disposed view left SVG resources in the document",
              );
            return {
              firstSvgLayoutMs,
              warmReplacementMs,
              selectionMs,
              zoomMs,
              exportMs,
              disposalMs,
              counts,
            };
          } finally {
            views.forEach((view) => view.dispose());
          }
        },
        { inputs, name },
      );
      const { counts: receivedCounts, ...timings } = sample;
      counts ??= receivedCounts;
      assert.deepEqual(receivedCounts, counts);
      if (index >= warmupCount) samples.push(timings);
    }
    results[name] = {
      counts,
      inputBytes: inputs.map(({ input }) =>
        Buffer.byteLength(JSON.stringify(input)),
      ),
      samples,
    };
  }
  assert.deepEqual(
    errors,
    [],
    "Benchmark pages must run without browser errors",
  );
  const receipt = {
    schemaVersion: 1,
    chromium: browser.version(),
    node: process.version,
    viewport,
    deviceScaleFactor: 1,
    warmupCount,
    measurementCount,
    module: { bytes: moduleBytes, sha256: moduleHash.digest("hex") },
    fixtures: [bts.identity, realInterface.identity, diagrams.identity],
    results,
  };
  writeFileSync(output, JSON.stringify(receipt, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(`Recorded ${measurementCount} samples for each SVG scenario.`);
} finally {
  try {
    await browser?.close();
  } finally {
    await server.close();
  }
}
