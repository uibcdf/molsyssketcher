import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { intercept } from "./receive-system-structures.mjs";
import { sessionReader } from "./receive-system-session.mjs";

export async function receivePresence({
  page,
  check,
  click,
  load,
  previous,
  save,
  output,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  const summaries = {},
    pages = {};
  const wait = () =>
    page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
  const open = async (name) => {
    if (!(await page.evaluate(() => document.querySelector("#systems").open)))
      await click("#systems > summary");
    await page.evaluate(() => {
      document.querySelector("#system-status").textContent = "";
    });
    await load("#system-file", join(previous, name + ".h5msm"));
    await page.waitForFunction(
      () =>
        document.querySelector("#system-status").textContent ===
        "Catalogue opened.",
    );
  };
  const expand = async () => {
    if (
      !(await page.evaluate(
        () => document.querySelector("#system-temporal").open,
      ))
    )
      await click("#system-temporal-title");
  };
  const state = () =>
    page.evaluate(() => {
      const find = (id) => document.querySelector("#system-" + id);
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      const occ = accepted?.scene.observations.find(
        (row) => row.id === selection?.visualId,
      );
      return {
        title: find("temporal-title").textContent,
        membership: find("sample-position").textContent,
        text: find("summary").textContent,
        rows: Array.from(find("summary").querySelectorAll("tbody tr"), (tr) =>
          Array.from(tr.cells, (c) => c.textContent),
        ),
        active:
          find("summary").querySelector("[aria-current]")?.dataset
            .viewStructure,
        index: accepted?.document.page.structureIndex,
        verified: accepted?.pageVerifiedByHost,
        occurrence: occ?.occurrenceIndex,
        visible: accepted?.scene.observations.map((o) => o.occurrenceIndex),
        position: find("position").textContent,
      };
    });
  const notice = () =>
    page.evaluate(
      () => document.querySelector("#system-sample-notice").textContent,
    );
  const inputs = () =>
    page.evaluate(() => [
      document.querySelector("#system-sample").value,
      document.querySelector("#system-weights").value,
      document.querySelector("#system-restore-sample").hidden,
    ]);
  const edit = async (indices, weights) => {
    await expand();
    await page.evaluate(
      ([indices, weights]) => {
        for (const [id, text] of [
          ["sample", indices],
          ["weights", weights],
        ]) {
          const node = document.querySelector("#system-" + id);
          node.value = text;
          node.dispatchEvent(new Event("input", { bubbles: true }));
        }
      },
      [indices, weights],
    );
  };
  const preview = () =>
    page.evaluate(
      () => document.querySelector("#system-sample-preview").textContent,
    );
  async function tables(name, relations) {
    check(
      name + "_accepted_tables_available",
      await page.evaluate(
        (relations) =>
          !document.querySelector("#system-coverage-csv").hidden &&
          document.querySelector("#system-relations-csv").hidden === !relations,
        relations,
      ),
    );
    await save("#system-coverage-csv", name + "-coverage.csv");
    if (relations) await save("#system-relations-csv", name + "-relations.csv");
  }
  async function request(name, indices = "", weights = "", mode = "summary") {
    await edit(indices, weights);
    if (name === "reference")
      check(
        "preview_uses_local_order_before_submission",
        (await preview()).includes(
          "2 → 50 · 0 → 2 · 1 → 1. Repeated indices count once.",
        ),
      );
    if (mode) await page.evaluate(intercept, mode);
    await click("#system-summarize");
    await wait();
    if (name) {
      const message = await notice();
      if (message) throw Error(name + " " + message);
      summaries[name] = await page.evaluate(() => window.receivedSummary);
      if (name === "reference" && page.setViewportSize && page.viewportSize()) {
        const original = page.viewportSize();
        await page.setViewportSize({ width: 360, height: 760 });
        await page.locator("#system-summarize").focus();
        await page.keyboard.press("Tab");
        check(
          "keyboard_reaches_summary_export_at_360",
          await page.evaluate(() => {
            const button = document.getElementById("system-presence-svg");
            const rect = button.getBoundingClientRect();
            return (
              button === document.activeElement &&
              rect.width > 0 &&
              rect.left >= 0 &&
              rect.right <= innerWidth
            );
          }),
        );
        for (const table of ["coverage", "relations"]) {
          await page.keyboard.press("Tab");
          check(
            "keyboard_reaches_" + table + "_at_360",
            await page.evaluate((table) => {
              const button = document.querySelector(
                "#system-" + table + "-csv",
              );
              const rect = button.getBoundingClientRect();
              return (
                button === document.activeElement &&
                rect.width > 0 &&
                rect.left >= 0 &&
                rect.right <= innerWidth
              );
            }, table),
          );
        }
        await page.setViewportSize(original);
      }
      await save("#system-presence-svg", name + ".svg");
      await tables(
        name,
        summaries[name].presence.summary.report.relations.length > 0,
      );
    }
    return state();
  }
  const go = async (structure, id, label) => {
    await expand();
    await click(
      id === null
        ? '[data-view-structure="' + structure + '"]'
        : '[data-view-occurrence="' + id + '"]',
    );
    await wait();
    const s = await state();
    check(
      label,
      s.index === structure &&
        s.verified &&
        s.active === String(structure) &&
        (id === null ? s.occurrence === undefined : s.occurrence === id) &&
        (await page.evaluate(
          () => !document.querySelector("#system-temporal").open,
        )),
    );
    pages[label] = await page.evaluate(
      () =>
        workspaceExample.workspace.views.interaction.state.accepted.document
          .page.native,
    );
    return s;
  };
  await open("temporal-presence");
  let s = await request("all");
  check(
    "default_entire_axis_uniform",
    s.title.includes("2 of 3 evaluated") &&
      !s.membership &&
      s.rows[0].slice(-2).join() === "1 / 2,1 / 2" &&
      s.index === undefined,
  );
  s = await request("reference", "2,0,1,0", "2,1,50");
  check(
    "uniform_and_weighted_native_fractions",
    s.rows.length === 4 &&
      s.rows[0].slice(-2).join() === "1 / 2,2 / 3" &&
      s.rows[0][1] === "donor [7] · hydrogen [8] · acceptor [12]" &&
      s.rows[0][2] === "0",
  );
  check(
    "excluded_and_sampled_order",
    s.text.includes("Repeated indices count once") &&
      s.text.includes("Excluded structure 2 (not evaluated)") &&
      s.text.includes("Uniform denominator 2 · Weighted denominator 3") &&
      s.rows
        .slice(1)
        .map((row) => row[1])
        .join() === "18,4,9" &&
      s.rows
        .slice(1)
        .map((row) => row[3])
        .join() === "50,2,1" &&
      s.rows[2][4] === "Occurrence 0Occurrence 1",
  );
  const reference = s.text;
  await go(0, 0, "parallel_first");
  const filter = "[data-observation-filter]";
  await click(filter + " summary");
  await click(filter + ' input[value="1"]');
  await click(filter + ' input[value="0"]');
  s = await go(0, 1, "parallel_second");
  check("temporal_visit_reveals_only_target", s.visible.join() === "1");
  await save("#save", "interaction.json");
  await save("#interaction-svg", "interaction.svg");
  check(
    "parallel_pages_identical",
    isDeepStrictEqual(pages.parallel_first, pages.parallel_second) &&
      s.membership.includes("both denominators (weight 2)"),
  );
  // Locating a single occurrence changes the camera. The temporal figure
  // still describes the accepted sample, including the other occurrence.
  const camera = () =>
    page.evaluate(
      () => workspaceExample.workspace.views.interaction.state.viewport,
    );
  const originalCamera = await camera();
  await click('[data-workspace-panel="interaction"] [data-locate-selection]');
  check(
    "located_only_visible_occurrence",
    !isDeepStrictEqual(originalCamera, await camera()) &&
      isDeepStrictEqual(s, await state()),
  );
  await save("#save", "located.json");
  await save("#interaction-svg", "located.svg");
  await click(
    '[data-workspace-panel="interaction"] .selection-location button',
  );
  check(
    "restored_filtered_view",
    isDeepStrictEqual(originalCamera, await camera()),
  );
  await expand();
  await save("#system-presence-svg", "filtered-sample.svg");
  await tables("filtered-sample", true);
  for (const mode of ["corrupt", "occurrence"]) {
    await page.evaluate(intercept, mode);
    await click('[data-view-occurrence="0"]');
    await wait();
    check(
      mode + "_source_keeps_summary_and_selection",
      isDeepStrictEqual(s, await state()) &&
        (await page.evaluate(() =>
          document
            .querySelector("#system-status")
            .textContent.includes("unchanged"),
        )),
    );
  }
  s = await go(1, null, "evaluated_empty");
  check(
    "empty_enters_denominator",
    s.position.includes("Evaluated · no observations") &&
      s.membership.includes("both denominators (weight 1)") &&
      s.text === reference,
  );
  s = await go(2, null, "not_evaluated");
  check(
    "excluded_page_remains_available",
    s.position.includes("Not evaluated") &&
      s.membership.includes("excluded from both denominators") &&
      s.text === reference,
  );
  const alternate = await request("alternate", "1,2,0", "2,1,50");
  check(
    "weights_remain_on_local_axis",
    alternate.rows
      .slice(1)
      .map((row) => row[3])
      .join() === "1,50,2" &&
      alternate.rows[0][4] === "2 / 3" &&
      alternate.index === 2,
  );
  for (const [mode, vector] of [
    ["denominator", "2,1,50"],
    [null, "0,-1,1"],
  ]) {
    const returned = await request(null, "0,1,2", vector, mode);
    check(
      (mode ?? "negative_weight") + "_preserves_result",
      isDeepStrictEqual(alternate, returned) &&
        (await notice()).includes("unchanged"),
    );
  }
  check(
    "refused_edits_can_be_restored",
    isDeepStrictEqual(await inputs(), ["0,1,2", "0,-1,1", false]),
  );
  await save("#system-presence-svg", "after-refusal.svg");
  check(
    "invalid_weights_explain_local_count",
    (await preview()).includes("3 nonnegative weights"),
  );
  await tables("after-refusal", true);
  await click("#system-restore-sample");
  check(
    "restored_weight_preview",
    (await preview()).includes("1 → 1 · 2 → 50 · 0 → 2"),
  );
  check(
    "restore_order_and_weights_without_replacing_the_diagram",
    isDeepStrictEqual(await inputs(), ["1,2,0", "2,1,50", true]) &&
      !(await notice()) &&
      isDeepStrictEqual(await state(), alternate),
  );
  await edit("0", "2,1,50");
  await page.evaluate(intercept, "delay");
  await click("#system-summarize");
  await page.waitForFunction(() => !!window.releaseStructure);
  await page.evaluate(() => {
    window.releaseCanceledSummary = window.releaseStructure;
  });
  await click("#system-cancel");
  s = await request("zero", "0,1,2", "0,0,50");
  check(
    "zero_weight_is_undefined",
    s.rows[0].slice(-2).join() === "1 / 2,Undefined (zero denominator)" &&
      s.text.includes("Weighted denominator 0"),
  );
  await page.evaluate(async () => {
    window.releaseCanceledSummary();
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  check("canceled_late_summary_retired", isDeepStrictEqual(s, await state()));
  s = await go(0, 1, "zero_weight_source");
  check(
    "zero_weight_still_counts_in_uniform_sample",
    s.membership.includes("only in the uniform denominator (weight 0)"),
  );
  s = await request("excluded", "2", "2,1,50");
  check(
    "no_evaluated_frames",
    s.rows.length === 1 &&
      s.text.includes("No sampled structures were evaluated") &&
      s.text.includes("Uniform denominator 0 · Weighted denominator 0"),
  );
  s = await request("empty", "1", "2,1,50");
  check(
    "evaluated_empty_sample_distinct",
    s.rows.length === 1 &&
      s.text.includes("No relations were observed") &&
      s.text.includes("Uniform denominator 1 · Weighted denominator 1"),
  );
  check(
    "visible_structure_outside_the_evaluated_sample",
    s.title.includes("1 of 3 sampled · 1 evaluated") &&
      s.membership === "Structure 0 is outside the sample" &&
      s.occurrence === 1 &&
      !s.active &&
      !s.text.includes("No structures excluded"),
  );
  const refused = await request(null, "1", "2,1,50", "other-source");
  check(
    "conflicting_sample_source_rejected_with_current_page_outside",
    isDeepStrictEqual(refused, s) && (await notice()).includes("disagree"),
  );
  // Save with unsubmitted edits and a collapsed summary. Reopening must
  // preserve the accepted subset independently of the displayed page.
  await edit("0,1,2", "0,0,0");
  await click("#system-temporal-title");
  await save("#save-session", "outside-sample.json");
  await open("synthetic-pages");
  check(
    "catalogue_retires_previous_export",
    await page.evaluate(() =>
      ["presence-svg", "coverage-csv", "relations-csv", "sample-preview"].every(
        (id) => document.querySelector("#system-" + id).hidden,
      ),
    ),
  );
  check(
    "catalogue_retires_summary",
    !(await state()).text &&
      !(await state()).membership &&
      isDeepStrictEqual(await inputs(), ["", "", true]),
  );
  const reader = await sessionReader({ page, click, load, previous: output });
  await reader.prompt("outside-sample");
  check(
    "unrelated_catalogue_not_offered",
    await page.evaluate(() => document.querySelector("#session-reuse").hidden),
  );
  await reader.chooseSource(join(previous, "temporal-presence.h5msm"));
  const result = await reader.finish();
  if (result !== reader.opened) throw Error(result);
  const reopened = await state();
  check(
    "reopened_subset_explains_scope_while_collapsed",
    reopened.verified &&
      reopened.index === 0 &&
      !reopened.active &&
      reopened.title === s.title &&
      reopened.text === s.text &&
      isDeepStrictEqual(await inputs(), ["1", "2, 1, 50", true]) &&
      (await page.evaluate(
        () =>
          !document.querySelector("#system-temporal").open &&
          document.querySelector("#system-sample-position").getClientRects()
            .length > 0,
      )),
  );
  await expand();
  await save("#system-presence-svg", "reopened.svg");
  check("session_restores_preview", (await preview()).endsWith("1 → 1"));
  await tables("reopened", false);
  await reader.prompt("outside-sample");
  await click("#session-reuse");
  check(
    "reuse_replays_accepted_subset",
    (await reader.finish()) === reader.opened &&
      isDeepStrictEqual(await state(), reopened),
  );
  await open("synthetic-pages");
  await click("#system-open");
  await wait();
  const first = await state();
  await page.evaluate(intercept, "other-axis");
  await click("#system-next");
  await wait();
  check(
    "changed_atom_axis_refused_between_structures_without_a_summary",
    first.verified &&
      first.index === 0 &&
      isDeepStrictEqual(first, await state()) &&
      (await page.evaluate(() =>
        document
          .querySelector("#system-status")
          .textContent.includes("unchanged"),
      )),
  );
  s = await request("paged", "0");
  check(
    "complete_nine_observation_sample",
    s.rows[0][3] === "1 / 1" && s.rows[1][4].includes("Occurrence 8"),
  );
  await page.evaluate(() => {
    const view = workspaceExample.workspace.views.interaction;
    view.setFilter(
      { occurrenceIndices: [2, 4] },
      view.state.accepted.scene.generation,
    );
  });
  s = await go(0, 6, "sixth_index");
  check("reveal_extends_existing_subset", s.visible.join() === "2,4,6");
  s = await go(0, 4, "already_visible");
  check("visible_visit_keeps_subset", s.visible.join() === "2,4,6");
  s = await go(0, 8, "ninth");
  check(
    "original_page_offset_for_ninth",
    s.position.includes("9–9") &&
      pages.ninth.page.offset === 8 &&
      s.visible.join() === "8",
  );
  await open("synthetic-relations");
  s = await request("directed", "1,0", "2,3,5");
  check(
    "two_relations_keep_distinct_fractions_and_roles",
    s.rows[0][4] === "2 / 5" &&
      s.rows[1][4] === "5 / 5" &&
      s.rows[0][1].startsWith("donor [7]") &&
      s.rows[1][1].startsWith("donor [12]") &&
      s.rows[3][4] === "Relation 0 · Occurrence 0Relation 1 · Occurrence 1",
  );
  await go(0, 1, "second_relation");
  s = await request("sparse", "1", "2,3,5");
  check(
    "subset_preserves_sparse_relation_identity",
    s.rows.length === 2 &&
      s.rows[0][0] === "1 · hbond" &&
      s.rows[0][4] === "3 / 3" &&
      s.rows[1][4] === "Relation 1 · Occurrence 2" &&
      !s.active,
  );
  await go(1, 2, "sparse");
  await open("synthetic-linked");
  s = await request("permuted", "1,0", "4,3,2");
  check(
    "reordered_axes_and_two_present_frames",
    s.rows[0][2] === "1, 0" && s.rows[0][4] === "7 / 7",
  );
  for (const [mode, reason] of [
    ["summary-occurrence", "Occurrence 0"],
    ["summary-relation", "Relation 0"],
  ]) {
    const refused = await request(null, "1", "4,3,2", mode);
    check(
      mode + "_conflict_preserves_previous_sample_without_a_page",
      isDeepStrictEqual(s, refused) && (await notice()).includes(reason),
    );
    await click("#system-restore-sample");
    check(
      mode + "_restores_permuted_preview",
      (await preview()).endsWith("1 → 3 · 0 → 4"),
    );
  }
  // No page is bound to this catalogue yet. The summary alone must
  // protect its immutable axes, including on a visit outside the sample.
  const openOutside = async () => {
    await page.evaluate(() => {
      const index = document.querySelector("#system-index");
      index.value = "2";
      index.dispatchEvent(new Event("input"));
    });
    await click("#system-open");
    await wait();
    return state();
  };
  for (const [mode, reason, label] of [
    [
      "other-axis",
      "disagree",
      "summary_rejects_an_outside_page_on_a_different_axis",
    ],
    [
      "reused-occurrence",
      "Occurrence 0",
      "summary_rejects_occurrence_reuse_outside_sample",
    ],
    [
      "changed-relation",
      "Relation 0",
      "summary_rejects_changed_roles_outside_sample",
    ],
  ]) {
    await page.evaluate(intercept, mode);
    const refused = await openOutside();
    const message = await page.evaluate(
      () => document.querySelector("#system-status").textContent,
    );
    check(label, isDeepStrictEqual(s, refused) && message.includes(reason));
  }
  const different = await openOutside();
  check(
    "outside_structure_can_have_its_own_chemical_state",
    different.verified &&
      different.index === 2 &&
      different.position.includes("Chemical state 1") &&
      different.text === s.text &&
      !different.active &&
      different.membership === "Structure 2 is outside the sample",
  );
  await save("#save-session", "linked-outside.json");
  const selected = await go(1, 2, "permuted");
  await reader.prompt("linked-outside");
  const original = join(previous, "synthetic-linked.h5msm");
  await page.evaluate(intercept, "replay-relation");
  await reader.chooseSource(original);
  const problem = await reader.finish();
  check(
    "conflicting_replay_keeps_selected_occurrence_and_allows_retry",
    problem.includes("Relation 0") &&
      isDeepStrictEqual(selected, await state()),
  );
  await reader.chooseSource(original);
  const retry = await reader.finish();
  if (retry !== reader.opened) throw Error(retry);
  check(
    "retry_restores_valid_unsampled_structure",
    isDeepStrictEqual(different, await state()),
  );
  const revisited = await go(1, 2, "permuted_after_retry");
  check(
    "original_selection_after_retry",
    isDeepStrictEqual(selected, revisited),
  );
  const before = await state();
  s = await request(null, "0,1,2", "", null);
  check(
    "incompatible_preparation_keeps_prior_pair",
    isDeepStrictEqual(before, s) &&
      (await notice()).includes("one chemical state"),
  );
  await click("#systems > summary");
  await click("#system-close");
  check(
    "close_retires_links_but_preserves_page",
    !(await state()).text && (await state()).occurrence === 2,
  );
  writeFileSync(
    join(output, "presence.json"),
    JSON.stringify({ summaries, pages }, null, 2) + "\n",
  );
}
