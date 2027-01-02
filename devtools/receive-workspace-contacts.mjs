import { join } from "node:path";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
import { workspaceKeys } from "./workspace-journeys.mjs";
import { openSystem } from "./receive-system-structures.mjs";

export async function receiveContacts(ctx) {
  const { page, click, check, output, load, save } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const key = workspaceKeys(
    page.send ? page : await page.context().newCDPSession(page),
  );
  const list = "[data-observation-filter]";
  const row = (id) => '[data-contact-row="' + id + '"]';
  const query = "[data-contact-query]";
  const visibility = "[data-contact-visibility]";
  const file = (name) => readFileSync(join(output, name), "utf8");
  const open = async (name) => {
    await page.evaluate((name) => {
      document.querySelector("#status").textContent = "";
      document.querySelector("#sample").value = name;
    }, name);
    await click("#open-example");
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Workspace opened.",
    );
  };
  const expand = async () => {
    if (!(await page.evaluate((s) => document.querySelector(s).open, list)))
      await click(list + " > summary");
  };
  const change = (value, selector = query) =>
    page.evaluate(
      ({ value, selector }) => {
        const input = document.querySelector(selector);
        input.value = value;
        input.focus();
        input.dispatchEvent(
          new Event(input.matches("select") ? "change" : "input", {
            bubbles: true,
          }),
        );
      },
      { selector, value },
    );
  const state = () =>
    page.evaluate(() => {
      const { interaction, molecular } = workspaceExample.workspace.views;
      const { accepted, selection } = interaction.state;
      const root = document.querySelector("[data-observation-filter]");
      const current = root.querySelector("[aria-current]");
      const rows = [...root.querySelectorAll("[data-contact-row]")];
      return {
        listed: rows
          .filter((r) => !r.hidden)
          .map((r) => Number(r.dataset.contactRow)),
        checked: rows
          .filter((r) => r.querySelector("input").checked)
          .map((r) => Number(r.dataset.contactRow)),
        current: current?.closest("[data-contact-row]").dataset.contactRow,
        role: selection?.member?.role,
        participant: current?.dataset.participant,
        focus:
          document.activeElement.closest("[data-contact-row]")?.dataset
            .contactRow,
        selection: selection?.member?.occurrenceIndex,
        visible: accepted.scene.observations.map((o) => o.occurrenceIndex),
        filtered: accepted.scene.filter.occurrenceIndices,
        undo: !root.querySelector("[data-restore-filter]").disabled,
        canApply: !root.querySelector("[data-apply-query]").disabled,
        query: root.querySelector("[data-contact-query]").value,
        verified: accepted.pageVerifiedByHost,
        native: accepted.document.page.native,
        molecule: molecular.state.accepted?.document,
        readings: rows.map((r) => r.querySelector("[data-values]").textContent),
        roleLabels: rows.map((r) =>
          [...r.querySelectorAll("[data-participant]")].map(
            (b) => b.textContent,
          ),
        ),
      };
    });
  const find = async (name, text, ids) => {
    await change(text);
    const data = await state();
    check(name, same(data.listed, ids) && same(data.checked, data.visible));
  };
  const fit = async (width) => {
    if (page.setViewportSize)
      await page.setViewportSize({ width, height: 768 });
    else
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 768,
        deviceScaleFactor: 1,
        mobile: false,
      });
    check(
      "list_fits_" + width,
      await page.evaluate((s) => {
        const root = document.querySelector(s);
        return (
          root.clientWidth > 0 &&
          root.scrollWidth <= root.clientWidth + 1 &&
          [...root.querySelectorAll("button, input, select")].every(
            (b) =>
              !b.getClientRects().length ||
              b.getBoundingClientRect().right <= innerWidth + 1,
          )
        );
      }, list),
    );
  };
  await open("1iep-bts");
  await expand();
  const original = await state();
  check(
    "retained_readings",
    same(original.listed, [3, 4]) &&
      original.readings.every((line, i) =>
        Object.entries(original.native.page.measurements).every(
          ([field, values]) =>
            line.includes(
              values[i] + " " + original.native.page.measure_units[field],
            ),
        ),
      ) &&
      original.roleLabels.every((roles) => roles.length === 3),
  );
  await fit(390);
  await fit(1240);
  await find("exact_occurrence", "3", [3]);
  await find("parent_label", "asp 381", [4]);
  await find("role", "ACCEPTOR", [3, 4]);
  await find("atom", "atom:35", [4]);
  await find("atom_exact", "atom:3", []);
  await find("empty", "no such participant", []);
  check("empty_result_safe", !(await state()).canApply);
  await find("type", "hydrogen bond", [3, 4]);
  await key("ArrowDown", 40);
  check("first_contact", (await state()).focus === "3");
  await key("End", 35);
  check("last_contact", (await state()).focus === "4");
  await key("Home", 36);
  await key("Enter", 13);
  check("inspect_occurrence", (await state()).current === "3");
  await click(row(3) + ' [data-participant="2"]');
  const role = await state();
  check(
    "direct_role",
    role.role === "acceptor" &&
      role.selection === 3 &&
      role.participant === "2",
  );
  await find("search_leaves_selection", "4", [4]);
  const unchanged = await state();
  check(
    "search_only",
    unchanged.selection === 3 &&
      same(unchanged.visible, [3, 4]) &&
      same(unchanged.molecule, original.molecule),
  );
  await click("[data-find-contact]");
  check(
    "return_to_selected",
    (await state()).focus === "3" && !(await state()).query,
  );
  await find("one_contact", "3", [3]);
  await click("[data-apply-query]");
  const filtered = await state();
  check(
    "preserve_role_on_filter",
    same(filtered.visible, [3]) &&
      filtered.selection === 3 &&
      filtered.role === "acceptor" &&
      filtered.undo,
  );
  await click("[data-clear-query]");
  await change("hidden", visibility);
  check("hidden_list", same((await state()).listed, [4]));
  await click(row(4) + ' [data-participant="2"]');
  const shown = await state();
  check(
    "reveal_hidden",
    same(shown.visible, [3, 4]) &&
      shown.selection === 4 &&
      shown.role === "acceptor",
  );
  await click("[data-restore-filter]");
  const restored = await state();
  check(
    "undo_visibility",
    same(restored.visible, [3]) && !restored.current && !restored.undo,
  );
  await click("[data-clear-query]");
  await click(row(3) + " input");
  check(
    "filtered_empty",
    !(await state()).visible.length && (await state()).listed.length === 2,
  );
  await click("[data-restore-filter]");
  await click(row(3) + ' [data-participant="2"]');
  await find("query_does_not_hide_output", "4", [4]);
  await save("#save", "contacts.json");
  await save("#interaction-svg", "contacts.svg");
  for (const kind of ["measurements", "participants"])
    await save(list + " [data-csv=" + kind + "]", kind + ".csv");
  const snapshot = JSON.parse(file("contacts.json"));
  check(
    "saved_filter_only",
    same(snapshot.interaction.filter.occurrenceIndices, [3]) &&
      same(snapshot.interaction.document.page.native, original.native) &&
      same(snapshot.molecular.document, original.molecule),
  );
  await page.evaluate(() => {
    window.retiredContact = document.querySelector("[data-inspect-contact]");
    document.querySelector("#status").textContent = "";
  });
  await load("#open-file", join(output, "contacts.json"));
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
  await expand();
  const reopened = await state();
  check(
    "reopen",
    same(reopened.visible, [3]) &&
      same(reopened.listed, [3, 4]) &&
      !reopened.query &&
      !reopened.undo &&
      !reopened.current &&
      same(reopened.native, original.native),
  );
  check(
    "stale_button",
    await page.evaluate(() => {
      const old = window.retiredContact;
      old.click();
      delete window.retiredContact;
      return (
        !old.isConnected &&
        !workspaceExample.workspace.views.interaction.state.selection
      );
    }),
  );
  await save("#interaction-svg", "reopened.svg");
  const inspect = (text) => {
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const rows = [
      ...doc.querySelectorAll(
        '[data-layer="figure-legend"] [data-participant]',
      ),
    ];
    return {
      roles: rows.map((n) => [
        n.dataset.occurrence,
        n.dataset.participant,
        n.textContent,
      ]),
      visible: JSON.parse(doc.querySelector("metadata").textContent).inspection
        .display.visibleOccurrenceIndices,
    };
  };
  const figure = await page.evaluate(inspect, file("contacts.svg"));
  check(
    "printed_visible_roles",
    same(figure.visible, [3]) &&
      same(
        figure.roles.map((r) => r.slice(0, 2)),
        [
          ["3", "0"],
          ["3", "1"],
          ["3", "2"],
        ],
      ) &&
      figure.roles[2][2].includes("atom:4") &&
      same(figure, await page.evaluate(inspect, file("reopened.svg"))),
  );
  const system = async (name) => {
    await openSystem(ctx, name);
    await click("#system-open");
    await page.waitForFunction(
      () =>
        workspaceExample.workspace.views.interaction.state.accepted
          ?.pageVerifiedByHost &&
        document.querySelector("#system-cancel").disabled,
    );
    await expand();
  };
  await system("4g0c-water-bridge");
  const bridge = await state();
  check(
    "six_roles_ten_values",
    bridge.verified &&
      bridge.roleLabels[0].length === 6 &&
      bridge.roleLabels[0].filter((s) => s.includes("2H")).length === 2 &&
      Object.entries(bridge.native.page.measurements).every(([field, values]) =>
        bridge.readings[0].includes(
          values[0] + " " + bridge.native.page.measure_units[field],
        ),
      ),
  );
  await find("prepared_atom", "prepared 31", [0]);
  await find("prepared_acceptor", "prepared 3", [0]);
  await find("prepared_index_exact", "prepared 2", []);
  await find("leg", "leg 2 hydrogen", [0]);
  await click(row(0) + ' [data-participant="4"]');
  check("second_leg", (await state()).role === "leg_2_hydrogen");
  await system("1brs-ionic");
  await find("deposited_atom", "deposited 2896", [0]);
  await find("name", "OD1", [0]);
  const ionic = await state();
  check(
    "mapped_group",
    ionic.roleLabels[0][1].includes("OD1") &&
      ionic.roleLabels[0][1].includes("OD2"),
  );
  await system("1brs-historical");
  await find("first_page", "0", [0]);
  await click("[data-apply-query]");
  await page.evaluate(() => {
    window.earlier = document.querySelector("[data-inspect-contact]");
  });
  await click("#system-later");
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.interaction.state.accepted?.document.page
        .native.page.offset === 8,
  );
  await expand();
  const next = await state();
  check(
    "next_page_resets",
    same(next.listed, [8, 9, 10, 11, 12, 13, 14, 15]) &&
      !next.undo &&
      !next.query,
  );
  check(
    "stale_page",
    await page.evaluate(() => {
      window.earlier.click();
      return (
        !window.earlier.isConnected &&
        !workspaceExample.workspace.views.interaction.state.selection
      );
    }),
  );
}
