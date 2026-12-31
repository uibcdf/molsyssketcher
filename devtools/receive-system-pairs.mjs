import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openSystem, intercept } from "./receive-system-structures.mjs";
import { workspaceKeys } from "./workspace-journeys.mjs";

const member = (occurrence, participant) =>
  '#system-relations [data-occurrence="' +
  occurrence +
  '"][data-pair-participant="' +
  participant +
  '"]';

export async function receivePairs(ctx) {
  const { page, click, check } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const wait = () =>
    page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
  const action = async (selector) => {
    await click(selector);
    await wait();
    const message = await page.evaluate(
      () => document.querySelector("#system-status").textContent,
    );
    if (message) throw Error(selector + " " + message);
  };
  const open = async (name) => {
    await openSystem(ctx, name);
    await action("#system-open");
    await click("#system-compare");
    await action("#system-next");
  };
  const select = async (name, value) =>
    page.evaluate(
      ([name, value]) => {
        const el = document.querySelector("#system-pair-" + name);
        el.value = value;
        if (el.value !== value) throw Error("Missing filter " + value);
        el.dispatchEvent(new Event(name === "atom" ? "input" : "change"));
      },
      [name, value],
    );
  const read = () =>
    page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      return {
        active: accepted.document.page.structureIndex,
        selected: selection?.member,
        context: q("#system-pair-context").innerText,
        here: q("#system-pair-context [data-active]")?.innerText,
        count: q("#system-pair-count").textContent,
        ids: [
          ...document.querySelectorAll(
            "#system-relations [data-occurrence]:not([data-pair-participant])",
          ),
        ]
          .map((item) => item.dataset.occurrence)
          .join(),
        presence: q("#system-pair-presence").value,
        hidden: q("#system-pair").hidden,
        back: !q("[data-return-comparison]").hidden,
        visible: accepted.scene.observations
          .map((m) => m.occurrenceIndex)
          .join(),
      };
    });
  const key = async () =>
    page.keyboard
      ? page.keyboard.press("Enter")
      : workspaceKeys(page)("Enter", 13);
  const enter = async (selector) => {
    await page.evaluate((s) => document.querySelector(s).focus(), selector);
    await key();
    await wait();
  };

  await open("synthetic-relations");
  let s = await read();
  check(
    "both_frames_and_current_side",
    s.context.includes("Reference · Structure 0") &&
      s.context.includes(
        "Source 4 · Stored 2 · Chemical state 0 · Evaluated · 2 observations",
      ) &&
      s.here?.includes("Other · Structure 1") &&
      s.here.includes(
        "Source 9 · Stored 0 · Chemical state 0 · Evaluated · 1 observation",
      ) &&
      s.ids === "0,1,2",
  );
  for (const [width, large] of [
    [1366, false],
    [390, false],
    [390, true],
    [1024, false],
  ]) {
    if (page.setViewportSize)
      await page.setViewportSize({ width, height: 768 });
    else
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 768,
        deviceScaleFactor: 1,
        mobile: false,
      });
    const fits = await page.evaluate((big) => {
      document.documentElement.style.fontSize = big ? "150%" : "";
      const panel = document.querySelector("#system-comparison");
      const box = panel.getBoundingClientRect();
      const [left, right] = document.querySelectorAll(
        "#system-pair-context>div",
      );
      return (
        box.right <= innerWidth &&
        box.left >= 0 &&
        panel.scrollWidth <= panel.clientWidth + 1 &&
        (innerWidth < 500
          ? right.offsetTop > left.offsetTop
          : left.offsetTop === right.offsetTop) &&
        [...panel.querySelectorAll("button, select, input")]
          .filter((el) => el.offsetWidth)
          .every((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left >= box.left &&
              r.right <= box.right + 1 &&
              el.scrollWidth <= el.clientWidth + 1
            );
          })
      );
    }, large);
    check("columns_and_controls_fit_" + width + (large ? "_large" : ""), fits);
  }
  await select("role", "donor");
  await select("atom", "7");
  s = await read();
  check(
    "role_and_source_index_on_same_participant",
    s.ids === "0" && s.count.includes("1 of 2") && s.visible === "2",
  );
  await select("presence", "both");
  s = await read();
  check(
    "no_match_is_not_absence",
    !s.ids && s.count.includes("No groups match") && s.visible === "2",
  );
  await select("atom", "1e1");
  s = await read();
  check(
    "malformed_index_never_means_all",
    !s.ids && s.count.includes("whole source atom"),
  );
  await select("atom", "12");
  s = await read();
  check("reversed_roles_remain_distinct", s.ids === "1,2");
  await enter(member(1, 0));
  s = await read();
  check(
    "keyboard_reopens_exact_sparse_relation",
    s.active === 0 &&
      s.selected.occurrenceIndex === 1 &&
      s.selected.relationIndex === 1 &&
      s.selected.role === "donor" &&
      s.selected.atoms[0].sourceIndex === 12 &&
      s.ids === "1,2" &&
      s.back &&
      (await page.evaluate(() =>
        document.activeElement.matches("[data-return-comparison]"),
      )),
  );
  await key();
  check(
    "keyboard_returns_to_same_member",
    await page.evaluate(
      (s) => document.activeElement.matches(s + "[data-current]"),
      member(1, 0),
    ),
  );
  await click("#system-pair-reset");
  await select("presence", "left-only");
  await page.evaluate(() => {
    const view = workspaceExample.workspace.views.interaction;
    const { accepted, selection } = view.state;
    window.keptPairView = () =>
      view.state.accepted === accepted && view.state.selection === selection;
  });
  await click("#system-reverse");
  s = await read();
  check(
    "swap_keeps_same_structure_filter_and_diagram",
    s.here.includes("Other · Structure 0") &&
      s.presence === "right-only" &&
      s.ids === "0" &&
      !s.back &&
      (await page.evaluate(() => window.keptPairView())),
  );
  await click("#system-pair-reset");
  check("restored_group_recovers_current_pick", (await read()).back);
  await page.evaluate(intercept, "delay");
  await click(member(2, 1));
  await page.waitForFunction(() => !!window.releaseStructure);
  await page.evaluate(() => {
    window.oldRole = document.querySelector("[data-pair-participant]");
  });
  await click("#system-clear-comparison");
  check(
    "clear_retires_delayed_visit_and_old_control",
    await page.evaluate(async () => {
      window.releaseStructure();
      window.oldRole.click();
      await new Promise((r) => setTimeout(r, 100));
      return (
        window.keptPairView() &&
        document.querySelector("#system-pair").hidden &&
        document.querySelector("#system-cancel").disabled &&
        document.querySelector("[data-return-comparison]").hidden
      );
    }),
  );
  await open("temporal-presence");
  s = await read();
  check(
    "empty_side_shows_evaluated_zero",
    s.here.includes("Evaluated · 0 observations") && s.ids === "0,1",
  );
  await action(member(1, 1));
  const filter = "[data-observation-filter]";
  await click(filter + " summary");
  for (const id of [0, 1]) await click(filter + ' input[value="' + id + '"]');
  await action(member(0, 2));
  s = await read();
  check(
    "hidden_role_reveals_only_one_occurrence",
    s.visible === "0" &&
      s.ids === "0,1" &&
      s.selected.occurrenceIndex === 0 &&
      s.selected.role === "acceptor" &&
      s.selected.atoms[0].sourceIndex === 12,
  );
  await ctx.save("#save", "filtered-diagram.json");
  const saved = JSON.parse(
    readFileSync(join(ctx.output, "filtered-diagram.json"), "utf8"),
  );
  check(
    "pair_does_not_replace_diagram_scope",
    saved.filter.occurrenceIndices.join() === "0" &&
      saved.document.page.native.page.occurrence_indices.join() === "0,1",
  );
  await action("#system-next");
  await action("#system-next");
  s = await read();
  check(
    "unevaluated_retires_all_results",
    s.hidden && !s.ids && !s.back && !s.count,
  );
  await open("synthetic-linked");
  await action(member(1, 0));
  s = await read();
  check(
    "parallel_occurrence_exact_role",
    s.selected.occurrenceIndex === 1 &&
      s.selected.atoms[0].index === 1 &&
      s.selected.atoms[0].sourceIndex === 7 &&
      s.ids === "0,1,2",
  );
  await page.evaluate(intercept, "corrupt");
  await click(member(2, 1));
  await wait();
  const failed = await read();
  check(
    "failed_role_preserves_filter_selection_and_pair",
    failed.selected.occurrenceIndex === 1 &&
      failed.back &&
      failed.active === 0 &&
      failed.ids === "0,1,2" &&
      (await page.evaluate(() =>
        document
          .querySelector("#system-status")
          .textContent.includes("unchanged"),
      )),
  );
}
