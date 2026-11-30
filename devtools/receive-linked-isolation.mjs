import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  lifecycleUnitSampler,
  measureRendererLifetime,
} from "./frame-latency/lifecycle.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const kind = "linked-interaction-example";
const modes = ["diagram", "viewer", "linked"];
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

async function receive(site, sabueso, output, mode, cycles) {
  assert.ok(modes.includes(mode));
  assert.ok(Number.isInteger(cycles) && cycles > 0 && cycles <= 24);
  const unit = lifecycleUnitSampler(process.env.MOLSYSSKETCHER_LIFETIME_UNIT);
  await receiveQtExample({
    site,
    sabueso,
    output,
    scope: `Isolated Qt lifecycle of the prepared 1BRS ${mode} view`,
    async receive({ page, check, output }) {
      const times = [];
      const measurement = await measureRendererLifetime({
        send: (method) => page.send(method),
        measuredCycles: cycles,
        unit,
        async exercise(count) {
          for (let i = 0; i < count; i++) {
            const started = performance.now();
            await page.evaluate((mode) => {
              const frame = document.createElement("iframe");
              frame.src =
                mode === "linked"
                  ? "linked-view.html"
                  : `isolated-view.html?view=${mode}`;
              document.querySelector("main").append(frame);
            }, mode);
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
              return (
                (mode === "viewer" ||
                  visible(frameDocument.querySelector("#diagram svg"))) &&
                (mode === "diagram" ||
                  visible(
                    frameDocument
                      .querySelector("#structure")
                      ?.contentDocument?.querySelector("canvas"),
                  ))
              );
            }, mode);
            const openToReadyMs = performance.now() - started;
            await page.evaluate(async () => {
              const frame = document.querySelector("main iframe");
              const { linkedExample, isolated } = frame.contentWindow;
              if (isolated) await isolated.select();
              else {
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
                isolated?.selectionReceived || linkedExample?.applied[0] === 29
              );
            });
            await page.evaluate(() => {
              const frame = document.querySelector("main iframe");
              const { linkedExample, isolated } = frame.contentWindow;
              (linkedExample ?? isolated).dispose();
              frame.remove();
              if (document.querySelector("main").childElementCount)
                throw Error("Preview did not retire.");
            });
            times.push(openToReadyMs);
          }
        },
      });
      check("fresh_view_selection_and_disposal_each_cycle", true);
      writeFileSync(
        join(output, "isolated-lifetime.json"),
        JSON.stringify(
          {
            schemaVersion: 1,
            mode,
            cycles,
            ...measurement,
            openToReadyMs: times.slice(measurement.warmupCycles),
          },
          null,
          2,
        ) + "\n",
        { flag: "wx" },
      );
    },
  });
}

const [command, first, second, output, mode, cycles = "12"] =
  process.argv.slice(2);
if (command === "stage" && first && second) stage(first, second);
else if (command === "qt" && first && second && output)
  await receive(first, second, output, mode, Number(cycles));
else
  throw Error(
    "Use stage PROFILE SITE or qt SITE SABUESO OUTPUT MODE [CYCLES].",
  );
