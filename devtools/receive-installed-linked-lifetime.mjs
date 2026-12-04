import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  collectRendererLifetime,
  configureQtLifetimeNetwork,
  lifecycleUnitSampler,
  measureRendererLifetime,
} from "./frame-latency/lifecycle.mjs";

const frame = ".linked-drawing > iframe";
const reading = '[data-reading-pane="primary"]';
const openSourceLabel = "Open retained 1BRS reference";
const closeMode = process.env.MOLSYSSKETCHER_LINKED_CLOSE ?? "normal";
const measureSourceNavigation =
  process.env.MOLSYSSKETCHER_LINKED_SOURCE_NAVIGATION === "1";
const measureClosePhases =
  process.env.MOLSYSSKETCHER_LINKED_CLOSE_PHASES === "1";
const measureAnonymousMappings =
  process.env.MOLSYSSKETCHER_LINKED_ANONYMOUS_MAPPINGS === "1";
const unit = lifecycleUnitSampler(process.env.MOLSYSSKETCHER_LIFETIME_UNIT, {
  processMemory: measureClosePhases,
  anonymousMappings: measureAnonymousMappings,
});
const legacyReload = closeMode === "held-reload-legacy";
const heldReload = closeMode === "held-reload" || legacyReload;
const measuredCycles = Number(
  process.env.MOLSYSSKETCHER_LINKED_CYCLES ?? (heldReload ? 1 : 24),
);
assert.ok(["normal", "observe", "dispose"].includes(closeMode) || heldReload);
assert.ok(
  !measureClosePhases || closeMode === "normal",
  "Close-phase measurements use the uninstrumented native close.",
);
assert.ok(
  !measureAnonymousMappings || (measureClosePhases && unit),
  "Anonymous mappings require close phases and a dedicated service.",
);
assert.ok(
  Number.isInteger(measuredCycles) &&
    measuredCycles > 0 &&
    measuredCycles <= 96,
);

async function startSourceNavigationTrace(page) {
  await page.evaluate(
    ({ reading, labels }) => {
      if (window.receivedSourceNavigation)
        throw Error("The source navigation trace is already active.");
      const currentView = () =>
        document.querySelector(reading)?.dataset.viewRef;
      const controller = new AbortController();
      const hops = [];
      let pending;
      const observer = new MutationObserver(() => {
        const to = currentView();
        if (!pending || !to || to === pending.from) return;
        const { button, from, clickedAt } = pending;
        hops.push({
          button,
          from,
          to,
          clickToCommitMs: performance.now() - clickedAt,
        });
        pending = undefined;
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributeFilter: ["data-view-ref"],
      });
      document.addEventListener(
        "click",
        (event) => {
          if (!event.isTrusted || !(event.target instanceof Element)) return;
          const button = event.target.closest("button")?.textContent.trim();
          if (!labels.includes(button)) return;
          pending = {
            button,
            from: currentView(),
            clickedAt: performance.now(),
          };
        },
        { capture: true, signal: controller.signal },
      );
      window.receivedSourceNavigation = () => {
        controller.abort();
        observer.disconnect();
        delete window.receivedSourceNavigation;
        return hops;
      };
    },
    { reading, labels: [openSourceLabel, "Back"] },
  );
}

// This selector plugs into the pinned Sabueso Deck runner. That runner owns the
// actual Qt application, local transport, native capture and process cleanup.
export async function receiveLinkedSketcher(
  page,
  result,
  output,
  { linked, scoped, model, absent },
) {
  assert.ok(linked && !absent, "Use the admitted linked handoff");
  const send = (method) => page.send(method);
  const networkRecording = await configureQtLifetimeNetwork(send);
  const bindingBytes = readFileSync(linked);
  const binding = JSON.parse(bindingBytes.toString("utf8"));
  const state = () =>
    page.evaluate(async () => (await fetch("/api/panel")).json());
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const openPreview = async () => {
    await button("Open interaction preview");
    await page.waitForFunction(
      (frame) =>
        !!document.querySelector(frame)?.contentWindow?.linkedExample?.target(),
      frame,
    );
  };
  const closePreview = async () => {
    await button("Close interaction preview");
    await page.waitForFunction(
      (frame) => !document.querySelector(frame),
      frame,
    );
  };
  const navigate = async (action) => {
    const { panel: before } = await state();
    await action();
    await page.waitForFunction(
      async ({ reading, revision }) => {
        const { panel } = await (await fetch("/api/panel")).json();
        return (
          panel.revision !== revision &&
          document.querySelector(reading)?.dataset.viewRef === panel.view_ref
        );
      },
      { reading, revision: before.revision },
    );
    return (await state()).panel;
  };

  const deck = (await state()).panel;
  const entry = deck.items[1];
  assert.ok(entry, "The original Deck needs the linked 1BRS entry");
  const row = `${reading} [data-item-ref="${entry.ref}"] [data-reading-control="open"]`;
  const timings = [];
  const closePhases = [];
  const recordPhase = async (phase) => {
    closePhases.push({
      cycle: timings.length + 1,
      phase,
      ...(await collectRendererLifetime(send, unit)),
    });
  };
  const measurement = await measureRendererLifetime({
    send,
    measuredCycles,
    unit,
    async exercise(cycles) {
      for (let i = 0; i < cycles; i++) {
        if (measureClosePhases) await recordPhase("deckBeforeOpen");
        const card = await navigate(() => page.locator(row).click());
        assert.equal(card.linked_drawing?.card_ref, binding.cardRef);
        assert.equal(
          card.linked_drawing.deck_occurrence,
          binding.deckOccurrence,
        );
        assert.equal(
          card.linked_drawing.source_assertion_id,
          binding.sourceAssertionId,
        );
        if (measureClosePhases) await recordPhase("cardBeforePreview");
        const started = performance.now();
        await openPreview();
        const openToReadyMs = performance.now() - started;
        const target = await page.evaluate((frame) => {
          const outer = document.querySelector(frame);
          const child = outer.contentWindow;
          const scene = child.linkedExample;
          const row = scene.diagram.state.accepted.scene.incidences[0].row;
          outer.scrollIntoView({ block: "start" });
          const root = child.document.querySelector("#diagram svg");
          const anchor = new DOMPoint(row.x + 24, row.y + row.height / 2);
          const before = anchor.matrixTransform(root.getScreenCTM());
          child.scrollTo(0, child.scrollY + before.y - 270);
          const point = anchor.matrixTransform(root.getScreenCTM());
          const rect = outer.getBoundingClientRect();
          // Mark the frame without retaining an old document or JavaScript object.
          outer.dataset.receivedCycle = "current";
          const independent = document.querySelector(
            '[data-testid="molecular-frame"]',
          );
          if (independent) independent.dataset.receivedDock = "current";
          return {
            x: point.x + rect.x + outer.clientLeft,
            y: point.y + rect.y + outer.clientTop,
            fresh:
              scene.diagram.state.selection === null &&
              scene.applied.length === 0,
          };
        }, frame);
        assert.ok(target.fresh, "Each preview starts with an empty selection");
        const { x, y } = target;
        for (const type of ["mousePressed", "mouseReleased"]) {
          await page.send("Input.dispatchMouseEvent", {
            type,
            x,
            y,
            button: "left",
            clickCount: 1,
          });
        }
        await page.waitForFunction((frame) => {
          const host =
            document.querySelector(frame).contentWindow.linkedExample;
          return (
            host.applied[0] === 29 &&
            host.diagram.state.selection?.member.atoms[0].sourceIndex === 431
          );
        }, frame);

        if (measureSourceNavigation) await startSourceNavigationTrace(page);
        const sourceStarted = performance.now();
        let source, back, sourceBackMs, sourceNavigation;
        try {
          source = await navigate(() => button(openSourceLabel));
          assert.ok(source.text.includes(binding.sourceAssertionId));
          back = await navigate(() => button("Back"));
          assert.equal(back.view_ref, card.view_ref);
          assert.ok(
            await page.evaluate((frame) => {
              const outer = document.querySelector(frame);
              return (
                outer?.dataset.receivedCycle === "current" &&
                outer.contentWindow.linkedExample.applied[0] === 29
              );
            }, frame),
          );
          sourceBackMs = performance.now() - sourceStarted;
        } finally {
          if (measureSourceNavigation)
            sourceNavigation = await page.evaluate(() =>
              window.receivedSourceNavigation(),
            );
        }
        if (sourceNavigation) {
          assert.deepEqual(
            sourceNavigation.map(({ button, from, to }) => [button, from, to]),
            [
              [openSourceLabel, card.view_ref, source.view_ref],
              ["Back", source.view_ref, back.view_ref],
            ],
            "The trace must follow the exact two verified view references.",
          );
        }

        if (measureClosePhases) await recordPhase("previewAfterSourceReturn");
        const closing = performance.now();
        if (closeMode !== "normal") {
          await page.evaluate(
            ({ frame, closeMode, heldReload }) => {
              const preview = document.querySelector(frame).contentWindow;
              const linked = preview.linkedExample;
              const events = {
                previewPagehide: 0,
                viewerPagehide: 0,
                viewerDisposeCalls: 0,
                viewerDisposeCompleted: 0,
              };
              // Record scalars in the app so the probe keeps no reference to a
              // retired frame after reading the counters.
              window.receivedLinkedClose = events;
              preview.addEventListener(
                "pagehide",
                () => ++events.previewPagehide,
                { once: true },
              );
              preview.document
                .querySelector("#structure")
                .contentWindow.addEventListener(
                  "pagehide",
                  () => ++events.viewerPagehide,
                  { once: true },
                );
              const dispose = linked.viewer.dispose;
              linked.viewer.dispose = function () {
                ++events.viewerDisposeCalls;
                dispose.call(this);
                ++events.viewerDisposeCompleted;
              };
              if (closeMode === "dispose") linked.dispose();
              if (heldReload) {
                const reload = preview.document.querySelector("#reload-model");
                if (reload.disabled)
                  throw Error("The 1BRS reload control is busy.");
                const gate = Promise.withResolvers();
                const held = {
                  commands: [],
                  reached: false,
                  release: gate.resolve,
                };
                const send = linked.viewer.handleMessage.bind(linked.viewer);
                window.receivedLinkedReload = held;
                linked.viewer.handleMessage = async (message, options) => {
                  held.commands.push(message.op);
                  const result = await send(message, options);
                  if (message.op === "clear_all") {
                    held.reached = true;
                    await gate.promise;
                  }
                  return result;
                };
                reload.click();
              }
            },
            { frame, closeMode, heldReload },
          );
        }
        try {
          if (heldReload)
            await page.waitForFunction(
              () => window.receivedLinkedReload.reached,
            );
          await closePreview();
        } finally {
          if (heldReload) {
            await page.evaluate(async () => {
              const held = window.receivedLinkedReload;
              delete window.receivedLinkedReload;
              const prior = held.commands.length;
              held.release();
              await new Promise((resolve) => setTimeout(resolve, 0));
              window.receivedLinkedClose.commandsAfterClose =
                held.commands.slice(prior);
            });
          }
        }
        const closeMs = performance.now() - closing;
        if (measureClosePhases) await recordPhase("cardAfterNativeClose");
        if (heldReload) {
          const teardown = await page.evaluate(
            () => window.receivedLinkedClose,
          );
          result.heldReloadAtNativeClose = teardown;
          assert.equal(teardown.viewerDisposeCalls, 1);
          assert.equal(teardown.viewerDisposeCompleted, 1);
          assert.equal(teardown.previewPagehide, 1);
          assert.deepEqual(
            teardown.commandsAfterClose,
            legacyReload ? ["load_molsys_payload"] : [],
            "The native close must retire the held 1BRS replay.",
          );
          const { panel } = await state();
          assert.equal(panel.view_ref, card.view_ref);
          assert.deepEqual(panel.linked_drawing, card.linked_drawing);
          await openPreview();
          assert.ok(
            await page.evaluate((frame) => {
              const linked =
                document.querySelector(frame).contentWindow.linkedExample;
              return (
                linked.target()?.structureIndex === 0 &&
                linked.applied.length === 0 &&
                linked.diagram.state.selection === null
              );
            }, frame),
            "The Card must open a fresh linked target after native close.",
          );
          const reopenedSource = await navigate(() =>
            button("Open retained 1BRS reference"),
          );
          assert.equal(reopenedSource.view_ref, source.view_ref);
          assert.ok(reopenedSource.text.includes(binding.sourceAssertionId));
          const reopenedCard = await navigate(() => button("Back"));
          assert.equal(reopenedCard.view_ref, card.view_ref);
          await closePreview();
        }
        if (model) {
          assert.ok(
            await page.evaluate(
              () =>
                document.querySelector(
                  '[data-testid="molecular-frame"][data-received-dock="current"]',
                ) !== null,
            ),
          );
        }
        const restored = await navigate(() => button("Return to Deck"));
        assert.equal(restored.view_ref, deck.view_ref);
        assert.ok(!restored.linked_drawing);
        if (measureClosePhases) await recordPhase("deckAfterReturn");
        const teardown =
          closeMode === "normal"
            ? undefined
            : await page.evaluate(() => window.receivedLinkedClose);
        if (closeMode === "dispose") {
          assert.equal(teardown.viewerDisposeCalls, 1);
          assert.equal(teardown.viewerDisposeCompleted, 1);
        }
        timings.push({
          openToReadyMs,
          sourceBackMs,
          sourceNavigation,
          closeMs,
          teardown,
        });
      }
    },
  });

  const samples = timings.slice(measurement.warmupCycles);
  assert.equal(samples.length, measuredCycles);
  const lifetime = `${JSON.stringify(
    {
      schemaVersion: 1,
      mode: scoped ? "prepared" : "complete",
      networkRecording,
      ...(closeMode !== "normal" && { closeMode }),
      independentModel: Boolean(model),
      measuredCycles,
      ...(measureSourceNavigation && {
        sourceNavigationEndpoint:
          "Trusted click to primary reading view reference commit",
      }),
      ...measurement,
      timingsMs: samples,
      ...(measureClosePhases && { closePhases }),
    },
    null,
    2,
  )}\n`;
  writeFileSync(join(output, "installed-linked-memory.json"), lifetime, {
    flag: "wx",
  });
  result.linkedLifetimeSha256 = createHash("sha256")
    .update(lifetime)
    .digest("hex");
  result.linkedBindingSha256 = createHash("sha256")
    .update(bindingBytes)
    .digest("hex");
  result.scope =
    "Installed Sabueso 1BRS linked preview and repeated exact source return";
  result.checks.linked_preview_retires_after_each_source_return = true;
  if (heldReload)
    result.checks.native_close_preserves_card_and_compares_held_reload = true;
  if (model) result.checks.independent_model_survives_every_linked_close = true;
}
