import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { intercept } from "./receive-system-structures.mjs";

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
        position: find("position").textContent,
      };
    });
  const notice = () =>
    page.evaluate(
      () => document.querySelector("#system-sample-notice").textContent,
    );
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
  async function request(name, indices = "", weights = "", mode = "summary") {
    await edit(indices, weights);
    if (mode) await page.evaluate(intercept, mode);
    await click("#system-summarize");
    await wait();
    if (name) {
      const message = await notice();
      if (message) throw Error(name + " " + message);
      summaries[name] = await page.evaluate(() => window.receivedSummary);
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
  s = await go(0, 1, "parallel_second");
  await save("#save", "interaction.json");
  await save("#interaction-svg", "interaction.svg");
  check(
    "parallel_pages_identical",
    isDeepStrictEqual(pages.parallel_first, pages.parallel_second),
  );
  await expand();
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
    s.position.includes("Evaluated · no observations") && s.text === reference,
  );
  s = await go(2, null, "not_evaluated");
  check(
    "excluded_page_remains_available",
    s.position.includes("Not evaluated") && s.text === reference,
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
  await open("synthetic-pages");
  check("catalogue_retires_summary", !(await state()).text);
  s = await request("paged", "0");
  check(
    "complete_nine_observation_sample",
    s.rows[0][3] === "1 / 1" && s.rows[1][4].includes("Occurrence 8"),
  );
  s = await go(0, 8, "ninth");
  check(
    "original_page_offset_for_ninth",
    s.position.includes("9–9") && pages.ninth.page.offset === 8,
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
  await go(1, 2, "permuted");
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
