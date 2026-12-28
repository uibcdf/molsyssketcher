import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { inspectRole } from "./receive-system-interface.mjs";
import { intercept, openSystem } from "./receive-system-structures.mjs";

const panel = (name) => `[data-workspace-panel="${name}"]`;

// Check the mark actually painted in the outer SVG, including letterboxing.
function measure(name) {
  const root = document.querySelector('[data-workspace-panel="' + name + '"]');
  const { views } = workspaceExample.workspace;
  const v = views[name];
  const { selection, viewport } = v.state;
  const svg = root.querySelector(":scope > svg");
  const box = svg.getBoundingClientRect();
  const mark = svg.querySelector(
    ':scope > [data-layer="selection"] [data-atom-outline], :scope > [data-layer="diagram-selection"] [data-target-outline]',
  );
  const r = mark?.getBoundingClientRect();
  const strip = root.querySelector(".selection-location");
  return {
    viewport,
    id: selection?.visualId ?? selection?.semanticId,
    marked: mark?.dataset.targetOutline ?? mark?.dataset.atomOutline,
    onScreen:
      !strip.hidden &&
      !!r &&
      svg.nextElementSibling === strip &&
      r.top >= 0 &&
      r.bottom <= innerHeight &&
      strip.getBoundingClientRect().bottom <= innerHeight + 1,
    inside:
      !!r &&
      r.width > 0 &&
      r.height > 0 &&
      r.left >= box.left &&
      r.right <= box.right &&
      r.top >= box.top &&
      r.bottom <= box.bottom,
    caption: strip.hidden ? "" : strip.innerText,
    locked:
      root
        .querySelector("[data-drawing-navigation]")
        .getAttribute("aria-pressed") === "false",
    canLocate: !root.querySelector("[data-locate-selection]").disabled,
    restoreFocused: strip.querySelector("button") === document.activeElement,
  };
}

export async function saveFigure({ save, output }, name, step) {
  const file = name + "-" + step + ".svg";
  await save("#" + name + "-svg", file);
  // Each render allocates fresh SVG IDs. Keep references to each distinct
  // prefix together and leave the scientific metadata and labels intact.
  const prefixes = new Map();
  return readFileSync(join(output, file), "utf8").replace(
    /((?:id|aria-labelledby|aria-describedby|mask)="(?:url\(#)?)(mss-(?:svg|interactions)-\d+)(?=-)/g,
    (_, attribute, id) => {
      if (!prefixes.has(id)) prefixes.set(id, prefixes.size);
      return attribute + id.replace(/\d+$/, prefixes.get(id));
    },
  );
}

export async function receiveLocator(ctx) {
  const { page, check, click, output } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const read = (name) => page.evaluate(measure, name);
  const figure = (name, step) => saveFigure(ctx, name, step);
  const pan = async (name) => {
    await page.evaluate((name) => {
      const view = workspaceExample.workspace.views[name];
      view.zoomBy(4);
      view.panBy(name === "molecular" ? 1450 : -1450, 0);
    }, name);
    return (await read(name)).viewport;
  };
  const enter = async (selector) => {
    await page.evaluate((s) => document.querySelector(s).focus(), selector);
    if (page.keyboard) return page.keyboard.press("Enter");
    for (const type of ["keyDown", "keyUp"])
      await page.send("Input.dispatchKeyEvent", {
        type,
        key: "Enter",
        code: "Enter",
        ...(type === "keyDown" && { text: "\r" }),
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
  };
  const capture = async (name, file) => {
    if (!page.screenshot) return;
    const clip = await page.evaluate((selector) => {
      const host = document.querySelector(selector);
      const r = host.querySelector(":scope > svg").getBoundingClientRect();
      const label = host
        .querySelector(".selection-location")
        .getBoundingClientRect();
      return {
        x: r.left,
        y: r.top,
        width: r.width,
        height: label.bottom - r.top + 2,
      };
    }, panel(name));
    await page.screenshot({ path: join(output, file), clip });
  };
  const locate = async (name, key, target, activate = click) => {
    const before = await read(name);
    await activate(panel(name) + " [data-locate-selection]");
    const result = await read(name);
    check(
      key,
      result.inside &&
        result.onScreen &&
        result.id === before.id &&
        result.marked === result.id &&
        result.locked &&
        result.restoreFocused &&
        result.caption.includes(target),
    );
  };
  const restore = async (name, initial, key, activate = click) => {
    await activate(panel(name) + " .selection-location button");
    const state = await read(name);
    check(
      key,
      !state.caption &&
        state.locked &&
        isDeepStrictEqual(state.viewport, initial),
    );
  };
  const open = async (key) => {
    await openSystem(ctx, key);
    await click("#system-open");
    await page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
    check(
      key,
      await page.evaluate(
        () =>
          !document.querySelector("#system-status").textContent &&
          workspaceExample.workspace.views.interaction.state.accepted
            ?.pageVerifiedByHost === true,
      ),
    );
  };

  await page.evaluate(() => {
    document.querySelector("#sample").value = "historical";
    document.querySelector("#examples").requestSubmit();
  });
  await page.waitForFunction(
    () => !!workspaceExample.workspace.views?.molecular.state.accepted,
  );
  await page.evaluate(() => {
    document.querySelector("#import-tools").open = true;
    document.querySelector("#source-format").value = "smiles";
    document.querySelector("#source-text").value =
      "[OH:1234][C:999](=[O:7])[CH2:7]N";
  });
  await click("#import-submit");
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Molecule prepared.",
  );
  const molecule = "molecular",
    diagram = "interaction";
  const search = (query) =>
    page.evaluate((text) => {
      const fieldset = document.querySelector(
        '[data-workspace-panel="molecular"] > fieldset',
      );
      const input = fieldset.querySelector("input");
      input.value = text;
      input.dispatchEvent(new Event("input"));
      return Array.from(
        fieldset.querySelector("select").options,
        (o) => o.textContent,
      );
    }, query);
  const select = panel(molecule) + " > fieldset > button:first-of-type";
  const camera = await pan(molecule);
  check(
    "map_search_preserves_atom_identity",
    !(await read(molecule)).canLocate &&
      isDeepStrictEqual(await search("map 1234"), [
        "Atom atom:0, O, atom map 1234",
      ]),
  );
  await click(select);
  const chosen = await read(molecule);
  check(
    "select_does_not_move_the_molecule",
    !chosen.inside &&
      chosen.id === "atom:0" &&
      isDeepStrictEqual(camera, chosen.viewport),
  );
  const source = await figure(molecule, "before");
  await locate(molecule, "mapped_oxygen_visible", "Atom map 1234", enter);
  check(
    "small_molecule_keeps_all_labels_visible",
    await page.evaluate(() => {
      const svg = document.querySelector(
        '[data-workspace-panel="molecular"] > svg',
      );
      const box = svg.getBoundingClientRect();
      const labels = svg
        .querySelector('[data-layer="chemical-labels"]')
        .getBoundingClientRect();
      return (
        labels.width > 0 &&
        labels.left >= box.left &&
        labels.right <= box.right &&
        labels.top >= box.top &&
        labels.bottom <= box.bottom
      );
    }),
  );
  await capture(molecule, "oxygen.png");
  check(
    "locating_keeps_molecular_figure",
    source === (await figure(molecule, "located")),
  );
  check(
    "both_atoms_with_map_seven_remain_distinct",
    isDeepStrictEqual(await search("map 7"), [
      "Atom atom:2, O, atom map 7",
      "Atom atom:3, C, atom map 7",
    ]),
  );
  await locate(
    molecule,
    "changing_search_keeps_selected_oxygen",
    "Atom map 1234",
  );
  check(
    "repeated_map_requires_explicit_choice",
    await page.evaluate(
      (selector) => {
        const field = document.querySelector(selector);
        const picker = field.querySelector("select");
        if (
          picker.selectedIndex !== -1 ||
          !field.querySelector("button").disabled
        )
          return false;
        picker.value = "atom:atom:2";
        picker.dispatchEvent(new Event("change"));
        return !field.querySelector("button").disabled;
      },
      panel(molecule) + " > fieldset",
    ),
  );
  await click(select);
  await locate(molecule, "other_oxygen_visible", "O · atom:2");
  await restore(
    molecule,
    camera,
    "repeat_locate_restores_original_camera",
    enter,
  );
  const held = await read(molecule);

  await open("4g0c-water-bridge");
  for (const [leg, id] of [
    [1, 4394],
    [2, 4076],
  ]) {
    await inspectRole(ctx, "isotope 2", "leg " + leg + " hydrogen");
    await locate(
      diagram,
      "bridge_leg_" + leg,
      (leg === 1 ? "D2" : "DN4") + " · atom:" + id,
    );
    if (leg === 2) await capture(diagram, "bridge.png");
  }
  await open("1brs-historical");
  const fresh = await read(diagram);
  check(
    "replacement_retires_previous_camera",
    !fresh.caption && !fresh.canLocate,
  );
  const original = await pan(diagram);
  await inspectRole(ctx, "atom:431", "donor");
  const first = await read(diagram);
  check(
    "donor_selected_outside_camera",
    !first.inside && isDeepStrictEqual(first.viewport, original),
  );
  const full = await figure(diagram, "before");
  await locate(diagram, "donor_row_visible", "BARNASE · NZ · atom:431");
  await capture(diagram, "donor.png");
  const located = await read(diagram);
  check(
    "locating_keeps_full_diagram_and_omits_row_outline",
    !full.includes("data-target-outline") &&
      full === (await figure(diagram, "located")),
  );
  await page.evaluate(intercept, "alter");
  await click("#system-later");
  await page.waitForFunction(
    () => document.querySelector("#system-cancel").disabled,
  );
  const refused = await read(diagram);
  check(
    "refusal_keeps_donor_and_camera",
    refused.id === located.id &&
      refused.inside &&
      isDeepStrictEqual(refused.viewport, located.viewport) &&
      (await page.evaluate(() =>
        document
          .querySelector("#system-status")
          .textContent.includes("measurements"),
      )),
  );
  await restore(diagram, original, "restore_after_refusal");
  await locate(diagram, "donor_located_again", "atom:431");
  await click("#system-later");
  await page.waitForFunction(
    () =>
      document.querySelector("#system-later").disabled &&
      document.querySelector("#system-cancel").disabled,
  );
  check("next_page_retires_first_camera", !(await read(diagram)).caption);
  await inspectRole(ctx, "atom:896", "acceptor", 15);
  await locate(diagram, "last_acceptor_visible", "Occurrence 15", enter);
  await click(panel(diagram) + " > fieldset > button:last-of-type");
  check("clear_disables_locate", !(await read(diagram)).canLocate);
  check(
    "diagram_visits_leave_molecular_view_untouched",
    isDeepStrictEqual(held, await read(molecule)),
  );
}
