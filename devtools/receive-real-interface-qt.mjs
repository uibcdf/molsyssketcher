// Source-development receiving; scientific results are calculated only by MolSysMT.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { receiveQtExample } from "./qt-example.mjs";
const [site, sabueso, output] = process.argv.slice(2);
await receiveQtExample({
  site,
  sabueso,
  output,
  scope:
    "Eight adjacent pages of the declared prepared 1BRS interface with native role and source selection, filtering and schema-3 reopen in the existing Qt development window",
  receive: async ({ page, receipt, check, site, output, until }) => {
    const corpus = JSON.parse(readFileSync(join(site, "real-interface.json")));
    const results = [];
    await page.waitForFunction(
      () => window.interactionExample?.view?.state.accepted,
    );
    await page.evaluate((id) => {
      const node = document.querySelector("#case");
      node.value = id;
      node.dispatchEvent(new Event("change"));
    }, corpus.cases[0].id);
    for (const [index, c] of corpus.cases.entries()) {
      if (index > 0) await page.locator("#next-page").click();
      await page.waitForFunction(
        (id) => interactionExample.view.state.accepted?.document.id === id,
        c.input.id,
      );
      const offset = c.input.page.native.page.offset;
      check(
        `${c.id}/page_range_and_bounds`,
        await page.evaluate(
          (offset) =>
            document
              .querySelector("#page-range")
              .textContent.startsWith(
                `${offset + 1}–${offset + 2} of 16 query observations loaded`,
              ) &&
            document.querySelector("#previous-page").disabled ===
              (offset === 0) &&
            document.querySelector("#next-page").disabled === (offset === 14),
          offset,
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
        await page.evaluate(() => {
          const v = interactionExample.view,
            s = v.state.accepted.scene;
          return (
            s.document.schemaVersion === 2 &&
            s.fragments.every((f) => f.scene === null && f.summary) &&
            s.incidences.length === 6 &&
            document.querySelectorAll(
              '#diagram [data-molsyssketcher-view="molecular"]',
            ).length === 0 &&
            v.inspect().pagination.total === 16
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
      await page.locator("#observation-filter input").first().click();
      check(
        `${c.id}/actual_whole_observation_filter`,
        await page.evaluate(
          () =>
            interactionExample.view.inspect().display.visibleCount === 1 &&
            interactionExample.view.state.accepted.scene.incidences.length ===
              3,
        ),
      );
      const result = await page.evaluate(async () => {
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
          context = v.inspect(),
          metadata = JSON.parse(
            new DOMParser()
              .parseFromString(svg, "image/svg+xml")
              .querySelector("metadata").textContent,
          );
        if (JSON.stringify(metadata.inspection) !== JSON.stringify(context))
          throw Error("Context/export differs");
        return {
          context,
          svg,
          partial: info.partial,
          originalDocument:
            JSON.stringify(saved.document) ===
            JSON.stringify(v.state.accepted.document),
        };
      });
      check(
        `${c.id}/schema3_refusal_export_and_source_lifetime`,
        result.originalDocument && result.partial,
      );
      results.push({ id: c.id, ...result });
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
    await page.locator("#diagram > svg").focus();
    for (const type of ["keyDown", "keyUp"])
      await page.send("Input.dispatchKeyEvent", {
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
    await page.evaluate(() => interactionExample.view.fit());
    await page.screenshot({ path: join(output, "real-interface.png") });
    writeFileSync(join(output, "capture-request"), "capture");
    await until(
      () => existsSync(join(output, "native.png")),
      "native real-interface capture",
    );
    await page.evaluate(() => interactionExample.view.dispose());
    check(
      "disposed_source_summary_resources",
      await page.evaluate(
        () =>
          interactionExample.view.state.lifecycle === "disposed" &&
          !document.querySelector("#diagram > svg"),
      ),
    );
  },
});
