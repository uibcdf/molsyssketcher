import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  lifecycleUnitSampler,
  measureRendererLifetime,
} from "./frame-latency/lifecycle.mjs";

const frame = ".linked-drawing > iframe";
const reading = '[data-reading-pane="primary"]';
const unit = lifecycleUnitSampler(process.env.MOLSYSSKETCHER_LIFETIME_UNIT);
const closeMode = process.env.MOLSYSSKETCHER_LINKED_CLOSE ?? "normal";
const measuredCycles = Number(process.env.MOLSYSSKETCHER_LINKED_CYCLES ?? 24);
assert.ok(["normal", "observe", "dispose"].includes(closeMode));
assert.ok(
  Number.isInteger(measuredCycles) &&
    measuredCycles > 0 &&
    measuredCycles <= 96,
);

// This selector plugs into the pinned Sabueso Deck runner. That runner owns the
// actual Qt application, local transport, native capture and process cleanup.
export async function receiveLinkedSketcher(
  page,
  result,
  output,
  { linked, scoped, model, absent },
) {
  assert.ok(linked && !absent, "Use the admitted linked handoff");
  const binding = JSON.parse(readFileSync(linked));
  const state = () =>
    page.evaluate(async () => (await fetch("/api/panel")).json());
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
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
  const measurement = await measureRendererLifetime({
    send: (method) => page.send(method),
    measuredCycles,
    unit,
    async exercise(cycles) {
      for (let i = 0; i < cycles; i++) {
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
        const started = performance.now();
        await button("Open interaction preview");
        await page.waitForFunction(
          (frame) =>
            !!document
              .querySelector(frame)
              ?.contentWindow?.linkedExample?.target(),
          frame,
        );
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

        const sourceStarted = performance.now();
        const source = await navigate(() =>
          button("Open retained 1BRS reference"),
        );
        assert.ok(source.text.includes(binding.sourceAssertionId));
        const back = await navigate(() => button("Back"));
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
        const sourceBackMs = performance.now() - sourceStarted;

        const closing = performance.now();
        if (closeMode !== "normal") {
          await page.evaluate(
            ({ frame, closeMode }) => {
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
            },
            { frame, closeMode },
          );
        }
        await button("Close interaction preview");
        await page.waitForFunction(
          (frame) => !document.querySelector(frame),
          frame,
        );
        const closeMs = performance.now() - closing;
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
        const teardown =
          closeMode === "normal"
            ? undefined
            : await page.evaluate(() => window.receivedLinkedClose);
        if (closeMode === "dispose") {
          assert.equal(teardown.viewerDisposeCalls, 1);
          assert.equal(teardown.viewerDisposeCompleted, 1);
        }
        timings.push({ openToReadyMs, sourceBackMs, closeMs, teardown });
      }
    },
  });

  const samples = timings.slice(measurement.warmupCycles);
  assert.equal(samples.length, measuredCycles);
  writeFileSync(
    join(output, "installed-linked-memory.json"),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        mode: scoped ? "prepared" : "complete",
        ...(closeMode !== "normal" && { closeMode }),
        independentModel: Boolean(model),
        measuredCycles,
        ...measurement,
        timingsMs: samples,
      },
      null,
      2,
    )}\n`,
    { flag: "wx" },
  );
  result.scope =
    "Installed Sabueso 1BRS linked preview and repeated exact source return";
  result.checks.linked_preview_retires_after_each_source_return = true;
  if (model) result.checks.independent_model_survives_every_linked_close = true;
}
