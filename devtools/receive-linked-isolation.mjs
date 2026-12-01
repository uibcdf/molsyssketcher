import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import {
  collectRendererLifetime,
  configureQtLifetimeNetwork,
  lifecycleUnitSampler,
  measureRendererLifetime,
} from "./frame-latency/lifecycle.mjs";
import { receiveQtViewerBuffers } from "./frame-latency/qt-viewer-buffers.mjs";
import { selectModelReplay } from "./linked-isolation/replay-operations.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const kind = "linked-interaction-example";
const retainedViewerModes = [
  "viewer-reuse-document",
  "viewer-reuse-controller",
];
const modes = [
  "diagram",
  "viewer-fetch",
  "viewer-stream",
  "viewer-import",
  "viewer-webgl",
  "viewer-empty",
  "viewer",
  ...retainedViewerModes,
  "linked",
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function stage(profile, output) {
  const manifest = JSON.parse(
    readFileSync(join(profile, "handoff-manifest.json")),
  );
  assert.equal(manifest.kind, kind);
  assert.equal(manifest.module, "assets/share/molsyssketcher/dist/index.js");
  const hashes = new Map(
    manifest.files.map((file) => [file.path, file.sha256]),
  );
  const files = {};
  for (const path of [
    "index.html",
    "linked.mjs",
    "linked.json",
    "structure.html",
    "structure.mjs",
    "viewer.js",
    manifest.module,
  ]) {
    files[path] = readFileSync(join(profile, path));
    assert.equal(digest(files[path]), hashes.get(path), path);
  }
  assert.equal(
    digest(files["viewer.js"]),
    JSON.parse(files["linked.json"]).runtime.sha256,
  );
  delete files[manifest.module];
  files["linked-view.html"] = files["index.html"];
  const view = files["index.html"].toString("utf8");
  files["isolated-view.html"] = view.replace("./linked.mjs", "./isolated.mjs");
  assert.notEqual(files["isolated-view.html"], view);
  files["isolated.mjs"] = readFileSync(
    new URL("./linked-isolation/isolated.mjs", import.meta.url),
  );
  const structure = files["structure.html"].toString("utf8");
  files["viewer-bytes.json"] = JSON.stringify(files["viewer.js"].byteLength);
  for (const probe of ["fetch", "stream", "import", "webgl"]) {
    const script = `${probe}-only.mjs`;
    const page = `structure-${probe}.html`;
    files[page] = structure.replace("./structure.mjs", `./${script}`);
    assert.notEqual(files[page], structure);
    files[script] = readFileSync(
      new URL(`./linked-isolation/${script}`, import.meta.url),
    );
  }
  files["structure-retained.html"] = structure.replace(
    "./structure.mjs",
    "./retained-viewer.mjs",
  );
  assert.notEqual(files["structure-retained.html"], structure);
  files["retained-viewer.mjs"] = readFileSync(
    new URL("./linked-isolation/retained-viewer.mjs", import.meta.url),
  );
  files["replay-operations.mjs"] = readFileSync(
    new URL("./linked-isolation/replay-operations.mjs", import.meta.url),
  );
  files["index.html"] = `<!doctype html><meta charset="utf-8">
<title>Linked view lifecycle measurement</title>
<style>body{margin:0}iframe{width:100%;height:760px;border:0}</style>
<main></main>`;
  stageExample(output, {
    kind,
    files,
    installedPrefix: join(profile, "assets"),
  });
}

async function inspectRetainedViewer(
  page,
  send,
  captureCreationStacks,
  queryDetachedDom,
) {
  const connected = await page.evaluate(() => {
    const preview = document.querySelector("main iframe").contentDocument;
    const inner = preview.querySelector("#structure").contentDocument;
    const walker = inner.createTreeWalker(inner);
    let nodes = 0;
    while (walker.nextNode()) nodes++;
    return {
      nodes,
      elements: inner.querySelectorAll("*").length,
      canvases: inner.querySelectorAll("canvas").length,
    };
  });
  if (!queryDetachedDom) return { connected };
  return {
    connected,
    ...(await inspectDetachedDom(send, captureCreationStacks)),
  };
}

async function inspectDetachedDom(send, captureCreationStacks = false) {
  const { detachedNodes } = await send("DOM.getDetachedDomNodes");
  const rootCounts = {};
  for (const { treeNode, retainedNodeIds } of detachedNodes) {
    const { nodeName, attributes = [] } = treeNode;
    const classIndex = attributes.findIndex(
      (name, index) => index % 2 === 0 && name === "class",
    );
    const className =
      classIndex < 0 ? "" : attributes[classIndex + 1].trim().split(/\s+/u)[0];
    const key = className ? `${nodeName}.${className}` : nodeName;
    const count = (rootCounts[key] ??= { trees: 0, retainedNodes: 0 });
    count.trees++;
    count.retainedNodes += retainedNodeIds.length;
  }
  const inspection = {
    detachedTrees: detachedNodes.length,
    detachedRetainedNodes: Object.values(rootCounts).reduce(
      (sum, { retainedNodes }) => sum + retainedNodes,
      0,
    ),
    rootCounts,
    ...(captureCreationStacks && {
      creationStacks: await readDetachedCreationStacks(send, detachedNodes),
    }),
  };
  // A detached DOM query binds nodes to this session until the node map resets.
  await send("DOM.getDocument", { depth: 0 });
  return inspection;
}

async function readDetachedCreationStacks(send, detachedNodes) {
  const roots = detachedNodes.slice(0, 96).map(({ treeNode }) => treeNode);
  const { nodeIds } = await send("DOM.pushNodesByBackendIdsToFrontend", {
    backendNodeIds: roots.map(({ backendNodeId }) => backendNodeId),
  });
  const records = [];
  for (const [index, nodeId] of nodeIds.entries()) {
    if (!nodeId) continue;
    const { creation } = await send("DOM.getNodeStackTraces", { nodeId });
    const frames = creation?.callFrames
      .filter(({ url }) => url.endsWith("/viewer.js"))
      .slice(0, 8)
      .map(({ functionName, lineNumber, columnNumber }) => ({
        functionName,
        line: lineNumber + 1,
        column: columnNumber + 1,
      }));
    if (frames?.length) records.push({ node: roots[index].nodeName, frames });
  }
  return {
    availableRoots: detachedNodes.length,
    sampledRoots: roots.length,
    records,
  };
}

async function receive(host, site, output, mode, cycles, settleMs, sabueso) {
  assert.ok(modes.includes(mode));
  assert.ok(Number.isInteger(cycles) && cycles > 0 && cycles <= 24);
  assert.ok(Number.isInteger(settleMs) && settleMs >= 0 && settleMs <= 2_000);
  const measureViewerTransfer =
    process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_TRANSFER === "1";
  assert.ok(
    !measureViewerTransfer || mode === "viewer-stream" || mode === "viewer",
    "Viewer transfer sampling requires viewer-stream or viewer mode.",
  );
  const retainViewer = retainedViewerModes.includes(mode);
  const inspection = process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_INSPECTION;
  assert.ok(
    !inspection ||
      (host === "chromium" &&
        mode === "viewer-reuse-controller" &&
        ["idle", "empty", "model", "full"].includes(inspection)),
    "Viewer inspection requires Chromium controller reuse and idle, empty, model or full replay.",
  );
  const captureCreationStacks =
    process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_CREATION_STACKS === "1";
  assert.ok(
    !captureCreationStacks || inspection,
    "Viewer creation stacks require the Chromium viewer inspection.",
  );
  const inspectFinalOnly =
    process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_DETACHED_FINAL_ONLY === "1";
  assert.ok(
    !inspectFinalOnly || inspection,
    "Final-only detached DOM queries require the Chromium viewer inspection.",
  );
  const operations = process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_OPERATIONS;
  const extras = operations ? operations.split(",") : [];
  let expectedViewerOperations;
  if (extras.length) {
    assert.equal(inspection, "model", "Extra operations require model replay.");
    const { messages } = JSON.parse(readFileSync(join(site, "linked.json")));
    expectedViewerOperations = selectModelReplay(messages, extras).map(
      ({ op }) => op,
    );
  }
  const unitName = process.env.MOLSYSSKETCHER_LIFETIME_UNIT;
  const anonymousMappings =
    process.env.MOLSYSSKETCHER_LIFETIME_VIEWER_MAPPINGS === "1";
  assert.ok(
    !anonymousMappings || unitName,
    "Viewer memory mappings require a dedicated Linux unit.",
  );
  const unit = lifecycleUnitSampler(unitName, {
    processMemory: true,
    anonymousMappings,
  });
  const terminalIdleMs = Number(
    process.env.MOLSYSSKETCHER_LIFETIME_TERMINAL_IDLE_MS ?? 0,
  );
  assert.ok(
    Number.isInteger(terminalIdleMs) &&
      terminalIdleMs >= 0 &&
      terminalIdleMs <= 30_000 &&
      (terminalIdleMs === 0 || unit),
    "Terminal idle sampling requires a dedicated unit and a wait of at most 30 seconds.",
  );
  const traceQtViewerBuffers =
    process.env.MOLSYSSKETCHER_LIFETIME_QT_VIEWER_BUFFERS === "1";
  assert.ok(
    !traceQtViewerBuffers ||
      (host === "qt" && unit && (mode === "viewer" || retainViewer)),
    "Viewer buffer tracing requires an isolated Qt viewer run in a dedicated unit.",
  );
  const exercise = async ({ page, check, send }) => {
    const networkRecording =
      host === "qt" ? await configureQtLifetimeNetwork(send) : undefined;
    const times = [];
    const closeTimes = [];
    const viewerTransfers = [];
    const canvasProfiles = [];
    const teardown = {};
    const recordTeardown = async (phase) => {
      teardown[phase] = {
        ...(await collectRendererLifetime(send, unit)),
        detached: await inspectDetachedDom(send),
      };
    };
    let initialEmpty;
    if (terminalIdleMs) {
      await page.waitForFunction(
        () =>
          document.readyState === "complete" &&
          document.querySelector("main")?.childElementCount === 0,
      );
      initialEmpty = await collectRendererLifetime(send, unit);
    }
    if (inspection) await recordTeardown("beforeFirstOpen");
    const measurement = await measureRendererLifetime({
      send,
      measuredCycles: cycles,
      unit,
      ...(inspection && {
        inspect: (completed) =>
          inspectRetainedViewer(
            page,
            send,
            captureCreationStacks && completed === cycles,
            !inspectFinalOnly || completed === cycles,
          ),
      }),
      ...(traceQtViewerBuffers && {
        inspect: async () => ({
          viewerBuffers: await receiveQtViewerBuffers(page),
        }),
      }),
      async exercise(count) {
        for (let i = 0; i < count; i++) {
          const started = performance.now();
          await page.evaluate(
            ({ mode, retainViewer, inspection, extras }) => {
              const mount = document.querySelector("main");
              const previous = mount.querySelector("iframe");
              if (retainViewer && previous) {
                previous.hidden = false;
              } else {
                const frame = document.createElement("iframe");
                const params = new URLSearchParams({ view: mode });
                if (inspection) params.set("replay", inspection);
                for (const op of extras) params.append("op", op);
                frame.src =
                  mode === "linked"
                    ? "linked-view.html"
                    : `isolated-view.html?${params}`;
                mount.append(frame);
              }
            },
            { mode, retainViewer, inspection, extras },
          );
          if (retainViewer) {
            await page.waitForFunction(
              () =>
                !!document.querySelector("main iframe").contentWindow.isolated
                  ?.open,
            );
            await page.evaluate(() =>
              document
                .querySelector("main iframe")
                .contentWindow.isolated.open(),
            );
          }
          await page.waitForFunction((mode) => {
            const { contentWindow } = document.querySelector("main iframe");
            if (
              !contentWindow.linkedExample?.target() &&
              !contentWindow.isolated
            )
              return false;
            const visible = (node) => {
              const box = node?.getBoundingClientRect();
              return !!box?.width && !!box.height;
            };
            const frameDocument = contentWindow.document;
            const diagram = frameDocument.querySelector("#diagram svg");
            const canvas = frameDocument
              .querySelector("#structure")
              ?.contentDocument?.querySelector("canvas");
            if (
              ["viewer-import", "viewer-fetch", "viewer-stream"].includes(mode)
            )
              return !visible(canvas);
            if (mode === "diagram") return visible(diagram);
            return visible(canvas) && (mode !== "linked" || visible(diagram));
          }, mode);
          const openToReadyMs = performance.now() - started;
          await page.evaluate(async () => {
            const frame = document.querySelector("main iframe");
            const { linkedExample, isolated } = frame.contentWindow;
            if (isolated) {
              if (isolated.check) await isolated.check();
              else await isolated.select();
            } else {
              const { accepted } = linkedExample.diagram.state;
              linkedExample.diagram.setSelection(
                accepted.scene.incidences[0].id,
                accepted.scene.generation,
              );
            }
          });
          await page.waitForFunction(() => {
            const { linkedExample, isolated } =
              document.querySelector("main iframe").contentWindow;
            return (
              isolated?.checked ||
              isolated?.selectionReceived ||
              linkedExample?.applied[0] === 29
            );
          });
          if (["viewer-webgl", "viewer-empty"].includes(mode)) {
            const profile = await page.evaluate(() => {
              const viewerDocument = document
                .querySelector("main iframe")
                .contentDocument.querySelector("#structure").contentDocument;
              const canvas = viewerDocument.querySelector("canvas");
              const gl =
                canvas.getContext("webgl2") ?? canvas.getContext("webgl");
              return {
                width: gl.drawingBufferWidth,
                height: gl.drawingBufferHeight,
                version: gl.getParameter(gl.VERSION),
                attributes: gl.getContextAttributes(),
              };
            });
            assert.ok(profile.width > 0 && profile.height > 0);
            canvasProfiles.push(profile);
          }
          if (measureViewerTransfer) {
            const resources = await page.evaluate(() => {
              const preview =
                document.querySelector("main iframe").contentWindow;
              const viewer =
                preview.document.querySelector("#structure").contentWindow;
              return viewer.performance
                .getEntriesByType("resource")
                .filter(({ name }) =>
                  new URL(name).pathname.endsWith("/viewer.js"),
                )
                .map(({ transferSize, encodedBodySize, decodedBodySize }) => ({
                  transferSize,
                  encodedBodySize,
                  decodedBodySize,
                }));
            });
            assert.equal(
              resources.length,
              1,
              "Expected one viewer resource entry.",
            );
            const [resource] = resources;
            assert.ok(
              resource.encodedBodySize > 0 &&
                resource.decodedBodySize > 0 &&
                resource.transferSize >= 0,
            );
            viewerTransfers.push(resource);
          }
          const closeStarted = performance.now();
          await page.evaluate(async (retainViewer) => {
            const frame = document.querySelector("main iframe");
            const { linkedExample, isolated } = frame.contentWindow;
            if (retainViewer) {
              await isolated.close();
              frame.hidden = true;
              if (frame.getBoundingClientRect().height)
                throw Error("The closed preview is still visible.");
            } else {
              (linkedExample ?? isolated).dispose();
              frame.remove();
              if (document.querySelector("main").childElementCount)
                throw Error("Preview did not retire.");
            }
          }, retainViewer);
          closeTimes.push(performance.now() - closeStarted);
          if (settleMs) await delay(settleMs);
          times.push(openToReadyMs);
        }
      },
    });
    let retainedViewer;
    let viewerBuffersAfterRetirement;
    if (retainViewer) {
      const retired = await page.evaluate(() => {
        const frame = document.querySelector("main iframe");
        const { isolated } = frame.contentWindow;
        const statistics = isolated.statistics();
        const operations = isolated.replayedOperations;
        isolated.dispose();
        return { statistics, operations };
      });
      if (inspection) await recordTeardown("controllerDisposed");
      await page.evaluate(() => {
        const frame = document.querySelector("main iframe");
        frame.remove();
        if (document.querySelector("main").childElementCount)
          throw Error("The retained preview did not retire.");
      });
      if (inspection) {
        await recordTeardown("framesRemoved");
        if (settleMs) {
          await delay(settleMs);
          await recordTeardown("afterSettle");
        }
      }
      if (traceQtViewerBuffers) {
        if (settleMs) await delay(settleMs);
        const { afterCollection } = await collectRendererLifetime(send);
        viewerBuffersAfterRetirement = {
          afterCollection,
          viewerBuffers: await receiveQtViewerBuffers(page),
        };
      }
      retainedViewer = retired.statistics;
      if (expectedViewerOperations)
        assert.deepEqual(retired.operations, expectedViewerOperations);
      assert.deepEqual(retainedViewer, {
        controllerCreations:
          mode === "viewer-reuse-document"
            ? cycles + measurement.warmupCycles
            : 1,
        viewerResourceEntries: 1,
      });
    }
    let terminal;
    if (initialEmpty) {
      const framesRemoved = await collectRendererLifetime(send, unit);
      await delay(terminalIdleMs);
      terminal = {
        idleMs: terminalIdleMs,
        initialEmpty,
        framesRemoved,
        afterIdle: await collectRendererLifetime(send, unit),
      };
    }
    check(
      ["idle", "empty"].includes(inspection)
        ? "empty_controller_each_cycle"
        : retainViewer
          ? "fresh_exact_model_and_empty_closed_preview_each_cycle"
          : mode.startsWith("viewer-")
            ? "fresh_surface_and_disposal_each_cycle"
            : "fresh_view_selection_and_disposal_each_cycle",
      true,
    );
    writeFileSync(
      join(output, "isolated-lifetime.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          mode,
          ...(host === "qt" && { networkRecording }),
          cycles,
          ...(settleMs && { settleMs }),
          ...measurement,
          openToReadyMs: times.slice(measurement.warmupCycles),
          closeToRetiredMs: closeTimes.slice(measurement.warmupCycles),
          ...(retainedViewer && { retainedViewer }),
          ...(viewerBuffersAfterRetirement && { viewerBuffersAfterRetirement }),
          ...(inspection && { viewerInspection: inspection }),
          ...(inspection && { teardown }),
          ...(inspectFinalOnly && { detachedDomQuery: "final only" }),
          ...(expectedViewerOperations && {
            replayedViewerOperations: expectedViewerOperations,
          }),
          ...(measureViewerTransfer && { viewerTransfers }),
          ...(canvasProfiles.length && { canvasProfiles }),
          ...(terminal && { terminal }),
        },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
  };
  if (host === "qt") {
    await receiveQtExample({
      site,
      sabueso,
      output,
      scope: `Isolated Qt lifecycle of the prepared 1BRS ${mode} view`,
      receive: ({ page, check }) =>
        exercise({ page, check, send: (method) => page.send(method) }),
    });
  } else {
    await withLoopbackExample(site, (loopbackUrl) =>
      receiveBrowserExample({
        site,
        output,
        kind,
        loopbackUrl,
        async receive({ page, check, receipt }) {
          const session = await page.context().newCDPSession(page);
          try {
            receipt.cdpBrowser = await session.send("Browser.getVersion");
            if (captureCreationStacks) {
              await session.send("DOM.enable");
              await session.send("DOM.getDocument", { depth: 0 });
              await session.send("DOM.setNodeStackTracesEnabled", {
                enable: true,
              });
            }
            await exercise({
              page,
              check,
              send: (method, params) => session.send(method, params),
            });
          } catch (error) {
            await session.detach().catch(() => {});
            throw error;
          }
          await session.detach();
        },
      }),
    );
  }
}

const [command, first, ...args] = process.argv.slice(2);
if (command === "stage" && first && args[0]) {
  stage(first, args[0]);
} else if (["chromium", "qt"].includes(command) && first) {
  const sabueso = command === "qt" ? args.shift() : undefined;
  const [output, mode, cycles = "12", settleMs = "0"] = args;
  await receive(
    command,
    first,
    output,
    mode,
    Number(cycles),
    Number(settleMs),
    sabueso,
  );
} else
  throw Error(
    "Use stage PROFILE SITE, chromium SITE OUTPUT MODE [CYCLES] [SETTLE_MS] or qt SITE SABUESO OUTPUT MODE [CYCLES] [SETTLE_MS].",
  );
