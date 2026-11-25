import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";
import { startBrowserServer } from "./browser-server.mjs";

const [output] = process.argv.slice(2);
assert.ok(
  output,
  "Usage: node devtools/profile-dense-replacement.mjs OUTPUT_DIR",
);
const fixture = readFileSync(
  new URL("../tests/data/interaction-diagrams.json", import.meta.url),
);
const input = createSyntheticInteractionExtent(
  JSON.parse(fixture).cases.find(
    (entry) => entry.id === "one-water-interface-centered",
  ).input,
);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const warmupCount = 3;
const measurementCount = 12;
const samplingIntervalUs = 1000;

function attributeSamples(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map();
  for (const { id, children } of nodes.values())
    for (const child of children ?? []) parents.set(child, id);
  assert.ok(profile.samples?.length);
  assert.equal(profile.samples.length, profile.timeDeltas?.length);

  const stages = {
    validation: 0,
    snapshots: 0,
    construction: 0,
    routing: 0,
    renderSvg: 0,
    publishSvg: 0,
    garbageCollection: 0,
    idle: 0,
    other: 0,
  };
  const routing = {
    pairScoring: 0,
    search: 0,
    baselinePaths: 0,
    grid: 0,
    occupancy: 0,
    other: 0,
  };
  const routingFrames = new Map([
    ["interaction-routing.js:measureDiagramRoutes", "pairScoring"],
    ["interaction-routing.js:measureRouteSets", "pairScoring"],
    ["interaction-routing.js:search", "search"],
    ["interaction-layout.js:routeDiagramConnection", "baselinePaths"],
    ["interaction-routing.js:gridFor", "grid"],
    ["interaction-routing.js:occupy", "occupancy"],
  ]);
  const scoringCallersUs = {};
  for (const [index, id] of profile.samples.entries()) {
    const stack = [];
    for (
      let current = id;
      current !== undefined;
      current = parents.get(current)
    )
      stack.push(nodes.get(current).callFrame);
    const frames = stack.map(
      ({ url, functionName }) =>
        `${url.split("/").at(-1)}:${functionName.split(".").at(-1)}`,
    );
    const duration = profile.timeDeltas[index];
    if (frames.includes("interaction-routing.js:routeDiagramConnections")) {
      stages.routing += duration;
      const work =
        frames.map((frame) => routingFrames.get(frame)).find(Boolean) ??
        "other";
      routing[work] += duration;
      if (work === "pairScoring") {
        const scoringIndex = frames.findIndex(
          (frame) => routingFrames.get(frame) === "pairScoring",
        );
        const caller = stack[scoringIndex + 1];
        const location = `${frames[scoringIndex + 1]}:${caller.lineNumber + 1}`;
        scoringCallersUs[location] =
          (scoringCallersUs[location] ?? 0) + duration;
      }
    } else if (
      frames.includes("interaction-diagram.js:prepareInteractionDiagram")
    )
      stages.validation += duration;
    else if (
      frames.includes("interaction-scene.js:buildInteractionDiagramScene")
    )
      stages.construction += duration;
    else if (frames.includes("interaction-svg.js:renderInteractionDiagramSvg"))
      stages.renderSvg += duration;
    else if (frames.includes("interaction-view.js:#publish"))
      stages.publishSvg += duration;
    else if (frames.includes("json.js:snapshotJson"))
      stages.snapshots += duration;
    else if (frames[0] === ":(garbage collector)")
      stages.garbageCollection += duration;
    else if (frames[0] === ":(idle)") stages.idle += duration;
    else stages.other += duration;
  }
  assert.ok(stages.routing > 0 && routing.search > 0 && stages.validation > 0);
  return {
    sampleCount: profile.samples.length,
    stagesUs: stages,
    routingUs: routing,
    scoringCallersUs,
  };
}

async function receiveBatch(page, cdp) {
  await page.evaluate(
    async ({ input, warmupCount }) => {
      const mount = document.querySelector("#a");
      const view = api.createInteractionSvgView(mount, {
        instanceId: "dense-profile",
      });
      window.denseProfile = { input, mount, view };
      for (let i = 0; i < warmupCount; i++) {
        if ((await view.replace(input)).status !== "accepted")
          throw new Error("Dense warm-up refused");
        mount.querySelector(":scope > svg").getBoundingClientRect();
      }
    },
    { input, warmupCount },
  );
  try {
    if (cdp) await cdp.send("Profiler.start");
    const samples = await page.evaluate(async (count) => {
      const { input, mount, view } = denseProfile;
      const samples = [];
      for (let i = 0; i < count; i++) {
        const generation = view.state.accepted.scene.generation;
        const previous = mount.querySelector(":scope > svg");
        const start = performance.now();
        const result = await view.replace(input);
        const accepted = performance.now();
        const root = mount.querySelector(":scope > svg");
        const { width, height } = root.getBoundingClientRect();
        const laidOut = performance.now();
        if (
          result.status !== "accepted" ||
          result.accepted.scene.generation !== generation + 1 ||
          previous.isConnected ||
          width !== 440 ||
          height !== 300
        ) {
          throw new Error(
            "Expected an accepted generation and a fresh laid-out root",
          );
        }
        samples.push({
          replaceMs: accepted - start,
          boundsReadMs: laidOut - accepted,
          totalMs: laidOut - start,
        });
      }
      return samples;
    }, measurementCount);
    const { profile } = cdp ? await cdp.send("Profiler.stop") : {};
    const result = await page.evaluate(() => {
      const { mount, view } = denseProfile;
      const { scene } = view.state.accepted;
      return {
        observations: scene.observations.length,
        roles: scene.incidences.length,
        installedRoutes: [
          ...mount.querySelectorAll(
            '[data-layer="native-connections"] polyline',
          ),
        ].map((element) => element.getAttribute("points")),
        incidences: scene.incidences.map(({ member, route }) => ({
          member,
          route,
        })),
        routeQuality: scene.routeQuality,
      };
    });
    return { samples, result, profile };
  } finally {
    await page.evaluate(() => {
      const { mount, view } = denseProfile;
      view.dispose();
      delete window.denseProfile;
      if (
        mount.childElementCount ||
        document.querySelector("[data-molsyssketcher-measurement]")
      ) {
        throw new Error("Disposal left SVG elements behind");
      }
    });
  }
}

const server = await startBrowserServer();
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
  });
  const context = await browser.newContext({
    viewport: { width: 1200, height: 900 },
    deviceScaleFactor: 1,
  });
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
  const control = await receiveBatch(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", {
    interval: samplingIntervalUs,
  });
  const measured = await receiveBatch(page, cdp);
  await cdp.detach();
  assert.deepEqual(errors, []);
  assert.deepEqual(measured.result, control.result);
  assert.equal(control.result.observations, 8);
  assert.equal(control.result.roles, 48);
  assert.deepEqual(
    control.result.installedRoutes,
    control.result.incidences.map(({ route }) =>
      route.map(({ x, y }) => `${x},${y}`).join(" "),
    ),
  );
  const profile = JSON.stringify(measured.profile);
  const receipt = {
    schemaVersion: 1,
    chromium: browser.version(),
    node: process.version,
    fixtureSha256: sha256(fixture),
    inputSha256: sha256(JSON.stringify(input)),
    profileSha256: sha256(profile),
    routeQuality: control.result.routeQuality,
    receivedPathsSha256: sha256(JSON.stringify(control.result)),
    warmupCount,
    measurementCount,
    samplingIntervalUs,
    unprofiledMs: control.samples,
    profiledMs: measured.samples,
    attribution: attributeSamples(measured.profile),
  };
  writeFileSync(join(output, "dense-replacement.cpuprofile"), profile, {
    flag: "wx",
  });
  writeFileSync(
    join(output, "dense-replacement.json"),
    JSON.stringify(receipt, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    `Profiled ${measurementCount} verified dense replacements in Chromium.`,
  );
} finally {
  try {
    await browser?.close();
  } finally {
    await server.close();
  }
}
