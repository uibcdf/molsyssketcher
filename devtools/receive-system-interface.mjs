import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { intercept, openSystem } from "./receive-system-structures.mjs";
import { workspaceKeys } from "./workspace-journeys.mjs";

export async function inspectRole(
  { page, click },
  query,
  role,
  occurrence = 0,
) {
  const panel = '[data-workspace-panel="interaction"] > fieldset';
  await page.evaluate(
    ({ panel, query, role, occurrence }) => {
      const parent = document.querySelector(panel);
      const search = parent.querySelector("input");
      search.value = query;
      search.dispatchEvent(new Event("input"));
      const picker = parent.querySelector("select");
      const wanted = role + ", occurrence " + occurrence + ",";
      const target = Array.from(picker.options).find((o) =>
        o.textContent.startsWith(wanted),
      );
      if (!target)
        throw Error("Missing inspector target " + wanted + " for " + query);
      picker.value = target.value;
      picker.dispatchEvent(new Event("change"));
    },
    { panel, query, role, occurrence },
  );
  await click(panel + " > button:first-of-type");
  return page.evaluate(
    (s) => document.querySelector(s + " [data-inspector-status]").textContent,
    panel,
  );
}

// Driver elapsed time includes the real transport, Python worker, UI checks
// and two animation frames. It is not a measurement of hardware input lag.
export async function receiveInterface(ctx) {
  const { page, click, check, output, save } = ctx;
  const key = page.send
    ? workspaceKeys(page)
    : (name) => page.keyboard.press(name);
  await page.waitForFunction(() => !!window.workspaceExample);
  const elapsedMs = {};
  const time = async (key, run) => {
    const started = performance.now();
    await run();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
    elapsedMs[key] = Math.round(performance.now() - started);
  };
  const step = async (key, button, failure) => {
    await time(key, async () => {
      await click("#system-" + button);
      await page.waitForFunction(
        () => document.querySelector("#system-cancel").disabled,
      );
    });
    const result = await page.evaluate(() => {
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      const text = (s) => document.querySelector(s).textContent;
      return {
        position: text("#system-position"),
        message: text("#system-status"),
        context: text("[data-workspace-analysis]"),
        verified: accepted?.pageVerifiedByHost,
        selected: !!selection,
        native: accepted?.document.page.native.page,
        visible: accepted?.scene.observations.map((o) => o.occurrenceIndex),
        roles: accepted?.scene.incidences.length,
      };
    });
    if (failure) {
      check(
        key + "_retained",
        result.message.includes(failure) &&
          result.verified &&
          result.selected &&
          (await page.evaluate(() => window.keptFirstPage())),
      );
    } else {
      if (result.message) throw Error(key + " " + result.message);
      check(
        key + "_verified",
        result.verified &&
          !result.selected &&
          isDeepStrictEqual(result.native.occurrence_indices, result.visible),
      );
    }
    return result;
  };
  const open = async (name) => {
    await time(name + "_catalogue", () => openSystem(ctx, name));
    return step(name + "_first", "open");
  };
  const archive = async (name) => {
    await save("#save", name + ".json");
    await save("#interaction-svg", name + ".svg");
  };
  const filter = "[data-observation-filter]";
  async function preview(name, expectedCounts, hidden = 0, tables = "ready") {
    await click("#show-figures");
    const result = await page.evaluate(() => {
      const panel = document.querySelector("#figure-tools");
      const scope = panel.querySelector("#interaction-figure-scope");
      const button = panel.querySelector("#interaction-svg");
      const csv = panel.querySelector("#export-tables");
      const rect = panel.getBoundingClientRect();
      return {
        fits:
          panel.matches(":popover-open") &&
          button.getAttribute("aria-describedby") === scope.id &&
          scope.getBoundingClientRect().height > 0 &&
          scope.getBoundingClientRect().bottom <=
            button.getBoundingClientRect().top &&
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight &&
          panel.scrollWidth <= panel.clientWidth,
        counts: scope.querySelector("[data-counts]").innerText,
        text: scope.innerText,
        csv: csv.hidden
          ? "absent"
          : csv.querySelectorAll("[data-csv]:enabled").length,
        heading: csv.querySelector("strong").innerText,
      };
    });
    check(
      name + "_export_scope",
      result.fits &&
        result.counts === expectedCounts &&
        (hidden
          ? result.text.includes(
              `SVG metadata and saved JSON include ${hidden} hidden observations`,
            )
          : !result.text.includes("hidden")) &&
        (tables === "ready"
          ? result.csv === 2 &&
            result.heading === "CSV · visible observations only"
          : tables === "hidden"
            ? result.csv === 0 && result.heading.includes("Show an observation")
            : result.csv === "absent"),
    );
    if (name === "narrow")
      await page
        .locator("#figure-tools")
        .screenshot({ path: join(output, "export-narrow.png") });
    if (name === "filtered") {
      for (const target of [
        "interaction-svg",
        "measurements",
        "participants",
      ]) {
        await key("Tab", 9);
        check(
          "export_tab_" + target,
          await page.evaluate((target) => {
            const button = document.activeElement;
            return (
              button.closest("#figure-tools") &&
              (button.dataset.csv ?? button.id) === target
            );
          }, target),
        );
      }
      await key("Escape", 27);
      check(
        "export_escape_returns_to_trigger",
        await page.evaluate(
          () =>
            !document.querySelector("#figure-tools:popover-open") &&
            document.activeElement.id === "show-figures",
        ),
      );
    } else await click("#show-figures");
  }
  const exportTables = async (name) => {
    for (const kind of ["measurements", "participants"]) {
      await click("#show-figures");
      await save(
        `#export-tables [data-csv=${kind}]`,
        name + "-" + kind + ".csv",
      );
      check(
        name + "_" + kind + "_closes_menu",
        await page.evaluate(
          () => !document.querySelector("#figure-tools:popover-open"),
        ),
      );
    }
  };
  const tables = async (name) => {
    const restore = !(await page.evaluate(
      (s) => document.querySelector(s).open,
      filter,
    ));
    if (restore) await click(filter + " summary");
    for (const kind of ["measurements", "participants"])
      await save(
        filter + " [data-csv=" + kind + "]",
        name + "-" + kind + ".csv",
      );
    if (restore) await click(filter + " summary");
  };
  const pick = (...args) => inspectRole(ctx, ...args);
  const find = (query) =>
    page.evaluate((q) => {
      const field = document.querySelector(
        '[data-workspace-panel="interaction"] > fieldset',
      );
      const search = field.querySelector('input[type="search"]');
      search.value = q;
      search.dispatchEvent(new Event("input"));
      return {
        options: Array.from(
          field.querySelector("select").options,
          (item) => item.textContent,
        ),
        member: field.querySelector("[data-inspector-atom]").textContent,
        selected:
          workspaceExample.workspace.views.interaction.state.selection?.member?.atoms.map(
            (a) => a.index,
          ),
      };
    }, query);
  const table =
    "[data-workspace-panel=interaction] fieldset details[data-measurements]";
  async function readings(key, native, occurrence, leg = null) {
    if (!(await page.evaluate((s) => document.querySelector(s)?.open, table)))
      await click(table + " summary");
    const shown = await page.evaluate((s) => {
      const details = document.querySelector(s);
      const caption = details.querySelector("caption");
      const wholeReadings = () => {
        const range = document.createRange();
        return [...details.querySelectorAll("td")].every((cell) => {
          range.selectNodeContents(cell);
          return (
            range.getClientRects().length === 1 &&
            cell.scrollWidth <= cell.clientWidth + 1
          );
        });
      };
      const fits = wholeReadings();
      details.style.width = "280px";
      const narrow =
        wholeReadings() && details.scrollWidth <= details.clientWidth + 1;
      details.style.removeProperty("width");
      return {
        contact: document.querySelector("[data-contact-reading]").innerText,
        scope: document.querySelector("[data-quantity-scope]").innerText,
        title: details.querySelector("summary").innerText,
        caption: caption.innerText,
        limits: caption.querySelector("[data-limits]")?.innerText,
        whole: fits && narrow,
        rows: Array.from(details.querySelectorAll("tr"), (row) => [
          row.dataset.field,
          row.cells[1].innerText,
          row.dataset.selectedLeg ?? null,
        ]),
        fits:
          details.scrollWidth <= details.clientWidth + 1 &&
          caption.clientHeight > 0,
      };
    }, table);
    const index = native.occurrence_indices.indexOf(occurrence);
    const field = key.startsWith("ionic")
      ? "distance"
      : (leg ? "leg_" + leg + "_" : "") + "hydrogen_acceptor_distance";
    check(
      key + "_same_reading_by_drawing",
      shown.scope === "Verified" &&
        shown.contact.includes("Coordinates checked · Stored structure 0") &&
        shown.contact.includes(
          native.measurements[field][index] + " " + native.measure_units[field],
        ) &&
        (field !== "distance" || shown.contact.includes("NH2 (10) – OD1 (17)")),
    );
    check(key + "_unbroken_measurements", shown.whole);
    const hbond = "H–A < 0.25 nm · D–H–A > 2.0943951023931953 rad";
    const expected = key.startsWith("ionic")
      ? "Minimum distance ≤ 0.35 nm"
      : leg
        ? "on each bridge leg · " + hbond
        : "Baker–Hubbard · " + hbond;
    check(key + "_declared_limits", shown.limits?.includes(expected));
    check(
      key + "_measurement_table",
      index >= 0 &&
        shown.fits &&
        shown.title.endsWith("Structure 0 · Occurrence " + occurrence) &&
        shown.caption.includes(
          "Host verified · Coordinates checked · Stored structure 0",
        ) &&
        (!leg ||
          (shown.caption.includes("Selected role on leg " + leg) &&
            shown.rows.filter((row) => row[2] === leg).length === 5)) &&
        isDeepStrictEqual(
          shown.rows,
          Object.entries(native.measurements).map(([field, values]) => [
            field,
            values[index] + " " + native.measure_units[field],
            leg && field.startsWith("leg_" + leg + "_") ? leg : null,
          ]),
        ),
    );
  }
  const first = await open("temporal-presence");
  await pick("atom:7", "donor");
  await click(table + " summary");
  check(
    "synthetic_reference_verifies_records_only",
    await page.evaluate(
      (s) =>
        document.querySelector("[data-quantity-scope]").innerText ===
          "Records only" &&
        document
          .querySelector(s + " caption")
          .innerText.includes("Records only · Coordinates not checked"),
      table,
    ),
  );
  await archive("temporal");
  const empty = await step("temporal_empty", "next");
  await preview("empty", "Evaluated · no observations", 0, "absent");
  check(
    "no_contact_on_empty_frame",
    await page.evaluate(
      () =>
        document.querySelector("[data-coverage]").innerText ===
          "Evaluated · no observations" &&
        !document.querySelector(".contact-scope select"),
    ),
  );
  const missing = await step("temporal_unevaluated", "next");
  await preview("unevaluated", "Structure not evaluated", 0, "absent");
  check(
    "coverage",
    isDeepStrictEqual(first.visible, [0, 1]) &&
      empty.position.endsWith("Evaluated · no observations") &&
      missing.position.endsWith("Not evaluated") &&
      (await page.evaluate(
        () =>
          document.querySelector("[data-coverage]").innerText ===
          "Structure not evaluated",
      )),
  );

  const charge = await open("1iep-cation-pi");
  check(
    "evaluated_absence_with_charge_model",
    charge.position.endsWith("Evaluated · no observations") &&
      charge.context.includes(
        "receptor +37 (RDKit PDB perception), STI +1 (SDF declaration)",
      ) &&
      charge.native.parameters.charge_source ===
        "chemical_states.formal_charge",
  );
  await archive("charge");

  const ionic = await open("1brs-ionic");
  const oxygen = await pick("OD1", "negative");
  const mixed = await find("OD1 2897");
  check(
    "atom_terms_cannot_mix_two_members_of_the_same_role",
    mixed.options.length === 0 &&
      !mixed.member &&
      isDeepStrictEqual(mixed.selected, [16, 17, 18]) &&
      !(await find("OD1 deposited 2897")).options.length &&
      !(await find("deposited ID 2896")).options.length,
  );
  const member = await find("negative OD1 prepared 17 deposited 2896");
  check(
    "one_matching_atom_preserves_the_entire_role",
    member.options.length === 1 &&
      member.member.includes("OD1 · deposited index 2896") &&
      isDeepStrictEqual(
        member,
        await find("deposited 2896 negative prepared 17 OD1"),
      ) &&
      isDeepStrictEqual(member.selected, [16, 17, 18]),
  );
  await readings("ionic", ionic.native, 0);
  check(
    "minimum_uses_charge_center_reference_atoms",
    await page.evaluate(
      (s) =>
        document
          .querySelector(s + " caption")
          .innerText.includes("NH2 (10) – OD1 (17)"),
      table,
    ),
  );
  await page
    .locator(table)
    .screenshot?.({ path: join(output, "ionic-measurements.png") });
  check(
    "ionic_residue_map",
    ionic.roles === 2 &&
      ionic.context.includes("four peptide boundaries") &&
      ionic.native.measurements.distance[0] === 0.24972514891376116 &&
      ionic.native.measure_units.distance === "nm" &&
      oxygen.includes("ASP D39") &&
      oxygen.includes("prepared atom 17, OD1, element O, deposited atom 2896"),
  );
  await archive("ionic");
  await tables("ionic");

  // Only D2 in the real H5MSM coordinate layer changed. The saved records
  // still have physically plausible values and all their original units.
  await page.evaluate(() => {
    const { interaction, molecular } = workspaceExample.workspace.views;
    const { accepted, selection } = interaction.state;
    const before = molecular.state.accepted;
    window.keptIonic = () =>
      interaction.state.accepted === accepted &&
      interaction.state.selection === selection &&
      molecular.state.accepted === before;
  });
  for (const [name, key, reason] of [
    ["4g0c-moved", "moved_deuterium", "disagree with the stored coordinates"],
    [
      "4g0c-threshold",
      "tighter_bridge_limit",
      "hydrogen–acceptor distance must be below",
    ],
  ]) {
    await openSystem(ctx, name);
    await click("#system-open");
    await page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
    check(
      key + "_refused_and_ionic_selection_kept",
      await page.evaluate((reason) => {
        const message = document.querySelector("#system-status").textContent;
        return (
          message.includes(reason) &&
          message.includes("unchanged") &&
          window.keptIonic()
        );
      }, reason),
    );
  }
  await readings("ionic_after_refusal", ionic.native, 0);
  await page.evaluate(() => delete window.keptIonic);

  const water = await open("4g0c-water-bridge");
  check(
    "page_change_retires_previous_readings",
    await page.evaluate((s) => !document.querySelector(s), table),
  );
  const one = await pick("isotope 2", "leg 1 hydrogen");
  await readings("water_leg_1", water.native, 0, "1");
  const two = await pick("isotope 2", "leg 2 hydrogen");
  check(
    "bridge_atom_axes_are_not_interchangeable",
    !(await find("prepared 4076")).options.length &&
      !(await find("source 31")).options.length &&
      !(await find("source 4076 prepared 34")).options.length &&
      !(await find("source 407")).options.length &&
      (await find("source 4076 prepared 31 isotope 2")).options[0]?.startsWith(
        "leg 2 hydrogen,",
      ),
  );
  check(
    "switching_roles_keeps_the_table_open",
    await page.evaluate((s) => document.querySelector(s).open, table),
  );
  await readings("water_leg_2", water.native, 0, "2");
  await page
    .locator(table)
    .screenshot?.({ path: join(output, "measurements.png") });
  check(
    "two_deuteriums",
    water.roles === 6 &&
      Object.keys(water.native.measurements).length === 10 &&
      one.includes("atom:4394 (prepared atom 34, D2, element H, isotope 2)") &&
      two.includes("atom:4076 (prepared atom 31, DN4, element H, isotope 2)"),
  );
  await archive("bridge");
  await tables("bridge");

  const start = await open("1brs-historical");
  const donor = await pick("atom:431", "donor");
  await readings("first", start.native, 0);
  check(
    "historical_first",
    start.context.includes("barnase-barstar-legacy-covalent-control@1") &&
      start.context.includes("assumes complete connectivity") &&
      donor.includes("BARNASE") &&
      start.native.n_atoms === 3159 &&
      start.native.parameters.method === "baker_hubbard" &&
      start.native.total_count === 16 &&
      start.position.endsWith("Showing 1–8") &&
      isDeepStrictEqual(start.visible, [0, 1, 2, 3, 4, 5, 6, 7]) &&
      start.roles === 24 &&
      donor.includes("donor, occurrence 0") &&
      donor.includes("atom:431"),
  );
  await archive("first");
  await page.evaluate(() => {
    const view = workspaceExample.workspace.views.interaction;
    const { accepted, selection } = view.state;
    const position = document.querySelector("#system-position").textContent;
    window.keptFirstPage = () =>
      view.state.accepted === accepted &&
      view.state.selection === selection &&
      position === document.querySelector("#system-position").textContent &&
      !document.querySelector("#system-later").disabled;
  });
  for (const mode of ["overlap", "renamed", "alter", "geometry-role"]) {
    await page.evaluate(intercept, mode);
    await step(
      "reject_" + mode,
      "later",
      mode === "alter" ? "measurements" : "does not match",
    );
  }
  await readings("kept_on_failure", start.native, 0);
  await preview("refused", "8 visible · 8 retained · 16 in query");
  const end = await step("historical_retry", "later");
  const acceptor = await pick("atom:896", "acceptor", 15);
  await readings("last", end.native, 15);
  check(
    "historical_last",
    end.position.endsWith("Showing 9–16") &&
      acceptor.includes("BARNASE") &&
      isDeepStrictEqual(end.visible, [8, 9, 10, 11, 12, 13, 14, 15]) &&
      end.roles === 24 &&
      acceptor.includes("acceptor, occurrence 15") &&
      acceptor.includes("atom:896") &&
      (await page.evaluate(
        () => document.querySelector("#system-later").disabled,
      )),
  );
  await archive("last");
  await page.evaluate(
    (s) => document.querySelector(s + " summary").focus(),
    filter,
  );
  await key("Enter", 13);
  check(
    "keyboard_opens_filter_and_tables",
    await page.evaluate((s) => document.querySelector(s).open, filter),
  );
  const subset = async (key, visible, selected) => {
    const state = await page.evaluate((selector) => {
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      const root = document.querySelector(selector);
      return {
        visible: accepted.scene.observations.map((o) => o.occurrenceIndex),
        checked: Array.from(root.querySelectorAll("input:checked"), (box) =>
          Number(box.value),
        ),
        pick: selection?.member?.occurrenceIndex ?? null,
        role: selection?.member?.role,
        open: !!root
          .closest("[data-workspace-panel]")
          .querySelector("fieldset details[data-measurements][open]"),
        verified: accepted.pageVerifiedByHost,
        retained: accepted.document.page.native.page,
      };
    }, filter);
    check(
      key,
      state.verified &&
        state.pick === selected &&
        (selected === null
          ? !state.open
          : state.open && state.role === "acceptor") &&
        isDeepStrictEqual(state.visible, visible) &&
        isDeepStrictEqual(state.checked, visible) &&
        isDeepStrictEqual(state.retained, end.native),
    );
  };
  await click(filter + " [data-only]");
  await subset("isolate_keeps_acceptor", [15], 15);
  await click(filter + ' input[value="9"]');
  await subset("restore_another_occurrence", [9, 15], 15);
  const pair = "2 visible · 8 retained · 16 in query";
  await preview("filtered", pair, 6);
  if (page.setViewportSize && page.viewportSize()) {
    const previous = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 760 });
    await preview("narrow", pair, 6);
    check(
      "tables_fit_360",
      await page.evaluate((s) => {
        const root = document.querySelector(s);
        return (
          root.scrollWidth <= root.clientWidth &&
          [...root.querySelectorAll("[data-csv]")].every((b) => {
            const rect = b.getBoundingClientRect();
            return (
              rect.width > 0 &&
              rect.left >= 0 &&
              rect.right <= window.innerWidth
            );
          })
        );
      }, filter),
    );
    await page.locator(filter + " [data-csv=measurements]").focus();
    await page.keyboard.press("Tab");
    check(
      "tab_reaches_participants_csv",
      await page.evaluate(
        () => document.activeElement.dataset.csv === "participants",
      ),
    );
    await page
      .locator(filter)
      .screenshot({ path: join(output, "filter-narrow.png") });
    await page.setViewportSize(previous);
  }
  await page.locator(filter).screenshot?.({ path: join(output, "filter.png") });
  await archive("filtered");
  await tables("filtered");
  await exportTables("toolbar");
  for (const kind of ["measurements", "participants"])
    check(
      "both_routes_match_" + kind,
      readFileSync(join(output, "toolbar-" + kind + ".csv")).equals(
        readFileSync(join(output, "filtered-" + kind + ".csv")),
      ),
    );
  await subset("exports_keep_filter_selection_and_measurements", [9, 15], 15);
  // Exercise the public presentation API on the accepted H5MSM page.
  // A new scene retires role IDs but keeps the exact verified page.
  const column = async (enabled) => {
    const changed = await page.evaluate(async (enabled) => {
      const view = workspaceExample.workspace.views.interaction;
      const { accepted, selection } = view.state;
      const old = document.querySelector(
        '[data-compare-role][aria-pressed="true"]',
      );
      const next = view.setPresentation(
        enabled
          ? {
              collapsedParents: [],
              observationLayout: "between-source-summaries",
            }
          : { collapsedParents: [] },
        accepted.scene.generation,
      );
      await Promise.resolve();
      old.click();
      return (
        !old.isConnected &&
        next.document === accepted.document &&
        next.documentGeneration === accepted.documentGeneration &&
        next.scene.generation !== accepted.scene.generation &&
        next.scene.layout ===
          (enabled
            ? "between-source-summaries@1"
            : "fixed-fragments-lanes@1") &&
        next.pageVerifiedByHost &&
        !view.state.selection &&
        !next.scene.incidences.some((r) => r.id === selection.visualId)
      );
    }, enabled);
    check(
      enabled ? "column_same_verified_page" : "restore_same_verified_page",
      changed,
    );
    await click('[data-compare-row="15"] [data-compare-role="acceptor"]');
    check(
      enabled ? "column_acceptor" : "restored_acceptor",
      await page.evaluate(() => {
        const v = workspaceExample.workspace.views.interaction;
        const { member } = v.state.selection;
        return (
          member.occurrenceIndex === 15 &&
          member.role === "acceptor" &&
          member.atoms[0].sourceIndex === 896 &&
          v.inspect().display.visibleOccurrenceIndices.join() === "9,15" &&
          document.querySelector("[data-quantity-scope]").textContent ===
            "Verified"
        );
      }),
    );
  };
  await column(true);
  await archive("column");
  await tables("column");
  await column(false);
  await click(filter + ' input[value="15"]');
  await click(filter + ' input[value="9"]');
  await subset("filter_hides_selection_but_keeps_page", [], null);
  await preview("hidden", "0 visible · 8 retained · 16 in query", 8, "hidden");
  check(
    "empty_filter_disables_both_tables",
    await page.evaluate(
      (s) => document.querySelectorAll(s + " [data-csv]:disabled").length === 2,
      filter,
    ),
  );
  await archive("hidden");
  await click(filter + " [data-all]");
  await subset("show_whole_page", end.visible, null);
  await preview("restored", "8 visible · 8 retained · 16 in query");
  const returned = await step("historical_back", "earlier");
  check(
    "exact_first_page_on_return",
    isDeepStrictEqual(start.native, returned.native) &&
      start.position === returned.position,
  );
  await ctx.load("#open-file", join(output, "first.json"));
  await page.waitForFunction(() => {
    const v = workspaceExample.workspace.views.interaction;
    return (
      document.querySelector("#status").textContent === "Diagram opened." &&
      !v.state.accepted?.pageVerifiedByHost
    );
  });
  await pick("atom:431", "donor");
  await click(table + " summary");
  check(
    "ordinary_json_table_keeps_unverified_warning",
    await page.evaluate((s) => {
      const text = document.querySelector(s + " caption").innerText;
      return (
        text.includes("Unverified page measurements") &&
        document.querySelector("[data-quantity-scope]").innerText ===
          "Unverified" &&
        !document
          .querySelector("[data-contact-reading]")
          .innerText.includes("Coordinates checked") &&
        text.includes("Declared limits") &&
        !text.includes("Coordinates checked")
      );
    }, table),
  );
  await save("#interaction-svg", "unverified.svg");
  await exportTables("unverified");
  await ctx.load("#open-file", join(output, "filtered.json"));
  await page.waitForFunction(
    () =>
      document.querySelector('[data-observation-filter] input[value="15"]')
        ?.checked,
  );
  check(
    "reopened_subset_is_unverified",
    await page.evaluate((s) => {
      const { accepted } = workspaceExample.workspace.views.interaction.state;
      const shown = Array.from(
        document.querySelector(s).querySelectorAll("input:checked"),
        (box) => box.value,
      );
      return (
        !accepted.pageVerifiedByHost &&
        shown.join() === "9,15" &&
        accepted.scene.observations.map((o) => o.occurrenceIndex).join() ===
          "9,15"
      );
    }, filter),
  );
  await pick("atom:896", "acceptor", 15);
  await preview("reopened", pair, 6);
  await click(
    "[data-workspace-panel=interaction] > fieldset > button:last-of-type",
  );
  check(
    "clear_selection_retires_measurements",
    await page.evaluate(
      (s) =>
        !document.querySelector(s) &&
        !document.querySelector("[data-contact-reading] strong") &&
        !document.querySelector(".contact-scope select").value,
      table,
    ),
  );
  writeFileSync(join(output, "elapsed-ms.json"), JSON.stringify(elapsedMs));
}
