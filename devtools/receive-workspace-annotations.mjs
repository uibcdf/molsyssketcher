import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import { workspaceKeys } from "./workspace-journeys.mjs";

const table = "[data-properties]";
const notes = "[data-annotations]";
const label = "[data-label-text]";
const kind = "[data-mark-kind]";
const add = "[data-add-mark]";
const anchor = "[data-anchor]";
const edit = '[data-mark-id="mark-1"] [data-edit-mark]';

// Both strokes of BTS bond:2 must have the entire arrow on one side.
// The signed distance of each segment is linear between its endpoints.
function arrowClear(svgText) {
  const root = svgText
    ? new DOMParser().parseFromString(svgText, "image/svg+xml")
    : document.querySelector("[data-workspace-panel=molecular] > svg");
  const arrow = root.querySelector('[data-annotation-id="mark-2"]');
  const lines = root.querySelectorAll('[data-bond-id="bond:2"] line');
  const tip = arrow.querySelector("polygon").points;
  const points = [...arrow.querySelector("polyline").points, ...tip];
  const against = [];
  for (const line of lines) {
    const x = line.x1.baseVal.value,
      y = line.y1.baseVal.value;
    const dx = line.x2.baseVal.value - x,
      dy = line.y2.baseVal.value - y;
    for (const p of points)
      against.push(((p.x - x) * dy - (p.y - y) * dx) / Math.hypot(dx, dy));
  }
  const { atoms } =
    workspaceExample.workspace.views.molecular.state.accepted.scene;
  const distance = (id) => {
    const p = atoms.find((a) => a.semanticId === id).position;
    return Math.hypot(tip[0].x - p.x, tip[0].y - p.y);
  };
  return (
    lines.length === 2 &&
    (Math.min(...against) > 2.5 || Math.max(...against) < -2.5) &&
    distance("atom:3") < distance("atom:2")
  );
}

export async function receiveAnnotations({
  page,
  click,
  save,
  load,
  output,
  check,
  desktop,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const key = workspaceKeys(channel);
  const file = (name) => readFileSync(join(output, name), "utf8");
  const reset = () =>
    page.evaluate(() => (document.getElementById("status").textContent = ""));
  const wait = (text) =>
    page.waitForFunction(
      (text) => document.getElementById("status").textContent === text,
      text,
    );
  async function open(name) {
    await reset();
    await page.evaluate(
      (name) => (document.getElementById("sample").value = name),
      name,
    );
    await click("#open-example");
    await wait("Workspace opened.");
  }
  const enter = async (s) => {
    await page.evaluate((s) => document.querySelector(s).focus(), s);
    await key("Enter", 13);
  };
  const change = (selector, value) =>
    page.evaluate(
      ({ selector, value }) => {
        const el = document.querySelector(selector);
        el.value = value;
        el.dispatchEvent(
          new Event(el.matches("select") ? "change" : "input", {
            bubbles: true,
          }),
        );
      },
      { selector, value },
    );
  const disabled = (s) =>
    page.evaluate((s) => document.querySelector(s).disabled, s);
  const state = () =>
    page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { molecular } = workspace.views;
      return {
        pair: workspace.exportSnapshot(),
        pick: molecular.state.selection,
        camera: molecular.state.viewport,
      };
    });
  const marks = async () => (await state()).pair.molecular.annotations?.marks;
  const csv = async (name) =>
    check(
      name + "_csv",
      (await save("[data-property-csv]", name + ".csv")) ===
        "atom-properties.csv",
    );
  const search = (term) => change(table + " input", term);
  const choose = async (index) => {
    await search("atom:" + index);
    await enter(table + " input");
  };
  await open("1iep-bts");
  const original = (await state()).pair;
  const originalMarks = original.molecular.annotations.marks;
  await click(table + " > summary");
  await click("[data-property-source] summary");
  check(
    "source_unit_scale_result_and_count",
    await page.evaluate(() => {
      const root = document.querySelector("[data-properties]");
      return (
        root.innerText.includes("17 of 17 available") &&
        root.innerText.includes("dalton") &&
        root.innerText.includes("periodic-table-reference-atomic-mass") &&
        root.innerText.includes("Linear scale") &&
        root.querySelectorAll("tbody tr").length === 17
      );
    }),
  );
  await click("[data-property-source] summary");
  await page.evaluate(() =>
    document.querySelector("[data-properties] input").focus(),
  );
  await key("ArrowDown", 40);
  await key("End", 35);
  check(
    "one_tab_stop_and_last_row",
    await page.evaluate(
      () =>
        document.activeElement.textContent.endsWith("atom:16") &&
        document.querySelectorAll('[data-properties] tbody [tabindex="0"]')
          .length === 1,
    ),
  );
  await key("Home", 36);
  await key("ArrowDown", 40);
  await key("ArrowUp", 38);
  await key("Enter", 13);
  check("row_keyboard_selects", (await state()).pick.semanticId === "atom:0");
  await csv("all");
  await choose(1);
  check(
    "exact_not_prefix_keyboard",
    await page.evaluate(
      () =>
        document.querySelectorAll("[data-properties] tbody tr").length === 1 &&
        document
          .querySelector("[data-properties] [aria-current=true]")
          ?.textContent.endsWith("atom:1") &&
        workspaceExample.workspace.views.molecular.state.selection
          .semanticId === "atom:1",
    ),
  );
  await csv("atom1");
  await change(table + " select", "missing");
  check(
    "empty_filter",
    (await disabled("[data-property-csv]")) &&
      (await page.evaluate(() =>
        document.querySelector("[data-listed]").innerText.includes("outside"),
      )),
  );
  await click("[data-selected-row]");
  check(
    "recover_hidden_pick",
    await page.evaluate(
      () =>
        document.activeElement.matches(
          "[data-properties] [aria-current=true]",
        ) &&
        document.querySelectorAll("[data-properties] tbody tr").length === 17,
    ),
  );
  await click(notes + " summary");
  await click('[data-visit-anchor="atom:0"]');
  check(
    "mark_to_atom_to_table",
    await page.evaluate(
      () =>
        document
          .querySelector("[data-properties] [aria-current=true]")
          .textContent.endsWith("atom:0") &&
        document
          .querySelector(".atom-detail")
          .innerText.includes("12.01100 dalton"),
    ),
  );
  await click('[data-mark-id="label-a"] [data-edit-mark]');
  await change(label, "W".repeat(96));
  const before = await state();
  await click(add);
  check(
    "oversized_text_keeps_accepted_scene",
    same(before, await state()) &&
      (await disabled("[data-undo-mark]")) &&
      (await page.evaluate(() =>
        document.querySelector("[data-mark-status]").hasAttribute("data-error"),
      )),
  );
  await click("[data-cancel-mark]");
  await choose(1);
  await change(label, "   ");
  check("blank_label_refused", await disabled(add));
  await change(label, "Anchor");
  await choose(2);
  await click("#save");
  check(
    "workspace_blocks_pending_label",
    await page.evaluate(
      () =>
        !document.querySelector("#save-recovery").hidden &&
        document
          .querySelector("#save-problem")
          .textContent.includes("molecular label") &&
        document.querySelector("[data-label-text]").value === "Anchor",
    ),
  );
  await click("[data-save-figure]");
  check(
    "single_save_blocks_pending_label",
    await page.evaluate(
      () =>
        !document.querySelector("#save-recovery").hidden &&
        document.querySelector("[data-label-text]").value === "Anchor",
    ),
  );
  await page.evaluate(() => {
    document.querySelector("#sample").value = "1brs-asp";
  });
  await click("#open-example");
  await page.waitForFunction(
    () => document.querySelector("#annotation-guard").open,
  );
  await key("Escape", 27);
  await wait("Opening canceled.");
  check(
    "label_survives_cancellation",
    await page.evaluate(
      () =>
        document.querySelector("[data-label-text]").value === "Anchor" &&
        document
          .querySelector("[data-mark-target]")
          .textContent.includes("atom:1"),
    ),
  );
  await enter(label);
  check(
    "keyboard_label",
    same((await marks()).at(-1), {
      id: "mark-1",
      kind: "label",
      atomId: "atom:1",
      text: "Anchor",
    }),
  );
  await click(edit);
  await choose(2);
  await change(label, "C <1> & α");
  await click(add);
  check(
    "edit_keeps_original_anchor",
    same((await marks()).at(-1), {
      id: "mark-1",
      kind: "label",
      atomId: "atom:1",
      text: "C <1> & α",
    }),
  );
  await change(kind, "arrow");
  await click(anchor);
  check("reject_same_arrow_atom", await disabled(add));
  await choose(3);
  await click(add);
  check(
    "directed_order",
    same((await marks()).at(-1), {
      id: "mark-2",
      kind: "arrow",
      from: "atom:2",
      to: "atom:3",
    }),
  );
  await change(kind, "region");
  await click(anchor);
  check(
    "no_repeated_or_single_anchor",
    (await disabled(anchor)) && (await disabled(add)),
  );
  await choose(4);
  await click(anchor);
  await click("[data-anchors] button:first-of-type");
  check("remove_pending_anchor", await disabled(add));
  for (const i of [5, 6]) {
    await choose(i);
    await click(anchor);
  }
  await click(add);
  const accepted = await state();
  const saved = accepted.pair;
  const layer = saved.molecular.annotations;
  check(
    "three_anchor_region",
    same(layer.marks.at(-1), {
      id: "mark-3",
      kind: "region",
      atomIds: ["atom:4", "atom:5", "atom:6"],
    }),
  );
  check(
    "unmodified_chemistry_layer_diagram_and_old_marks",
    same(layer.marks.slice(0, 3), originalMarks) &&
      same(
        { ...saved.molecular, annotations: original.molecular.annotations },
        original.molecular,
      ) &&
      same(saved.interaction, original.interaction),
  );
  await click('[data-mark-id="arrow-a"] [data-remove-mark]');
  check(
    "remove_one",
    (await marks()).length === 5 &&
      !(await marks()).some((m) => m.id === "arrow-a"),
  );
  await click("[data-undo-mark]");
  check("undo_exact", same(accepted, await state()));
  await click("[data-redo-mark]");
  check("redo_removal", (await marks()).length === 5);
  await click("[data-undo-mark]");
  for (const width of [390, 1240]) {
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
      "controls_fit_" + width,
      await page.evaluate(() => {
        const root = document.querySelector(".figure-tools");
        return (
          root.scrollWidth <= root.clientWidth + 1 &&
          Array.from(root.querySelectorAll("button,input,select,table")).every(
            (el) => {
              const box = el.getBoundingClientRect(),
                parent = root.getBoundingClientRect();
              return (
                !box.width ||
                (box.left >= parent.left - 1 && box.right <= parent.right + 1)
              );
            },
          )
        );
      }),
    );
    if (!desktop && width === 390)
      await page
        .locator(".figure-tools")
        .screenshot({ path: join(output, "controls.png") });
  }
  check(
    "save_molecule",
    (await save("[data-save-figure]", "molecular.json")) === "molecular.json" &&
      same(JSON.parse(file("molecular.json")), saved.molecular),
  );
  check(
    "save_pair",
    (await save("#save", "workspace.json")) === "workspace.json" &&
      same(JSON.parse(file("workspace.json")), saved),
  );
  await save("#molecular-svg", "molecular.svg");
  check("live_arrow_clears_both_strokes", await page.evaluate(arrowClear));
  check(
    "exported_arrow_clears_both_strokes",
    await page.evaluate(arrowClear, file("molecular.svg")),
  );
  check(
    "standalone_figure",
    await page.evaluate((text) => {
      const xml = new DOMParser().parseFromString(text, "image/svg+xml");
      const metadata = JSON.parse(xml.querySelector("metadata").textContent);
      const legend = xml.querySelector(
        '[data-layer="figure-legend"]',
      ).textContent;
      return (
        legend.includes("Annotation arrow · atom:2 → atom:3") &&
        legend.includes("Region anchors · atom:4, atom:5, atom:6") &&
        metadata.annotations.marks.length === 6 &&
        xml.querySelectorAll("[data-annotation-id]").length === 6 &&
        xml
          .querySelector('[data-annotation-id="mark-1"]')
          .textContent.includes("C <1> & α") &&
        !xml.querySelector(
          "[data-selected-row],[data-atom-detail],[data-mark-list]",
        )
      );
    }, file("molecular.svg")),
  );
  if (desktop) await desktop("close", "Cancel");
  else {
    const dialog = page.waitForEvent("dialog");
    await page.evaluate(() => {
      setTimeout(() => location.reload(), 0);
    });
    const warning = await dialog;
    if (warning.type() !== "beforeunload")
      throw Error("Missing annotation warning");
    await warning.dismiss();
  }
  check("cancel_departure_keeps_changes", same(saved, (await state()).pair));
  const invalid = structuredClone(saved.molecular);
  invalid.annotations.marks[0].atomId = "absent";
  const bad = join(output, "wrong-anchor.json");
  writeFileSync(bad, JSON.stringify(invalid));
  await load("#open-file", bad);
  await page.waitForFunction(
    () => !!document.getElementById("open-problem").textContent,
  );
  check(
    "invalid_anchor_keeps_history",
    same(saved, (await state()).pair) && !(await disabled("[data-redo-mark]")),
  );
  await load("#open-file", join(output, "workspace.json"));
  await page.waitForFunction(
    () => document.querySelector("#annotation-guard").open,
  );
  await key("Escape", 27);
  await wait("Opening canceled.");
  check(
    "cancel_replacement_keeps_history",
    same(saved, (await state()).pair) && !(await disabled("[data-redo-mark]")),
  );
  await page.evaluate(() => {
    window.oldMarkAction = document.querySelector("[data-remove-mark]");
    window.oldAtomAction = document.querySelector(
      "[data-properties] tbody button",
    );
  });
  await click("[data-pin]");
  await page.evaluate(() => {
    const picker = document.querySelector("[data-participants]");
    picker.selectedIndex = picker.options.length - 1;
    picker.dispatchEvent(new Event("change"));
  });
  await click('[data-mark-id="label-a"] [data-edit-mark]');
  await change(label, "Pinned revision");
  await click("[data-visit]");
  await page.waitForFunction(
    () => document.querySelector("#annotation-guard").open,
  );
  await key("Escape", 27);
  await wait("Opening canceled.");
  check(
    "pin_keeps_pending_label",
    same(accepted, await state()) &&
      (await page.evaluate(
        () =>
          document.querySelector("[data-label-text]").value ===
            "Pinned revision" &&
          document
            .querySelector("[data-mark-target]")
            .textContent.includes("atom:0"),
      )),
  );
  await click("[data-cancel-mark]");
  check("cancel_restores_history", !(await disabled("[data-redo-mark]")));
  await click("[data-visit]");
  await page.waitForFunction(
    () => !document.querySelector("[data-return]").hidden,
  );
  const visit = (await state()).pair;
  check(
    "visit_has_no_borrowed_properties_or_marks",
    !visit.molecular.atomLayer &&
      !visit.molecular.annotations &&
      (await page.evaluate(
        () => document.querySelector("[data-properties]").hidden,
      )),
  );
  await reset();
  await load("#open-file", join(output, "molecular.json"));
  await page.waitForFunction(
    () => document.querySelector("#annotation-guard").open,
  );
  check(
    "pinned_drawing_protected",
    await page.evaluate(
      () => !document.querySelector("#annotation-pinned").hidden,
    ),
  );
  await click('#annotation-guard [value="stay"]');
  await wait("Opening canceled.");
  await click("[data-return]");
  await wait("Returned to BTS.");
  const returned = await state();
  check(
    "pin_restores_marks_pick_and_camera",
    returned.pick.sceneGeneration > accepted.pick.sceneGeneration &&
      same(returned, {
        ...accepted,
        pick: {
          ...accepted.pick,
          sceneGeneration: returned.pick.sceneGeneration,
        },
      }),
  );
  await page.evaluate(() => {
    oldMarkAction.click();
    oldAtomAction.click();
    delete window.oldMarkAction;
    delete window.oldAtomAction;
  });
  check(
    "old_controls_retired",
    same(returned, await state()) && (await disabled("[data-undo-mark]")),
  );
  await reset();
  await load("#open-file", join(output, "workspace.json"));
  await page.waitForFunction(
    () => document.querySelector("#annotation-guard").open,
  );
  await click('#annotation-guard [value="leave"]');
  await wait("Workspace opened.");
  check(
    "workspace_round_trip",
    same(saved, (await state()).pair) &&
      (await disabled("[data-undo-mark]")) &&
      (await disabled("[data-redo-mark]")),
  );
  await save("#molecular-svg", "reopened.svg");
  await open("missing-mass");
  await click(table + " > summary");
  await change(table + " select", "missing");
  check(
    "missing_not_zero",
    await page.evaluate(
      () =>
        document.querySelectorAll("[data-properties] tbody tr").length === 17 &&
        !document.querySelector(".property-key i") &&
        !document
          .querySelector("[data-property-source]")
          .textContent.includes("Linear scale") &&
        document
          .querySelector("[data-properties] summary")
          .innerText.includes("0 of 17") &&
        document
          .querySelector("[data-properties] tbody")
          .innerText.includes("intentionally absent"),
    ),
  );
  await csv("missing");
  const missing = (await state()).pair;
  await reset();
  await load("#open-file", join(output, "molecular.json"));
  await wait("Molecule opened.");
  check(
    "molecular_open_keeps_other_view",
    same((await state()).pair, { ...missing, molecular: saved.molecular }),
  );
  await click(table + " > summary");
  await csv("reopened");
  check("csv_reopens_exactly", file("all.csv") === file("reopened.csv"));
  await click(notes + " summary");
  await change(kind, "arrow");
  await choose(0);
  await click(anchor);
  await choose(16);
  await click(add);
  check(
    "blocked_arrow_in_key_and_legend",
    await page.evaluate(() => {
      const blocked = document.querySelector('[data-annotation-id="mark-4"]');
      const { molecular } = workspaceExample.workspace.views;
      return (
        blocked.hasAttribute("data-annotation-key") &&
        !blocked.querySelector("polyline, polygon") &&
        molecular
          .exportFigureSvg()
          .includes("Annotation arrow · atom:0 → atom:16")
      );
    }),
  );
  await choose(1);
  await click(".molecular-key button[data-arrow-tip]");
  check(
    "key_locates_blocked_arrow_tip",
    (await state()).pick.semanticId === "atom:16",
  );
  await click("[data-undo-mark]");
  // Exercise a source with neither overlay and an independent chemical draft.
  await open("ethanol-water");
  const ethanol = (await state()).pair;
  await click(notes + " summary");
  check(
    "no_layer_no_table",
    (await page.evaluate(
      () => document.querySelector("[data-properties]").hidden,
    )) &&
      !ethanol.molecular.annotations &&
      (await disabled(add)),
  );
  await page.evaluate(() => {
    const { molecular } = workspaceExample.workspace.views;
    molecular.setSelection(
      { kind: "atom", semanticId: "atom:0" },
      molecular.state.accepted.scene.generation,
    );
  });
  await change(label, "Source carbon");
  await click(add);
  const annotated = (await state()).pair;
  check(
    "new_collection_exact_depiction",
    same(annotated.molecular.annotations.target, {
      documentId: ethanol.molecular.document.id,
      context: ethanol.molecular.document.context,
      depictionGeneration: ethanol.molecular.document.depiction.generation,
    }),
  );
  await click("#draft-start");
  await page.waitForFunction(
    () => !!document.querySelector('#draft-atom option[value="atom:0"]'),
  );
  await change("#draft-atom", "atom:0");
  await click("#draft-remove-atom");
  await page.waitForFunction(
    () => !document.querySelector("#draft-undo").disabled,
  );
  await click('[data-mark-id="mark-1"] [data-edit-mark]');
  await change(label, "Unsaved carbon");
  await page.evaluate(
    () => (document.querySelector("#save-recovery").hidden = true),
  );
  await click("#save-active-draft");
  check(
    "draft_blocks_pending_label",
    await page.evaluate(
      () =>
        !document.querySelector("#save-recovery").hidden &&
        document
          .querySelector("#save-problem")
          .textContent.includes("molecular label") &&
        document.querySelector("[data-label-text]").value === "Unsaved carbon",
    ),
  );
  await click("[data-cancel-mark]");
  await save("#save-active-draft", "marked-draft.json");
  const draft = JSON.parse(file("marked-draft.json"));
  check(
    "marks_stay_on_the_original",
    same(draft.workspace, annotated) &&
      !draft.draft.graph.atoms.some((atom) => atom.id === "atom:0"),
  );
  await click("[data-undo-mark]");
  check(
    "mark_history_leaves_draft_intact",
    same(ethanol, (await state()).pair) &&
      !(await disabled("#draft-undo")) &&
      (await page.evaluate(
        () => !document.querySelector('#draft-atom option[value="atom:0"]'),
      )),
  );
  await click("[data-redo-mark]");
  await click("#draft-discard");
  check("discard_chemistry_keeps_marks", same(annotated, (await state()).pair));
  await click("[data-remove-mark]");
  check("remove_last_restores_absence", same(ethanol, (await state()).pair));
  await click("[data-undo-mark]");
  await click("[data-undo-mark]");
  await change(label, "Other");
  await click(add);
  check("new_edit_retires_redo", await disabled("[data-redo-mark]"));
  await click("[data-undo-mark]");
  check("back_to_source", same(ethanol, (await state()).pair));
}

// Start from an empty process and the other host's downloads. The snapshots-only
// host can read and edit marks without installing the chemistry editor.
export async function reopenAnnotations({
  page,
  previous,
  load,
  click,
  save,
  check,
  desktop,
  output,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  const read = (name) => JSON.parse(readFileSync(join(previous, name), "utf8"));
  const state = () =>
    page.evaluate(() => workspaceExample.workspace.exportSnapshot());
  const open = async (name, status) => {
    await page.evaluate(
      () => (document.getElementById("status").textContent = ""),
    );
    await load("#open-file", join(previous, name));
    await page.waitForFunction(
      (status) => document.getElementById("status").textContent === status,
      status,
    );
  };
  const original = read("workspace.json");
  await open("workspace.json", "Workspace opened.");
  check("other_workspace", same(original, await state()));
  await click(table + " > summary");
  await save("[data-property-csv]", "other.csv");
  check(
    "same_table",
    readFileSync(join(output, "other.csv")).equals(
      readFileSync(join(previous, "all.csv")),
    ),
  );
  await click(notes + " summary");
  await click('[data-mark-id="mark-2"] [data-remove-mark]');
  check(
    "other_marks_editable",
    (await state()).molecular.annotations.marks.length === 5,
  );
  if (desktop) await desktop("close", "Cancel");
  await click("[data-undo-mark]");
  check("other_marks_undo", same(original, await state()));
  await open("molecular.json", "Molecule opened.");
  check("other_molecular_snapshot", same(original, await state()));
  if (
    !(await page.evaluate(
      () => !!document.querySelector('meta[name="molecular-draft-provider"]'),
    ))
  )
    return;
  const draft = read("marked-draft.json");
  await open("marked-draft.json", "Draft opened.");
  check(
    "draft_source_and_marks",
    same(draft.workspace, await state()) &&
      (await page.evaluate(
        () =>
          !!document.querySelector('[data-annotation-atom="atom:0"]') &&
          !document.querySelector('#draft-atom option[value="atom:0"]') &&
          !!document.querySelector('#draft-atom option[value="atom:1"]'),
      )),
  );
  await save("#save-active-draft", "other-draft.json");
  check(
    "draft_data_round_trip",
    same(
      draft,
      JSON.parse(readFileSync(join(output, "other-draft.json"), "utf8")),
    ),
  );
}
