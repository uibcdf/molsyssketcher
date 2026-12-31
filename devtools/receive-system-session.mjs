import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { prepareSystemSessionSnapshot } from "../dist/index.js";
import { inspectRole } from "./receive-system-interface.mjs";
import { intercept, openSystem } from "./receive-system-structures.mjs";

const json = (dir, name) => JSON.parse(readFileSync(join(dir, name + ".json")));
const status = (page, text) =>
  page.waitForFunction(
    (s) => document.querySelector("#status").textContent === s,
    text,
  );
async function action({ page, click }, selector) {
  await click(selector);
  await page.waitForFunction(
    () =>
      document.querySelector("#system-cancel").disabled &&
      document.querySelector("#cancel").disabled,
  );
  const message = await page.evaluate(
    () => document.querySelector("#system-status").textContent,
  );
  if (message) throw Error(selector + " " + message);
}

export async function writeSession(ctx) {
  const { page, click, check, save, output, previous } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const moved = join(output, "moved");
  mkdirSync(moved);
  async function open(name, key) {
    copyFileSync(join(previous, name + ".h5msm"), join(moved, key + ".h5msm"));
    await openSystem(ctx, name);
    await action(ctx, "#system-open");
  }
  async function snapshot(name) {
    await save("#save-session", name + ".json");
    const saved = json(output, name);
    const file = prepareSystemSessionSnapshot(saved);
    if (!isDeepStrictEqual(saved, file))
      throw Error("Session changed during preparation.");
    return file;
  }
  await open("temporal-presence", "temporal");
  await click("#system-temporal-title");
  await page.evaluate(() => {
    for (const [key, value] of [
      ["sample", "2,0,1,0"],
      ["weights", "2,1,50"],
    ]) {
      const node = document.querySelector("#system-" + key);
      node.value = value;
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await action(ctx, "#system-summarize");
  await page.evaluate(() => {
    const weights = document.querySelector("#system-weights");
    weights.value = "0,0,0";
    weights.dispatchEvent(new Event("input", { bubbles: true }));
    const v = workspaceExample.workspace.views.interaction;
    v.setFilter({ occurrenceIndices: [1] }, v.state.accepted.scene.generation);
  });
  const temporal = await snapshot("temporal");
  check(
    "session_records_only_accepted_temporal_scope_and_filter",
    isDeepStrictEqual(temporal.interaction.filter.occurrenceIndices, [1]) &&
      temporal.molecular === null &&
      temporal.presentation.summaryOpen &&
      isDeepStrictEqual(temporal.summary, {
        indices: [2, 0, 1, 0],
        weights: [2, 1, 50],
      }) &&
      temporal.frame.analysisIndex === 0,
  );
  await action(ctx, "#system-next");
  const empty = await snapshot("empty");
  check(
    "session_retains_scope_on_empty_structure",
    empty.frame.analysisIndex === 1 &&
      isDeepStrictEqual(empty.summary, temporal.summary),
  );
  await open("synthetic-pages", "paged");
  await action(ctx, "#system-later");
  const paged = await snapshot("paged");
  check(
    "session_retains_native_page_query",
    paged.interaction.document.page.native.page.offset === 8 &&
      paged.summary === null,
  );
  async function draw(query) {
    await action(ctx, "#system-browse");
    await page.evaluate((query) => {
      document.querySelector("#status").textContent = "";
      const s = document.querySelector("#system-search");
      s.value = query;
      s.dispatchEvent(new Event("input"));
    }, query);
    await action(ctx, "#system-draw");
    await status(page, "Molecule opened.");
  }
  await open("synthetic-linked", "changed-state");
  await draw("molecule 0");
  await action(ctx, "#system-next");
  await action(ctx, "#system-next");
  const changed = await snapshot("changed-state");
  const original = changed.molecular.document.provider.options.h5msm.frame;
  check(
    "session_keeps_two_distinct_preparations",
    changed.systemDrawing &&
      original.analysisIndex === 0 &&
      changed.frame.analysisIndex === 2 &&
      original.chemicalStateIndex !== changed.frame.chemicalStateIndex,
  );
  await open("1brs-ionic", "ionic");
  await draw("ASP D39");
  await inspectRole(ctx, "OD1", "negative");
  await click('[data-role-atom="OD1"]');
  await page.evaluate(() => {
    for (const [id, value] of [
      ["layout", "split"],
      ["split", "57"],
      ["compact", true],
      ["active-pane", "interaction"],
    ]) {
      const node = document.getElementById(id);
      if (id === "compact") node.checked = value;
      else node.value = value;
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  const ionic = await snapshot("ionic");
  await save("#save", "workspace.json");
  const pair = json(output, "workspace");
  check(
    "live_coordinate_check_is_not_a_portable_claim",
    [ionic, pair].every(
      (saved) =>
        !/coordinateCheck|minimumPair|Coordinates checked/.test(
          JSON.stringify(saved),
        ),
    ),
  );
  check(
    "session_keeps_exact_pair_and_layout",
    ionic.systemDrawing &&
      ionic.source.name === "1brs-ionic.h5msm" &&
      isDeepStrictEqual(pair.interaction, ionic.interaction) &&
      isDeepStrictEqual(pair.molecular, ionic.molecular) &&
      isDeepStrictEqual(ionic.presentation, {
        layout: "split",
        split: 57,
        compact: true,
        active: "interaction",
        summaryOpen: false,
      }),
  );
  const different = readFileSync(join(moved, "ionic.h5msm"));
  different[different.length - 1] ^= 1;
  writeFileSync(join(output, ionic.source.name), different);
  // A coordinated change in every declaration still needs the real H5MSM.
  const coherent = structuredClone(temporal);
  coherent.frame.structureIndex = 1;
  const { page: changedPage, parents } = coherent.interaction.document;
  for (const parent of parents)
    parent.summary.provenance.frame.structureIndex = 1;
  for (const row of [
    ...changedPage.document.parents,
    ...changedPage.document.analyses[0].parents,
    ...changedPage.correspondence.frames,
  ])
    row.structure = "structure 0 · source 4 · stored 1";
  prepareSystemSessionSnapshot(coherent);
  writeFileSync(join(output, "coherent.json"), JSON.stringify(coherent));
  const shifted = structuredClone(temporal.interaction);
  for (const parent of shifted.document.parents)
    parent.summary.provenance.frame.sourceIndex = 9;
  writeFileSync(join(output, "shifted.json"), JSON.stringify(shifted));
  for (const [name, source, mutate] of [
    ["future", ionic, (f) => f.schemaVersion++],
    ["frame", ionic, (f) => f.frame.structureIndex++],
    ["path", ionic, (f) => (f.source.name = "../file.h5msm")],
    ["trust", ionic, (f) => (f.pageVerifiedByHost = true)],
    ["scope", temporal, (f) => f.summary.indices.push(3)],
    ["layout", ionic, (f) => (f.presentation.split = 70)],
    ["weights", temporal, (f) => f.summary.weights.pop()],
    ["draft", ionic, (f) => (f.draft = {})],
  ]) {
    const f = structuredClone(source);
    mutate(f);
    let code;
    try {
      prepareSystemSessionSnapshot(f);
    } catch (e) {
      code = e.code;
    }
    check(
      "session_rejects_" + name,
      code === (name === "future" ? "unsupported-schema" : "invalid-input"),
    );
    if (name === "future" || name === "frame")
      writeFileSync(join(output, name + ".json"), JSON.stringify(f));
  }
}

// A second application process receives only the writer's files.
export async function sessionReader({ page, click, load, previous }) {
  const opened = "System session opened. Source and page verified.";
  const canceled = "Opening canceled.";
  const refused = "The workspace could not be opened.";
  await page.waitForFunction(() => !!window.workspaceExample);
  const file = async (name) => {
    await page.evaluate(
      () => (document.querySelector("#status").textContent = ""),
    );
    await load("#open-file", join(previous, name + ".json"));
  };
  const prompt = async (name) => {
    await file(name);
    await page.waitForFunction(
      () =>
        document.querySelector("#session-picker").open ||
        document.querySelector("#status").textContent ===
          "The workspace could not be opened.",
    );
    const found = await page.evaluate(() => [
      document.querySelector("#session-picker").open,
      document.querySelector("#session-name").textContent,
      document.querySelector("#session-digest").textContent,
    ]);
    const { source } = json(previous, name);
    if (!isDeepStrictEqual(found, [true, source.name, source.sha256]))
      throw Error("Missing source prompt for " + name);
  };
  // Qt acknowledges the file choice before dispatching the DOM change.
  // A retry can still show the previous refusal until that event arrives.
  const chooseSource = async (path) => {
    await page.evaluate(() => {
      window.sessionSourceDelivered = false;
      document.querySelector("#session-source").addEventListener(
        "change",
        () => {
          window.sessionSourceDelivered = true;
        },
        { once: true },
      );
    });
    await load("#session-source", path);
    await page.waitForFunction(() => window.sessionSourceDelivered === true);
  };
  const source = (name) =>
    chooseSource(join(previous, "moved", name + ".h5msm"));
  const finish = async () => {
    await page.waitForFunction(() => {
      const get = (id) => document.getElementById(id);
      return (
        get("cancel").disabled ||
        get("draft-guard").open ||
        (get("session-picker").open &&
          !get("session-source").disabled &&
          !get("session-message").textContent.startsWith("Your current"))
      );
    });
    return page.evaluate(() => {
      const get = (id) => document.getElementById(id);
      return get("session-picker").open
        ? get("session-message").textContent
        : get("draft-guard").open
          ? "guard"
          : get("status").textContent;
    });
  };
  const restore = async (name, key = name) => {
    await prompt(name);
    await source(key);
    const result = await finish();
    if (result !== opened) throw Error(name + " " + result);
  };
  const cancel = async () => {
    await click("#session-cancel");
    await status(page, canceled);
  };
  const state = () =>
    page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      const { accepted } = interaction.state;
      const get = (id) => document.getElementById(id);
      return {
        index: accepted.document.page.structureIndex,
        verified: !!accepted.pageVerifiedByHost,
        filter: accepted.scene.filter.occurrenceIndices,
        offset: accepted.document.page.native.page.offset,
        name: get("system-name").textContent,
        position: get("system-position").textContent,
        summary: get("system-summary").textContent,
        open: get("system-temporal").open,
        sample: get("system-sample").value,
        weights: get("system-weights").value,
        active:
          get("system-summary").querySelector("[aria-current]")?.dataset
            .viewStructure,
        draft:
          get("draft-tools")?.hidden === false &&
          !get("draft-atom").querySelector('option[value="atom:0"]'),
        system: !get("save-session").hidden,
        layout: [
          get("layout").value,
          get("split").value,
          get("compact").checked,
          get("active-pane").value,
        ],
        atom: molecular.state.selection?.semanticId,
        link: document.querySelector("[data-workspace-relationship]").dataset
          .workspaceRelationship,
        members: Array.from(
          document.querySelectorAll("[data-role-atom]"),
          (node) => node.dataset.roleAtom,
        ),
      };
    });
  return {
    prompt,
    restore,
    source,
    chooseSource,
    finish,
    file,
    cancel,
    state,
    opened,
    canceled,
    refused,
  };
}

// Reformat only the outer session JSON. The owner records inside literal
// strings and the H5MSM files in the review bundle must stay intact.
export async function reopenSorted(ctx) {
  const { page, click, load, check, previous, output, save } = ctx;
  const reader = await sessionReader({ ...ctx, previous: output });
  const sortKeys = (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value;
  async function reopen(name, source) {
    const original = json(previous, name);
    const text = JSON.stringify(original, sortKeys, 2);
    check(
      name + "_only_object_order_changed",
      text !== JSON.stringify(original, null, 2) &&
        isDeepStrictEqual(original, JSON.parse(text)),
    );
    writeFileSync(join(output, name + "-sorted.json"), text);
    await reader.prompt(name + "-sorted");
    await load("#session-source", join(previous, source));
    const result = await reader.finish();
    if (result !== reader.opened) throw Error(name + " " + result);
    await save("#save-session", name + "-saved.json");
    const s = await reader.state();
    check(
      name + "_verified_and_saved_without_data_changes",
      s.verified &&
        s.system &&
        isDeepStrictEqual(json(output, name + "-saved"), original),
    );
    return s;
  }
  const temporal = await reopen("temporal", "temporal-presence.h5msm");
  await action(ctx, "#system-summarize");
  const again = await reader.state();
  check(
    "recomputed_with_saved_weights_and_filter",
    temporal.summary === again.summary &&
      again.summary.includes("1 / 2") &&
      again.summary.includes("2 / 3") &&
      isDeepStrictEqual(again.filter, [1]) &&
      (await page.evaluate(
        () => !document.querySelector("#system-sample-notice").textContent,
      )),
  );
  await action(ctx, '[data-view-occurrence="1"]');
  check(
    "revisit_same_page_and_occurrence",
    await page.evaluate(() => {
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      return (
        accepted.pageVerifiedByHost &&
        accepted.scene.observations.some(
          (row) => row.id === selection?.visualId && row.occurrenceIndex === 1,
        )
      );
    }),
  );
  const ionic = await reopen("ionic", "1brs-ionic.h5msm");
  check("original_ionic_relationship", ionic.link === "mapped");
  await click("#system-viewer");
  await page.waitForFunction(
    () => !document.querySelector("#system-viewer").disabled,
  );
  const target = await inspectRole(ctx, "OD1", "negative");
  await click('[data-role-atom="OD1"]');
  const selected = await reader.state();
  check(
    "prepared_deposited_and_live_indices",
    target.includes("prepared atom 17, OD1, element O, deposited atom 2896") &&
      selected.atom === "OD1" &&
      (await page.evaluate(async () => {
        const child = document.querySelector(
          "#system-model iframe:not([data-pending])",
        );
        if (!child)
          throw Error(document.querySelector("#model-status").textContent);
        const model = await child.contentWindow.structureHost.ready;
        const group = () =>
          model.currentActiveSelection.atom_indices.join() === "16,17,18";
        window.sameModel = () => child.isConnected && group();
        return (
          !!model.plugin.canvas3d &&
          model.getStructureData().elementCount === 19 &&
          group()
        );
      })),
  );
  // A second source declaration can disappear in an ordinary JSON reader.
  // Stop before asking for another H5MSM or detaching the current Viewer.
  const saved = readFileSync(join(output, "temporal-sorted.json"), "utf8");
  const repeated = '{"source":null,\n' + saved.slice(1);
  if (!isDeepStrictEqual(JSON.parse(repeated), json(previous, "temporal")))
    throw Error("Missing session source control.");
  writeFileSync(join(output, "repeated-source.json"), repeated);
  await reader.file("repeated-source");
  await page.waitForFunction(
    () =>
      document.querySelector("#session-picker").open ||
      document.querySelector("#status").textContent ===
        "The workspace could not be opened.",
  );
  check(
    "repeated_source_refused_before_prompt_and_live_link_kept",
    (await page.evaluate(
      () =>
        !document.querySelector("#session-picker").open &&
        document
          .querySelector("#open-problem")
          .innerText.includes("Repeated field “source”") &&
        window.sameModel(),
    )) && isDeepStrictEqual(await reader.state(), selected),
  );
  const changed = json(previous, "temporal");
  const { reader: savedReader } = changed.interaction.document.page;
  const current = savedReader.version;
  savedReader.version = "0.0.0+other";
  writeFileSync(join(output, "reader-mismatch.json"), JSON.stringify(changed));
  await reader.prompt("reader-mismatch");
  await load("#session-source", join(previous, "temporal-presence.h5msm"));
  const mismatch = await reader.finish();
  const offered = await page.evaluate(
    () => !document.querySelector("#session-rebuild").hidden,
  );
  await reader.cancel();
  check(
    "different_reader_explained_without_losing_the_link",
    mismatch.includes(
      `MolSysMT\nSaved · ${savedReader.version}\nCurrent · ${current}`,
    ) &&
      offered &&
      isDeepStrictEqual(await reader.state(), selected) &&
      (await page.evaluate(() => window.sameModel())),
  );
  await reader.prompt("temporal-sorted");
  await page.evaluate(intercept, "alter");
  await load("#session-source", join(previous, "temporal-presence.h5msm"));
  const refused = await reader.finish();
  await reader.cancel();
  check(
    "changed_measurement_refused_without_losing_the_link",
    refused.includes("does not match") &&
      isDeepStrictEqual(await reader.state(), selected) &&
      (await page.evaluate(() => {
        const intact = window.sameModel();
        delete window.sameModel;
        return intact;
      })),
  );
  await click("#model-close");
}

export async function openSession(ctx) {
  const { page, click, check, save, load, previous, output } = ctx;
  const {
    prompt,
    restore,
    source,
    finish,
    file,
    cancel,
    state,
    canceled,
    refused,
  } = await sessionReader(ctx);
  await page.evaluate(() => {
    document.querySelector("#import-tools").open = true;
    document.querySelector("#source-text").value = "CCO";
  });
  await click("#import-submit");
  await status(page, "Molecule prepared.");
  await editAtom(ctx);
  const draftLabel = () =>
    page.evaluate(() => document.querySelector("#save-active-draft").innerText);
  check(
    "draft_starts_with_molecule_only",
    (await draftLabel()) === "Save draft with molecule",
  );
  await save("#save-active-draft", "molecular-draft.json");
  await restore("temporal");
  let s = await state();
  check(
    "relocated_filtered_page_and_recomputed_presence",
    s.index === 0 &&
      s.verified &&
      s.name === "temporal.h5msm" &&
      s.system &&
      s.open &&
      s.active === "0" &&
      s.sample === "2, 0, 1, 0" &&
      s.weights === "2, 1, 50" &&
      s.summary.includes("Uniform denominator 2 · Weighted denominator 3") &&
      s.summary.includes("1 / 2") &&
      s.summary.includes("2 / 3") &&
      isDeepStrictEqual(s.filter, [1]),
  );
  check(
    "diagram_only_preserves_draft",
    s.draft && json(output, "molecular-draft").kind === "molecular-view-draft",
  );
  check(
    "session_and_draft_distinguish_their_contents",
    (await draftLabel()) === "Save draft with both views" &&
      (await page.evaluate(
        () =>
          document.querySelector("#save-session").innerText ===
          "Save session (no edits)",
      )),
  );
  await save("#save-session", "with-draft.json");
  const withDraft = json(output, "with-draft");
  check(
    "session_saves_original_without_edits",
    withDraft.molecular.document.original.data === "CCO" &&
      !withDraft.systemDrawing &&
      !Object.hasOwn(withDraft, "draft"),
  );
  async function refuseLocal(name) {
    await file(name);
    await page.waitForFunction(
      () =>
        document.querySelector("#session-picker").open ||
        document.querySelector("#draft-guard").open ||
        document.querySelector("#status").textContent ===
          "The workspace could not be opened." ||
        document.querySelector("#status").textContent === "Diagram opened.",
    );
    return page.evaluate(
      () =>
        !document.querySelector("#session-picker").open &&
        !document.querySelector("#draft-guard").open &&
        document
          .querySelector("#open-problem")
          .innerText.includes("source and stored structure indices"),
    );
  }
  check(
    "wrong_source_in_all_summaries_keeps_unsaved_draft_and_temporal_scope",
    (await refuseLocal("shifted")) && isDeepStrictEqual(s, await state()),
  );
  await save("#interaction-svg", "temporal.svg");
  await click("#draft-discard");
  check(
    "discard_restores_normal_save_actions",
    await page.evaluate(
      () =>
        document.querySelector("#save-active-draft").hidden &&
        document.querySelector("#save").innerText === "Save workspace" &&
        document.querySelector("#save-session").innerText === "Save session" &&
        document.querySelector("#molecular-svg").textContent ===
          "Export molecular SVG",
    ),
  );
  await load("#open-file", join(output, "molecular-draft.json"));
  await status(page, "Draft opened.");
  s = await state();
  check(
    "independent_draft_recovery",
    s.draft && s.verified && s.summary.includes("2 / 3") && s.system,
  );
  await click("#draft-discard");
  await action(ctx, '[data-view-structure="2"]');
  s = await state();
  check(
    "reopened_summary_revisits_unevaluated_page",
    s.index === 2 && s.verified && s.position.includes("Not evaluated"),
  );
  await save("#save-session", "unevaluated.json");
  await save("#interaction-svg", "unevaluated.svg");
  await restore("empty", "temporal");
  s = await state();
  check(
    "same_scope_distinguishes_empty",
    s.index === 1 &&
      s.verified &&
      s.summary.includes("2 / 3") &&
      s.active === "1" &&
      s.position.includes("Evaluated · no observations"),
  );
  await save("#interaction-svg", "empty.svg");
  await restore("paged");
  s = await state();
  check(
    "restored_last_window",
    s.verified &&
      s.offset === 8 &&
      s.position.includes("Showing 9–9") &&
      !s.summary,
  );
  await save("#interaction-svg", "paged.svg");
  await action(ctx, "#system-earlier");
  check("page_navigation_after_relocation", (await state()).offset === 0);
  await save("#save-session", "first.json");
  await save("#interaction-svg", "first.svg");
  await editAtom(ctx);
  await prompt("changed-state");
  await source("changed-state");
  check("modified_draft_requires_confirmation", (await finish()) === "guard");
  await click("#draft-guard-cancel");
  await status(page, canceled);
  s = await state();
  check(
    "guard_cancellation_preserves_draft_and_page",
    s.draft && s.name === "paged.h5msm" && s.verified && s.offset === 0,
  );
  await click("#draft-discard");
  await restore("changed-state");
  s = await state();
  check(
    "drawing_prepared_on_original_structure_stays_unlinked",
    s.verified &&
      s.index === 2 &&
      s.link === "different-context" &&
      !s.members.length,
  );
  await save("#interaction-svg", "changed-state.svg");
  await save("#molecular-svg", "original-drawing.svg");
  await action(ctx, "#system-previous");
  s = await state();
  check(
    "compatible_preparation_restores_links",
    s.verified && s.index === 1 && s.link === "mapped",
  );
  await restore("ionic");
  s = await state();
  check(
    "verified_replay_of_linked_drawing_and_layout",
    s.verified &&
      s.name === "ionic.h5msm" &&
      s.link === "mapped" &&
      isDeepStrictEqual(s.layout, ["split", "57", true, "interaction"]),
  );
  await inspectRole(ctx, "OD1", "negative");
  check(
    "reopened_source_supplies_fresh_ionic_geometry",
    await page.evaluate(() => {
      const caption = document.querySelector(
        "[data-workspace-panel=interaction] fieldset [data-measurements] caption",
      )?.textContent;
      return (
        caption?.includes("Coordinates checked · Stored structure 0") &&
        caption.includes("NH2 (10) – OD1 (17)")
      );
    }),
  );
  await click('[data-role-atom="OD1"]');
  s = await state();
  check(
    "restored_role_to_deposited_atom",
    s.atom === "OD1" && s.members.join() === "CG,OD1,OD2",
  );
  await save("#save", "ionic.json");
  await save("#molecular-svg", "molecular.svg");
  await save("#interaction-svg", "interaction.svg");
  check(
    "same_pair_after_replay",
    isDeepStrictEqual(json(previous, "workspace"), json(output, "ionic")),
  );
  await page.evaluate(() => {
    const { interaction: i, molecular: m } = workspaceExample.workspace.views;
    const a = i.state.accepted,
      b = m.state.accepted,
      x = i.state.selection,
      y = m.state.selection;
    window.kept = () =>
      workspaceExample.workspace.views.interaction === i &&
      i.state.accepted === a &&
      m.state.accepted === b &&
      i.state.selection === x &&
      m.state.selection === y;
  });
  const intact = async () =>
    isDeepStrictEqual(s, await state()) &&
    (await page.evaluate(() => window.kept()));
  await file("future");
  await status(page, refused);
  check("unsupported_session_retains_pair", await intact());
  await prompt("ionic");
  await cancel();
  check("missing_source_retains_pair", await intact());
  await prompt("ionic");
  await load("#session-source", join(previous, "1brs-ionic.h5msm"));
  const mismatchMessage = await finish();
  const receivedDigest = createHash("sha256")
    .update(readFileSync(join(previous, "1brs-ionic.h5msm")))
    .digest("hex");
  check(
    "changed_bytes_retained_name_refused",
    mismatchMessage.startsWith("Different file contents.") &&
      mismatchMessage.includes("1brs-ionic.h5msm") &&
      mismatchMessage.includes(receivedDigest) &&
      receivedDigest !== json(previous, "ionic").source.sha256 &&
      (await intact()),
  );
  const viewport = page.viewportSize?.();
  const narrow = { width: 360, height: 640 };
  if (viewport) await page.setViewportSize(narrow);
  else
    await page.send("Emulation.setDeviceMetricsOverride", {
      ...narrow,
      deviceScaleFactor: 1,
      mobile: false,
    });
  check(
    "mismatch_and_retry_fit_narrow_screen",
    await page.evaluate(() => {
      const dialog = document.querySelector("#session-picker");
      const visible = (id) => {
        const box = document.getElementById(id).getBoundingClientRect();
        return (
          box.width > 0 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.top >= 0 &&
          box.bottom <= innerHeight
        );
      };
      const [expected, received] = dialog.querySelectorAll("code");
      return (
        innerWidth === 360 &&
        dialog.scrollWidth <= dialog.clientWidth &&
        expected.offsetWidth === received.offsetWidth &&
        expected.offsetHeight === received.offsetHeight &&
        [
          "session-digest",
          "session-message",
          "session-reuse",
          "session-choose",
          "session-cancel",
        ].every(visible)
      );
    }),
  );
  if (page.screenshot)
    await page.screenshot({ path: join(output, "mismatch.png") });
  if (viewport) await page.setViewportSize(viewport);
  else await page.send("Emulation.clearDeviceMetricsOverride", {});
  await page.evaluate(intercept, "delay");
  await click("#session-reuse");
  await page.waitForFunction(() => !!window.releaseStructure);
  await cancel();
  await page.evaluate(() => {
    const release = window.releaseStructure;
    delete window.releaseStructure;
    release();
  });
  check("canceled_reuse_after_wrong_file_preserves_both_picks", await intact());
  check(
    "wrong_session_frame_refused_before_source_prompt",
    (await refuseLocal("frame")) && (await intact()),
  );
  check(
    "wrong_summary_frame_retains_both_picks",
    (await refuseLocal("shifted")) && (await intact()),
  );
  await prompt("coherent");
  await source("temporal");
  check(
    "consistent_but_wrong_stored_structure_fails_fresh_replay",
    (await finish()).includes("does not match") && (await intact()),
  );
  await cancel();
  await prompt("temporal");
  await page.evaluate(intercept, "alter");
  await source("temporal");
  check(
    "altered_measurement_refused_before_publication",
    (await finish()).includes("does not match") && (await intact()),
  );
  await cancel();
  await prompt("temporal");
  await page.evaluate(intercept, "delay");
  await source("temporal");
  await page.waitForFunction(() => !!window.releaseStructure);
  await cancel();
  await page.evaluate(() => window.releaseStructure());
  check("canceled_late_source_retains_pair", await intact());
  await prompt("ionic");
  // Alter only the seal on the way to the actual Python verifier. At this
  // point the saved and freshly prepared documents match byte for byte.
  await alterVerification(page);
  await click("#session-reuse");
  check(
    "fresh_verifier_refusal_preserves_both_picks",
    (await finish()) === refused &&
      (await page.evaluate(() => window.changedVerifierRequest === true)) &&
      (await intact()),
  );
  await file("workspace");
  await status(page, "Workspace opened.");
  s = await state();
  check(
    "ordinary_file_does_not_inherit_verification_or_link",
    !s.verified && !s.system && s.link !== "mapped",
  );
}

export async function alterVerification(page) {
  await page.evaluate(async () => {
    const change = (body) => {
      const req = JSON.parse(body);
      const record = Object.values(JSON.parse(req.quantityRecordsText))[0];
      const d = record.digest;
      req.quantityRecordsText = req.quantityRecordsText.replace(
        d,
        d.slice(0, -1) + (d.endsWith("0") ? "1" : "0"),
      );
      window.changedVerifierRequest = true;
      return JSON.stringify(req);
    };
    const channel = window.molsyssketcherProvider;
    if (channel) {
      const bridge = await channel;
      window.molsyssketcherProvider = Promise.resolve({
        prepared: bridge.prepared,
        inspectStructure: (...args) => bridge.inspectStructure(...args),
        cancel: (key) => bridge.cancel(key),
        verifyPage(key, body) {
          window.molsyssketcherProvider = channel;
          bridge.verifyPage(key, change(body));
        },
      });
    } else {
      const original = window.fetch;
      window.fetch = (url, options) => {
        if (!String(url).endsWith("verify-quantities"))
          return original(url, options);
        window.fetch = original;
        return original(url, { ...options, body: change(options.body) });
      };
    }
  });
}

export async function editAtom({ page, click }) {
  await click("#draft-start");
  await page.waitForFunction(
    () => !!document.querySelector('#draft-atom option[value="atom:0"]'),
  );
  await page.evaluate(() => {
    const a = document.querySelector("#draft-atom");
    a.value = "atom:0";
    a.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("#draft-remove-atom");
  await page.waitForFunction(
    () => !document.querySelector("#draft-undo").disabled,
  );
}
