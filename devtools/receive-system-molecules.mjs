import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { intercept } from "./receive-system-structures.mjs";

// Same journey in the loopback browser and through native Qt file dialogs.
export async function receiveMolecules({
  page,
  check,
  click,
  load,
  previous,
  save,
  output,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  const idle = () =>
    page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
  const message = () =>
    page.evaluate(() => document.querySelector("#system-status").textContent);
  const reset = () =>
    page.evaluate(() => {
      document.querySelector("#status").textContent = "";
    });
  const opened = () =>
    page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Molecule opened.",
    );
  const browse = async (name, n) => {
    if (!(await page.evaluate(() => document.querySelector("#systems").open)))
      await click("#systems > summary");
    await load("#system-file", join(previous, name + ".h5msm"));
    await page.waitForFunction(
      () =>
        document.querySelector("#system-status").textContent ===
        "Catalogue opened.",
    );
    await click("#system-browse");
    await idle();
    if (await message()) throw Error(await message());
    check(
      name + "_choices",
      await page.evaluate((total) => {
        const form = document.querySelector("#system-targets");
        return (
          !form.hidden &&
          form.querySelectorAll("optgroup option").length === total &&
          document.querySelector("#system-draw").disabled
        );
      }, n),
    );
  };
  const search = (query) =>
    page.evaluate((q) => {
      const search = document.querySelector("#system-search");
      search.value = q;
      search.dispatchEvent(new Event("input"));
      return document.querySelector("#system-selection").value;
    }, query);
  const inspect = (id) =>
    page.evaluate((semanticId) => {
      const { molecular: v } = workspaceExample.workspace.views;
      const { document: doc, scene } = v.state.accepted;
      v.setSelection({ kind: "atom", semanticId }, scene.generation);
      const { accepted, selection } = v.state;
      window.sameSelection = () =>
        v.state.accepted === accepted && v.state.selection === selection;
      return {
        name: doc.context.molecule.id,
        n: doc.atoms.length,
        source: document.querySelector("[data-system-source]").textContent,
        cuts: Array.from(
          document.querySelectorAll(
            '[data-workspace-panel="molecular"] [data-source-bond-index]',
          ),
          (node) => Number(node.dataset.sourceBondIndex),
        ),
        label: v.describeSelection(selection),
      };
    }, id);
  const find = (query) =>
    page.evaluate((q) => {
      const field = document.querySelector(
        '[data-workspace-panel="molecular"] > fieldset',
      );
      const input = field.querySelector('input[type="search"]');
      input.value = q;
      input.dispatchEvent(new Event("input"));
      const picker = field.querySelector("select");
      return {
        rows: Array.from(picker.options, (o) => o.textContent),
        key: picker.value,
        disabled: field.querySelector("button").disabled,
        detail: picker.parentElement.nextElementSibling.textContent,
        selected:
          workspaceExample.workspace.views.molecular.state.selection
            ?.semanticId,
      };
    }, query);
  const draw = async (query, key) => {
    check(key + "_unique_choice", (await search(query)) === key);
    await reset();
    await click("#system-draw");
    await idle();
    if (await message()) throw Error(await message());
    await opened();
  };
  const download = async (name) => {
    await save("#save", name + ".json");
    await save("#molecular-svg", name + ".svg");
  };
  const refusal = async (q, why) => {
    await search(q);
    await click("#system-draw");
    await idle();
    check(
      q + "_preserves_selection",
      (await message()).includes(why) &&
        (await page.evaluate(() => window.sameSelection())),
    );
  };
  await browse("1iep-cation-pi", 277);
  await search("ASP");
  check(
    "repeated_residue_names_require_choice",
    await page.evaluate(() => {
      const s = document.querySelector("#system-selection");
      return (
        !s.value &&
        s.options.length === 13 &&
        s.options[1].textContent.startsWith("ASP A226 · group 2") &&
        s.options[2].textContent.startsWith("ASP A233 · group 9") &&
        document.querySelector("#system-draw").disabled
      );
    }),
  );
  await draw("sti", "molecule:1");
  const sti = await inspect("atom:4");
  check(
    "topology_search_uses_declared_map_instead_of_display_number",
    (await find("topology 4416")).key === "atom:atom:4" &&
      (await find("topology 4")).rows.length === 0 &&
      (await find("deposited 4416")).rows.length === 0 &&
      (await find("")).selected === "atom:4",
  );
  check(
    "ligand_through_atom_axis",
    sti.name === "STI · molecule 1" &&
      sti.n === 69 &&
      sti.label.includes("topology atom 4416") &&
      sti.source.includes("1IEP_cation_pi_rdkit_charge_model"),
  );
  await download("sti");
  await refusal("chain 0", "256-atom");
  await refusal("ASP A226", "cuts a bond");
  await browse("4g0c-water-bridge", 9);
  await refusal("AZM C302", "incomplete");
  await browse("temporal-presence", 0);
  await browse("1brs-ionic", 6);
  await search("ARG A83");
  await page.evaluate(intercept, "delay");
  await click("#system-draw");
  await page.waitForFunction(() => !!window.releaseStructure);
  await search("ASP D39");
  await page.evaluate(() => window.releaseStructure());
  await delay(120);
  check(
    "superseded_residue_cannot_replace_ligand",
    await page.evaluate(
      () =>
        window.sameSelection() &&
        document.querySelector("#system-cancel").disabled,
    ),
  );
  await draw("ARG A83", "group:0");
  const arg = await inspect("N");
  check(
    "arginine_continuations",
    arg.name === "ARG A83 · group 0" &&
      arg.n === 11 &&
      isDeepStrictEqual(arg.cuts, [621, 633]),
  );
  await download("arg");
  await draw("ASP D39", "group:1");
  const asp = await inspect("OD1");
  const conflict = await find("2896");
  check(
    "deposited_id_and_index_require_a_choice_even_with_an_active_pick",
    isDeepStrictEqual(conflict.rows, [
      "O · deposited ID 2896",
      "OD1 · deposited index 2896",
    ]) &&
      !conflict.key &&
      conflict.disabled &&
      conflict.selected === "OD1" &&
      conflict.detail.includes("deposited ID 2896"),
  );
  const lookup = await find("deposited ID 2896");
  check(
    "deposited_id_resolves_the_other_oxygen",
    lookup.key === "atom:O" &&
      !lookup.disabled &&
      lookup.selected === "OD1" &&
      lookup.detail.includes("deposited atom 2893, deposited ID 2896"),
  );
  await click(
    '[data-workspace-panel="molecular"] > fieldset > button:first-of-type',
  );
  const exact = await find("deposited 2896");
  check(
    "deposited_index_resolves_od1_without_moving_the_pick",
    exact.key === "atom:OD1" &&
      exact.selected === "O" &&
      exact.detail.includes("deposited atom 2896") &&
      (await find("deposited 289")).rows.length === 0 &&
      (await find("topology 17 analysis 17 source 17 deposited index 2896"))
        .key === "atom:OD1",
  );
  await click(
    '[data-workspace-panel="molecular"] > fieldset > button:first-of-type',
  );
  check("applied_matching_atom", (await find("")).selected === "OD1");
  check(
    "aspartate_continuations_and_deposition",
    asp.name === "ASP D39 · group 1" &&
      asp.n === 8 &&
      isDeepStrictEqual(asp.cuts, [2947, 2963]) &&
      asp.source.includes("2 covalent continuations") &&
      asp.label.includes("topology atom 17") &&
      asp.label.includes("deposited atom 2896"),
  );
  await download("asp");
  await draw("chain 1", "chain:1");
  const chain = await inspect("OD1");
  check(
    "same_atoms_distinct_chain_identity",
    chain.name === "D · chain 1" &&
      chain.label === asp.label &&
      isDeepStrictEqual(chain.cuts, asp.cuts),
  );
  await download("chain");
  await click("#systems > summary");
  await click("#system-close");
  await reset();
  await load("#open-file", join(output, "asp.json"));
  await opened();
  check(
    "independent_reopen_with_both_indices",
    isDeepStrictEqual(asp, await inspect("OD1")),
  );
  check(
    "reopened_drawing_retains_both_search_axes",
    (await find("deposited atom 2896")).key === "atom:OD1" &&
      (await find("deposited ID 2896")).key === "atom:O" &&
      (await find("")).selected === "OD1",
  );
  await browse("1brs-ionic", 6);
  await click("#system-open");
  await idle();
  if (await message()) throw Error(await message());
  check(
    "page_does_not_replace_molecule",
    await page.evaluate(() => {
      const { interaction } = workspaceExample.workspace.views;
      const { accepted } = interaction.state;
      interaction.setSelection(
        accepted.scene.incidences[0].id,
        accepted.scene.generation,
      );
      const { selection } = interaction.state;
      window.samePage = () =>
        interaction.state.accepted === accepted &&
        interaction.state.selection === selection;
      return !!selection && window.sameSelection();
    }),
  );
  await reset();
  await page.evaluate(() => {
    document.querySelector("#sample").value = "ethanol-water";
    document.querySelector("#example-scope").value = "molecular";
  });
  await click("#open-example");
  await opened();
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
  await search("ARG A83");
  await click("#system-draw");
  await page.waitForFunction(() => document.querySelector("#draft-guard").open);
  await click("#draft-guard-cancel");
  check(
    "cancel_preserves_edit_and_selected_role",
    await page.evaluate(
      () =>
        !document.querySelector("#draft-undo").disabled &&
        !document.querySelector('#draft-atom option[value="atom:0"]') &&
        window.samePage(),
    ),
  );
  await click("#system-draw");
  await page.waitForFunction(() => document.querySelector("#draft-guard").open);
  await click("#draft-guard-discard");
  await opened();
  check(
    "confirmed_replacement_keeps_selected_role",
    isDeepStrictEqual(arg, await inspect("N")) &&
      (await page.evaluate(() => window.samePage())),
  );
}
