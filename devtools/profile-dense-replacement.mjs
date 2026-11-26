import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";
import { startBrowserServer } from "./browser-server.mjs";
import { attributeReplacementSamples } from "./frame-latency/cpu-attribution.mjs";

const [output] = process.argv.slice(2);
assert.ok(
  output,
  "Usage: node devtools/profile-dense-replacement.mjs OUTPUT_DIR",
);
const fixture = readFileSync(
  new URL("../tests/data/interaction-diagrams.json", import.meta.url),
);
const initial = JSON.parse(fixture).cases.find(
  (entry) => entry.id === "one-water-interface-centered",
).input;
const input = createSyntheticInteractionExtent(initial);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const warmupCount = 3;
const measurementCount = 12;
const samplingIntervalUs = 1000;

async function receiveBatch(page, cdp) {
  await page.evaluate(
    async ({ input, initial, warmupCount }) => {
      const mount = document.querySelector("#a");
      window.denseProfile = {
        input,
        mount,
        async openInitial() {
          this.view?.dispose();
          this.view = api.createInteractionSvgView(mount, {
            instanceId: "dense-profile",
          });
          if ((await this.view.replace(initial)).status !== "accepted")
            throw new Error("Initial interface refused");
          return this.view;
        },
      };
      for (let i = 0; i < warmupCount; i++) {
        const view = await denseProfile.openInitial();
        if ((await view.replace(input)).status !== "accepted")
          throw new Error("Dense warm-up refused");
        mount.querySelector(":scope > svg").getBoundingClientRect();
      }
    },
    { input, initial, warmupCount },
  );
  try {
    if (cdp) await cdp.send("Profiler.start");
    const samples = await page.evaluate(async (count) => {
      const { input, mount } = denseProfile;
      const samples = [];
      for (let i = 0; i < count; i++) {
        const view = await denseProfile.openInitial();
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
    layoutLifetime: "fresh-view-per-trial",
    unprofiledMs: control.samples,
    profiledMs: measured.samples,
    attribution: attributeReplacementSamples(measured.profile),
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
