import { workspaceClick } from "./workspace-journeys.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { receiveStructures } from "./receive-system-structures.mjs";
import { receiveMolecules } from "./receive-system-molecules.mjs";
import { receivePairs } from "./receive-system-pairs.mjs";
import { receiveLinks } from "./receive-system-links.mjs";
import { receivePresence } from "./receive-system-presence.mjs";
import { receiveInterface } from "./receive-system-interface.mjs";
import { receiveLocator } from "./receive-workspace-locator.mjs";
import { receiveDetail } from "./receive-workspace-detail.mjs";
import {
  receiveAnnotations,
  reopenAnnotations,
} from "./receive-workspace-annotations.mjs";
import { receiveComparison } from "./receive-workspace-comparison.mjs";
import { receiveFocus } from "./receive-workspace-focus.mjs";
import { receivePageTimings } from "./receive-page-timings.mjs";
import { receiveDraftRefusals } from "./receive-draft-refusals.mjs";
import {
  receiveDraftProfile,
  reopenDraftProfile,
} from "./receive-draft-profile.mjs";
import { receiveNotes, reopenNotes } from "./receive-workspace-notes.mjs";
import { receiveContacts } from "./receive-workspace-contacts.mjs";
import { receiveRoundTrip } from "./receive-workspace-round-trip.mjs";
import { receiveContact } from "./receive-workspace-contact.mjs";
import { receiveViewer } from "./receive-system-viewer.mjs";
import {
  writeSession,
  openSession,
  reopenSorted,
} from "./receive-system-session.mjs";
import { rebuildSession } from "./receive-session-rebuild.mjs";
import { receiveLifetime } from "./receive-system-lifetime.mjs";
import {
  browserDisplayArgs,
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";

export async function receiveCatalogue({
  page,
  check,
  click,
  load,
  previous,
  save,
  output,
}) {
  const select = (name) =>
    load("#system-file", join(previous, name + ".h5msm"));
  const wait = (text) =>
    page.waitForFunction(
      (s) => document.querySelector("#system-status").textContent === s,
      text,
    );
  const read = async (name, expected = "Catalogue opened.") => {
    await page.evaluate(
      () => (document.querySelector("#system-status").textContent = ""),
    );
    await select(name);
    await wait(expected);
  };
  const state = () =>
    page.evaluate(() => {
      const text = (id) => document.querySelector("#system-" + id).textContent;
      const selector = document.querySelector("#system-analysis");
      return {
        file: text("name"),
        sha: text("sha"),
        counts: text("counts"),
        selected: selector.value,
        exact: text("identifier"),
        options: Array.from(selector.options, (op) => op.textContent),
        shown: !document.querySelector("#system-catalogue").hidden,
      };
    });
  const digest = (name) =>
    "SHA-256 " +
    createHash("sha256")
      .update(readFileSync(join(previous, name + ".h5msm")))
      .digest("hex");
  await page.waitForFunction(() => !!window.workspaceExample);
  await click("#systems > summary");
  await read("temporal-presence");
  const first = await state();
  check(
    "independent_catalogue_from_empty",
    first.shown &&
      first.selected === "temporal_presence_reference" &&
      first.sha === digest("temporal-presence") &&
      first.counts === "3 atoms · 3 structures" &&
      (await page.evaluate(() =>
        Object.values(workspaceExample.workspace.views).every(
          (v) => !v.state.accepted,
        ),
      )),
  );
  // Exercise the public summary table independently of the file inventory.
  // No analysis has been attached to a drawing.
  const reference = JSON.parse(
    readFileSync(
      new URL("../tests/data/temporal-presence.json", import.meta.url),
    ),
  );
  check(
    "temporal_table_checks_weighted_coverage_before_rendering",
    await page.evaluate(async (input) => {
      const url = new URL(
        "./assets/share/molsyssketcher/dist/index.js",
        document.baseURI,
      );
      const { renderInteractionTemporalSummary } = await import(url.href);
      const table = () => renderInteractionTemporalSummary(input, document);
      const values = () =>
        [...table().querySelectorAll("table:last-of-type tbody td")]
          .slice(-2)
          .map((c) => c.textContent)
          .join("|");
      if (values() !== "1 / 2|2 / 3") return false;
      const { relations, structures } = input.report;
      relations[0].weighted = {
        numerator: 2,
        denominator: 53,
        fraction: 2 / 53,
      };
      try {
        table();
        return false;
      } catch (error) {
        if (!error.message.includes("Weighted presence")) throw error;
      }
      for (const row of structures) row.weight = 0;
      relations[0].weighted = { numerator: 0, denominator: 0, fraction: null };
      return values() === "1 / 2|Undefined (zero denominator)";
    }, reference),
  );
  await click("#open-example");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
  const pair = await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const { molecular, interaction } = workspace.views;
    molecular.setSelection(
      { kind: "atom", semanticId: "atom:0" },
      molecular.state.accepted.scene.generation,
    );
    const { scene } = interaction.state.accepted;
    interaction.setSelection(scene.incidences[0].id, scene.generation);
    const before = [molecular.state, interaction.state];
    window.sameViews = () =>
      [workspace.views.molecular, workspace.views.interaction].every(
        (view, i) =>
          !!before[i].selection &&
          view.state.selection === before[i].selection &&
          view.state.accepted === before[i].accepted,
      );
    return workspace.exportSnapshot();
  });
  await read("names");
  check(
    "unicode_code_point_limit",
    (await state()).exact === "f" + "𝛼".repeat(129),
  );
  for (const [index, key] of [
    [1, "salt  bridge"],
    [2, "salt bridge"],
  ]) {
    const labels = await page.evaluate((index) => {
      const select = document.querySelector("#system-analysis");
      select.selectedIndex = index;
      select.dispatchEvent(new Event("change"));
      return Array.from(select.options, (op) => op.text);
    }, index);
    const current = await state();
    check(
      "exact_analysis_name_" + index,
      new Set(labels).size === 3 &&
        current.selected === key &&
        current.exact === key,
    );
  }
  await click("#system-close");
  await read("names");
  const reopened = await state();
  check(
    "reopened_catalogue_keeps_exact_identifiers",
    reopened.sha === digest("names") &&
      reopened.exact === "f" + "𝛼".repeat(129) &&
      reopened.options[1] === "2 · salt  bridge" &&
      reopened.options[2] === "3 · salt bridge" &&
      (await page.evaluate(() => sameViews())),
  );
  await read("independent");
  const multi = await state();
  check(
    "two_independent_analysis_axes",
    multi.counts === "3 atoms · 1 structure" &&
      isDeepStrictEqual(multi.options, ["1 · first", "2 · second"]),
  );
  await page.evaluate(() => {
    const select = document.querySelector("#system-analysis");
    select.value = "second";
    select.dispatchEvent(new Event("change"));
  });
  const before = await state();
  const preserved = async () =>
    isDeepStrictEqual(before, await state()) &&
    (await page.evaluate(() => sameViews()));
  check(
    "selected_analysis_counts",
    before.selected === "second" && before.counts === "5 atoms · 2 structures",
  );
  await read("broken", "Could not read the H5MSM catalogue.");
  check("unreadable_preserves_two_selections_and_catalogue", await preserved());
  await read("oversize", "Choose a nonempty H5MSM file of at most 8 MiB.");
  check("size_limit_preserves_session", await preserved());

  // Delay delivery after the real provider completed. Intentionally ignore cancellation.
  await page.evaluate(async () => {
    if (window.molsyssketcherProvider) {
      const channel = window.molsyssketcherProvider;
      const bridge = await channel;
      let callback;
      window.molsyssketcherProvider = Promise.resolve({
        prepared: {
          connect(fn) {
            callback = fn;
          },
          disconnect() {},
        },
        inspectSystem(key, body) {
          function capture(id, text) {
            if (id !== key) return;
            bridge.prepared.disconnect(capture);
            window.releaseCatalogue = () => callback(id, text);
          }
          bridge.prepared.connect(capture);
          bridge.inspectSystem(key, body);
          window.molsyssketcherProvider = channel;
        },
        cancel() {},
      });
    } else {
      const original = window.fetch;
      window.fetch = async (...args) => {
        window.fetch = original;
        const response = await original(...args);
        const text = await response.text();
        return new Promise((resolve) => {
          window.releaseCatalogue = () => resolve(new Response(text));
        });
      };
    }
  });
  await select("1iep-cation-pi");
  await page.waitForFunction(() => !!window.releaseCatalogue);
  await click("#system-cancel");
  await wait("Reading canceled.");
  check("cancel_preserves_active_analysis", await preserved());
  await page.evaluate(async () => {
    window.releaseCatalogue();
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  check(
    "late_reply_ignored",
    (await preserved()) &&
      (await page.evaluate(
        () =>
          document.querySelector("#system-status").textContent ===
          "Reading canceled.",
      )),
  );

  // Stall the local file read and advance only the catalogue watchdog.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    const timer = window.setTimeout;
    File.prototype.arrayBuffer = function () {
      File.prototype.arrayBuffer = read;
      return new Promise((resolve) => {
        window.finishRead = () => resolve(read.call(this));
      });
    };
    window.setTimeout = (callback, ms, ...args) => {
      if (ms !== 15000) return timer(callback, ms, ...args);
      window.setTimeout = timer;
      return timer(callback, 50);
    };
  });
  await read("temporal-presence", "Reading timed out.");
  await page.evaluate(() => window.finishRead());
  check("deadline_preserves_session", await preserved());
  await read("absent");
  check(
    "absent_layer",
    (await state()).counts === "No interactions layer in this file.",
  );
  await read("empty");
  check(
    "present_empty_layer",
    (await state()).counts === "The interactions layer contains no analyses.",
  );
  await read("1iep-cation-pi");
  const final = await state();
  check(
    "retry_after_failure",
    final.sha === digest("1iep-cation-pi") &&
      final.selected === "1IEP_cation_pi_rdkit_charge_model" &&
      final.counts === "4481 atoms · 1 structure",
  );
  await save("#save", "workspace.json");
  check(
    "catalogue_leaves_saved_pair_unchanged",
    isDeepStrictEqual(
      pair,
      JSON.parse(readFileSync(join(output, "workspace.json"))),
    ),
  );
  await click("#system-close");
  check(
    "close_only_removes_catalogue",
    !(await state()).shown && (await page.evaluate(() => sameViews())),
  );
  if (await page.evaluate(() => !!workspaceExample.samples.ethanol)) {
    await page.evaluate(
      () => (document.querySelector("#sample").value = "ethanol"),
    );
    await click("#open-example");
    await click("#draft-start");
    await page.waitForFunction(
      () => !!document.querySelector('#draft-atom option[value="atom:0"]'),
    );
    await page.evaluate(() => {
      const atom = document.querySelector("#draft-atom");
      atom.value = "atom:0";
      atom.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click("#draft-remove-atom");
    await page.waitForFunction(
      () => !document.querySelector("#draft-undo").disabled,
    );
    await read("temporal-presence");
    await read("broken", "Could not read the H5MSM catalogue.");
    check(
      "dirty_draft_survives_catalogue_and_refusal",
      await page.evaluate(
        () =>
          !document.querySelector("#draft-undo").disabled &&
          !document.querySelector('#draft-atom option[value="atom:0"]') &&
          !document.querySelector("#draft-guard").open,
      ),
    );
    await click("#draft-discard");
  }
}

// Exercise the same files on both revisions without guiding any reader.
async function receiveReview({ page, check, previous, load, save, output }) {
  await page.waitForFunction(() => !!window.workspaceExample);
  for (const name of ["a.json", "b.json"]) {
    const path = join(previous, name);
    const pair = JSON.parse(readFileSync(path, "utf8"));
    await page.evaluate(
      () => (document.querySelector("#status").textContent = ""),
    );
    await load("#open-file", path);
    await page.waitForFunction(() => {
      const status = document.querySelector("#status").textContent;
      if (status === "The workspace could not be opened.") throw Error(status);
      return status === "Workspace opened.";
    });
    const current = await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      return {
        ready:
          !molecular.state.selection &&
          !interaction.state.selection &&
          !interaction.state.accepted.pageVerifiedByHost &&
          !!document.querySelector(
            '[data-workspace-relationship="independent"]',
          ),
        visible: interaction.inspect().display.visibleOccurrenceIndices,
      };
    });
    check(name + "_independent_unselected_unverified", current.ready);
    check(
      name + "_start_filter",
      isDeepStrictEqual(
        current.visible,
        pair.interaction.filter.occurrenceIndices,
      ),
    );
    await save("#save", name);
    check(
      name + "_both_sources_preserved",
      isDeepStrictEqual(
        JSON.parse(readFileSync(join(output, name), "utf8")),
        pair,
      ),
    );
  }
}

export const systemJourneys = new Map([
  ["systems", receiveCatalogue],
  ["structures", receiveStructures],
  ["molecules", receiveMolecules],
  ["links", receiveLinks],
  ["pairs", receivePairs],
  ["presence", receivePresence],
  ["interface", receiveInterface],
  ["locate", receiveLocator],
  ["contact", receiveContact],
  ["round-trip", receiveRoundTrip],
  ["contacts", receiveContacts],
  ["notes", receiveNotes],
  ["notes-open", reopenNotes],
  ["focus", receiveFocus],
  ["draft-profile", receiveDraftProfile],
  ["draft-profile-open", reopenDraftProfile],
  ["draft-refusals", receiveDraftRefusals],
  ["page-timings", receivePageTimings],
  ["comparison", receiveComparison],
  ["review", receiveReview],
  ["detail", receiveDetail],
  ["annotations", receiveAnnotations],
  ["annotations-open", reopenAnnotations],
  ["viewer", receiveViewer],
  ["session", writeSession],
  ["session-open", openSession],
  ["session-order", reopenSorted],
  ["session-rebuild", rebuildSession],
  ["session-lifetime", receiveLifetime],
]);

if (import.meta.main) {
  const { positionals, display } = browserDisplayArgs();
  const [site, output, previous] = positionals
    .slice(0, 3)
    .map((s) => resolve(s));
  const journey = systemJourneys.get(positionals[3] ?? "systems");
  if (!journey) throw Error("Unknown system journey.");
  if (!previous) {
    await receiveBrowserExample({
      ...display,
      site,
      output,
      kind: "workspace-example",
      async receive({ page, check }) {
        await page.waitForFunction(() => !!window.workspaceExample);
        await page.locator("#systems > summary").click();
        check(
          "no_host_explains_unavailability",
          (await page.locator("#system-file").isHidden()) &&
            (await page.locator("#system-hint").textContent()).includes(
              "no Python host",
            ),
        );
        await page.locator("#show-examples").click();
        await page.locator("#open-example").click();
        await page.waitForFunction(
          () =>
            document.querySelector("#status").textContent ===
            "Workspace opened.",
        );
        check(
          "no_host_keeps_prepared_views",
          await page.locator("#save").isEnabled(),
        );
        // A snapshots-only site may already contain the comparison gallery.
        // Its shortcuts submit the same selection as the Examples menu.
        const shortcuts = page.locator("#quick-start button");
        const expected = await page.evaluate(() =>
          ["1brs-asp", "1iep-sti", "interface", "ligand"]
            .filter((key) => Object.hasOwn(workspaceExample.samples, key))
            .slice(0, 3),
        );
        check(
          "no_host_prepared_shortcuts",
          (await shortcuts.count()) === expected.length,
        );
        for (const [i, key] of expected.entries()) {
          await page.reload();
          await page.waitForFunction(() => !!window.workspaceExample);
          await shortcuts.nth(i).click();
          await page.waitForFunction(() => {
            const status = document.querySelector("#status").textContent;
            return (
              status === "Workspace opened." ||
              !!document.querySelector("#open-problem").textContent
            );
          });
          const { selected, source, opened } = await page.evaluate((key) => {
            const { samples, workspace } = workspaceExample;
            return {
              selected: document.querySelector("#sample").value,
              source: samples[key],
              opened: document.querySelector("#open-problem").textContent
                ? null
                : workspace.exportSnapshot(),
            };
          }, key);
          check(
            "no_host_shortcut_" + key,
            selected === key && isDeepStrictEqual(opened, source),
          );
        }
      },
    });
  } else
    await withLoopbackExample(site, (loopbackUrl) =>
      receiveBrowserExample({
        ...display,
        site,
        output,
        kind: "workspace-example",
        loopbackUrl,
        async receive(ctx) {
          const { page } = ctx;
          const click = workspaceClick(page, (s) => page.locator(s).click());
          await journey({
            ...ctx,
            click,
            previous,
            load: (s, path) => page.locator(s).setInputFiles(path),
            save: async (s, name) => {
              const [download] = await Promise.all([
                page.waitForEvent("download"),
                click(s),
              ]);
              await download.saveAs(join(output, name));
              return download.suggestedFilename();
            },
          });
        },
      }),
    );
}
