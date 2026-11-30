import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";
import { molecularPickingExtent } from "./benchmark-molecular-picking.mjs";
import { receiveBrowserExample } from "./browser-example.mjs";
import { attributeReplacementSamples } from "./frame-latency/cpu-attribution.mjs";
import {
  lifecycleUnitSampler,
  receiveLifecycle,
} from "./frame-latency/lifecycle.mjs";
import { startPointerEventTrace } from "./frame-latency/pointer-event-trace.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const kind = "frame-latency-example";
const scope =
  "Trusted host clicks through the first captured PNG compositor frame with changed SVG pixels";
const captureEvidence = "changed-drawing-and-pointer-neighborhood@1";
const directory = join(import.meta.dirname, "frame-latency");
const readJson = (path) =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const warmups = 1;
const scenarios = ["molecular", "interaction", "combined"];
const operations = ["select", "zoom", "replace"];
const directOperations = ["pointer-select", "hover"];
const samplingIntervalUs = 1000;
const epoch = () => performance.timeOrigin + performance.now();

function stage(
  site,
  interfaceFile,
  ligandFile,
  aromaticFile,
  ionicFile,
  layout,
  molecularComponents,
) {
  const bts = readJson("examples/data/bts-prepared.json");
  const molecular = readJson("tests/data/rdkit-prepared.json").cases[0];
  const real = readJson("tests/data/real-interface.json").cases[0];
  const dense = readJson("tests/data/interaction-diagrams.json").cases.find(
    ({ id }) => id === "one-water-interface-centered",
  );
  let molecularNext = molecular.document;
  let interactionInitial = real.input;
  let next = createSyntheticInteractionExtent(dense.input);
  let profile = "synthetic";
  if (interfaceFile) {
    const stats = statSync(interfaceFile);
    assert.ok(
      stats.isFile() && stats.size <= 2_000_000,
      "Use a bounded native interface corpus",
    );
    const corpus = JSON.parse(readFileSync(interfaceFile));
    assert.equal(
      corpus.declaration?.profile,
      "barnase-barstar-legacy-covalent-control@1",
    );
    assert.equal(
      corpus.declaration.source.sha256,
      real.input.page.analysis.generation,
    );
    assert.ok([2, 4].includes(corpus.cases?.length));
    next = corpus.cases[1].input;
    const { native, analysis } = next.page;
    assert.deepEqual(analysis, real.input.page.analysis);
    assert.equal(native.page.total_count, 16);
    if (corpus.cases.length === 2) {
      interactionInitial = corpus.cases[0].input;
      assert.equal(next.parents.length, 2);
      assert.ok(
        next.parents.every(
          ({ summary }) =>
            summary?.provenance.retention === "observed-participant-atoms",
        ),
      );
      assert.deepEqual(
        native.page.occurrence_indices,
        [8, 9, 10, 11, 12, 13, 14, 15],
      );
      profile = "native-1brs-dense";
    } else {
      assert.deepEqual(native.page.occurrence_indices, [4, 5, 6, 7]);
      profile = "native-1brs";
    }
  }
  if (ionicFile) {
    const stats = statSync(ionicFile);
    assert.ok(
      stats.isFile() && stats.size <= 1_000_000,
      "Use the bounded owner-reference inputs",
    );
    const { references } = JSON.parse(readFileSync(ionicFile));
    interactionInitial = references["1iep-cation-pi"];
    next = references["1brs-ionic"];
    assert.equal(next.id, "1brs-owner-ionic-interface");
    assert.equal(next.page.native.page.total_count, 1);
    assert.equal(next.covalentSourceMap.atoms.length, 19);
    profile = "ionic-1brs";
  }
  const preparedLigand = ligandFile ?? aromaticFile;
  if (preparedLigand) {
    const stats = statSync(preparedLigand);
    assert.ok(
      stats.isFile() && stats.size <= 850_000,
      "Use the bounded 1IEP corpus",
    );
    const corpus = JSON.parse(readFileSync(preparedLigand));
    const classified = corpus.classifiedCases?.find(
      ({ cutoffNm }) => cutoffNm === 0.25,
    );
    assert.equal(classified?.profile, "baker-hubbard");
    assert.equal(classified.pages.length, 2);
    [interactionInitial, next] = classified.pages.map(({ input }) => input);
    assert.equal(next.composition.mode, "ligand-centered");
    assert.equal(
      next.page.native.page.method,
      "molsysmt.interactions.hbonds.get_hbonds",
    );
    assert.deepEqual(next.page.native.page.occurrence_indices, [3, 4]);
    assert.equal(next.page.native.page.total_count, 5);
    assert.deepEqual(interactionInitial.page.analysis, next.page.analysis);
    profile = "classified-1iep";
    if (aromaticFile) {
      assert.equal(corpus.aromaticCase?.profile, "aromatic-contact");
      assert.equal(corpus.aromaticCase.pages.length, 1);
      next = corpus.aromaticCase.pages[0].input;
      const native = next.page.native.page;
      assert.equal(next.composition.mode, "ligand-centered");
      assert.equal(
        native.method,
        "molsysmt.interactions.pi_pi.get_pi_pi_interactions",
      );
      assert.equal(native.n_atoms, 4481);
      assert.equal(native.total_count, 1);
      assert.notDeepEqual(interactionInitial.page.analysis, next.page.analysis);
      profile = "aromatic-1iep";
    }
    molecularNext = next.parents[next.composition.focusParentIndex].molecule;
    assert.equal(molecularNext.atoms.length, 69);
    assert.equal(
      molecularNext.original.source.generation,
      "051b8742c32adc05c07fb486a4e7c9327f84e131cee33ac4e6a568d07553eb38",
    );
  }
  const inputs = {
    molecular: {
      initial: molecularComponents
        ? molecularPickingExtent(molecularComponents)
        : bts.document,
      next: molecularNext,
    },
    interaction: {
      initial: interactionInitial,
      next,
      profile,
      ...(layout && { layout }),
    },
  };
  assert.ok(
    !layout || profile === "native-1brs-dense",
    "The matched layouts use the two native 1BRS windows",
  );
  stageExample(site, {
    kind,
    files: {
      "index.html": readFileSync(join(directory, "harness.html")),
      "app.mjs": readFileSync(join(directory, "app.mjs")),
      "inputs.json": JSON.stringify(inputs),
    },
  });
}

async function receiveFrames({
  page,
  send,
  listen,
  output,
  check,
  receipt,
  plan,
  trace,
}) {
  await page.waitForFunction(() => !!window.frameLatency);
  const codec = spawn("python", ["-u", join(directory, "decode_frame.py")], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exited = new Promise((resolve) => codec.once("close", resolve));
  await once(codec, "spawn");
  const replies = createInterface({ input: codec.stdout })[
    Symbol.asyncIterator
  ]();
  const frames = [];
  let failure;
  codec.stdin.on("error", (error) => {
    failure ??= error;
  });
  const unsubscribe = listen((frame) => {
    const observedMs = plan.timingBreakdown ? epoch() : null;
    void send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(
      (error) => {
        failure ??= error;
      },
    );
    if (frames.length >= 32) {
      failure ??= Error("Screencast frame buffer overflow");
      return;
    }
    frames.push({ frame, observedMs });
  });
  let started = false;
  async function next(
    { marker, views, viewport, pointer },
    color,
    threshold,
    before,
  ) {
    const expires = Date.now() + 4500;
    let rejectedCompletedFrames = 0;
    while (Date.now() < expires) {
      if (failure) throw failure;
      const observed = frames.shift();
      if (!observed) {
        await delay(5);
        continue;
      }
      const { frame, observedMs } = observed;
      const frameMs = frame.metadata.timestamp * 1000;
      assert.ok(
        Number.isFinite(frameMs),
        "The compositor must supply an epoch timestamp",
      );
      if (frameMs < threshold) continue;
      codec.stdin.write(
        JSON.stringify({ data: frame.data, marker, views, viewport, pointer }) +
          "\n",
      );
      const { value, done } = await replies.next();
      if (done) throw failure ?? Error("The frame decoder exited");
      const pixels = JSON.parse(value);
      if (
        pixels.marker.every((actual, i) => Math.abs(actual - color[i]) <= 12)
      ) {
        assert.ok(
          pixels.views.every(({ drawn }) => drawn),
          "Each measured SVG must contain rendered detail",
        );
        const hashes = pixels.views.map(({ sha256 }) => sha256);
        if (pointer)
          assert.equal(
            typeof pixels.pointerPixels,
            "string",
            "Missing pointer crop",
          );
        if (before) {
          assert.equal(hashes.length, before.hashes.length);
          if (
            hashes.some((hash, i) => hash === before.hashes[i]) ||
            (pointer && pixels.pointerPixels === before.pointerPixels)
          ) {
            rejectedCompletedFrames++;
            continue;
          }
        }
        return {
          frameMs,
          observedMs,
          decodedMs: plan.timingBreakdown ? epoch() : null,
          hashes,
          pointerPixels: pixels.pointerPixels,
          rejectedCompletedFrames,
        };
      }
    }
    throw Error("Timed out waiting for the expected compositor frame");
  }

  const workloads = [];
  const {
    selectedScenarios,
    selectedOperations,
    measured,
    denseProfile,
    freshLayout,
    retainPointerScene,
    pointerConnector,
    timingBreakdown,
    unit,
    beforeHost,
  } = plan;
  const interactionProfile = await page.evaluate(
    () => frameLatency.interactionProfile ?? "synthetic",
  );
  const interactionLayout = await page.evaluate(
    () => frameLatency.interactionLayout,
  );
  assert.ok(
    [
      "synthetic",
      "native-1brs",
      "native-1brs-dense",
      "classified-1iep",
      "aromatic-1iep",
      "ionic-1brs",
    ].includes(interactionProfile),
  );
  const profileClicks = denseProfile === "cpu";
  let profilerEnabled = false;
  let sequence = 0;
  try {
    if (profileClicks) {
      await send("Profiler.enable");
      profilerEnabled = true;
      await send("Profiler.setSamplingInterval", {
        interval: samplingIntervalUs,
      });
    }
    await send("Page.startScreencast", {
      format: "png",
      everyNthFrame: 1,
      maxWidth: 640,
      maxHeight: 450,
    });
    started = true;
    for (const scenario of selectedScenarios) {
      for (const operation of selectedOperations) {
        const direct = directOperations.includes(operation);
        const hover = operation === "hover";
        const samples = [];
        let viewport;
        let pointerSceneGeneration;
        let beforeMeasured;
        for (let sample = 0; sample < measured + warmups; sample++) {
          if (sample === warmups) beforeMeasured = unit?.sample();
          if (direct)
            await send("Input.dispatchMouseEvent", {
              type: "mouseMoved",
              x: 5,
              y: 5,
            });
          frames.length = 0;
          const arm = await page.evaluate((trial) => frameLatency.arm(trial), {
            scenario,
            operation,
            freshLayout,
            ...(retainPointerScene && { retainPointerScene }),
            ...(pointerConnector && { pointerConnector }),
            timingBreakdown,
            sequence: sequence++,
          });
          const { x, y, colors, target } = arm;
          const regions = direct ? { ...arm, pointer: { x, y } } : arm;
          if (retainPointerScene) {
            assert.ok(
              Number.isSafeInteger(arm.pointerSceneGeneration) &&
                arm.pointerSceneGeneration >= 1,
              "The staged example must support retained pointer scenes",
            );
            pointerSceneGeneration ??= arm.pointerSceneGeneration;
            assert.equal(arm.pointerSceneGeneration, pointerSceneGeneration);
          }
          const move = () =>
            send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
          let { readyMs } = arm;
          if (operation === "pointer-select") {
            await move();
            readyMs = await page.evaluate(
              (color) => frameLatency.readyFrame(color),
              colors.ready,
            );
          }
          viewport ??= arm.viewport;
          assert.deepEqual(arm.viewport, viewport);
          const ready = await next(regions, colors.ready, readyMs - 25);
          if (!direct) await move();
          const timed = sample >= warmups;
          const profiling = timed && profileClicks;
          if (profiling) await send("Profiler.start");
          let inputMs, commitMs, profile;
          try {
            if (hover) await move();
            else
              for (const [type, buttons] of [
                ["mousePressed", 1],
                ["mouseReleased", 0],
              ])
                await send("Input.dispatchMouseEvent", {
                  type,
                  x,
                  y,
                  button: "left",
                  buttons,
                  clickCount: 1,
                });
            await page.waitForFunction(
              () => !!frameLatency.completion,
              undefined,
              { timeout: 5000 },
            );
            ({ inputMs, commitMs } = await page.evaluate(
              () => frameLatency.completion,
            ));
          } finally {
            if (profiling) ({ profile } = await send("Profiler.stop"));
          }
          assert.ok(inputMs >= readyMs && commitMs >= inputMs);
          const complete = await next(regions, colors.complete, inputMs, ready);
          let timing;
          if (timed && timingBreakdown) {
            await page.waitForFunction(
              () => !!frameLatency.completion?.animationFrameMs,
            );
            const animationMs = await page.evaluate(
              () => frameLatency.completion.animationFrameMs,
            );
            assert.ok(
              animationMs >= commitMs &&
                complete.decodedMs >= complete.observedMs,
            );
            timing = {
              commitToAnimationCallbackMs: animationMs - commitMs,
              frameTimestampToListenerMs:
                complete.observedMs - complete.frameMs,
              listenerToDecodedMs: complete.decodedMs - complete.observedMs,
            };
            if (operation === "pointer-select")
              timing.eventTiming = await page.evaluate(
                ({ time, marker }) => {
                  if (marker)
                    performance.mark(marker, {
                      startTime: time - performance.timeOrigin,
                    });
                  return (
                    frameLatency.clickTiming?.(time) ?? {
                      status: "probe-unavailable",
                    }
                  );
                },
                {
                  time: inputMs,
                  marker: trace && trace.markerPrefix + samples.length,
                },
              );
          }
          if (timed)
            samples.push({
              inputToCommitMs: commitMs - inputMs,
              inputToFrameMs: complete.frameMs - inputMs,
              ...(target && { target }),
              baselinePixels: ready.hashes,
              updatedPixels: complete.hashes,
              rejectedCompletedFrames: complete.rejectedCompletedFrames,
              ...(direct && {
                pointerPixels: {
                  before: ready.pointerPixels,
                  after: complete.pointerPixels,
                },
              }),
              ...(timing && { timingBreakdown: timing }),
              ...(denseProfile && {
                receivedPathsSha256: await receiveReplacementPaths(
                  page,
                  interactionProfile,
                  interactionLayout,
                ),
              }),
              ...(profiling && {
                cpuProfile: attributeReplacementSamples(profile),
              }),
            });
        }
        console.log(
          `Received ${measured} trusted ${scenario}/${operation} frames.`,
        );
        workloads.push({
          scenario,
          operation,
          viewport,
          ...(retainPointerScene && { pointerSceneGeneration }),
          ...(unit && {
            resources: { beforeMeasured, afterMeasured: unit.sample() },
          }),
          samples,
        });
      }
    }
    check(
      "trusted_input_and_changed_svg_pixels",
      workloads.length === selectedOperations.length * selectedScenarios.length,
    );
    const measurement =
      JSON.stringify(
        {
          schemaVersion: 1,
          captureEvidence,
          scope: plan.scope,
          warmups,
          measured,
          interactionProfile,
          ...(interactionLayout && { interactionLayout }),
          layoutLifetime: freshLayout
            ? "fresh-view-per-trial"
            : "retained-view",
          ...(retainPointerScene && { pointerSceneLifetime: "retained" }),
          ...(denseProfile && { denseProfile }),
          ...(profileClicks && { samplingIntervalUs }),
          ...(timingBreakdown && { timingBreakdown: true }),
          ...(unit && { resources: { limits: unit.limits, beforeHost } }),
          workloads,
        },
        null,
        2,
      ) + "\n";
    writeFileSync(join(output, "frame-latency.json"), measurement, {
      flag: "wx",
    });
    receipt.frameLatencySha256 = createHash("sha256")
      .update(measurement)
      .digest("hex");
  } finally {
    unsubscribe();
    try {
      if (started) await send("Page.stopScreencast");
    } finally {
      try {
        if (profilerEnabled) await send("Profiler.disable");
      } finally {
        codec.stdin.end();
        await replies.return();
        const code = await exited;
        assert.equal(code, 0, "PNG decoder exit");
      }
    }
  }
}

async function receiveReplacementPaths(page, profile, layout) {
  const result = await page.evaluate(() =>
    frameLatency.inspectDenseReplacement(),
  );
  if (layout) {
    assert.equal(
      result.layout,
      layout === "column"
        ? "between-source-summaries@1"
        : "fixed-fragments-lanes@1",
    );
    if (layout === "column") {
      assert.equal(result.routeQuality.received.crossings, 0);
      assert.equal(result.routeQuality.received.sharedLength, 0);
    }
  }
  if (profile === "native-1brs") {
    assert.deepEqual(result.occurrences, [4, 5, 6, 7]);
    assert.equal(result.incidences.length, 12);
  } else if (profile === "native-1brs-dense") {
    assert.deepEqual(result.occurrences, [8, 9, 10, 11, 12, 13, 14, 15]);
    assert.deepEqual(
      result.incidences.map(({ member }) => member.role),
      result.occurrences.flatMap(() => ["donor", "hydrogen", "acceptor"]),
    );
  } else if (profile === "classified-1iep") {
    assert.deepEqual(result.occurrences, [3, 4]);
    assert.equal(result.incidences.length, 6);
  } else if (profile === "aromatic-1iep") {
    assert.deepEqual(result.occurrences, [0]);
    assert.deepEqual(
      result.incidences.map(({ member }) => [
        member.role,
        member.atoms.map(({ sourceIndex }) => sourceIndex),
      ]),
      [
        ["ring_a", [450, 451, 453, 455, 457, 459]],
        ["ring_b", [4418, 4419, 4420, 4421, 4422, 4423]],
      ],
    );
  } else if (profile === "ionic-1brs") {
    assert.deepEqual(result.occurrences, [0]);
    assert.deepEqual(
      result.incidences.map(({ member }) => [member.role, member.atoms.length]),
      [
        ["positive", 4],
        ["negative", 3],
      ],
    );
  } else {
    assert.equal(new Set(result.occurrences).size, 8);
    assert.equal(result.incidences.length, 48);
  }
  assert.deepEqual(
    result.paths,
    result.incidences.map(({ route }) =>
      route.map(({ x, y }) => `${x},${y}`).join(" "),
    ),
  );
  return createHash("sha256").update(JSON.stringify(result)).digest("hex");
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    scenario: { type: "string" },
    operations: { type: "string" },
    samples: { type: "string" },
    "dense-profile": { type: "string" },
    "fresh-layout": { type: "boolean" },
    "retain-pointer-scene": { type: "boolean" },
    "native-interface": { type: "string" },
    "classified-ligand": { type: "string" },
    "aromatic-ligand": { type: "string" },
    "ionic-reference": { type: "string" },
    "interface-layout": { type: "string" },
    "molecular-components": { type: "string" },
    lifecycle: { type: "boolean" },
    "lifecycle-cycles": { type: "string" },
    "lifecycle-unit": { type: "string" },
    "frame-unit": { type: "string" },
    desktop: { type: "boolean" },
    "timing-breakdown": { type: "boolean" },
    "pointer-event-trace": { type: "boolean" },
    "pointer-connector": { type: "boolean" },
    "software-compositing": { type: "boolean" },
  },
});
const [mode, site, output, sabueso, nativeScenario] = positionals;
const lifecycleCycles = Number(values["lifecycle-cycles"] ?? 24);
assert.ok(
  values["lifecycle-cycles"] === undefined ||
    (values.lifecycle &&
      Number.isSafeInteger(lifecycleCycles) &&
      lifecycleCycles >= 6 &&
      lifecycleCycles <= 96),
  "Select between 6 and 96 cycles for lifecycle receiving",
);
assert.ok(
  values["lifecycle-unit"] === undefined ||
    (values.lifecycle && ["chromium", "qt"].includes(mode)),
  "A dedicated service can accompany lifecycle receiving",
);
assert.ok(
  values["frame-unit"] === undefined ||
    (!values.lifecycle && ["chromium", "qt"].includes(mode)),
  "A frame unit requires captured-frame receiving",
);
assert.ok(
  !values.desktop ||
    (["chromium", "qt"].includes(mode) &&
      Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)),
  "Desktop receiving requires an existing graphical session",
);
assert.ok(
  !values["timing-breakdown"] ||
    (["chromium", "qt"].includes(mode) && !values.lifecycle),
  "Timing breakdown is available for frame receiving",
);
assert.ok(
  !values["pointer-event-trace"] ||
    (mode === "chromium" &&
      values.operations === "pointer-select" &&
      values["timing-breakdown"]),
  "The Chromium pointer event trace requires pointer selection and timing breakdown",
);
const softwareCompositing = values["software-compositing"] ?? false;
assert.ok(
  !softwareCompositing ||
    (mode === "chromium" && !values.desktop && !values.lifecycle),
  "Software compositing is a headless Chromium capture diagnostic",
);
const nativeInputs = [
  values["native-interface"],
  values["classified-ligand"],
  values["aromatic-ligand"],
  values["ionic-reference"],
];
const interfaceLayout = values["interface-layout"];
const molecularComponents = Number(values["molecular-components"] ?? 0);
assert.ok(
  values["molecular-components"] === undefined ||
    (mode === "stage" &&
      Number.isSafeInteger(molecularComponents) &&
      molecularComponents >= 1 &&
      molecularComponents <= 128),
  "Stage between 1 and 128 synthetic two-atom components",
);
assert.ok(
  interfaceLayout === undefined ||
    (mode === "stage" && ["rail", "column"].includes(interfaceLayout)),
  "Stage the matched layout with --interface-layout rail or column",
);
assert.ok(
  !nativeInputs.some(Boolean) || mode === "stage",
  "Stage the native input first",
);
assert.ok(
  nativeInputs.filter(Boolean).length <= 1,
  "Choose one native profile",
);
const only = values.scenario ?? nativeScenario;
assert.ok(!only || scenarios.includes(only), "Unknown scenario");
assert.ok(!nativeScenario || !values.scenario, "Supply the scenario once");
const selectedScenarios = only ? [only] : scenarios;
const selectedOperations = values.operations?.split(",") ?? operations;
assert.ok(
  new Set(selectedOperations).size === selectedOperations.length &&
    selectedOperations.every((operation) =>
      [...operations, ...directOperations].includes(operation),
    ),
  "Supply distinct operations from select, zoom, replace, pointer-select and hover",
);
assert.ok(
  !selectedOperations.includes("pointer-select") ||
    only === "molecular" ||
    only === "interaction",
  "Direct pointer selection measures one molecular or interaction view",
);
assert.ok(
  !selectedOperations.includes("hover") || only === "molecular",
  "Hover measures the molecular view",
);
const measured = Number(values.samples ?? 6);
assert.ok(
  Number.isSafeInteger(measured) && measured > 0,
  "Expected a positive sample count",
);
// The harness uses seven green and nine blue levels for unique ready markers.
assert.ok(
  selectedScenarios.length * selectedOperations.length * (measured + warmups) <=
    63,
  "Split the workload across launches to keep every ready marker distinct",
);
const denseProfile = values["dense-profile"];
assert.ok(
  !denseProfile ||
    (["control", "cpu"].includes(denseProfile) &&
      only === "interaction" &&
      values.operations === "replace" &&
      !values.lifecycle),
  "Dense profiling requires --scenario interaction --operations replace and a control or cpu mode",
);
assert.ok(
  !values.lifecycle || (only && !values.operations && !values.samples),
  "Lifecycle receiving requires exactly one scenario",
);
const retainPointerScene = values["retain-pointer-scene"];
const pointerConnector = values["pointer-connector"];
assert.ok(
  !pointerConnector ||
    (["chromium", "qt"].includes(mode) &&
      only === "interaction" &&
      values.operations === "pointer-select" &&
      !values.lifecycle),
  "Connector receiving requires direct pointer selection in the Interaction View",
);
assert.ok(
  !retainPointerScene ||
    (["chromium", "qt"].includes(mode) &&
      values.operations === "pointer-select" &&
      !values["fresh-layout"] &&
      !values.lifecycle),
  "Retaining the SVG scene requires pointer selection without fresh layout",
);
const lifecycleUnit = lifecycleUnitSampler(values["lifecycle-unit"]);
const freshLayout = values["fresh-layout"] || denseProfile === "cpu";
const frameUnit = lifecycleUnitSampler(values["frame-unit"]);
const plan = {
  scope: selectedOperations.some((operation) =>
    directOperations.includes(operation),
  )
    ? "Trusted SVG pointer input through the first captured compositor frame with changed drawing pixels"
    : scope,
  selectedScenarios,
  selectedOperations,
  measured,
  denseProfile,
  freshLayout,
  retainPointerScene,
  pointerConnector,
  timingBreakdown: values["timing-breakdown"],
  unit: frameUnit,
  beforeHost: frameUnit?.sample(),
};
async function receive(transport) {
  if (values.desktop) {
    const display = await transport.page.evaluate(() => ({
      screenCssPixels: { width: screen.width, height: screen.height },
      colorDepth: screen.colorDepth,
      devicePixelRatio: window.devicePixelRatio,
      visualViewportScale: window.visualViewport?.scale ?? null,
    }));
    const sessionType = process.env.XDG_SESSION_TYPE;
    transport.receipt.desktopContext = {
      platform: process.platform,
      workstation: hostname(),
      sessionType: ["wayland", "x11"].includes(sessionType)
        ? sessionType
        : null,
      displayEndpoints: {
        x11: process.env.DISPLAY || null,
        wayland: process.env.WAYLAND_DISPLAY || null,
      },
      ...display,
    };
  }
  return values.lifecycle
    ? receiveLifecycle({
        ...transport,
        scenario: only,
        measuredCycles: lifecycleCycles,
        unit: lifecycleUnit,
      })
    : receiveFrames({ ...transport, plan });
}
if (mode === "stage" && site) {
  stage(site, ...nativeInputs, interfaceLayout, molecularComponents);
} else if (mode === "chromium") {
  await receiveBrowserExample({
    site,
    output,
    kind,
    desktop: values.desktop,
    softwareCompositing,
    receive: async ({ page, check, receipt }) => {
      if (softwareCompositing || values["pointer-event-trace"]) {
        const browserSession = await page
          .context()
          .browser()
          .newBrowserCDPSession();
        try {
          const { gpu } = await browserSession.send("SystemInfo.getInfo");
          receipt.chromiumCompositing = {
            requested: softwareCompositing ? "software" : "default",
            gpuCompositing: gpu.featureStatus?.gpu_compositing ?? null,
            rasterization: gpu.featureStatus?.rasterization ?? null,
            renderer: gpu.auxAttributes?.glRenderer ?? null,
          };
        } finally {
          await browserSession.detach();
        }
      }
      const session = await page.context().newCDPSession(page);
      let trace;
      try {
        if (values["pointer-event-trace"])
          trace = await startPointerEventTrace(session);
        await receive({
          page,
          output,
          check,
          receipt,
          trace,
          send: session.send.bind(session),
          listen: (handler) => {
            session.on("Page.screencastFrame", handler);
            return () => session.off("Page.screencastFrame", handler);
          },
        });
        if (trace) {
          const pointerTrace = trace;
          trace = undefined;
          const samples = await pointerTrace.finish(measured);
          writeFileSync(
            join(output, "pointer-event-trace.json"),
            JSON.stringify({ schemaVersion: 1, samples }, null, 2) + "\n",
            { flag: "wx" },
          );
        }
      } catch (error) {
        await trace?.finish().catch(() => {});
        await session.detach().catch(() => {});
        throw error;
      }
      await session.detach();
    },
  });
} else if (mode === "qt") {
  await receiveQtExample({
    site,
    output,
    sabueso,
    desktop: values.desktop,
    scope: values.lifecycle
      ? "Repeated SVG view lifetime and renderer counters"
      : plan.scope,
    receive: async ({ page, check, receipt }) => {
      await receive({
        page,
        output,
        check,
        receipt,
        send: page.send.bind(page),
        listen: (handler) => {
          const receive = (event) => {
            const message = JSON.parse(event.data);
            if (message.method === "Page.screencastFrame")
              handler(message.params);
          };
          page.socket.addEventListener("message", receive);
          return () => page.socket.removeEventListener("message", receive);
        },
      });
    },
  });
} else {
  throw Error(
    "Usage: receive-frame-latency.mjs stage SITE [--native-interface FILE | --classified-ligand FILE | --aromatic-ligand FILE | --ionic-reference FILE] [--interface-layout rail|column] [--molecular-components COUNT] | chromium SITE OUTPUT | qt SITE OUTPUT SABUESO [SCENARIO], with optional --scenario, --operations, --samples, --dense-profile, --fresh-layout, --retain-pointer-scene, --frame-unit, --lifecycle, --lifecycle-cycles, --lifecycle-unit, --desktop or --timing-breakdown",
  );
}
