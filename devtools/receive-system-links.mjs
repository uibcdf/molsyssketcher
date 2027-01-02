import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { intercept } from "./receive-system-structures.mjs";

export async function receiveLinks({
  page,
  check,
  click,
  load,
  previous,
  save,
  output,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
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
  const wait = () =>
    page.waitForFunction(
      () =>
        document.querySelector("#system-cancel").disabled &&
        document.querySelector("#cancel").disabled,
    );
  const action = async (selector) => {
    await click(selector);
    await wait();
    const message = await page.evaluate(
      () => document.querySelector("#system-status").textContent,
    );
    if (message) throw Error(selector + " " + message);
  };
  const draw = async (query) => {
    await action("#system-browse");
    await page.evaluate((q) => {
      document.querySelector("#status").textContent = "";
      const s = document.querySelector("#system-search");
      s.value = q;
      s.dispatchEvent(new Event("input"));
    }, query);
    await action("#system-draw");
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Molecule opened.",
    );
  };
  const state = () =>
    page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      const text = (s) => document.querySelector(s).textContent;
      const pick = interaction.state.selection;
      const accepted = interaction.state.accepted;
      return {
        i: accepted?.document.page.structureIndex,
        verified: accepted?.pageVerifiedByHost,
        link: document.querySelector("[data-workspace-relationship]").dataset
          .workspaceRelationship,
        atom: molecular.state.selection?.semanticId,
        matches: Array.from(
          document.querySelectorAll("[data-match-role]"),
          (b) => b.textContent,
        ),
        members: Array.from(
          document.querySelectorAll("[data-role-atom]"),
          (b) => b.dataset.roleAtom,
        ),
        member: pick?.member,
        status: text("#system-comparison-status"),
        frames: Array.from(
          document.querySelectorAll("#system-pair-context>div"),
          (b) => b.innerText,
        ),
        roles: Array.from(
          document.querySelectorAll(
            "#system-relations [data-pair-participant]",
          ),
          (b) => b.textContent,
        ),
        groups: Array.from(
          document.querySelectorAll("#system-relations li"),
          (li) => li.textContent,
        ),
        observations: Array.from(
          document.querySelectorAll(
            "#system-relations button:not([data-pair-participant])",
          ),
          (b) => b.dataset.occurrence,
        ),
        readings: Array.from(
          document.querySelectorAll("#system-relations .comparison-reading"),
          (entry) => {
            const { structure, occurrence } =
              entry.querySelector("button").dataset;
            return [
              structure,
              occurrence,
              entry.querySelector("[data-measurements]")?.innerText,
            ];
          },
        ),
        detail: text("#system-observation"),
        selected: document.querySelector("#system-relations [data-current]")
          ?.dataset.occurrence,
        hidden: document.querySelector("#system-comparison").hidden,
        disabled: document.querySelector("#system-compare").disabled,
      };
    });
  const pages = {};
  const refuseNext = async (mode, reason, label) => {
    const before = await state();
    await page.evaluate(intercept, mode);
    await click("#system-next");
    await wait();
    const warning = await page.evaluate(
      () => document.querySelector("#system-status").textContent,
    );
    check(
      label,
      warning.includes(reason) &&
        warning.includes("unchanged") &&
        isDeepStrictEqual(before, await state()) &&
        (await page.evaluate(() => window.sameDrawing())),
    );
  };
  const retain = async (name) => {
    const candidate = await page.evaluate(
      () =>
        workspaceExample.workspace.views.interaction.state.accepted.document
          .page.native,
    );
    if (pages[name])
      check(name + "_revisited", isDeepStrictEqual(candidate, pages[name]));
    else pages[name] = candidate;
  };
  const inspect = async (id, frame, value) => {
    await action(
      '#system-relations :not([data-pair-participant])[data-occurrence="' +
        id +
        '"]',
    );
    const s = await state();
    check(
      "inspect_structure_" + frame + "_occurrence_" + id + "_at_" + value,
      s.i === frame &&
        s.verified === true &&
        s.detail.includes("occurrence " + id + ", 3 roles") &&
        s.detail.includes(value + " nm") &&
        s.selected === String(id),
    );
  };
  await open("temporal-presence");
  await action("#system-open");
  await retain("temporal-presence0");
  await click("#system-compare");
  await action("#system-next");
  await retain("temporal-presence1");
  let s = await state();
  check(
    "one_presence_two_original_occurrences",
    s.groups.length === 1 &&
      s.groups[0].includes("Present only in structure 0") &&
      isDeepStrictEqual(
        s.roles,
        Array(2).fill(["donor [7]", "hydrogen [8]", "acceptor [12]"]).flat(),
      ) &&
      s.groups[0].includes("Structure 1 · Absent") &&
      s.frames[0].includes("Reference · Structure 0") &&
      s.frames[0].includes("Source 4 ·") &&
      s.frames[1].includes("Other · Structure 1") &&
      s.frames[1].includes("Source 9 ·") &&
      s.observations.join() === "0,1",
  );
  check(
    "equal_distances_stay_separate_with_no_value_on_the_absent_side",
    isDeepStrictEqual(s.readings, [
      ["0", "0", "hydrogen acceptor distance 0.19 nm"],
      ["0", "1", "hydrogen acceptor distance 0.19 nm"],
    ]),
  );
  await page.evaluate(intercept, "corrupt");
  await click(
    '#system-relations :not([data-pair-participant])[data-occurrence="0"]',
  );
  await wait();
  check(
    "changed_revisit_keeps_accepted_comparison",
    isDeepStrictEqual(s, await state()) &&
      (await page.evaluate(() =>
        document
          .querySelector("#system-status")
          .textContent.includes("unchanged"),
      )),
  );
  await inspect(0, 0, 0.19);
  await retain("temporal-presence0");
  const filter = "[data-observation-filter]";
  await click(filter + " > summary");
  await click(filter + ' input[value="1"]');
  await click(filter + ' input[value="0"]');
  await inspect(1, 0, 0.19);
  check(
    "comparison_reveals_only_the_requested_occurrence",
    await page.evaluate(() => {
      const { accepted } = workspaceExample.workspace.views.interaction.state;
      return (
        accepted.scene.observations.map((o) => o.occurrenceIndex).join() ===
          "1" &&
        accepted.document.page.native.page.occurrence_indices.join() === "0,1"
      );
    }),
  );
  await click(filter + " [data-all]");
  await click(filter + " > summary");
  await action("#system-comparison-status button");
  await action("#system-next");
  s = await state();
  check(
    "unevaluated_is_never_absent",
    s.i === 2 &&
      s.status.includes("not evaluated") &&
      !s.groups.length &&
      !s.detail,
  );
  await action("#system-previous");
  check(
    "return_to_evaluated_pair",
    (await state()).observations.join() === "0,1",
  );
  await click("#system-clear-comparison");
  check(
    "clear_keeps_current_page",
    (await state()).i === 1 && !(await state()).groups.length,
  );
  await open("synthetic-pages");
  await action("#system-open");
  s = await state();
  check(
    "partial_initial_window_disabled",
    s.status.includes("partial page") && s.disabled && !s.groups.length,
  );
  await action("#system-later");
  s = await state();
  check(
    "partial_last_window_disabled",
    s.status.includes("partial page") && s.disabled && !s.groups.length,
  );
  await action("#system-next");
  await click("#system-compare");
  await action("#system-previous");
  s = await state();
  check(
    "incomplete_second_side_refused",
    s.status.includes("Comparison unavailable") &&
      s.status.includes("partial page") &&
      !s.groups.length,
  );

  await open("synthetic-linked");
  await draw("molecule 0");
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.molecular;
    v.setSelection(
      { kind: "atom", semanticId: "atom:0" },
      v.state.accepted.scene.generation,
    );
    const snapshot = v.state;
    window.sameDrawing = () =>
      snapshot.accepted === v.state.accepted &&
      v.state.selection === snapshot.selection;
  });
  await action("#system-open");
  await retain("synthetic-linked0");
  s = await state();
  check(
    "reordered_atom_has_both_roles",
    s.link === "mapped" &&
      s.matches.length === 2 &&
      s.matches[1].startsWith("donor · occurrence 1"),
  );
  await click("[data-match-role=donor]:last-child");
  s = await state();
  check(
    "donor_uses_native_and_source_indices",
    s.member.occurrenceIndex === 1 &&
      s.member.atoms[0].index === 1 &&
      s.member.atoms[0].sourceIndex === 7,
  );
  await page.evaluate(() => {
    window.retired = [
      document.querySelector("[data-match-role]"),
      document.querySelector("[data-follow-role]"),
    ];
  });
  await click("#system-compare");
  await refuseNext(
    "reused-occurrence",
    "Occurrence 0",
    "occurrence_cannot_belong_to_both_structures",
  );
  await refuseNext(
    "changed-relation",
    "Relation 0",
    "relation_cannot_swap_donor_and_acceptor",
  );
  await action("#system-next");
  await retain("synthetic-linked1");
  await page.evaluate(() => window.retired.forEach((b) => b.click()));
  s = await state();
  check(
    "same_preparation_rebinds_without_reusing_picks",
    s.i === 1 &&
      s.link === "mapped" &&
      !s.member &&
      s.matches.length === 1 &&
      s.matches[0].startsWith("donor · occurrence 2") &&
      (await page.evaluate(() => window.sameDrawing())),
  );
  check(
    "both_sides_keep_their_own_occurrences",
    s.groups.length === 1 &&
      s.groups[0].includes("Present in both") &&
      s.observations.join() === "0,1,2",
  );
  const readings = [
    ["0", "0", "hydrogen acceptor distance 0.19 nm"],
    ["0", "1", "hydrogen acceptor distance 0.2 nm"],
    ["1", "2", "hydrogen acceptor distance 0.21 nm"],
  ];
  check(
    "both_sides_show_native_values_before_selecting",
    isDeepStrictEqual(s.readings, readings),
  );
  await inspect(2, 1, 0.21);
  await inspect(1, 0, 0.2);
  check(
    "changing_the_active_side_keeps_the_readings",
    isDeepStrictEqual((await state()).readings, readings),
  );
  await action("#system-comparison-status button");
  await click("[data-match-role=donor]");
  check(
    "new_role_in_new_structure",
    (await state()).member.occurrenceIndex === 2,
  );
  // Structure 1 has only occurrence 2. Only the pinned structure 0
  // can contradict a new claim to occurrence 0 in structure 2.
  await refuseNext(
    "reused-occurrence",
    "Occurrence 0",
    "pinned_reference_keeps_occurrence_identity",
  );
  await action("#system-next");
  s = await state();
  check(
    "new_chemical_state_keeps_drawing_but_retires_links",
    s.i === 2 &&
      s.link === "different-context" &&
      !s.matches.length &&
      !s.groups.length &&
      s.status.includes("preparation differs") &&
      (await page.evaluate(() => window.sameDrawing())),
  );
  await action("#system-previous");
  check(
    "compatible_return_rebinds_again",
    (await state()).matches.length === 1,
  );
  await open("1brs-ionic");
  check(
    "new_catalogue_retires_all_links",
    (await state()).hidden && !(await state()).matches.length,
  );
  await action("#system-open");
  await draw("ASP D39");
  const role = async (name) =>
    page.evaluate((value) => {
      const v = workspaceExample.workspace.views.interaction;
      const scene = v.state.accepted.scene;
      v.setSelection(
        scene.incidences.find((row) => row.member.role === value).id,
        scene.generation,
      );
    }, name);
  await role("positive");
  check("unmapped_role_has_no_action", !(await state()).members.length);
  await role("negative");
  s = await state();
  check(
    "whole_ionic_group_and_deposited_mapping",
    s.members.join() === "CG,OD1,OD2" &&
      (await page.evaluate(() =>
        document
          .querySelector('[data-role-atom="OD1"]')
          .textContent.includes(
            "analysis 17 · prepared 17 → deposited index 2896 · ID 2899",
          ),
      )),
  );
  await click('[data-role-atom="OD1"]');
  await role("positive");
  await click("[data-match-role=negative]");
  s = await state();
  check(
    "ionic_atom_role_round_trip",
    s.atom === "OD1" && s.member.role === "negative" && s.matches.length === 1,
  );
  await save("#save", "ionic.json");
  await click("#systems > summary");
  await click("#system-close");
  s = await state();
  check(
    "closing_catalogue_keeps_views_only",
    s.hidden &&
      !s.matches.length &&
      !s.members.length &&
      s.atom === "OD1" &&
      s.member.role === "negative",
  );
  await load("#open-file", join(output, "ionic.json"));
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
  s = await state();
  check(
    "saved_declarations_do_not_create_live_bindings",
    s.link !== "mapped" && !s.matches.length && !s.members.length && s.hidden,
  );
  writeFileSync(join(output, "pages.json"), JSON.stringify(pages));
}
