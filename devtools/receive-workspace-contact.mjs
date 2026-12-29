import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

// Measure the displayed text and the transformed selection outline, including
// the narrow layout where the two drawings are intentionally stacked.
function measure() {
  const panel = document.querySelector("[data-workspace-panel=interaction]");
  const box = (selector) =>
    panel.querySelector(selector).getBoundingClientRect();
  const scope = box(".diagram-key");
  const outline = box("[data-target-outline]");
  const svg = document.querySelector("[data-workspace-panel=molecular] > svg");
  const molecular = svg.getBoundingClientRect();
  const crop = document.querySelector("[data-atom-detail]");
  const { accepted, selection } =
    workspaceExample.workspace.views.molecular.state;
  const glyph = accepted.scene.glyphs.find(
    (g) => g.semanticId === selection.semanticId,
  );
  const fontPx = (node) =>
    Number((glyph.fontSize * node.getScreenCTM().a).toFixed(2));
  const size = (selector) =>
    parseFloat(getComputedStyle(panel.querySelector(selector)).fontSize);
  return {
    width: innerWidth,
    height: innerHeight,
    scroll: scrollY,
    header: Math.round(
      document.querySelector("#workspace-bar").getBoundingClientRect().height,
    ),
    panelsClosed: [
      ...document.querySelectorAll("#workspace-bar [popover]"),
    ].every((node) => !node.getClientRects().length),
    overflow:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
    contact: [scope.top, scope.bottom].map(Math.round),
    outline: [outline.top, outline.bottom].map(Math.round),
    molecule: [molecular.top, molecular.bottom].map(Math.round),
    diagram: Math.round(box(":scope > svg").height),
    labelPx: fontPx(svg),
    detailPx: fontPx(crop),
    linkedLabel:
      crop.dataset.atomDetail === selection.semanticId &&
      crop.querySelector('use[href$="chemical-labels"]').getBBox().width > 0,
    rolePx: size(".contact-scope select"),
    measurementPx: size("[data-contact-reading] strong"),
  };
}

export async function receiveContact({
  page,
  check,
  output,
  click,
  load,
  save,
}) {
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const picker = ".contact-scope select";
  const report = {};
  const key = async (name, number) => {
    for (const type of ["keyDown", "keyUp"])
      await channel.send("Input.dispatchKeyEvent", {
        type,
        key: name,
        code: name,
        windowsVirtualKeyCode: number,
        nativeVirtualKeyCode: number,
        ...(type === "keyDown" && name === "Enter" && { text: "\r" }),
      });
  };
  const open = async (id, scope = "workspace") => {
    await page.evaluate(
      ({ id, scope }) => {
        document.querySelector("#status").textContent = "";
        document.querySelector("#sample").value = id;
        document.querySelector("#example-scope").value = scope;
      },
      { id, scope },
    );
    await click("#open-example");
    await page.waitForFunction(
      (s) => document.querySelector("#status").textContent === s,
      scope === "workspace" ? "Workspace opened." : "Molecule opened.",
    );
  };
  const resize = async (width, enlarged = false) => {
    if (page.setViewportSize)
      await page.setViewportSize({ width, height: 768 });
    else
      await channel.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 768,
        deviceScaleFactor: 1,
        mobile: false,
      });
    await page.evaluate(
      ({ width, enlarged }) => {
        document.documentElement.style.fontSize = enlarged ? "150%" : "";
        if (width < 1024)
          document.querySelector(".diagram-key").scrollIntoView();
        else scrollTo(0, 0);
      },
      { width, enlarged },
    );
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
  };
  const sizes = async (name) => {
    for (const width of [1366, 1140, 1139, 1024, 390, 390]) {
      const enlarged = width === 390 && !!report[name + "-390"];
      const label = name + "-" + width + (enlarged ? "-large" : "");
      await resize(width, enlarged);
      const info = (report[label] = await page.evaluate(measure));
      check(
        label,
        info.width === width &&
          info.height === 768 &&
          info.panelsClosed &&
          info.overflow === 0 &&
          info.labelPx > 0 &&
          info.linkedLabel &&
          info.detailPx >= 18 &&
          (name !== "1iep" || info.detailPx > info.labelPx) &&
          info.rolePx >= 14 &&
          info.measurementPx >= 14 &&
          info.contact[0] >= -1 &&
          info.contact[1] <= 768 &&
          (width < 1024 ||
            (info.scroll === 0 &&
              info.header <= 60 &&
              info.outline[1] <= 768 &&
              info.molecule[0] > 0 &&
              info.molecule[1] <= 768)),
      );
      if (page.screenshot)
        await page.screenshot({ path: join(output, label + ".png") });
    }
    await resize(1366);
  };

  async function tryTools(width) {
    await resize(width, width === 390);
    await page.evaluate(() => {
      scrollTo(0, 0);
      const views = Object.values(workspaceExample.workspace.views);
      const before = views.map((view) => view.state);
      const contact = document.querySelector(".diagram-key");
      const top = contact.getBoundingClientRect().top;
      window.sameReading = () =>
        contact.getBoundingClientRect().top === top &&
        views.every((view, i) =>
          ["accepted", "viewport", "selection"].every(
            (k) => before[i][k] === view.state[k],
          ),
        );
    });
    for (const [button, first] of [
      ["show-examples", "sample"],
      ["show-figures", "molecular-svg"],
      ["show-layout", "layout"],
    ]) {
      await page.evaluate((id) => document.getElementById(id).focus(), button);
      await key("Enter", 13);
      await key("Tab", 9);
      check(
        button + "_keyboard_" + width,
        await page.evaluate((id) => {
          const panel = document.querySelector(":popover-open");
          if (!panel || document.activeElement.id !== id) return false;
          const rect = panel.getBoundingClientRect();
          const trigger = panel.previousElementSibling.getBoundingClientRect();
          return (
            rect.left < trigger.right &&
            rect.right > trigger.left &&
            Math.abs(rect.top - trigger.bottom - 6) <= 1 &&
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            rect.top >= 0 &&
            rect.bottom <= innerHeight &&
            panel.scrollWidth <= panel.clientWidth &&
            document.documentElement.scrollWidth ===
              document.documentElement.clientWidth
          );
        }, first),
      );
      if (page.setViewportSize && width === 1366 && button === "show-layout")
        await page.screenshot({ path: join(output, "layout.png") });
      await key("Escape", 27);
      check(
        button + "_escape_" + width,
        await page.evaluate(
          (id) =>
            document.activeElement.id === id &&
            !document.querySelector(":popover-open") &&
            !document.activeElement.popoverTargetElement.getClientRects()
              .length &&
            window.sameReading(),
          button,
        ),
      );
    }
    await page.evaluate(() => delete window.sameReading);
  }

  await page.waitForFunction(() => !!window.workspaceExample);
  await resize(1366);
  await open("1iep-sti");
  check(
    "empty_pick_with_scope",
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      return (
        !molecular.state.selection &&
        !interaction.state.selection &&
        !document.querySelector(".contact-scope select").value &&
        document.querySelector("[data-coverage]").innerText ===
          "2 visible · 2 retained · 5 in query" &&
        document.querySelector("[data-quantity-scope]").innerText ===
          "Unverified"
      );
    }),
  );
  const match = async (method, occurrence) => {
    check(
      method + "_" + occurrence,
      await page.evaluate((occurrence) => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        const pick = interaction.state.selection;
        const [atom, donor, distance] =
          occurrence === 3
            ? ["N atom:4", "MET 318", "0.19556027203908244 nm"]
            : ["O atom:35", "ASP 381", "0.19644004174302146 nm"];
        const picker = document.querySelector(".contact-scope select");
        const target = document.querySelector("[data-role-target]").innerText;
        const reading = document.querySelector(
          "[data-contact-reading]",
        ).innerText;
        return (
          !molecular.state.selection &&
          pick?.member.role === "acceptor" &&
          pick.member.occurrenceIndex === occurrence &&
          picker.value === pick.visualId &&
          picker.selectedOptions[0].textContent ===
            "Occurrence " + occurrence + " · Acceptor" &&
          document.querySelector(
            "[data-workspace-panel=interaction] fieldset select",
          ).value === picker.value &&
          document.querySelector("[data-target-outline]").dataset
            .targetOutline === picker.value &&
          target.includes(atom) &&
          target.includes("STI · 1IEP reference ligand") &&
          reading.includes("H ··· A distance · " + distance) &&
          reading.includes(donor) &&
          document.querySelector('[data-field="hydrogen_acceptor_distance"] td')
            .textContent === distance
        );
      }, occurrence),
    );
  };
  for (const [i, occurrence] of [3, 4, 3].entries()) {
    const point = await page.evaluate((occurrence) => {
      const { scene } =
        workspaceExample.workspace.views.interaction.state.accepted;
      const { row } = scene.incidences.find(
        ({ member }) =>
          member.occurrenceIndex === occurrence && member.role === "acceptor",
      );
      const svg = document.querySelector(
        "[data-workspace-panel=interaction] > svg",
      );
      const { x, y } = new DOMPoint(
        row.x + row.width / 2,
        row.y + row.height / 2,
      ).matrixTransform(svg.getScreenCTM());
      return { x, y };
    }, occurrence);
    for (const type of ["mousePressed", "mouseReleased"])
      await channel.send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
    await match("pointer_" + i, occurrence);
  }
  await page.evaluate((s) => document.querySelector(s).focus(), picker);
  await key("Home", 36);
  for (const [i, occurrence] of [3, 4, 3].entries()) {
    for (let n = 0; n < 3; n++)
      if (i === 2) await key("ArrowUp", 38);
      else await key("ArrowDown", 40);
    await match("keyboard_" + i, occurrence);
  }
  await key("Tab", 9);
  check(
    "tab_reaches_action",
    await page.evaluate(() =>
      document.activeElement.matches("[data-follow-role]"),
    ),
  );
  await key("Enter", 13);
  check(
    "both_highlights",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views.molecular.state.selection
          ?.semanticId === "atom:4" &&
        document.querySelector("[data-role-atom][data-selected]")?.dataset
          .roleAtom === "atom:4",
    ),
  );
  await sizes("1iep");
  await tryTools(1366);
  await tryTools(390);
  await resize(1366);
  await open("1iep-bts", "molecular");
  await click("[data-pin]");
  check(
    "unrelated_atom_number",
    await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      molecular.setSelection(
        { kind: "atom", semanticId: "atom:4" },
        molecular.state.accepted.scene.generation,
      );
      return workspaceExample.workspace.matchingRoles.length === 0;
    }),
  );
  check(
    "independent_pick",
    await page.evaluate(
      () =>
        !document.querySelector("[data-role-atom][data-selected]") &&
        document.querySelector("[data-follow-role]").innerText ===
          "Inspect temporarily",
    ),
  );
  await click("[data-follow-role]");
  await page.waitForFunction(
    () => !!document.querySelector("[data-role-atom][data-selected]"),
  );
  await click("[data-return]");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Returned to BTS.",
  );
  check(
    "exact_return",
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      return (
        molecular.state.selection.semanticId === "atom:4" &&
        interaction.state.selection.member.occurrenceIndex === 3 &&
        !document.querySelector("[data-selected][data-role-atom]") &&
        document
          .querySelector("[data-contact-reading]")
          .innerText.includes("0.19556027203908244 nm")
      );
    }),
  );
  check(
    "retired_controls",
    await page.evaluate(async () => {
      const { interaction } = workspaceExample.workspace.views;
      const old = document.querySelector(".contact-scope select");
      const follow = document.querySelector("[data-follow-role]");
      interaction.setFilter(
        { occurrenceIndices: [4] },
        interaction.state.accepted.scene.generation,
      );
      await Promise.resolve();
      old.dispatchEvent(new Event("change"));
      follow.click();
      await Promise.resolve();
      const picker = document.querySelector(".contact-scope select");
      return (
        !old.isConnected &&
        !follow.isConnected &&
        !interaction.state.selection &&
        !picker.value &&
        picker.options.length === 4 &&
        !document.querySelector("[data-contact-reading] strong") &&
        !document.querySelector("[data-follow-role]") &&
        document.querySelector("[data-coverage]").innerText ===
          "1 visible · 2 retained · 5 in query"
      );
    }),
  );

  await click("#show-figures");
  check(
    "filtered_figure_keeps_scope_beside_independent_molecule",
    await page.evaluate(() => {
      const scope = document.querySelector("#interaction-figure-scope");
      return (
        scope.innerText.includes("1 visible · 2 retained · 5 in query") &&
        scope.innerText.includes(
          "SVG metadata includes 1 hidden observation.",
        ) &&
        !document.querySelector("#molecular-svg").disabled
      );
    }),
  );
  await click("#show-figures");

  await open("1brs-asp");
  await page.evaluate((s) => document.querySelector(s).focus(), picker);
  await key("End", 35);
  await click('[data-role-atom="OD1"]');
  check(
    "deposited_index_and_id",
    await page.evaluate(() => {
      const field = document.querySelector(
        "[data-workspace-panel=molecular] fieldset",
      );
      const search = field.querySelector("input");
      const find = (text) => {
        search.value = text;
        search.dispatchEvent(new Event("input"));
        return field.querySelector("select").value;
      };
      const button = document.querySelector("[data-role-atom][data-selected]");
      return (
        button?.innerText.includes(
          "OD1 · carrier 17 → deposited index 2896 · ID 2899",
        ) &&
        field
          .querySelector("[data-inspector-status]")
          .textContent.includes("deposited atom 2896, deposited ID 2899") &&
        !find("topology 17") &&
        find("deposited index 2896") === "atom:OD1" &&
        find("deposited ID 2899") === "atom:OD1" &&
        find("deposited ID 2896") === "atom:O" &&
        !find("2896")
      );
    }),
  );
  await sizes("1brs");
  await click('[data-role-atom="OD2"]');
  check(
    "group_measurement",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views.molecular.state.selection
          .semanticId === "OD2" &&
        document.querySelector("[data-role-atom][data-selected]").dataset
          .roleAtom === "OD2" &&
        document.querySelector("[data-contact-reading]").innerText ===
          "Group minimum distance · 0.24972514891376116 nm",
    ),
  );
  await save("#save", "workspace.json");
  check(
    "same_export",
    isDeepStrictEqual(
      JSON.parse(readFileSync(join(output, "workspace.json"))),
      await page.evaluate(() => workspaceExample.samples["1brs-asp"]),
    ),
  );
  await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const panes = Object.values(workspace.views);
    for (const v of panes) v.zoomBy(1.25);
    const before = panes.map((v) => v.state);
    const contact = document.querySelector(".diagram-key");
    const text = contact.innerText;
    window.sameContact = () =>
      contact.isConnected &&
      text === contact.innerText &&
      panes.every(
        (v, i) =>
          v.state.accepted === before[i].accepted &&
          v.state.selection === before[i].selection &&
          v.state.viewport === before[i].viewport,
      );
  });
  const bad = join(output, "unsupported.json");
  writeFileSync(bad, '{"schemaVersion":999}');
  await load("#open-file", bad);
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "The workspace could not be opened.",
  );
  check(
    "refusal_preserves_panes",
    await page.evaluate(() => window.sameContact()),
  );
  writeFileSync(join(output, "contact.json"), JSON.stringify(report, null, 2));
}
