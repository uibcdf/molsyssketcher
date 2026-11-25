import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receive({ page, check, output }, click) {
  await page.waitForFunction(() => !!window.investigationExample);
  const point = await page.evaluate(() => {
    const { views } = investigationExample;
    const role = views.left.state.accepted.scene.incidences[0];
    const svg = document.querySelector("#left-view > svg");
    const client = new DOMPoint(
      role.row.x + role.row.width / 2,
      role.row.y + role.row.height / 2,
    ).matrixTransform(svg.getScreenCTM());
    return { x: client.x, y: client.y, id: role.id };
  });
  await click(point);
  check(
    "real_pointer_selects_only_the_exact_left_native_role",
    await page.evaluate(
      (id) =>
        investigationExample.views.left.state.selection?.visualId === id &&
        investigationExample.views.right.state.selection === null,
      point.id,
    ),
  );
  await page.screenshot({ path: join(output, "investigation.png") });
  const initial = await page.evaluate(() => {
    const { views, comparison } = investigationExample;
    const result = comparison;
    return {
      figures: { left: views.left.exportSvg(), right: views.right.exportSvg() },
      contexts:
        result.left.coverage === "evaluated" &&
        result.right.coverage === "evaluated-empty" &&
        result.left.method === result.right.method &&
        result.left.target.sourceStructureIndex === 0 &&
        result.right.target.sourceStructureIndex === 1,
      presence:
        result.status === "mapped" &&
        result.rows.length === 2 &&
        result.rows.every(
          (row) =>
            row.presence === "left-only" && row.leftOccurrences.length === 1,
        ) &&
        document.querySelectorAll("#presence li").length === 2,
    };
  });
  check("both_panes_inspect_exact_native_scope_and_coverage", initial.contexts);
  check(
    "explicit_mapping_receives_two_absent_right_native_role_groups",
    initial.presence,
  );
  for (const [side, svg] of Object.entries(initial.figures))
    writeFileSync(join(output, `${side}.svg`), svg);
  const independent = await page.evaluate(() => {
    document.querySelector("#mapped").click();
    const received =
      investigationExample.comparison.status === "independent" &&
      !document.querySelector("#presence li");
    document.querySelector("#mapped").click();
    return received;
  });
  check(
    "unmapped_comparison_keeps_contexts_without_presence_claims",
    independent,
  );

  const next = await page.evaluate(() => {
    const old = investigationExample.views.right.state.accepted;
    const select = document.querySelector("#right-frame");
    select.value = "2";
    select.dispatchEvent(new Event("change"));
    return old.documentGeneration;
  });
  await page.waitForFunction(
    () =>
      investigationExample.views.right.state.accepted.document.page
        .structureIndex === 2,
  );
  check(
    "frame_change_preserves_evaluated_empty_history_and_distinguishes_unevaluated",
    await page.evaluate(() => {
      const { views, comparison } = investigationExample;
      return (
        comparison.status === "unavailable" &&
        comparison.right.coverage === "unevaluated" &&
        views.right.state.historical.snapshot.document.page.structureIndex ===
          1 &&
        views.right.state.historical.inspection.coverage ===
          "evaluated-empty" &&
        document
          .querySelector("#right-context")
          .textContent.includes("unevaluated")
      );
    }),
  );
  check(
    "wrong_frame_generation_is_refused",
    await page.evaluate(async (generation) => {
      const { views, input } = investigationExample;
      try {
        await views.right.replaceFrame(generation, input.frames[0]);
        return false;
      } catch (error) {
        return (
          error.code === "invalid-input" &&
          views.right.state.accepted.document.page.structureIndex === 2
        );
      }
    }, next),
  );

  const result = await page.evaluate(async () => {
    const { views, input, choose } = investigationExample;
    const left = views.left.state.accepted,
      right = views.right.state.accepted;
    const oldSvg = document.querySelector("#left-view > svg");
    const oldScene = left.scene;
    const cause = {
      kind: "frame",
      instanceId: oldScene.instanceId,
      sceneGeneration: oldScene.generation,
    };
    let foreign = false,
      afterRetirement = false,
      callbacks = 0;
    const unsubscribe = views.left.subscribeSelection(() => ++callbacks);
    try {
      views.right.invalidate(cause);
    } catch (error) {
      foreign = error.code === "invalid-input";
    }
    const running = views.left.replace(input.frames[1]);
    document.querySelector("#retire-left").click();
    const historical = views.left.state.historical;
    oldSvg.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    try {
      views.left.setSelection(oldScene.incidences[0].id, oldScene.generation);
    } catch (error) {
      afterRetirement = error.code === "invalid-input";
    }
    const cancelled =
      (await running).status === "superseded" &&
      views.left.state.accepted === null &&
      historical.inspection.coverage === "evaluated" &&
      historical.snapshot.document.page.native.page.total_count === 2 &&
      !oldSvg.isConnected &&
      callbacks === 0 &&
      afterRetirement;
    const rightCamera = views.right.state.viewport;
    await choose("left", 1);
    const recovered = views.left.state.accepted;
    const monotonic =
      recovered.documentGeneration > left.documentGeneration &&
      recovered.scene.generation > left.scene.generation &&
      views.left.state.historical === historical;
    let parentAndEdit = true;
    for (const [kind, parentIndex] of [
      ["parent", 0],
      ["edit", 1],
    ]) {
      const scene = views.left.state.accepted.scene;
      const retired = views.left.invalidate({
        kind,
        parentIndex,
        instanceId: scene.instanceId,
        sceneGeneration: scene.generation,
      });
      parentAndEdit &&=
        retired.cause.kind === kind &&
        retired.cause.parentIndex === parentIndex &&
        views.left.state.accepted === null &&
        Object.isFrozen(retired.snapshot.document);
      await choose("left", 0);
    }
    const separate =
      views.right.state.accepted === right &&
      views.right.state.viewport === rightCamera;
    unsubscribe();
    views.left.dispose();
    const rightSurvives =
      views.right.state.accepted === right &&
      !!document.querySelector("#right-view > svg");
    views.right.dispose();
    return {
      revision_notifications_refuse_foreign_instances: foreign,
      frame_retirement_cancels_pending_work_and_releases_retired_events:
        cancelled,
      recovery_keeps_history_and_monotonic_generations: monotonic,
      parent_and_edit_notifications_preserve_exact_historical_source:
        parentAndEdit,
      independent_panes_survive_other_pane_retirement_and_disposal:
        separate && rightSurvives && !document.querySelector(".mount > svg"),
      history: historical,
    };
  });
  const { history, ...checks } = result;
  for (const [name, value] of Object.entries(checks)) check(name, value);
  writeFileSync(
    join(output, "retired-history.json"),
    JSON.stringify(history, null, 2) + "\n",
  );
}

const [host, site, output, sabueso] = process.argv.slice(2);
if (host === "chromium") {
  const receipt = await receiveBrowserExample({
    site,
    output,
    kind: "interaction-investigation-example",
    receive: (transport) =>
      receive(transport, ({ x, y }) => transport.page.mouse.click(x, y)),
  });
  console.log(
    `Received ${Object.keys(receipt.checks).length} interaction investigation controls in Chromium.`,
  );
} else if (host === "qt") {
  await receiveQtExample({
    site,
    sabueso,
    output,
    scope:
      "Matched native frame comparison and revision histories in the Sabueso Qt development window",
    receive: (transport) =>
      receive(transport, async ({ x, y }) => {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
          await transport.page.send("Input.dispatchMouseEvent", {
            type,
            x,
            y,
            ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
          });
      }),
  });
} else
  throw Error(
    "Use chromium or qt with a staged site and a new evidence directory.",
  );
