import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { createSyntheticInteractionExtent } from "../tests/helpers/interaction-extent.mjs";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const kind = "frame-latency-example";
const scope =
  "Trusted host clicks through the first captured PNG compositor frame with changed SVG pixels";
const directory = join(import.meta.dirname, "frame-latency");
const readJson = (path) =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const measured = 6;
const warmups = 1;
const scenarios = ["molecular", "interaction", "combined"];

function stage(site) {
  const bts = readJson("examples/data/bts-prepared.json");
  const molecular = readJson("tests/data/rdkit-prepared.json").cases[0];
  const real = readJson("tests/data/real-interface.json").cases[0];
  const dense = readJson("tests/data/interaction-diagrams.json").cases.find(
    ({ id }) => id === "one-water-interface-centered",
  );
  const inputs = {
    molecular: { initial: bts.document, next: molecular.document },
    interaction: {
      initial: real.input,
      next: createSyntheticInteractionExtent(dense.input),
    },
  };
  stageExample(site, {
    kind,
    files: {
      "index.html": readFileSync(join(directory, "harness.html")),
      "app.mjs": readFileSync(join(directory, "app.mjs")),
      "inputs.json": JSON.stringify(inputs),
    },
  });
}

async function receiveFrames({ page, send, listen, output, check, only }) {
  await page.waitForFunction(() => !!window.frameLatency);
  const codec = spawn("python", ["-u", join(directory, "decode_frame.py")], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exited = once(codec, "exit");
  const replies = createInterface({ input: codec.stdout })[
    Symbol.asyncIterator
  ]();
  const frames = [];
  let failure;
  const unsubscribe = listen((frame) => {
    void send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(
      (error) => {
        failure ??= error;
      },
    );
    if (frames.length >= 32) {
      failure ??= Error("Screencast frame buffer overflow");
      return;
    }
    frames.push(frame);
  });
  let started = false;
  async function next({ marker, views, viewport }, color, threshold) {
    const expires = Date.now() + 4500;
    while (Date.now() < expires) {
      if (failure) throw failure;
      const frame = frames.shift();
      if (!frame) {
        await delay(5);
        continue;
      }
      const frameMs = frame.metadata.timestamp * 1000;
      assert.ok(
        Number.isFinite(frameMs),
        "The compositor must supply an epoch timestamp",
      );
      if (frameMs < threshold) continue;
      codec.stdin.write(
        JSON.stringify({ data: frame.data, marker, views, viewport }) + "\n",
      );
      const { value, done } = await replies.next();
      if (done) throw Error("The frame decoder exited");
      const pixels = JSON.parse(value);
      if (
        pixels.marker.every((actual, i) => Math.abs(actual - color[i]) <= 12)
      ) {
        assert.ok(
          pixels.views.every(({ drawn }) => drawn),
          "Each measured SVG must contain rendered detail",
        );
        return { frameMs, hashes: pixels.views.map(({ sha256 }) => sha256) };
      }
    }
    throw Error("Timed out waiting for the expected compositor frame");
  }

  const workloads = [];
  const selected = only ? [only] : scenarios;
  try {
    await send("Page.startScreencast", {
      format: "png",
      everyNthFrame: 1,
      maxWidth: 640,
      maxHeight: 450,
    });
    started = true;
    for (const scenario of selected) {
      let sequence = scenarios.indexOf(scenario) * 3 * (measured + warmups);
      for (const operation of ["select", "zoom", "replace"]) {
        const samples = [];
        let viewport;
        for (let sample = 0; sample < measured + warmups; sample++) {
          frames.length = 0;
          const arm = await page.evaluate((trial) => frameLatency.arm(trial), {
            scenario,
            operation,
            sequence: sequence++,
          });
          const { x, y, readyMs, colors } = arm;
          viewport ??= arm.viewport;
          assert.deepEqual(arm.viewport, viewport);
          const ready = await next(arm, colors.ready, readyMs - 25);
          await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
          await send("Input.dispatchMouseEvent", {
            type: "mousePressed",
            x,
            y,
            button: "left",
            buttons: 1,
            clickCount: 1,
          });
          await send("Input.dispatchMouseEvent", {
            type: "mouseReleased",
            x,
            y,
            button: "left",
            buttons: 0,
            clickCount: 1,
          });
          await page.waitForFunction(
            () => !!frameLatency.completion,
            undefined,
            { timeout: 5000 },
          );
          const { inputMs, commitMs } = await page.evaluate(
            () => frameLatency.completion,
          );
          assert.ok(inputMs >= readyMs && commitMs >= inputMs);
          const complete = await next(arm, colors.complete, inputMs);
          assert.equal(complete.hashes.length, ready.hashes.length);
          assert.ok(
            complete.hashes.every((hash, i) => hash !== ready.hashes[i]),
            `${scenario}/${operation} must change every measured SVG region`,
          );
          if (sample >= warmups)
            samples.push({
              inputToCommitMs: commitMs - inputMs,
              inputToFrameMs: complete.frameMs - inputMs,
              baselinePixels: ready.hashes,
              updatedPixels: complete.hashes,
            });
        }
        console.log(
          `Received ${measured} trusted ${scenario}/${operation} frames.`,
        );
        workloads.push({ scenario, operation, viewport, samples });
      }
    }
    check(
      "trusted_input_and_changed_svg_pixels",
      workloads.length === 3 * selected.length,
    );
    writeFileSync(
      join(output, "frame-latency.json"),
      JSON.stringify(
        { schemaVersion: 1, scope, warmups, measured, workloads },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
  } finally {
    unsubscribe();
    try {
      if (started) await send("Page.stopScreencast");
    } finally {
      codec.stdin.end();
      await replies.return();
      const [code] = await exited;
      assert.equal(code, 0, "PNG decoder exit");
    }
  }
}

const [mode, site, output, sabueso, only] = process.argv.slice(2);
if (mode === "stage" && site) {
  stage(site);
} else if (mode === "chromium") {
  await receiveBrowserExample({
    site,
    output,
    kind,
    receive: async ({ page, check }) => {
      const session = await page.context().newCDPSession(page);
      try {
        await receiveFrames({
          page,
          output,
          check,
          send: session.send.bind(session),
          listen: (handler) => {
            session.on("Page.screencastFrame", handler);
            return () => session.off("Page.screencastFrame", handler);
          },
        });
      } finally {
        await session.detach();
      }
    },
  });
} else if (mode === "qt") {
  assert.ok(!only || scenarios.includes(only), "Unknown Qt scenario");
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope,
    receive: async ({ page, check }) => {
      await receiveFrames({
        page,
        output,
        check,
        only,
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
    "Usage: receive-frame-latency.mjs stage SITE | chromium SITE OUTPUT | qt SITE OUTPUT SABUESO [molecular|interaction|combined]",
  );
}
