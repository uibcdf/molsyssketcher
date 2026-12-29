import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { openSystem, intercept } from "./receive-system-structures.mjs";
import { inspectRole } from "./receive-system-interface.mjs";
import { saveFigure } from "./receive-workspace-locator.mjs";

const roleButton = (n, role) =>
  '[data-compare-row="' + n + '"] [data-compare-role="' + role + '"]';
const filter = "[data-observation-filter]";

// Read the displayed strings against the original carrier. A role ID must
// resolve to the very same target in the picker, drawing and native record.
function matches({ number, role }) {
  const { accepted, selection: pick } =
    workspaceExample.workspace.views.interaction.state;
  const { scene, document: source } = accepted;
  const native = source.page.native.page;
  const target = scene.incidences.find(
    ({ member }) => member.occurrenceIndex === number && member.role === role,
  );
  const member = pick?.member;
  const pressed = document.querySelector(
    '[data-comparison] [data-compare-role][aria-pressed="true"]',
  );
  const row = pressed?.closest("tr");
  if (
    !target ||
    !member ||
    !row?.hasAttribute("data-selected") ||
    pressed.dataset.compareRole !== role ||
    pick.visualId !== target.id ||
    document.querySelector(".contact-scope select").value !== target.id ||
    document.querySelector("[data-target-outline]")?.dataset.targetOutline !==
      target.id
  )
    return false;
  const atom = member.atoms[0];
  const parent = source.parents.find((p) => p.parentIndex === atom.parentIndex);
  const record = parent.summary.provenance.h5msmAtoms.find(
    (r) => r.index === atom.index,
  );
  if (
    !pressed.textContent.startsWith(record.name + " " + record.topologyIndex) ||
    !pressed.title.includes(parent.label) ||
    !pressed.title.includes(atom.atomId)
  )
    return false;
  const leg = role.match(/^leg_(\d+)_/u);
  const prefix = leg?.[0] ?? "";
  const i = native.occurrence_indices.indexOf(number);
  const text = (field) =>
    native.measurements[field][i] + " " + native.measure_units[field];
  const ha = text(prefix + "hydrogen_acceptor_distance");
  if (
    i < 0 ||
    row.querySelector("[data-ha]").textContent !== ha ||
    !document.querySelector("[data-contact-reading]").textContent.includes(ha)
  )
    return false;
  if (!leg) {
    const reversed = number >= 14;
    return (
      row.querySelector("[data-direction]").textContent ===
        (reversed ? "←" : "→") &&
      pressed.closest("td").cellIndex ===
        (parent.label.includes("BARNASE") ? 1 : 3) &&
      parent.label.includes(
        (role === "acceptor") === reversed ? "BARNASE" : "BARSTAR",
      )
    );
  }
  const values = [...document.querySelectorAll("[data-compare-field]")];
  const all = [...document.querySelectorAll("fieldset [data-measurements] tr")];
  return (
    document.querySelectorAll("[data-compare-leg]").length === 2 &&
    row.querySelector("[data-compare-leg]").getAttribute("aria-pressed") ===
      "true" &&
    (record.isotope !== 2 || pressed.textContent.includes("H · isotope 2")) &&
    values.length === 5 &&
    all.length === 10 &&
    Object.keys(native.measurements).every((field) => {
      const value = values.find((v) => v.dataset.compareField === field);
      const cell = all.find((r) => r.dataset.field === field);
      return (
        cell.cells[1].textContent === text(field) &&
        (field.startsWith(prefix)
          ? value?.textContent === text(field) &&
            cell.dataset.selectedLeg === leg[1]
          : !value && !cell.dataset.selectedLeg)
      );
    })
  );
}
export async function receiveComparison(ctx) {
  const { page, check, click, output, save, load } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const report = {};
  const enter = async (selector) => {
    await page.evaluate((s) => document.querySelector(s).focus(), selector);
    if (page.keyboard) return page.keyboard.press("Enter");
    for (const type of ["keyDown", "keyUp"])
      await page.send("Input.dispatchKeyEvent", {
        type,
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        text: type === "keyDown" ? "\r" : "",
      });
  };
  async function resize(width, large = false) {
    if (page.setViewportSize)
      await page.setViewportSize({ width, height: 768 });
    else
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 768,
        deviceScaleFactor: 1,
        mobile: false,
      });
    await page.evaluate((big) => {
      document.documentElement.style.fontSize = big ? "150%" : "";
    }, large);
  }
  const fit = async (name) => {
    const opened = await page.evaluate(
      () => document.querySelector("#systems").open,
    );
    if (opened) await click("#systems > summary");
    for (const [width, large] of [
      [1366, false],
      [1140, false],
      [1139, false],
      [1024, false],
      [390, false],
      [390, true],
    ]) {
      const key = name + "-" + width + (large ? "-large" : "");
      await resize(width, large);
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            if (innerWidth >= 1024) scrollTo(0, 0);
            else
              document
                .querySelector("[data-comparison]")
                .scrollIntoView({ block: "start" });
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(true)),
            );
          }),
      );
      const m = (report[key] = await page.evaluate(() => {
        const panel = document.querySelector("[data-comparison]");

        const { top, bottom } = panel.getBoundingClientRect();
        const font = (sel) =>
          parseFloat(getComputedStyle(panel.querySelector(sel)).fontSize);
        const fits = [...panel.querySelectorAll("button,td,dd")].every(
          (el) => el.clientWidth + 1 >= el.scrollWidth,
        );
        return {
          width: innerWidth,
          // Qt can reserve part of innerWidth for the vertical scrollbar.
          client: document.documentElement.clientWidth,
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          top: Math.round(top),
          bottom: Math.round(bottom),
          roles: font("[data-compare-role]"),
          value: font("[data-ha]"),
          fits,
        };
      }));
      writeFileSync(
        join(output, "sizes.json"),
        JSON.stringify(report, null, 2) + "\n",
      );
      check(
        key,
        m.width === width &&
          !m.overflow &&
          m.roles >= 14 &&
          m.value >= 14 &&
          m.fits &&
          (width < 1024 || (m.top >= 50 && m.bottom <= 768)),
      );
      if (page.screenshot && [1366, 390].includes(width))
        await page.screenshot({ path: join(output, key + ".png") });
    }
    await resize(1366);
    if (opened) await click("#systems > summary");
  };
  const step = async (action) => {
    await click("#system-" + action);
    await page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
  };
  const initial = async (name, indices) => {
    const info = await page.evaluate(() => {
      const v = workspaceExample.workspace.views.interaction;
      const root = document.querySelector("[data-comparison]");
      return {
        verified: v.state.accepted?.pageVerifiedByHost,
        empty:
          !v.state.selection &&
          !root?.querySelector("[data-selected]") &&
          root?.querySelector("[data-compare-locate]").disabled,
        ids: [...root.querySelectorAll("[data-compare-row]")].map((row) =>
          Number(row.dataset.compareRow),
        ),
        headings: [...root.querySelectorAll("thead th")].map(
          (h) => h.textContent,
        ),
      };
    });
    check(
      name + "_empty_verified",
      info.verified &&
        info.empty &&
        isDeepStrictEqual(info.ids, indices) &&
        (name === "water" ||
          (info.headings[1].includes("BARNASE") &&
            info.headings[3].includes("BARSTAR"))),
    );
  };
  const choose = async (n, role) => {
    await click(roleButton(n, role));
    check(
      "selected_" + n + "_" + role,
      await page.evaluate(matches, { number: n, role }),
    );
  };
  const read = () =>
    page.evaluate(() => {
      const v = workspaceExample.workspace.views.interaction;
      return {
        camera: v.state.viewport,
        pick: v.state.selection?.visualId,
        snapshot: v.exportSnapshot(),
        verified: v.state.accepted.pageVerifiedByHost,
      };
    });
  const locate = async (name) => {
    await page.evaluate(() => {
      const v = workspaceExample.workspace.views.interaction;
      v.zoomBy(2);
      v.panBy(45, 60);
    });
    const before = await read();
    const toggle = "[data-comparison] [aria-expanded]";
    await enter(toggle);
    check(
      name + "_collapsed",
      (await page.evaluate(
        () =>
          !document.querySelector("[data-comparison] table").getClientRects()
            .length && !!document.querySelector("[data-target-outline]"),
      )) && isDeepStrictEqual(before, await read()),
    );
    await enter(toggle);
    check(
      name + "_expanded",
      (await page.evaluate(
        () =>
          document
            .querySelector('[data-compare-role][aria-pressed="true"]')
            ?.getClientRects().length > 0,
      )) && isDeepStrictEqual(before, await read()),
    );
    const figure = await saveFigure(ctx, "interaction", name + "-before");
    await save("#save", name + "-before.json");
    await click("[data-full-diagram]");
    check(
      name + "_diagram",
      (await page.evaluate(
        () =>
          document.activeElement ===
          document.querySelector("[data-workspace-panel=interaction] > svg"),
      )) && isDeepStrictEqual(before, await read()),
    );
    await enter("[data-compare-locate]");
    check(
      name + "_located",
      (await page.evaluate(() => {
        const bounds = document
          .querySelector("[data-workspace-panel=interaction] > svg")
          .getBoundingClientRect();
        const outline = document
          .querySelector("[data-target-outline]")
          .getBoundingClientRect();
        return (
          outline.width > 0 &&
          outline.x >= bounds.x &&
          outline.right <= bounds.right &&
          outline.top >= bounds.top &&
          outline.bottom <= bounds.bottom &&
          document.activeElement.matches(".selection-location button")
        );
      })) && !isDeepStrictEqual(before.camera, (await read()).camera),
    );
    await save("#save", name + "-located.json");
    check(
      name + "_same_exports",
      figure === (await saveFigure(ctx, "interaction", name + "-located")) &&
        readFileSync(join(output, name + "-before.json")).equals(
          readFileSync(join(output, name + "-located.json")),
        ),
    );
    await click(
      "[data-workspace-panel=interaction] .selection-location button",
    );
    check(
      name + "_restore",
      isDeepStrictEqual(before, await read()) &&
        before.snapshot.pins.length === 1 &&
        !!before.snapshot.filter.occurrenceIndices &&
        before.verified,
    );
  };
  // Use the same drawing coordinates in both hosts. Text metrics can
  // otherwise change a pin placed relative to the automatic layout.
  const pin = async (x, y) =>
    page.evaluate(
      (position) => {
        const v = workspaceExample.workspace.views.interaction;
        const { scene } = v.state.accepted;
        const { occurrenceIndex } = scene.observations.at(-1);
        v.setLayoutPins(
          [{ kind: "observation", occurrenceIndex, position }],
          scene.generation,
        );
      },
      { x, y },
    );
  await resize(1366);
  await openSystem(ctx, "1brs-historical");
  await step("open");
  for (const start of [0, 8]) {
    const ids = Array.from({ length: 8 }, (_, i) => i + start);
    await initial("page_" + start, ids);
    for (const n of ids) {
      await click('[data-compare-occurrence="' + n + '"]');
      check(
        "occurrence_" + n,
        await page.evaluate((n) => {
          const { accepted, selection } =
            workspaceExample.workspace.views.interaction.state;
          return (
            selection.kind === "observation" &&
            accepted.scene.observations.find((o) => o.occurrenceIndex === n)
              .id === selection.visualId &&
            document.querySelector("[data-compare-row][data-selected]").dataset
              .compareRow === String(n)
          );
        }, n),
      );
      for (const role of ["donor", "hydrogen", "acceptor"])
        await choose(n, role);
    }
    if (!start) {
      await page.evaluate(() => {
        window.oldRole = document.querySelector("[data-compare-role]");
      });
      const before = await read();
      await page.evaluate(intercept, "alter");
      await step("later");
      check(
        "bad_page_preserves_rows",
        isDeepStrictEqual(before, await read()) &&
          (await page.evaluate(() => window.oldRole.isConnected)),
      );
      await step("later");
      check(
        "old_page_retired",
        await page.evaluate(() => {
          const old = window.oldRole;
          delete window.oldRole;
          old.click();
          return (
            !old.isConnected &&
            !workspaceExample.workspace.views.interaction.state.selection
          );
        }),
      );
    }
  }
  await enter(roleButton(14, "donor"));
  check(
    "keyboard_reversed",
    await page.evaluate(matches, { number: 14, role: "donor" }),
  );
  await fit("reverse");
  await pin(860, 169);
  await click(roleButton(15, "acceptor"));
  const details = filter + " summary";
  await click(details);
  await page.evaluate(() => {
    window.oldRole = document.querySelector("[data-compare-role]");
  });
  await click(filter + " [data-only]");
  await click(filter + ' input[value="9"]');
  check(
    "retired_filter_control",
    (await page.evaluate(() => {
      const old = window.oldRole;
      delete window.oldRole;
      old.click();
      return (
        !old.isConnected &&
        [...document.querySelectorAll("[data-compare-row]")]
          .map((r) => r.dataset.compareRow)
          .join() === "9,15"
      );
    })) && (await page.evaluate(matches, { number: 15, role: "acceptor" })),
  );
  await locate("filtered");
  await click(filter + ' input[value="15"]');
  check(
    "removed_selection",
    await page.evaluate(
      () =>
        !workspaceExample.workspace.views.interaction.state.selection &&
        !document.querySelector("[data-compare-row][data-selected]"),
    ),
  );
  await click(filter + ' input[value="9"]');
  check(
    "empty_filter",
    await page.evaluate(
      () =>
        !document.querySelector("[data-comparison]") &&
        document.querySelector("[data-coverage]").textContent ===
          "0 visible · 8 retained · 16 in query",
    ),
  );
  await click(filter + " [data-all]");
  await step("earlier");
  await initial("back", [0, 1, 2, 3, 4, 5, 6, 7]);
  await openSystem(ctx, "4g0c-water-bridge");
  await step("open");
  await initial("water", [0, 0]);
  check(
    "shared_oxygen",
    await page.evaluate(() => {
      const root = document.querySelector("[data-comparison]");
      return (
        root
          .querySelector("p")
          .innerText.includes("Shared oxygen · atom:4392 · prepared atom 32") &&
        root.querySelectorAll("[data-compare-role]").length === 6 &&
        ["leg_1_donor", "leg_2_acceptor"].every((role) =>
          root
            .querySelector('[data-compare-role="' + role + '"]')
            .title.includes("atom:4392"),
        )
      );
    }),
  );
  for (const leg of [1, 2])
    for (const role of ["donor", "hydrogen", "acceptor"])
      await choose(0, "leg_" + leg + "_" + role);
  await enter('[data-compare-leg="1"]');
  check(
    "switch_keeps_role",
    await page.evaluate(matches, { number: 0, role: "leg_1_acceptor" }),
  );
  await inspectRole(ctx, "isotope 2", "leg 1 hydrogen");
  check(
    "inspector_to_bridge",
    await page.evaluate(matches, { number: 0, role: "leg_1_hydrogen" }),
  );
  await click('[data-compare-leg="2"]');
  check(
    "second_isotope",
    await page.evaluate(matches, { number: 0, role: "leg_2_hydrogen" }),
  );
  await fit("water");
  await pin(36, 228);
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    v.setFilter({ occurrenceIndices: [0] }, v.state.accepted.scene.generation);
  });
  await click('[data-compare-leg="1"]');
  check(
    "first_hydrogen",
    await page.evaluate(matches, { number: 0, role: "leg_1_hydrogen" }),
  );
  await locate("water");
  await page.evaluate(
    () => (document.querySelector("#status").textContent = ""),
  );
  await load("#open-file", join(output, "water-before.json"));
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Diagram opened.",
  );
  check(
    "reopened_record_is_unverified",
    await page.evaluate(
      () =>
        document.querySelector("[data-quantity-scope]").textContent ===
          "Unverified" && !document.querySelector("[data-compare-field]"),
    ),
  );
  await click('[data-compare-leg="2"]');
  check(
    "reopened_leg_values",
    await page.evaluate(matches, { number: 0, role: "leg_2_hydrogen" }),
  );
  await page.evaluate(() => {
    document.querySelector("#sample").value = "interface";
    document.querySelector("#example-scope").value = "workspace";
  });
  await click("#open-example");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
  check(
    "three_legs_keep_full_path",
    await page.evaluate(() => {
      const { scene } =
        workspaceExample.workspace.views.interaction.state.accepted;
      const third = scene.incidences.find(
        (t) => t.member.role === "leg_3_acceptor",
      );
      return (
        !document.querySelector("[data-comparison]") &&
        !!document.querySelector("[data-workspace-panel=interaction] > svg") &&
        !!third &&
        [...document.querySelectorAll(".contact-scope select option")].some(
          (o) => o.value === third.id,
        )
      );
    }),
  );
}
