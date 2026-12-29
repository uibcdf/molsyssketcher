import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { workspaceKeys } from "./workspace-journeys.mjs";

function measure() {
  const field = document.activeElement;
  const inspector = field.closest("fieldset");
  const result =
    inspector?.querySelector("select") ??
    document.querySelector("[data-contact-reading]");
  const action =
    inspector?.querySelector("button") ??
    document.querySelector("[data-follow-role]");
  const bar = document.querySelector("#workspace-bar");
  const top =
    getComputedStyle(bar).position === "sticky"
      ? bar.getBoundingClientRect().bottom
      : 0;
  const box = (node) => {
    const rect = node.getBoundingClientRect();
    return [rect.top, rect.bottom].map(Math.round);
  };
  const rect = field.getBoundingClientRect();
  // An on-screen native select can still elide the role. Measure the actual
  // widget including the platform arrow with the same options and type size.
  let roleWidth;
  if (!inspector) {
    const full = field.cloneNode(true);
    full.style.cssText =
      "position:absolute;visibility:hidden;inline-size:max-content;max-width:none";
    field.after(full);
    roleWidth = [rect.width, full.getBoundingClientRect().width].map(
      Math.round,
    );
    full.remove();
  }
  return {
    viewport: [innerWidth, innerHeight],
    header: Math.round(top),
    field: box(field),
    result: box(result),
    action: action && box(action),
    roleWidth,
    unobstructed: field.contains(
      document.elementFromPoint(rect.left + 5, rect.top + 5),
    ),
    overflow:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  };
}

export async function receiveFocus({
  page,
  check,
  output,
  save,
  load,
  desktop,
}) {
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const key = workspaceKeys(channel);
  const report = {};
  const role = ".contact-scope select";
  const settled = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
  const focused = (selector) =>
    page.evaluate((s) => document.activeElement.matches(s), selector);
  const tabTo = async (selector) => {
    for (let count = 1; count <= 24; count++) {
      await key("Tab", 9);
      if (await focused(selector)) return count;
    }
    throw Error("Tab did not reach " + selector);
  };
  const resize = async (width, height) => {
    if (page.setViewportSize) await page.setViewportSize({ width, height });
    else
      await channel.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
    await page.evaluate((width) => {
      document.documentElement.style.fontSize = width === 390 ? "150%" : "";
    }, width);
    await settled();
  };
  const visible = async (name, selector) => {
    await settled();
    check(name + "_focus", await focused(selector));
    const m = await page.evaluate(measure);
    report[name] = m;
    writeFileSync(join(output, "focus.json"), JSON.stringify(report, null, 2));
    const height = m.viewport[1];
    const needsAction = selector !== role || name.startsWith("acceptor");
    check(
      name + "_visible",
      m.unobstructed &&
        !m.overflow &&
        (!m.roleWidth || m.roleWidth[0] >= m.roleWidth[1]) &&
        m.field[0] >= m.header &&
        m.field[1] <= height &&
        m.result[0] >= m.header &&
        m.result[1] <= height &&
        (!needsAction || (!!m.action && m.action[1] <= height)),
    );
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await resize(390, 768);
  report.tabsToExample = await tabTo("#quick-start button:nth-child(2)");
  await key("Enter", 13);
  await page.waitForFunction(
    () => document.querySelector("#start-hint").hidden,
  );
  await visible("start", role);
  check(
    "start_unselected",
    await page.evaluate(
      () =>
        document.querySelector("#sample").value === "1iep-sti" &&
        Object.values(workspaceExample.workspace.views).every(
          (v) => !v.state.selection,
        ),
    ),
  );
  await key("ArrowDown", 40);
  await visible("donor", role);
  await resize(1366, 768);
  await save("#save", "workspace.json");
  const file = join(output, "workspace.json");
  check(
    "same_pair",
    isDeepStrictEqual(
      JSON.parse(readFileSync(file)),
      await page.evaluate(() => workspaceExample.samples["1iep-sti"]),
    ),
  );
  await page.evaluate(() => {
    document.querySelector("#status").textContent = "";
  });
  await load("#open-file", file);
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );

  for (const [width, height] of [
    [1366, 768],
    [1024, 640],
    [740, 640],
    [390, 768],
    [580, 320],
  ]) {
    await resize(width, height);
    // Start at the toolbar. Only Tab may enter the controls under test.
    await page.evaluate((compact) => {
      const toggle = document.querySelector("#compact");
      if (toggle.checked !== compact) toggle.click();
      document.querySelector("#show-layout").focus();
      scrollTo(0, 0);
      const views = Object.values(workspaceExample.workspace.views);
      const before = views.map((v) => v.state);
      window.sameDrawing = () =>
        views.every(
          (v, i) =>
            v.state.viewport === before[i].viewport &&
            v.state.accepted === before[i].accepted,
        );
    }, width === 740);
    const search = async (pane, query) => {
      const selector =
        "[data-workspace-panel=" + pane + "] > fieldset input[type=search]";
      const name = pane + "_" + width;
      report[name + "_tabs"] = await tabTo(selector);
      await visible(name, selector);
      await key("Escape", 27);
      await channel.send("Input.insertText", { text: query });
      await visible(name + "_matches", selector);
      check(
        name + "_rows",
        await page.evaluate((query) => {
          const input = document.activeElement;
          const list = input.closest("fieldset").querySelector("select");
          return (
            input.value === query &&
            list.options.length === 2 &&
            [...list.options].some((row) =>
              row.textContent.toLowerCase().includes(query),
            )
          );
        }, query),
      );
      if (width === 1366 && pane === "molecular")
        await page.screenshot({ path: join(output, "search.png") });
    };
    await search("molecular", "atom:35");
    report["role_" + width + "_tabs"] = await tabTo(role);
    await visible("role_" + width, role);
    await key("Home", 36);
    for (let i = 0; i < 6; i++) await key("ArrowDown", 40);
    await visible("acceptor_" + width, role);
    if (width === 390)
      await page.screenshot({ path: join(output, "acceptor.png") });
    await search("interaction", "acceptor");
    check(
      "reading_" + width,
      await page.evaluate(() => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        const member = interaction.state.selection?.member;
        return (
          window.sameDrawing() &&
          !molecular.state.selection &&
          member?.role === "acceptor" &&
          member.occurrenceIndex === 4 &&
          document
            .querySelector("[data-contact-reading]")
            .innerText.includes("0.19644004174302146 nm") &&
          document
            .querySelector("[data-role-target]")
            .innerText.includes("O atom:35")
        );
      }),
    );
  }

  await resize(1366, 768);
  for (const [index, target] of [
    [1, role],
    [3, "#draft-start"],
    [2, "#show-examples"],
  ]) {
    if (desktop) await desktop("reload", "clean");
    else await page.reload();
    await page.waitForFunction(() => !!window.workspaceExample);
    await tabTo("#quick-start button:nth-child(" + index + ")");
    if (index === 2) {
      // Move elsewhere while the pair is opening. A late completion must respect it.
      await page.evaluate(() =>
        document.activeElement.addEventListener(
          "click",
          () => {
            document.querySelector("#show-examples").focus();
          },
          { once: true },
        ),
      );
    }
    await key("Enter", 13);
    await page.waitForFunction(
      () => document.querySelector("#start-hint").hidden,
    );
    await settled();
    check("shortcut_" + index + "_destination", await focused(target));
  }
}
