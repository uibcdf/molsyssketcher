import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    desktop: { type: "boolean" },
    "announcements-only": { type: "boolean" },
  },
});
const [mode, site, output, sabueso] = positionals;
const kind = "open-fragments-example";
if (
  !["chromium", "qt"].includes(mode) ||
  !site ||
  !output ||
  (values.desktop && !(process.env.DISPLAY || process.env.WAYLAND_DISPLAY))
)
  throw Error(
    "Supply a host, staged site, evidence directory and Qt checkout when applicable. Desktop receiving needs a graphical session.",
  );

const cases = (filename) =>
  JSON.parse(
    readFileSync(new URL(`../tests/data/${filename}.json`, import.meta.url)),
  ).cases;
const diagrams = cases("interaction-diagrams");
const ligand = diagrams[0].input;
const mediator = diagrams.find(
  ({ id }) => id === "two-water-interface-centered",
).input;
const nativeInterface = cases("real-interface")[0].input;
const nativeAccessibility = process.env.MOLSYSSKETCHER_ATSPI_CHECK === "1";
const announcementLog =
  mode === "chromium" &&
  nativeAccessibility &&
  process.env.MOLSYSSKETCHER_ATSPI_ANNOUNCEMENTS_LOG;
if (values["announcements-only"] && !announcementLog)
  throw Error("Announcements-only receiving requires the Chromium AT-SPI log.");
const nativeTree = nativeAccessibility && !values["announcements-only"];
const announcements = () =>
  announcementLog
    ? readFileSync(announcementLog, "utf8")
        .split("\n")
        .slice(1, -1)
        .map((line) => JSON.parse(line))
    : [];

async function receive({ page, check, receipt }, send) {
  await page.waitForFunction(() => !!window.openFragments);
  await send("Accessibility.enable");
  const molecular = "#molecular-inspector";
  const interaction = "#interaction-inspector";
  receipt.selectionStatusMode = await page.evaluate(() =>
    document
      .querySelector("#molecular-inspector [role=status]")
      .getAttribute("aria-live") === "off"
      ? "direct-notification"
      : "live-status",
  );
  if (announcementLog)
    check(
      "native_observer_uses_direct_notification_mode",
      receipt.selectionStatusMode === "direct-notification",
    );
  if (!announcementLog && receipt.selectionStatusMode === "direct-notification")
    check(
      "denied_notification_permission_preserves_live_status",
      await page.evaluate(async () => {
        const { createMolecularInspector } = await import(
          "/assets/share/molsyssketcher/dist/index.js"
        );
        const frame = document.createElement("iframe");
        frame.allow = "aria-notify 'none'";
        const loaded = new Promise((done) =>
          frame.addEventListener("load", done, { once: true }),
        );
        frame.srcdoc = "<main></main>";
        document.body.append(frame);
        try {
          await loaded;
          const doc = frame.contentDocument;
          const view = openFragments.molecular;
          const inspector = createMolecularInspector(
            doc.querySelector("main"),
            view,
          );
          try {
            const status = doc.querySelector("[role=status]");
            if (
              typeof status.ariaNotify !== "function" ||
              doc.featurePolicy.allowsFeature("aria-notify") ||
              status.hasAttribute("aria-live") ||
              status.textContent !== "No selection."
            )
              return false;
            doc.querySelector("button").click();
            await Promise.resolve();
            const selected = status.textContent.includes("LYS A39 C");
            doc.querySelector("button:last-of-type").click();
            await Promise.resolve();
            return selected && status.textContent === "No selection.";
          } finally {
            inspector.dispose();
          }
        } finally {
          frame.remove();
        }
      }),
    );
  if (!announcementLog && receipt.selectionStatusMode === "direct-notification")
    check(
      "failed_native_notification_restores_live_status",
      await page.evaluate(async () => {
        const { createMolecularInspector, createMolecularSvgView } =
          await import("/assets/share/molsyssketcher/dist/index.js");
        const mount = document.createElement("div");
        const drawing = document.createElement("div");
        mount.append(drawing);
        document.body.append(mount);
        const view = createMolecularSvgView(drawing, {
          instanceId: "notification-fallback",
        });
        let inspector;
        try {
          const result = await view.replace(
            openFragments.molecular.exportSnapshot(),
          );
          if (result.status !== "accepted") return false;
          const original = Object.getOwnPropertyDescriptor(
            Element.prototype,
            "ariaNotify",
          );
          let calls = 0;
          Object.defineProperty(Element.prototype, "ariaNotify", {
            configurable: true,
            value() {
              calls++;
              throw new Error("The native notification was refused.");
            },
          });
          try {
            inspector = createMolecularInspector(mount, view);
          } finally {
            if (original)
              Object.defineProperty(Element.prototype, "ariaNotify", original);
            else delete Element.prototype.ariaNotify;
          }
          const status = mount.querySelector("[role=status]");
          if (status.getAttribute("aria-live") !== "off") return false;
          mount.querySelector("fieldset button").click();
          await Promise.resolve();
          if (
            !status.textContent.startsWith("Selected ") ||
            status.hasAttribute("aria-live")
          )
            return false;
          mount.querySelector("fieldset button:last-of-type").click();
          await Promise.resolve();
          return (
            calls === 1 &&
            status.textContent === "No selection." &&
            !status.hasAttribute("aria-live")
          );
        } finally {
          inspector?.dispose();
          view.dispose();
          mount.remove();
        }
      }),
    );
  async function key(key, code, vk, modifiers = 0) {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key,
        code,
        modifiers,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      });
  }
  const tab = (shift = false) => key("Tab", "Tab", 9, shift ? 8 : 0);
  const space = () => key(" ", "Space", 32);
  const active = (selector) =>
    page.evaluate(
      (selector) => document.activeElement.matches(selector),
      selector,
    );
  const text = (selector) =>
    page.evaluate(
      (selector) => document.querySelector(selector).textContent,
      selector,
    );
  const status = (panel) => text(`${panel} [role=status]`);
  async function checkAnnouncement(name, from, panel) {
    if (!announcementLog) return;
    const message = await status(panel);
    const matches = () =>
      announcements()
        .slice(from)
        .filter(({ text }) => text === message);
    const expires = Date.now() + 1600;
    while (!matches().length && Date.now() < expires) await delay(25);
    await delay(120);
    const received = matches();
    check(
      `native_announcement_${name}`,
      received.length === 1 && received[0].priority === 1,
    );
    (receipt.atspiAnnouncements ??= []).push({ name, ...received[0] });
  }
  function focus(selector) {
    return page.evaluate(
      (selector) => document.querySelector(selector).focus(),
      selector,
    );
  }
  function nativeInspection(title, selection) {
    return JSON.parse(
      execFileSync(
        "/usr/bin/python3",
        [
          new URL("./receive-inspector-atspi.py", import.meta.url).pathname,
          title,
          "Inspect target",
          selection,
          mode,
        ],
        {
          encoding: "utf8",
          timeout: 12000,
          maxBuffer: 16_384,
          env: { ...process.env, LD_LIBRARY_PATH: "" },
        },
      ),
    );
  }
  async function ax(selector) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    return (
      await send("Accessibility.getPartialAXTree", {
        nodeId,
        fetchRelatives: false,
      })
    ).nodes[0];
  }
  async function replace(input) {
    return page.evaluate(
      async (input) => (await openFragments.interaction.replace(input)).status,
      input,
    );
  }
  async function chooseGroup(panel, group) {
    const index = await page.evaluate(
      ({ panel, group }) => {
        const picker = document.querySelector(`${panel} select`);
        picker.focus();
        return [...picker.options].findIndex(
          ({ parentElement }) => parentElement.label === group,
        );
      },
      { panel, group },
    );
    if (index < 0 || index > 24)
      throw Error("Unexpected inspection fixture size.");
    await key("Home", "Home", 36);
    for (let i = 0; i < index; i++) await key("ArrowDown", "ArrowDown", 40);
    await tab();
    await space();
  }

  check(
    "separate_labeled_html_controls_have_native_ax_roles",
    (await ax(`${molecular} fieldset`)).name.value === "Molecular inspector" &&
      (await ax(`${interaction} fieldset`)).name.value ===
        "Interaction inspector" &&
      (await ax(`${molecular} select`)).role.value === "listbox" &&
      (await ax(`${molecular} select`)).name.value === "Inspect target" &&
      (await ax(`${molecular} button`)).role.value === "button" &&
      (await ax(`${molecular} [role=status]`)).role.value === "status",
  );
  check(
    "deposited_empty_frame_explains_scope_and_has_no_fabricated_observations",
    (await text(`${interaction} fieldset > p`)) ===
      "This frame was evaluated without observations." &&
      (await page.evaluate(
        () =>
          document.querySelector("#interaction-inspector select").disabled &&
          !document.querySelector("#interaction-inspector option"),
      )),
  );
  check(
    "only_existing_deposited_atoms_and_bonds_are_listed",
    await page.evaluate(() => {
      const groups = [
        ...document.querySelectorAll("#molecular-inspector optgroup"),
      ];
      return (
        groups.map((group) => group.label).join() === "Atoms,Bonds" &&
        groups.map((group) => group.children.length).join() === "4,3"
      );
    }),
  );

  await page.evaluate(() => {
    window.inspectorTrustedKeys = [];
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.isTrusted) inspectorTrustedKeys.push(event.key);
      },
      { capture: true },
    );
  });
  await focus("#drawing > svg");
  await tab();
  check(
    "trusted_tab_enters_molecular_list_from_svg",
    await active(`${molecular} select`),
  );
  check(
    "molecular_target_details_can_be_read_before_selection",
    (await text(`${molecular} label + p`)).includes("LYS A39 C") &&
      (await status(molecular)) === "No selection.",
  );
  await tab();
  const beforeAtom = announcements().length;
  await space();
  check(
    "trusted_selection_announces_deposited_continuation",
    (await status(molecular)).includes("LYS A39 C") &&
      (await page.evaluate(
        () => openFragments.molecular.state.selection?.semanticId === "295",
      )),
  );
  await checkAnnouncement("molecular_atom", beforeAtom, molecular);
  check(
    "html_selection_is_reflected_in_svg_accessibility_and_keeps_focus",
    (await ax("#drawing > svg")).description.value.includes(
      "Selected atom 295",
    ) && (await active(`${molecular} button:first-of-type`)),
  );
  if (nativeTree) {
    receipt.atspi = nativeInspection(
      "Molecular inspector",
      await status(molecular),
    );
    check(
      "native_atspi_exports_molecular_group_list_and_selection",
      receipt.atspi.matched,
    );
  }
  await tab(true);
  check(
    "trusted_shift_tab_returns_to_the_same_list",
    await active(`${molecular} select`),
  );
  await key("End", "End", 35);
  check(
    "native_list_navigation_reaches_a_bond",
    await page.evaluate(() =>
      document
        .querySelector("#molecular-inspector select")
        .value.startsWith("bond:"),
    ),
  );
  await tab();
  const beforeBond = announcements().length;
  await space();
  check(
    "bond_selection_exposes_prepared_style_and_endpoints",
    (await status(molecular)).startsWith("Selected bond ") &&
      (await status(molecular)).includes(" between ") &&
      (await page.evaluate(
        () => openFragments.molecular.state.selection.kind === "bond",
      )),
  );
  await checkAnnouncement("molecular_bond", beforeBond, molecular);
  await tab();
  const beforeClear = announcements().length;
  await space();
  check(
    "clear_selection_keeps_keyboard_position_and_clears_svg_indicator",
    (await active(`${molecular} button:last-of-type`)) &&
      (await status(molecular)) === "No selection." &&
      (await page.evaluate(() => !openFragments.molecular.state.selection)),
  );
  await checkAnnouncement("clear_selection", beforeClear, molecular);
  await tab();
  check(
    "trusted_tab_exits_molecular_inspector",
    await active("#save-molecule"),
  );

  check(
    "ligand_centered_scene_receives_existing_observation_and_whole_roles",
    (await replace(ligand)) === "accepted" &&
      (await page.evaluate(() => {
        const { scene } = openFragments.interaction.state.accepted;
        const options = [
          ...document.querySelectorAll("#interaction-inspector option"),
        ].map(({ value }) => value);
        return (
          scene.document.composition.mode === "ligand-centered" &&
          options.join() ===
            [...scene.observations, ...scene.incidences]
              .map(({ id }) => id)
              .join()
        );
      })),
  );
  await focus("#diagram > svg");
  await tab();
  check(
    "trusted_tab_enters_interaction_list_from_svg",
    await active(`${interaction} select`),
  );
  await tab();
  const beforeObservation = announcements().length;
  await space();
  const observation = await status(interaction);
  check(
    "trusted_observation_selection_reads_all_declared_values_and_units",
    await page.evaluate((description) => {
      const { interaction } = openFragments;
      const { measurements } = interaction.inspect().observations[0];
      return (
        interaction.state.selection.kind === "observation" &&
        measurements.length > 0 &&
        measurements.every(({ field, value, unit }) =>
          description.includes(
            `${field.replaceAll("_", " ")} ${value} ${unit}`,
          ),
        )
      );
    }, observation),
  );
  await checkAnnouncement(
    "interaction_observation",
    beforeObservation,
    interaction,
  );

  // Request the current status node before sampling the platform tree.
  const observationStatus = await ax(`${interaction} [role=status]`);
  check(
    "observation_retains_browser_status_role",
    observationStatus.role.value === "status",
  );
  if (nativeTree) {
    receipt.interactionAtspi = nativeInspection(
      "Interaction inspector",
      observation,
    );
    check(
      "native_atspi_exports_interaction_group_list_and_observation",
      receipt.interactionAtspi.matched,
    );
  }

  await key("Tab", "Tab", 9);
  await key("Tab", "Tab", 9);
  check(
    "trusted_tab_exits_interaction_inspector",
    await active("#save-interface"),
  );
  check(
    "interface_centered_scene_lists_every_water_path_role_and_group",
    (await replace(mediator)) === "accepted" &&
      (await page.evaluate(() => {
        const picker = document.querySelector("#interaction-inspector select");
        const { scene } = openFragments.interaction.state.accepted;
        const roles = [
          ...picker.querySelectorAll(
            'optgroup[label="Participant roles"] option',
          ),
        ];
        return (
          roles.length === scene.incidences.length &&
          new Set(roles.map(({ label }) => label)).size === roles.length &&
          scene.incidences.length === 9 &&
          picker.querySelectorAll('optgroup[label="Groups"] option').length ===
            2
        );
      })),
  );
  const beforeRole = announcements().length;
  await chooseGroup(interaction, "Participant roles");
  check(
    "role_selection_reports_exact_complete_member",
    await page.evaluate(() => {
      const { selection } = openFragments.interaction.state;
      const text = document.querySelector(
        "#interaction-inspector [role=status]",
      ).textContent;
      return (
        selection.kind === "participant" &&
        text.includes(selection.member.role.replaceAll("_", " ")) &&
        selection.member.atoms.every(({ atomId }) =>
          text.includes(` ${atomId}`),
        )
      );
    }),
  );
  await checkAnnouncement("interaction_role", beforeRole, interaction);
  if (nativeTree) {
    await ax(`${interaction} [role=status]`);
    receipt.interactionRoleAtspi = nativeInspection(
      "Interaction inspector",
      await status(interaction),
    );
    check(
      "native_atspi_exports_interaction_participant_role",
      receipt.interactionRoleAtspi.matched,
    );
  }
  await chooseGroup(interaction, "Groups");
  check(
    "group_selection_retains_explicit_visible_and_retained_roles",
    (await status(interaction)).includes("visible of") &&
      (await page.evaluate(
        () => openFragments.interaction.state.selection?.kind === "group",
      )),
  );
  check(
    "filter_discards_observation_and_role_options_and_ignores_stale_action",
    await page.evaluate(() => {
      const { interaction } = openFragments;
      interaction.setFilter(
        { occurrenceIndices: [] },
        interaction.state.accepted.scene.generation,
      );
      document.querySelector("#interaction-inspector button").click();
      const fieldset = document.querySelector(
        "#interaction-inspector fieldset",
      );
      return (
        !interaction.state.selection &&
        fieldset.querySelector("p").textContent.includes("0 visible of") &&
        !fieldset.querySelector(
          'optgroup[label="Observations"], optgroup[label="Participant roles"]',
        )
      );
    }),
  );

  check(
    "real_source_summary_remains_selectable_with_its_missing_chemistry_reason",
    (await replace(nativeInterface)) === "accepted",
  );
  check(
    "historical_inspector_reports_visible_retained_and_original_query_counts",
    await page.evaluate(async () => {
      const { interaction } = openFragments;
      const scope = document.querySelector(
        "#interaction-inspector fieldset > p",
      );
      const initial =
        scope.textContent ===
        "2 visible of 2 retained observations · 16 in the original query.";
      const scene = interaction.state.accepted.scene;
      interaction.setFilter(
        { occurrenceIndices: [scene.observations[0].occurrenceIndex] },
        scene.generation,
      );
      await Promise.resolve();
      const filtered =
        scope.textContent ===
        "1 visible of 2 retained observations · 16 in the original query.";
      interaction.setFilter(
        { occurrenceIndices: null },
        interaction.state.accepted.scene.generation,
      );
      await Promise.resolve();
      return (
        initial &&
        filtered &&
        scope.textContent ===
          "2 visible of 2 retained observations · 16 in the original query."
      );
    }),
  );
  const historicalWindow = await page.evaluate(async () => {
    const { interaction } = openFragments;
    const before = JSON.stringify(interaction.state.accepted.document.page);
    const first =
      interaction.state.accepted.scene.observations[0].occurrenceIndex;
    const setFilter = (occurrenceIndices) =>
      interaction.setFilter(
        { occurrenceIndices },
        interaction.state.accepted.scene.generation,
      );
    const observations = [];
    function inspect(expected) {
      const canvas = document.querySelector(
        'svg[data-molsyssketcher-view="interactions"]',
      );
      const count = `${expected} visible of 2 retained observations · 16 in the original query.`;
      const caption = [...canvas.querySelectorAll("text")].find((node) =>
        node.textContent.includes(count),
      );
      const ink = caption?.getBoundingClientRect();
      const viewport = canvas.getBoundingClientRect();
      const svg = new DOMParser().parseFromString(
        interaction.exportFigureSvg(),
        "image/svg+xml",
      );
      const metadata = JSON.parse(svg.querySelector("metadata").textContent);
      observations.push({
        expected,
        visibleCanvas:
          !!ink &&
          ink.width > 0 &&
          ink.height > 0 &&
          ink.left >= viewport.left &&
          ink.right <= viewport.right &&
          ink.top >= viewport.top &&
          ink.bottom <= viewport.bottom,
        accessibleCanvas: canvas
          .querySelector("title")
          .textContent.includes("16 in the original query"),
        inspector:
          document.querySelector("#interaction-inspector fieldset > p")
            .textContent === count,
        completeFigure: svg
          .querySelector('[data-layer="figure-legend"]')
          .textContent.includes(
            `${expected} shown of 2 retained · 16 in native query`,
          ),
        exactPage:
          JSON.stringify(interaction.state.accepted.document.page) === before &&
          metadata.inspection.pagination.total === 16 &&
          metadata.inspection.display.visibleCount === expected &&
          metadata.inspection.display.retainedCount === 2,
      });
    }
    inspect(2);
    setFilter([first]);
    await Promise.resolve();
    inspect(1);
    setFilter([]);
    await Promise.resolve();
    inspect(0);
    const saved = JSON.parse(JSON.stringify(interaction.exportSnapshot()));
    setFilter(null);
    if ((await interaction.replace(saved)).status !== "accepted")
      throw Error("Expected the saved filtered 1BRS window to reopen");
    await Promise.resolve();
    inspect(0);
    setFilter(null);
    await Promise.resolve();
    return observations;
  });
  receipt.historicalWindow = historicalWindow;
  receipt.historicalWindowName = (
    await ax('svg[data-molsyssketcher-view="interactions"]')
  ).name.value;
  check(
    "historical_canvas_inspector_and_figure_keep_all_three_counts_after_filter_and_reopen",
    receipt.historicalWindowName.includes("2 displayed / 2 retained") &&
      receipt.historicalWindowName.includes("16 in the original query") &&
      historicalWindow.every(({ expected: _expected, ...checks }) =>
        Object.values(checks).every(Boolean),
      ),
  );
  await chooseGroup(interaction, "Parent summaries");
  check(
    "native_interface_summary_exactly_describes_its_own_parent",
    await page.evaluate(() => {
      const { interaction } = openFragments;
      const { selection, accepted } = interaction.state;
      const parent = accepted.document.parents.find(
        ({ parentIndex }) => parentIndex === selection.parentIndex,
      );
      const text = document.querySelector(
        "#interaction-inspector [role=status]",
      ).textContent;
      return (
        selection.kind === "parent-summary" &&
        text.includes(parent.label) &&
        text.includes(parent.summary.reason)
      );
    }),
  );
  check(
    "failed_replacement_preserves_accepted_selection_focus_and_option_nodes",
    await page.evaluate(async () => {
      const { interaction } = openFragments;
      const select = document.querySelector("#interaction-inspector select");
      const options = [...select.options];
      const { accepted, selection } = interaction.state;
      const focused = document.activeElement;
      const result = await interaction.replace({});
      return (
        result.status === "failed" &&
        interaction.state.accepted === accepted &&
        interaction.state.selection === selection &&
        document.activeElement === focused &&
        options.every((node, i) => node === select.options[i])
      );
    }),
  );
  check(
    "search_follows_native_visibility_and_never_revives_a_retired_role",
    await page.evaluate(async () => {
      const { createInteractionInspector } = await import(
        "./assets/share/molsyssketcher/dist/index.js"
      );
      const { interaction } = openFragments;
      const mount = document.createElement("div");
      document.body.append(mount);
      const inspector = createInteractionInspector(mount, interaction, {
        search: true,
      });
      try {
        const query = mount.querySelector('input[type="search"]');
        const list = mount.querySelector("select");
        const first = interaction.state.accepted.scene;
        const original = first.incidences[0];
        query.value = `occurrence ${original.member.occurrenceIndex} participant ${original.member.participantIndex}`;
        query.dispatchEvent(new Event("input"));
        const before = [...list.options].some(
          (option) => option.value === original.id,
        );
        interaction.setFilter({ occurrenceIndices: [] }, first.generation);
        await Promise.resolve();
        const filtered = interaction.state.accepted.scene;
        const absent =
          list.disabled &&
          ![...list.options].some((option) => option.value === original.id);
        interaction.setFilter({ occurrenceIndices: null }, filtered.generation);
        await Promise.resolve();
        const current = interaction.state.accepted.scene.incidences[0];
        return (
          before &&
          absent &&
          current.id !== original.id &&
          current.member.occurrenceIndex === original.member.occurrenceIndex &&
          [...list.options].some((option) => option.value === current.id) &&
          ![...list.options].some((option) => option.value === original.id)
        );
      } finally {
        inspector.dispose();
        mount.remove();
      }
    }),
  );
  check(
    "host_announcements_receive_exact_changes_and_restore_browser_fallback",
    await page.evaluate(async () => {
      const { createMolecularInspector, createInteractionInspector } =
        await import("./assets/share/molsyssketcher/dist/index.js");
      for (const [view, createInspector] of [
        [openFragments.molecular, createMolecularInspector],
        [openFragments.interaction, createInteractionInspector],
      ]) {
        const { generation } = view.state.accepted.scene;
        view.setSelection(null, generation);
        await Promise.resolve();
        const mount = document.createElement("div");
        document.body.append(mount);
        const messages = [];
        let submission = "accept";
        const inspector = createInspector(mount, view, {
          announceSelection(message) {
            messages.push(message);
            if (submission === "throw")
              throw Error("Announcement unavailable.");
            return submission === "accept";
          },
        });
        try {
          const status = mount.querySelector("[role=status]");
          const baselineLive = status.getAttribute("aria-live");
          const [select, clear] = mount.querySelectorAll("button");
          if (messages.length || status.textContent !== "No selection.")
            return false;
          select.focus();
          select.click();
          await Promise.resolve();
          const selected = status.textContent;
          if (
            !selected.startsWith("Selected ") ||
            messages.length !== 1 ||
            messages[0] !== selected ||
            status.getAttribute("aria-live") !== "off" ||
            document.activeElement !== select
          )
            return false;
          select.click();
          await Promise.resolve();
          if (messages.length !== 1) return false;
          submission = "decline";
          clear.click();
          await Promise.resolve();
          if (
            messages[1] !== "No selection." ||
            status.textContent !== messages[1] ||
            status.getAttribute("aria-live") !== baselineLive
          )
            return false;
          submission = "throw";
          select.click();
          await Promise.resolve();
          if (
            messages[2] !== selected ||
            status.textContent !== selected ||
            status.getAttribute("aria-live") !== baselineLive ||
            !view.state.selection
          )
            return false;
          inspector.dispose();
          view.setSelection(null, generation);
          await Promise.resolve();
          if (messages.length !== 3) return false;
        } finally {
          inspector.dispose();
          mount.remove();
        }
      }
      return true;
    }),
  );
  check(
    "host_announcement_reentry_preserves_current_status_and_lifetime",
    await page.evaluate(async () => {
      const { createMolecularInspector, createInteractionInspector } =
        await import("./assets/share/molsyssketcher/dist/index.js");
      for (const [view, createInspector] of [
        [openFragments.molecular, createMolecularInspector],
        [openFragments.interaction, createInteractionInspector],
      ]) {
        const { generation } = view.state.accepted.scene;
        view.setSelection(null, generation);
        await Promise.resolve();
        const mount = document.createElement("div");
        document.body.append(mount);
        const messages = [];
        let submission = "refresh";
        const inspector = createInspector(mount, view, {
          announceSelection(message) {
            messages.push(message);
            const action = submission;
            submission = "accept";
            if (action === "refresh") {
              mount.querySelector("select").dispatchEvent(new Event("change"));
            } else if (action === "clear") {
              view.setSelection(null, generation);
              return false;
            } else if (action === "dispose") {
              inspector.dispose();
              return false;
            }
            return true;
          },
        });
        const status = mount.querySelector("[role=status]");
        const mutations = [];
        const observer = new MutationObserver((records) => {
          mutations.push(...records);
        });
        observer.observe(status.firstChild, { characterData: true });
        try {
          const [select, clear] = mount.querySelectorAll("button");
          select.focus();
          select.click();
          await Promise.resolve();
          if (
            messages.length !== 1 ||
            !messages[0].startsWith("Selected ") ||
            status.textContent !== messages[0] ||
            document.activeElement !== select
          )
            throw Error("The synchronous refresh must submit once.");
          clear.click();
          await Promise.resolve();
          await Promise.resolve();
          messages.length = 0;
          mutations.length = 0;
          submission = "clear";
          select.click();
          await Promise.resolve();
          await Promise.resolve();
          if (
            messages.length !== 1 ||
            !messages[0].startsWith("Selected ") ||
            view.state.selection ||
            status.textContent !== "No selection." ||
            mutations.length
          )
            throw Error("A replaced selection must leave the current status.");
          messages.length = 0;
          submission = "dispose";
          select.click();
          await Promise.resolve();
          await Promise.resolve();
          if (
            messages.length !== 1 ||
            status.isConnected ||
            status.textContent !== "No selection." ||
            mutations.length
          )
            throw Error("Disposal must retire the pending browser status.");
        } finally {
          observer.disconnect();
          inspector.dispose();
          mount.remove();
          view.setSelection(null, generation);
          await Promise.resolve();
        }
      }
      return true;
    }),
  );
  const listenerIsolation = await page.evaluate(async () => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
    const trials = [];
    for (const [name, createView, createInspector, original] of [
      [
        "Molecular",
        api.createMolecularSvgView,
        api.createMolecularInspector,
        openFragments.molecular,
      ],
      [
        "Interaction",
        api.createInteractionSvgView,
        api.createInteractionInspector,
        openFragments.interaction,
      ],
    ]) {
      const canvas = document.createElement("div");
      const mount = document.createElement("div");
      document.body.append(canvas, mount);
      const view = createView(canvas, {
        instanceId: `inspection-error-${name}`,
      });
      const input = original.state.accepted.document;
      if ((await view.replace(input)).status !== "accepted")
        throw Error(
          "Expected the original prepared view for the listener test.",
        );
      const message = `Host inspection observer failed for ${name} View`;
      const errors = [];
      const announcements = [];
      const lifecycle = [];
      const capture = (event) => {
        if (event.error?.message !== message) return;
        errors.push(event.error.message);
        event.preventDefault();
      };
      window.addEventListener("error", capture);
      const removeFailure = view.subscribeInspection(() => {
        throw Error(message);
      });
      const inspector = createInspector(mount, view, {
        announceSelection(text) {
          announcements.push(text);
          return true;
        },
      });
      const removeSibling = view.subscribeInspection(() =>
        lifecycle.push(view.state.lifecycle),
      );
      try {
        const status = mount.querySelector("[role=status]");
        mount.querySelector("button").click();
        await nextTask();
        const selection = status.textContent;
        view.dispose();
        await nextTask();
        trials.push({
          name,
          errors,
          announcements,
          lifecycle,
          selection,
          closedStatus: status.textContent,
          closedScope: mount.querySelector("fieldset > p").textContent,
          controlsRetired: mount.querySelector("select").disabled,
        });
      } finally {
        removeFailure();
        removeSibling();
        inspector.dispose();
        view.dispose();
        window.removeEventListener("error", capture);
        mount.remove();
        canvas.remove();
      }
    }
    return trials;
  });
  receipt.listenerIsolation = listenerIsolation;
  check(
    "throwing_inspection_observer_reports_errors_and_leaves_both_companions_current",
    listenerIsolation.every(
      (trial) =>
        trial.errors.length === 2 &&
        trial.lifecycle.join() === "ready,disposed" &&
        trial.selection.startsWith("Selected ") &&
        trial.announcements.length === 2 &&
        trial.announcements[0] === trial.selection &&
        trial.announcements[1] === "No selection." &&
        trial.closedStatus === "No selection." &&
        trial.closedScope === `${trial.name} View closed.` &&
        trial.controlsRetired,
    ),
  );
  const actionObservers = await page.evaluate(async () => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const trials = [];
    for (const [name, createView, original] of [
      ["molecular", api.createMolecularSvgView, openFragments.molecular],
      ["interaction", api.createInteractionSvgView, openFragments.interaction],
    ]) {
      const canvas = document.body.appendChild(document.createElement("div"));
      const view = createView(canvas, {
        instanceId: `action-observer-${name}`,
      });
      const input = original.state.accepted.document;
      const first = (await view.replace(input)).accepted;
      const scene = first.scene;
      const molecular = name === "molecular";
      const target = molecular
        ? { kind: "atom", semanticId: scene.atoms[0].semanticId }
        : scene.observations[0].id;
      const message = `Host action observer failed for ${name}`;
      const errors = [];
      const selections = [];
      const scenes = [];
      const capture = (event) => {
        if (event.error?.message !== message) return;
        errors.push(message);
        event.preventDefault();
      };
      const fail = () => {
        throw Error(message);
      };
      window.addEventListener("error", capture);
      view.subscribeSelection(fail);
      view.subscribeSelection((pick) => selections.push(pick));
      if (molecular) {
        view.subscribeInteraction((event) => {
          if (event.kind === "scene") fail();
        });
        view.subscribeInteraction((event) => {
          if (event.kind === "scene") scenes.push(event.accepted);
        });
      }
      try {
        let selected, published;
        try {
          view.setSelection(target, scene.generation);
          selected = view.state.selection === selections[0];
        } catch (error) {
          selected = error.message;
        }
        try {
          const accepted = molecular
            ? (await view.replace(input)).accepted
            : view.setFilter({ occurrenceIndices: [] }, scene.generation);
          published =
            accepted !== first &&
            view.state.accepted === accepted &&
            view.state.selection === null &&
            (molecular
              ? scenes.length === 1 && scenes[0] === accepted
              : selections.length === 2 && selections[1] === null);
        } catch (error) {
          published = error.message;
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
        trials.push({
          name,
          selected,
          published,
          reportedErrors: errors.length,
        });
      } finally {
        view.dispose();
        window.removeEventListener("error", capture);
        canvas.remove();
      }
    }
    return trials;
  });
  receipt.actionObservers = actionObservers;
  check(
    "throwing_action_observers_leave_selection_and_publication_results_coherent",
    actionObservers.every(
      (trial) =>
        trial.selected === true &&
        trial.published === true &&
        trial.reportedErrors === 2,
    ),
  );
  check(
    "retirement_clears_controls_and_leaves_the_other_view_untouched",
    await page.evaluate(async () => {
      const { interaction, molecular } = openFragments;
      const oldMolecule = molecular.state.accepted;
      const { instanceId, generation } = interaction.state.accepted.scene;
      const history = interaction.invalidate({
        kind: "frame",
        instanceId,
        sceneGeneration: generation,
      });
      await Promise.resolve();
      const fieldset = document.querySelector(
        "#interaction-inspector fieldset",
      );
      return (
        history.inspection.documentId &&
        !interaction.state.accepted &&
        fieldset.querySelector("select").disabled &&
        !fieldset.querySelector("option") &&
        fieldset.textContent.includes("retired") &&
        molecular.state.accepted === oldMolecule
      );
    }),
  );
  await page.evaluate(async () => {
    const { createMolecularInspector } = await import(
      "./assets/share/molsyssketcher/dist/index.js"
    );
    const mount = document.createElement("div");
    mount.id = "search-inspector-control";
    document.body.append(mount);
    const inspector = createMolecularInspector(mount, openFragments.molecular, {
      search: true,
    });
    const input = mount.querySelector('input[type="search"]');
    input.focus();
    window.searchInspectorControl = { mount, inspector, input };
  });
  await send("Input.insertText", { text: "lYs A39 C" });
  check(
    "native_covalent_source_label_finds_the_exact_retained_atom",
    await page.evaluate(() => {
      const { mount } = searchInspectorControl;
      const picker = mount.querySelector("select");
      return (
        picker.options.length === 1 &&
        picker.value === "atom:295" &&
        mount.querySelector("label + p").getAttribute("aria-live") ===
          "polite" &&
        !document.querySelector("#molecular-inspector input")
      );
    }),
  );
  await tab();
  await tab();
  await space();
  check(
    "trusted_tab_and_space_select_the_search_result_through_the_existing_view",
    await page.evaluate(() => {
      const { mount } = searchInspectorControl;
      return (
        openFragments.molecular.state.selection?.semanticId === "295" &&
        mount
          .querySelector("[role=status]")
          .textContent.includes("LYS A39 C") &&
        document.activeElement === mount.querySelector("button")
      );
    }),
  );
  check(
    "disposing_an_opt_in_search_detaches_its_handlers_and_preserves_other_controls",
    await page.evaluate(() => {
      const { input, inspector, mount } = searchInspectorControl;
      const before = openFragments.molecular.state.selection;
      const picker = mount.querySelector("select");
      const option = picker.options[0];
      inspector.dispose();
      input.value = "no match after disposal";
      input.dispatchEvent(new CompositionEvent("compositionend"));
      delete window.searchInspectorControl;
      mount.remove();
      return (
        !input.isConnected &&
        !input.oninput &&
        picker.options[0] === option &&
        openFragments.molecular.state.selection === before &&
        !!document.querySelector("#molecular-inspector select")
      );
    }),
  );
  check(
    "saved_document_and_figure_exclude_inspection_controls",
    await page.evaluate(() => {
      const { molecular } = openFragments;
      return (
        !JSON.stringify(molecular.exportSnapshot()).includes(
          "Molecular inspector",
        ) && !molecular.exportFigureSvg().includes("Inspect target")
      );
    }),
  );
  check(
    "view_and_inspector_disposal_end_owned_updates_and_controls",
    await page.evaluate(async () => {
      const {
        interaction,
        molecular,
        molecularInspector,
        interactionInspector,
      } = openFragments;
      const fieldset = document.querySelector("#molecular-inspector fieldset");
      molecular.dispose();
      await Promise.resolve();
      const closed =
        fieldset.textContent.includes("Molecular View closed.") &&
        !fieldset.querySelector("option");
      molecularInspector.dispose();
      interactionInspector.dispose();
      const detached =
        !fieldset.isConnected &&
        !!document.querySelector("#save-molecule") &&
        !!document.querySelector("#save-interface");
      interaction.dispose();
      return (
        closed &&
        detached &&
        inspectorTrustedKeys.includes("Tab") &&
        inspectorTrustedKeys.includes("End") &&
        inspectorTrustedKeys.includes(" ")
      );
    }),
  );
}

if (mode === "chromium") {
  await receiveBrowserExample({
    site: resolve(site),
    output: resolve(output),
    kind,
    nativeAccessibility,
    nativeWindow: !!announcementLog,
    desktop: values.desktop,
    receive: async (args) => {
      const channel = await args.page.context().newCDPSession(args.page);
      await receive(args, channel.send.bind(channel));
    },
  });
} else {
  await receiveQtExample({
    site,
    output,
    sabueso,
    desktop: values.desktop,
    scope: "joint HTML inspectors",
    receive: (args) => receive(args, args.page.send.bind(args.page)),
  });
}
