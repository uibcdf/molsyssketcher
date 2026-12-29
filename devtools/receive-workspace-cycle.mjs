import { isDeepStrictEqual } from "node:util";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import {
  workspaceClick,
  workspaceKeys,
  receiveWorkspaceLinks,
} from "./workspace-journeys.mjs";
import { receiveImports } from "./receive-workspace-providers.mjs";

export async function receiveCycle({
  page,
  check,
  output,
  click,
  load,
  save,
  previous,
  verified,
}) {
  const status = (value) =>
    page.waitForFunction(
      (value) => document.querySelector("#status").textContent === value,
      value,
    );
  await page.waitForFunction(() => !!window.workspaceExample);
  const pair = async (key) => {
    await page.evaluate((key) => {
      document.querySelector("#sample").value = key;
    }, key);
    await click("#open-example");
    await status("Workspace opened.");
    await page.waitForFunction(
      (key) =>
        workspaceExample.workspace.views.interaction.state.accepted.document
          .id === workspaceExample.samples[key].interaction.document.id,
      key,
    );
  };
  const figure = async (panel, name) =>
    save("#" + panel + "-svg", name + ".svg");
  const same = async (key) => {
    const { actual, expected } = await page.evaluate(
      (key) => ({
        actual: workspaceExample.workspace.exportSnapshot(),
        expected: workspaceExample.samples[key],
      }),
      key,
    );
    return isDeepStrictEqual(actual, expected);
  };
  const select = () =>
    page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      const current = interaction.state.accepted.scene;
      interaction.setSelection(current.incidences[0].id, current.generation);
      molecular.setSelection(
        {
          kind: "atom",
          semanticId: molecular.state.accepted.scene.atoms[0].semanticId,
        },
        molecular.state.accepted.scene.generation,
      );
    });
  async function openSaved(path) {
    await page.evaluate(() => {
      window.beforeFile = workspaceExample.workspace.views;
    });
    await load("#open-file", path);
    await page.waitForFunction(
      () => workspaceExample.workspace.views !== window.beforeFile,
    );
    await page.evaluate(() => delete window.beforeFile);
  }
  if (previous) {
    await openSaved(join(previous, "workspace.json"));
    await status("Workspace opened.");
    check(
      "new_process_restores_pair_and_no_session_pin",
      (await same("1brs-asp")) &&
        (await page.evaluate(
          () =>
            !workspaceExample.workspace.views.molecular.state.selection &&
            document.querySelector("[data-return]").hidden,
        )),
    );
    await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      molecular.setSelection(
        { kind: "atom", semanticId: "OD1" },
        molecular.state.accepted.scene.generation,
      );
    });
    check(
      "reopened_od1_has_exact_negative_membership",
      await page.evaluate(() => {
        const rows = workspaceExample.workspace.matchingRoles;
        return (
          rows.length === 1 &&
          rows[0].member.role === "negative" &&
          rows[0].member.atoms.map((a) => a.atomId).join() === "CG,OD1,OD2"
        );
      }),
    );
    await figure("molecular", "asp");
    await figure("interaction", "ionic");
    await openSaved(join(previous, "missing.json"));
    await status("Workspace opened.");
    check("missing_mass_source_restored", await same("missing-mass"));
    await figure("molecular", "missing");
    await load("#open-file", join(previous, "molecular-draft.json"));
    await status("Draft opened.");
    check(
      "new_process_restores_historical_draft_pending_validation",
      (await same("ethanol-water")) &&
        (await page.evaluate(
          () =>
            !!document.querySelector('[data-draft-context="historical"]') &&
            document.querySelector("#draft-notice").innerText ===
              "No unsaved changes." &&
            document.querySelector("#draft-export-owner").disabled,
        )),
    );
    await figure("interaction", "historical");
    await click("#draft-validate");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await save("#save-active-draft", "molecular-draft.json");
    check(
      "revalidated_draft_file_exact",
      readFileSync(join(previous, "molecular-draft.json")).equals(
        readFileSync(join(output, "molecular-draft.json")),
      ),
    );
    return;
  }
  if (verified) {
    await openSaved(verified);
    await status("Workspace opened.");
    check(
      "schema_only_reopen_has_no_verifier_claim",
      (await same("1brs-bts")) &&
        (await page.evaluate(
          () =>
            !workspaceExample.workspace.views.interaction.state.accepted
              .pageVerifiedByHost &&
            document
              .querySelector("#verification")
              .innerText.startsWith("Schema checked"),
        )),
    );
  }
  await receiveImports({ page, check });
  await receiveWorkspaceLinks({ page, check, click });
  check(
    "unverified_figure_warns_in_print",
    await page.evaluate(() => {
      const svg =
        workspaceExample.workspace.views.interaction.exportFigureSvg();
      return new DOMParser()
        .parseFromString(svg, "image/svg+xml")
        .querySelector('[data-layer="figure-legend"]')
        .textContent.includes("Unverified page measurements");
    }),
  );
  await select();
  check(
    "expand_and_restore_keep_the_live_drawings_and_picks",
    await page.evaluate(() => {
      const layout = document.querySelector("#layout");
      const original = layout.value;
      const panels = [...document.querySelectorAll("[data-workspace-panel]")];
      const views = workspaceExample.workspace.views;
      const before = panels.map((p) => views[p.dataset.workspacePanel].state);
      for (const panel of panels) {
        const button = panel.querySelector("[data-expand]");
        button.focus();
        button.click();
        const figure = panel
          .querySelector(":scope > svg")
          .getBoundingClientRect();
        const inspector = panel
          .querySelector(":scope > fieldset")
          .getBoundingClientRect();
        if (
          !figure.width ||
          layout.value !== panel.dataset.workspacePanel ||
          !inspector.width ||
          (innerWidth >= 1080 && inspector.left < figure.right - 1) ||
          button.textContent !== "Both views"
        )
          return false;
        button.click();
        if (layout.value !== original || button !== document.activeElement)
          return false;
      }
      return (
        panels.length === 2 &&
        panels.every((p, i) => {
          const state = views[p.dataset.workspacePanel].state;
          return (
            p.clientWidth &&
            state.accepted === before[i].accepted &&
            state.selection &&
            state.selection === before[i].selection &&
            state.viewport === before[i].viewport
          );
        })
      );
    }),
  );
  await click("#show-layout");
  check(
    "layouts_preserve_live_cameras_picks_and_keyboard_focus",
    await page.evaluate(async () => {
      const q = (s) => document.querySelector(s);
      const views = Object.values(workspaceExample.workspace.views);
      const before = views.map((v) => v.state);
      function set(id, value) {
        const control = q(id);
        control.focus();
        if (control.type === "checkbox") control.checked = value;
        else control.value = value;
        control.dispatchEvent(new Event("input", { bubbles: true }));
        return control === document.activeElement;
      }
      const pane = (name) =>
        q("[data-workspace-panel=" + name + "] > svg").getBoundingClientRect();
      if (!set("#layout", "split")) return false;
      const initial = pane("molecular").width;
      if (!set("#split", "63") || pane("molecular").width <= initial)
        return false;
      for (const value of ["interaction", "molecular", "stacked", "split"]) {
        if (!set("#layout", value)) return false;
        const a = pane("molecular"),
          b = pane("interaction");
        if (
          (a.width === 0) !== (value === "interaction") ||
          (b.width === 0) !== (value === "molecular")
        )
          return false;
        if (value === "stacked" && b.top <= a.bottom) return false;
        if (
          value === "split" &&
          (a.right >= b.left || a.height < 330 || b.height < 330)
        )
          return false;
      }
      set("#compact", true);
      for (const name of ["interaction", "molecular"]) {
        set("#active-pane", name);
        const fields = [
          ...document.querySelectorAll("[data-workspace-panel] > fieldset"),
        ].filter((f) => f.getClientRects().length);
        if (
          fields.length !== 1 ||
          fields[0].parentElement.dataset.workspacePanel !== name
        )
          return false;
      }
      set("#compact", false);
      set("#split", "42");
      await new Promise((done) => setTimeout(done, 100));
      return views.every(
        (v, i) =>
          v.state.accepted === before[i].accepted &&
          v.state.viewport === before[i].viewport &&
          v.state.selection === before[i].selection,
      );
    }),
  );
  await click("#show-layout");
  const bad = join(output, "invalid.json");
  writeFileSync(bad, '{"schemaVersion":99}');
  await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const before = Object.values(workspace.views).map((v) => v.state);
    window.sameViews = () =>
      Object.values(workspace.views).every(
        (v, i) =>
          v.state.accepted === before[i].accepted &&
          v.state.selection === before[i].selection,
      );
  });
  await load("#open-file", bad);
  await status("The workspace could not be opened.");
  check("refusal_keeps_two_selections", await page.evaluate(() => sameViews()));
  for (let i = 0; i < 3; i++) {
    await pair("1brs-bts");
    await pair("1iep-bts");
    await select();
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const v = workspace.views.interaction;
      const { scene } = v.state.accepted;
      v.setSelection(
        scene.incidences.find(
          (i) => i.member.role === "acceptor" && i.member.occurrenceIndex === 3,
        ).id,
        scene.generation,
      );
    });
    await click("[data-follow-role]");
    await page.waitForFunction(
      () =>
        workspaceExample.workspace.views.molecular.state.selection
          ?.semanticId === "atom:4",
    );
    check(
      "swap_" + i + "_restores_both_picks",
      (await same("1iep-sti")) &&
        (await page.evaluate(
          () =>
            workspaceExample.workspace.selectedRole.member.occurrenceIndex ===
            3,
        )),
    );
  }
  await pair("1brs-bts");
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    const { scene } = v.state.accepted;
    v.setSelection(
      scene.incidences.find((i) => i.member.role === "negative").id,
      scene.generation,
    );
  });
  await click('[data-role-atom="OD1"]');
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.molecular.state.selection?.semanticId ===
      "OD1",
  );
  await save("#save", "workspace.json");
  check("saved_asp_pair_matches_owner_reference", await same("1brs-asp"));
  await pair("missing-mass");
  await save("#save", "missing.json");
  await pair("ethanol-water");
  await click("#draft-start");
  await page.waitForFunction(
    () => document.querySelector('#draft-atom option[value="atom:0"]') !== null,
  );
  await page.evaluate(() => {
    const atom = document.querySelector("#draft-atom");
    atom.value = "atom:0";
    atom.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("#draft-remove-atom");
  await page.waitForFunction(
    () => !!document.querySelector('[data-draft-context="historical"]'),
  );
  check(
    "editing_keeps_open_json_and_save_draft_above_the_fold",
    await page.evaluate(() => {
      const get = (id) => document.getElementById(id);
      get("draft-tools").scrollIntoView({ block: "center" });
      return (
        get("draft-notice").innerText === "Unsaved draft changes." &&
        get("save").innerText === "Save workspace (no edits)" &&
        get("molecular-svg").textContent === "Export original molecule SVG" &&
        ["save-active-draft", "draft-save", "draft-guard-save"].every(
          (id) => get(id).textContent === "Save draft with both views",
        ) &&
        ["open-file", "save-active-draft"].every((id) => {
          const el = get(id);
          const { x, y, width, height } = el.getBoundingClientRect();
          return (
            !el.disabled &&
            width > 0 &&
            height > 0 &&
            (!matchMedia("(min-width: 1024px) and (min-height: 640px)")
              .matches ||
              document.elementFromPoint(x + width / 2, y + height / 2) === el)
          );
        })
      );
    }),
  );
  if (page.setViewportSize)
    await page.screenshot({ path: join(output, "editing.png") });
  // Both long save labels wrap above Export. Tab must scroll the menu
  // itself when the remaining space cannot hold every file action.
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const key = workspaceKeys(channel);
  await channel.send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 320,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.evaluate(() => {
    scrollTo(0, 0);
    document.querySelector("#show-figures").focus();
  });
  await key("Enter", 13);
  for (const target of [
    "molecular-svg",
    "interaction-svg",
    "measurements",
    "participants",
  ]) {
    await key("Tab", 9);
    check(
      "short_menu_keyboard_" + target,
      await page.evaluate((target) => {
        const button = document.activeElement;
        const { x, y, width, height } = button.getBoundingClientRect();
        const menu = document
          .querySelector("#figure-tools")
          .getBoundingClientRect();
        return (
          innerWidth === 360 &&
          innerHeight === 320 &&
          menu.top >= 0 &&
          menu.bottom <= innerHeight &&
          (button.dataset.csv ?? button.id) === target &&
          document.elementFromPoint(x + width / 2, y + height / 2) === button
        );
      }, target),
    );
  }
  await key("Escape", 27);
  await channel.send("Emulation.clearDeviceMetricsOverride");
  await save("#save-active-draft", "molecular-draft.json");
  check("saved_draft_keeps_historical_context", await same("ethanol-water"));
  check(
    "dispose_releases_drawings_and_measurement_hosts",
    await page.evaluate(async () => {
      const { workspace } = workspaceExample;
      const { molecular, interaction } = workspace.views;
      workspace.dispose();
      await Promise.resolve();
      return (
        molecular.state.lifecycle === "disposed" &&
        interaction.state.lifecycle === "disposed" &&
        !document.querySelector(
          "[data-molsyssketcher-workspace],[data-molsyssketcher-measurement]",
        )
      );
    }),
  );
}

if (import.meta.main) {
  const [site, root, verified, forward] = process.argv.slice(2);
  const kind = "workspace-example";
  if (!root || existsSync(root)) throw Error("Choose a fresh cycle directory.");
  mkdirSync(root, { mode: 0o700 });
  await withLoopbackExample(resolve(site), async (loopbackUrl) => {
    const run = async (options = {}) => {
      for (const part of ["write", "reopen"]) {
        const output = resolve(root, part);
        await receiveBrowserExample({
          site,
          output,
          kind,
          loopbackUrl,
          ...options,
          receive: async ({ page, check }) => {
            const click = workspaceClick(page, (s) => page.locator(s).click());
            const save = async (selector, name) => {
              const [download] = await Promise.all([
                page.waitForEvent("download"),
                click(selector),
              ]);
              await download.saveAs(join(output, name));
            };
            const load = (selector, path) =>
              page.locator(selector).setInputFiles(path);
            await receiveCycle({
              page,
              check,
              click,
              save,
              load,
              output,
              verified,
              previous: part === "reopen" ? resolve(root, "write") : null,
            });
          },
        });
      }
    };
    if (!forward) return run();
    const { withForward } = await import("./workspace-forward.mjs");
    if (forward !== "--forwarded")
      throw Error("Use --forwarded for the local port relay.");
    return withForward(loopbackUrl, run);
  });
}
