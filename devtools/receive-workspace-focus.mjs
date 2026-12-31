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
  click,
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

  const reload = async () => {
    if (desktop) await desktop("reload", "clean");
    else await page.reload();
    await page.waitForFunction(() => !!window.workspaceExample);
  };
  const waitForDraft = () =>
    page.waitForFunction(
      () =>
        !!document.querySelector(
          "#draft-tools:not([hidden]) #draft-atom option",
        ),
    );
  const inView = (...selectors) =>
    page.evaluate(
      (selectors) =>
        selectors.every((selector) => {
          const node = document.querySelector(selector);
          const { left, top, right, bottom } = node.getBoundingClientRect();
          return (
            top >= 0 &&
            bottom <= innerHeight &&
            node.contains(
              document.elementFromPoint((left + right) / 2, (top + bottom) / 2),
            )
          );
        }),
      selectors,
    );
  await resize(1366, 768);
  for (const [index, target] of [
    [1, role],
    [3, "#draft-atom"],
    [2, "#show-examples"],
  ]) {
    await reload();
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
    if (index === 3) await waitForDraft();
    await settled();
    check("shortcut_" + index + "_destination", await focused(target));
    if (index === 3) await editWithKeyboard();
  }

  for (const [width, height] of [
    [1024, 640],
    [390, 700],
  ]) {
    await reload();
    await resize(width, height);
    await click("#quick-start button:nth-child(3)");
    await waitForDraft();
    await settled();
    check(
      "edit_shortcut_" + width,
      (await focused("#draft-atom")) &&
        (await inView(
          "#draft-atom",
          "#draft-validate",
          "[data-draft-preview] svg",
        )),
    );
    await editDrawing(width);
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await settled();
    check(
      "draft_drawing_" + width,
      (await focused("#draft-bond")) &&
        (await inView("#draft-validate", "[data-draft-preview] svg")),
    );
    await tabTo("#draft-discard");
    await key("Enter", 13);
    await page.waitForFunction(
      () => document.querySelector("#draft-guard").open,
    );
    check(
      "discard_defaults_to_cancel_" + width,
      await focused("#draft-guard-cancel"),
    );
    await key("Enter", 13);
    check(
      "discard_cancel_restores_dirty_draft_" + width,
      (await focused("#draft-discard")) &&
        (await page.evaluate(
          () =>
            !document.querySelector("#draft-export-owner").disabled &&
            !document.querySelector("#draft-undo").disabled &&
            !document.querySelector("#draft-guard").open,
        )),
    );
    await key("Enter", 13);
    await click("#draft-guard-discard");
    await page.waitForFunction(
      () => document.querySelector("#draft-tools").hidden,
    );
    await settled();
  }

  async function editDrawing(width) {
    const svg = "[data-draft-preview] svg";
    const pick = async (endpoint) => {
      const { x, y } = await page.evaluate((endpoint) => {
        if (endpoint === "oxygen") {
          const glyph = document.querySelector(
            '[data-draft-preview] [data-atom-id="atom:2"]',
          );
          const box = glyph.getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }
        const line = document.querySelector(
          '[data-draft-preview] [data-bond-id="bond:0"] line',
        );
        const point = new DOMPoint(
          (line.x1.baseVal.value + line.x2.baseVal.value) / 2,
          (line.y1.baseVal.value + line.y2.baseVal.value) / 2,
        );
        if (endpoint) {
          point.x = line.x1.baseVal.value;
          point.y = line.y1.baseVal.value;
        }
        return point.matrixTransform(line.getScreenCTM()).toJSON();
      }, endpoint);
      for (const type of ["mousePressed", "mouseReleased"])
        await channel.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          clickCount: 1,
        });
      await settled();
    };
    const undo = async () => {
      await click("#draft-undo");
      await page.waitForFunction(() =>
        document
          .querySelector("#draft-status")
          .textContent.startsWith("Edit undone. Previous drawing restored."),
      );
      await settled();
    };
    await pick(false);
    check(
      "drawing_bond_" + width,
      (await inView(svg, "#draft-bond-order button[value='2']")) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-bond").value === "bond:0" &&
            !document.querySelector("#draft-atom").value &&
            document.querySelector("#draft-attach").hidden &&
            document.querySelector("#draft-export-owner").disabled,
        )),
    );
    await page.screenshot({ path: join(output, "bond-" + width + ".png") });
    await click("#draft-bond-order button[value='2']");
    check(
      "drawing_order_" + width,
      await page.evaluate(
        () =>
          document
            .querySelector("#draft-bond")
            .selectedOptions[0].textContent.endsWith("double") &&
          document.querySelector("[data-draft-preview]").hidden &&
          document.querySelector("#draft-export-owner").disabled,
      ),
    );
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await undo();
    await pick(true);
    check(
      "drawing_atom_" + width,
      (await inView(svg, "#draft-attach button[value='N']")) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-atom").value === "atom:0" &&
            !document.querySelector("#draft-bond").value &&
            document.querySelector("#draft-bond-order").hidden,
        )),
    );
    await page.screenshot({ path: join(output, "atom-" + width + ".png") });
    await click("#draft-attach button[value='N']");
    check(
      "attach_single_bond_" + width,
      await page.evaluate(
        () =>
          document.querySelector("#draft-atom").value === "draft-atom:1" &&
          document.querySelector("#draft-bond option[value='draft-bond:1']")
            .textContent ===
            "draft-bond:1 · C · atom:0 — N · draft-atom:1 · single" &&
          document.querySelector("#draft-counts").textContent ===
            "4 explicit atoms · 3 bonds" &&
          document.querySelector('[data-draft-context="historical"]') &&
          !workspaceExample.workspace.views.molecular.state.selection,
      ),
    );
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    check(
      "validated_attachment_" + width,
      await page.evaluate(
        () =>
          !!document.querySelector(
            '[data-draft-preview] [data-atom-id="draft-atom:1"]',
          ) &&
          document.querySelector(
            '[data-draft-preview] [data-bond-id="draft-bond:1"]',
          ).dataset.bondStyle === "single",
      ),
    );
    await pick(false);
    await click("#draft-bond-order button[value='2']");
    await page.waitForFunction(() =>
      document
        .querySelector("#draft-status")
        .textContent.startsWith("Stereo-sensitive editing is unavailable"),
    );
    check(
      "refused_second_edit_" + width,
      await page.evaluate(
        () =>
          document.querySelector("#draft-export-owner").disabled &&
          document.querySelector("[data-draft-preview]").hidden &&
          document.querySelector("#draft-bond").value === "bond:0" &&
          document.querySelector("#draft-counts").textContent ===
            "4 explicit atoms · 3 bonds",
      ),
    );
    await click("#draft-bond-order button[value='1']");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    check(
      "recovered_second_edit_" + width,
      await page.evaluate(
        () =>
          document.querySelector('[data-draft-preview] [data-bond-id="bond:0"]')
            .dataset.bondStyle === "single" &&
          document.querySelector("#draft-bond").value === "bond:0",
      ),
    );
    await click("#draft-undo");
    await page.waitForFunction(
      () =>
        document.querySelector("#draft-status").textContent ===
        "Edit undone. Validate to prepare a current drawing.",
    );
    await undo();
    await undo();
    check(
      "undo_attachment_" + width,
      await page.evaluate(
        () =>
          document.querySelector("#draft-atom").value === "atom:0" &&
          document.querySelector("#draft-counts").textContent ===
            "3 explicit atoms · 2 bonds" &&
          document.querySelector("#draft-undo").disabled &&
          document.querySelector("#draft-export-owner").disabled,
      ),
    );
    await pick("oxygen");
    check(
      "oxygen_pick_" + width,
      await page.evaluate(
        () => document.querySelector("#draft-atom").value === "atom:2",
      ),
    );
    await click("#draft-attach button[value='N']");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await settled();
    await pick(false);
    check(
      "second_edit_from_drawing_" + width,
      await page.evaluate(
        () =>
          document.querySelector("#draft-bond").value === "bond:0" &&
          document.querySelector("#draft-atom").value === "" &&
          document.querySelector("#draft-counts").textContent ===
            "4 explicit atoms · 3 bonds",
      ),
    );
    await click("#draft-bond-order button[value='2']");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await settled();
    check(
      "successive_edits_validated_" + width,
      await page.evaluate(
        () =>
          document.querySelector('[data-draft-preview] [data-bond-id="bond:0"]')
            .dataset.bondStyle === "double" &&
          document.querySelector(
            '[data-draft-preview] [data-bond-id="draft-bond:2"]',
          ).dataset.bondStyle === "single" &&
          document.querySelector("#draft-bond").value === "bond:0" &&
          !workspaceExample.workspace.views.molecular.state.selection &&
          !!document.querySelector('[data-draft-context="historical"]'),
      ),
    );
    await page.screenshot({
      path: join(output, "successive-" + width + ".png"),
    });
  }

  async function editWithKeyboard() {
    check(
      "draft_fields_and_validation_visible",
      await inView("#draft-atom", "#draft-bond", "#draft-validate"),
    );
    const previous = async () => {
      for (const type of ["keyDown", "keyUp"])
        await channel.send("Input.dispatchKeyEvent", {
          type,
          key: "Tab",
          code: "Tab",
          modifiers: 8,
          windowsVirtualKeyCode: 9,
          nativeVirtualKeyCode: 9,
        });
    };
    await previous();
    check(
      "initial_draft_keyboard_target",
      await focused("[data-draft-preview] svg"),
    );
    await key("ArrowRight", 39);
    await key("Enter", 13);
    check(
      "keyboard_selects_terminal_carbon",
      await page.evaluate(
        () =>
          document.querySelector("#draft-atom").value === "atom:0" &&
          !document.querySelector("#draft-attach").hidden,
      ),
    );
    await tabTo("#draft-remove-atom");
    await key("Enter", 13);
    check(
      "removal_returns_to_atom_and_revises_counts",
      (await focused("#draft-atom")) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-counts").textContent ===
              "2 explicit atoms · 1 bond" &&
            document.querySelector("#draft-exports").hidden,
        )),
    );
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await previous();
    check(
      "keyboard_returns_to_drawing",
      await focused("[data-draft-preview] svg"),
    );
    await previous();
    check("keyboard_returns_to_validation", await focused("#draft-validate"));
    await key("Enter", 13);
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await settled();
    check(
      "validation_keeps_focus_and_shows_result",
      (await focused("#draft-validate")) &&
        (await inView(
          "#draft-validate",
          "[data-draft-preview] svg",
          "#draft-export-owner",
        )),
    );
    await tabTo("#draft-original");
    await key("Enter", 13);
    check(
      "return_to_original_without_discard",
      (await focused("#draft-start")) &&
        (await inView(
          "#draft-start",
          "[data-workspace-panel=molecular] > svg",
        )),
    );
    await key("Enter", 13);
    check(
      "go_back_to_same_validated_draft",
      (await focused("#draft-atom")) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-counts").textContent ===
              "2 explicit atoms · 1 bond" &&
            !document.querySelector("#draft-export-owner").disabled &&
            !!document.querySelector('[data-draft-context="historical"]'),
        )),
    );
    const historyKey = async (letter, modifiers) => {
      const upper = letter.toUpperCase();
      for (const type of ["keyDown", "keyUp"])
        await channel.send("Input.dispatchKeyEvent", {
          type,
          key: letter,
          code: "Key" + upper,
          modifiers,
          windowsVirtualKeyCode: upper.charCodeAt(0),
          nativeVirtualKeyCode: upper.charCodeAt(0),
        });
      await settled();
      return page.evaluate(
        () => document.querySelector("#draft-counts").textContent,
      );
    };
    check(
      "ctrl_z_restores_three_atoms",
      (await historyKey("z", 2)).startsWith("3 explicit") &&
        (await focused("#draft-atom")),
    );
    check(
      "ctrl_shift_z_repeats_removal",
      (await historyKey("Z", 10)).startsWith("2 explicit") &&
        (await page.evaluate(
          () => document.querySelector("#draft-export-owner").disabled,
        )),
    );
    check(
      "ctrl_y_repeats_after_undo",
      (await historyKey("z", 2)).startsWith("3 explicit") &&
        (await historyKey("y", 2)).startsWith("2 explicit"),
    );
    await click("#draft-original");
    check(
      "history_shortcuts_stay_in_the_editor",
      (await focused("#draft-start")) &&
        (await historyKey("z", 2)).startsWith("2 explicit"),
    );
    await click("#draft-start");
    await click("#draft-discard");
    const inspector = "[data-workspace-panel=molecular] > fieldset";
    await page.evaluate((selector) => {
      const field = document.querySelector(selector);
      field.selectedIndex = [...field.options].findIndex((row) =>
        row.textContent.startsWith("Bond bond:1,"),
      );
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }, inspector + " select");
    await click(inspector + " > button:first-of-type");
    await click("#draft-start");
    await waitForDraft();
    check(
      "original_bond_starts_clean_draft_at_its_order",
      (await focused("#draft-bond")) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-bond").value === "bond:1" &&
            document.querySelector(
              '#draft-bond-order button[aria-pressed="true"]',
            )?.value === "1" &&
            !document.querySelector("#draft-remove-bond").disabled &&
            !document.querySelector("#draft-atom").value &&
            document.querySelector("#draft-save-state").textContent ===
              "No unsaved changes.",
        )),
    );
  }
}
