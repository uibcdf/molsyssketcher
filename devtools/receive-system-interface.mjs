import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { intercept, openSystem } from "./receive-system-structures.mjs";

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
  const pick = (...args) => inspectRole(ctx, ...args);
  const first = await open("temporal-presence");
  await archive("temporal");
  const empty = await step("temporal_empty", "next");
  const missing = await step("temporal_unevaluated", "next");
  check(
    "coverage",
    isDeepStrictEqual(first.visible, [0, 1]) &&
      empty.position.endsWith("Evaluated · no observations") &&
      missing.position.endsWith("Not evaluated"),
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

  const water = await open("4g0c-water-bridge");
  const one = await pick("isotope 2", "leg 1 hydrogen");
  const two = await pick("isotope 2", "leg 2 hydrogen");
  check(
    "two_deuteriums",
    water.roles === 6 &&
      Object.keys(water.native.measurements).length === 10 &&
      one.includes("atom:4394 (prepared atom 34, D2, element H, isotope 2)") &&
      two.includes("atom:4076 (prepared atom 31, DN4, element H, isotope 2)"),
  );
  await archive("bridge");

  const start = await open("1brs-historical");
  const donor = await pick("atom:431", "donor");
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
  for (const mode of ["overlap", "renamed", "alter"]) {
    await page.evaluate(intercept, mode);
    await step(
      "reject_" + mode,
      "later",
      mode === "alter" ? "measurements" : "does not match",
    );
  }
  const end = await step("historical_retry", "later");
  const acceptor = await pick("atom:896", "acceptor", 15);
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
  const returned = await step("historical_back", "earlier");
  check(
    "exact_first_page_on_return",
    isDeepStrictEqual(start.native, returned.native) &&
      start.position === returned.position,
  );
  writeFileSync(join(output, "elapsed-ms.json"), JSON.stringify(elapsedMs));
}
