// Source-development receiving; scientific results are calculated only by MolSysMT.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receive(
  { page, receipt, check, site, output, until },
  send,
  summaryLanes,
) {
  const corpus = JSON.parse(readFileSync(join(site, "real-interface.json")));
  const results = [];
  receipt.routes = [];
  await page.waitForFunction(
    () => window.interactionExample?.view?.state.accepted,
  );
  await page.locator("details > summary").click();
  await page.evaluate((id) => {
    const node = document.querySelector("#case");
    node.value = id;
    node.dispatchEvent(new Event("change"));
  }, corpus.cases[0].id);
  if (summaryLanes) {
    await page.waitForFunction(
      (id) => interactionExample.view.state.accepted?.document.id === id,
      corpus.cases[0].id,
    );
    await page.locator("#summary-lanes").click();
  }
  for (const [index, c] of corpus.cases.entries()) {
    if (index > 0) await page.locator("#next-page").click();
    await page.waitForFunction(
      (id) => interactionExample.view.state.accepted?.document.id === id,
      c.input.id,
    );
    const { offset, occurrence_indices, next_offset, total_count } =
      c.input.page.native.page;
    const window = {
      offset,
      count: occurrence_indices.length,
      total: total_count,
      last: next_offset === null,
    };
    check(
      `${c.id}/page_range_and_bounds`,
      await page.evaluate(
        ({ offset, count, total, last }) =>
          document
            .querySelector("#page-range")
            .textContent.startsWith(
              `${offset + 1}–${offset + count} of ${total} query observations loaded`,
            ) &&
          document.querySelector("#previous-page").disabled ===
            (offset === 0) &&
          document.querySelector("#next-page").disabled === last,
        window,
      ),
    );
    await page.evaluate(() => {
      interactionExample.view.resize(1000, 500);
      document
        .querySelector("#diagram > svg")
        .scrollIntoView({ block: "center" });
    });
    check(
      `${c.id}/native_source_summaries`,
      await page.evaluate(
        ({ roles, total, parentCount }) => {
          const v = interactionExample.view,
            s = v.state.accepted.scene;
          return (
            s.document.schemaVersion === 2 &&
            s.fragments.every((f) => f.scene === null && f.summary) &&
            s.fragments.length === parentCount &&
            s.incidences.length === roles &&
            document.querySelectorAll(
              '#diagram [data-molsyssketcher-view="molecular"]',
            ).length === 0 &&
            v.inspect().pagination.total === total
          );
        },
        {
          roles: 3 * window.count,
          total: window.total,
          parentCount: c.input.parents.length,
        },
      ),
    );
    receipt.routes.push({
      caseId: c.id,
      quality: await page.evaluate(
        () => interactionExample.view.state.accepted.scene.routeQuality,
      ),
    });
    if (summaryLanes)
      check(
        `${c.id}/separate_lanes_keep_exact_role_paths`,
        await page.evaluate(() => {
          const { scene } = interactionExample.view.state.accepted;
          const root = document.querySelector("#diagram > svg");
          const drawing = new Map(
            [
              ...root.querySelectorAll(
                '[data-layer="native-connections"] polyline',
              ),
            ].map((node) => [
              node.dataset.incidenceId,
              node.getAttribute("points"),
            ]),
          );
          return (
            document
              .querySelector("#summary-lanes")
              .getAttribute("aria-pressed") === "true" &&
            scene.layout === "between-source-summaries@1" &&
            scene.routeQuality.received.crossings === 0 &&
            scene.routeQuality.received.sharedLength === 0 &&
            drawing.size === scene.incidences.length &&
            scene.incidences.every(({ id, member, route, anchor }) => {
              const index = member.atoms[0].parentIndex;
              const { box } = scene.fragments.find(
                ({ parentIndex }) => parentIndex === index,
              );
              const left = scene.document.composition.left.includes(index);
              return (
                anchor.x === box.x + (left ? box.width : 0) &&
                member.atoms.every(
                  ({ parentIndex }) => parentIndex === index,
                ) &&
                drawing.get(id) ===
                  route.map(({ x, y }) => `${x},${y}`).join(" ")
              );
            })
          );
        }),
      );
    await page
      .locator(
        '#diagram [data-layer="native-observations"] [data-incidence-id]',
      )
      .first()
      .click();
    check(
      `${c.id}/actual_native_role_pick`,
      await page.evaluate(() => {
        const v = interactionExample.view,
          p = v.state.selection,
          i = v.state.accepted.scene.incidences[0];
        return (
          p?.kind === "participant" &&
          document
            .querySelector("#inspection")
            .textContent.includes(
              "Retained roles: 1; visible roles for this target: 1",
            ) &&
          p.visualId === i.id &&
          p.member.role === i.member.role &&
          JSON.stringify(p.member.atoms) === JSON.stringify(i.member.atoms)
        );
      }),
    );
    await page
      .locator('#diagram [data-parent-detail="source-summary"]')
      .first()
      .click();
    check(
      `${c.id}/actual_source_summary_pick`,
      await page.evaluate(() => {
        const p = interactionExample.view.state.selection;
        return (
          p?.kind === "parent-summary" &&
          p.memberships.length > 0 &&
          p.parentIndex === 0
        );
      }),
    );
    await page.locator("#toggle-detail").click();
    check(
      `${c.id}/unavailable_detail_explicit`,
      await page.evaluate(() =>
        document
          .querySelector("#status")
          .textContent.includes("Chemical detail unavailable"),
      ),
    );
    for (const occurrence of occurrence_indices.slice(0, -1))
      await page
        .locator(
          `#observation-filter input[data-occurrence-index="${occurrence}"]`,
        )
        .click();
    check(
      `${c.id}/actual_whole_observation_filter`,
      await page.evaluate(
        () =>
          interactionExample.view.inspect().display.visibleCount === 1 &&
          interactionExample.view.state.accepted.scene.incidences.length === 3,
      ),
    );
    const { legend, galleryLegend, ...result } = await page.evaluate(
      async () => {
        const v = interactionExample.view,
          saved = v.exportSnapshot(),
          info = v.inspect();
        if (
          saved.schemaVersion !== 3 ||
          (await v.replace(saved)).status !== "accepted"
        )
          throw Error("Real-interface snapshot reopen failed");
        if (JSON.stringify(v.exportSnapshot()) !== JSON.stringify(saved))
          throw Error("Native source/filter changed");
        v.zoomBy(1.5);
        v.panBy(20, -10);
        const accepted = v.state.accepted,
          selection = v.state.selection,
          camera = JSON.stringify(v.state.viewport),
          root = document.querySelector("#diagram > svg");
        const bad = structuredClone(accepted.document);
        bad.parents[0].summary.atomIds.pop();
        if (
          (await v.replace(bad)).status !== "failed" ||
          v.state.accepted !== accepted ||
          v.state.selection !== selection ||
          JSON.stringify(v.state.viewport) !== camera ||
          document.querySelector("#diagram > svg") !== root
        )
          throw Error("Failed replacement changed real source");
        const svg = v.exportSvg(),
          figure = v.exportFigureSvg(),
          context = v.inspect(),
          metadata = JSON.parse(
            new DOMParser()
              .parseFromString(svg, "image/svg+xml")
              .querySelector("metadata").textContent,
          );
        if (JSON.stringify(metadata.inspection) !== JSON.stringify(context))
          throw Error("Context/export differs");
        const legend = new DOMParser()
          .parseFromString(figure, "image/svg+xml")
          .querySelector('[data-layer="figure-legend"]');
        return {
          context,
          svg,
          figure,
          legend: legend.textContent,
          galleryLegend:
            document.querySelector("details[open] #figure-legend")
              ?.textContent ?? "",
          snapshot: saved,
          partial: info.partial,
          originalDocument:
            JSON.stringify(saved.document) ===
            JSON.stringify(v.state.accepted.document),
        };
      },
    );
    check(
      `${c.id}/schema3_refusal_export_and_source_lifetime`,
      result.originalDocument && result.partial,
    );
    const states = new Set(
      c.input.page.document.parents.map(({ chemicalState }) => chemicalState),
    );
    check(
      `${c.id}/visible_source_chemical_state`,
      [...states].every(
        (state) => legend.includes(state) && galleryLegend.includes(state),
      ),
    );
    if (summaryLanes)
      check(
        `${c.id}/saved_layout_and_figure_metadata`,
        result.snapshot.presentation.observationLayout ===
          "between-source-summaries" &&
          result.context.layout === "between-source-summaries@1",
      );
    results.push({ id: c.id, ...result });
  }
  if (summaryLanes) {
    check(
      "moving_one_panel_reuses_the_observation_column_and_conflicts_are_atomic",
      await page.evaluate(() => {
        const { view } = interactionExample;
        const { scene } = view.state.accepted;
        const parent = scene.fragments[0];
        const position = { x: parent.box.x, y: parent.box.y + 40 };
        const moved = view.setLayoutPins(
          [{ kind: "parent", parentIndex: parent.parentIndex, position }],
          scene.generation,
        );
        const svg = document.querySelector("#diagram > svg");
        try {
          const { x, y } = moved.scene.observations[0].box;
          view.setLayoutPins(
            [
              {
                kind: "parent",
                parentIndex: parent.parentIndex,
                position: { x, y },
              },
            ],
            moved.scene.generation,
          );
          return false;
        } catch (error) {
          const same =
            view.state.accepted === moved &&
            document.querySelector("#diagram > svg") === svg;
          const restored = view.setLayoutPins([], moved.scene.generation);
          return (
            error.code === "invalid-input" &&
            same &&
            moved.scene.layout === scene.layout &&
            moved.scene.routeQuality.candidates > 1 &&
            JSON.stringify(moved.scene.observations.map(({ box }) => box)) ===
              JSON.stringify(scene.observations.map(({ box }) => box)) &&
            restored.scene.routeQuality.received.crossings === 0 &&
            restored.scene.incidences.length === scene.incidences.length
          );
        }
      }),
    );
  }
  writeFileSync(
    join(output, "exports.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
  receipt.nativeCases = results.map((r) => ({
    id: r.id,
    visible: r.context.display.visibleCount,
    retained: r.context.display.retainedCount,
    total: r.context.pagination.total,
  }));
  check(
    "source_summary_contexts_remain_unavailable",
    results.every((r) =>
      r.context.depictions.every((d) => d.chemicalDetail === "unavailable"),
    ),
  );
  if (corpus.cases[0].input.page.native.page.limit === 8) {
    const previousGeneration = await page.evaluate(
      () => interactionExample.view.state.accepted.scene.generation,
    );
    await page.locator("#previous-page").click();
    await page.waitForFunction(
      (id) => interactionExample.view.state.accepted?.document.id === id,
      corpus.cases[0].id,
    );
    check(
      "source_side_previous_page_publishes_all_roles_in_a_fresh_generation",
      await page.evaluate((generation) => {
        const { view } = interactionExample;
        const { scene } = view.state.accepted;
        return (
          scene.generation > generation &&
          scene.incidences.length === 24 &&
          view.state.selection === null
        );
      }, previousGeneration),
    );
  }
  await page.locator("#diagram > svg").focus();
  for (const type of ["keyDown", "keyUp"])
    await send("Input.dispatchKeyEvent", {
      type,
      key: "ArrowRight",
      code: "ArrowRight",
      windowsVirtualKeyCode: 39,
      nativeVirtualKeyCode: 39,
    });
  await page.keyboard.press("Enter");
  check(
    "actual_native_keyboard_focus",
    await page.evaluate(
      () => interactionExample.view.state.selection?.kind === "observation",
    ),
  );
  if (summaryLanes) {
    const saved = await page.evaluate(async () => {
      const originalUrl = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      let blob;
      try {
        URL.createObjectURL = (value) => {
          blob = value;
          return "blob:summary-lanes-control";
        };
        HTMLAnchorElement.prototype.click = () => {};
        document.querySelector("#save-snapshot").click();
      } finally {
        URL.createObjectURL = originalUrl;
        HTMLAnchorElement.prototype.click = originalClick;
      }
      const text = await blob.text();
      const picker = document.querySelector("#open-snapshot");
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([text], "1brs-lanes.json", { type: "application/json" }),
      );
      picker.files = transfer.files;
      picker.dispatchEvent(new Event("change"));
      return text;
    });
    await page.waitForFunction(() =>
      document
        .querySelector("#status")
        .textContent.startsWith("Saved diagram reopened"),
    );
    check(
      "file_open_keeps_the_column_and_native_roles",
      await page.evaluate((data) => {
        const { view } = interactionExample;
        const { scene } = view.state.accepted;
        return (
          scene.presentation.observationLayout === "between-source-summaries" &&
          scene.routeQuality.received.crossings === 0 &&
          scene.incidences.length === 24 &&
          JSON.stringify(view.exportSnapshot()) ===
            JSON.stringify(JSON.parse(data)) &&
          document
            .querySelector("#summary-lanes")
            .getAttribute("aria-pressed") === "true"
        );
      }, saved),
    );
    writeFileSync(join(output, "saved-lanes.json"), saved);
  }
  await page.evaluate(() => interactionExample.view.fit());
  await page.screenshot({ path: join(output, "real-interface.png") });
  if (until) {
    writeFileSync(join(output, "capture-request"), "capture");
    await until(
      () => existsSync(join(output, "native.png")),
      "native real-interface capture",
    );
  }
  await page.evaluate(() => interactionExample.view.dispose());
  check(
    "disposed_source_summary_resources",
    await page.evaluate(
      () =>
        interactionExample.view.state.lifecycle === "disposed" &&
        !document.querySelector("#diagram > svg"),
    ),
  );
}

const [first, second, third, profile] = process.argv.slice(2);
const summaryLanes = profile === "--summary-lanes";
if (first === "chromium") {
  await receiveBrowserExample({
    site: second,
    output: third,
    kind: "interaction-navigation-example",
    receive: async (context) => {
      const cdp = await context.page.context().newCDPSession(context.page);
      try {
        await receive(
          { ...context, site: second },
          cdp.send.bind(cdp),
          summaryLanes,
        );
      } finally {
        await cdp.detach();
      }
    },
  });
} else {
  await receiveQtExample({
    site: first,
    sabueso: second,
    output: third,
    scope:
      "Native 1BRS interface pagination, source summaries, role selection, filtering and schema-3 reopen",
    receive: (context) =>
      receive(context, context.page.send.bind(context.page), summaryLanes),
  });
}
