import { workspaceClick } from "./workspace-journeys.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";

export async function receiveStart({
  page,
  check,
  output,
  click,
  load,
  save,
  desktop,
}) {
  const ready = () => page.waitForFunction(() => !!window.workspaceExample);
  const status = (value) =>
    page.waitForFunction(
      (value) => document.querySelector("#status").textContent === value,
      value,
    );
  const json = (name) => JSON.parse(readFileSync(join(output, name)));
  const file = (name, data) => {
    const path = join(output, name);
    writeFileSync(path, JSON.stringify(data) + "\n");
    return path;
  };
  const open = async (name, expected) => {
    await page.evaluate(
      () => (document.querySelector("#status").textContent = ""),
    );
    await load("#open-file", join(output, name));
    await status(expected);
  };
  const visible = (pane) =>
    page.evaluate((pane) => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      const enabled = (id) => !document.getElementById(id).disabled;
      const shown = (id) =>
        !!document.getElementById(id).getClientRects().length;
      const populated = (key) => pane === key || pane === "both";
      return (
        shown("show-examples") &&
        shown("show-layout") === (pane === "both") &&
        shown("show-figures") === !!pane &&
        shown("save") === !!pane &&
        shown("verification") === populated("interaction") &&
        !document.getElementById("interaction-figure-scope").hidden ===
          populated("interaction") &&
        [molecular, interaction].every((view, i) => {
          const key = i === 0 ? "molecular" : "interaction";
          const root = document.querySelector(
            "[data-workspace-panel=" + key + "]",
          );
          return (
            !!view.state.accepted === populated(key) &&
            !!root.querySelector(":scope > svg")?.getClientRects().length ===
              populated(key) &&
            !!root.querySelector(":scope > fieldset") === populated(key) &&
            enabled(key + "-svg") === populated(key)
          );
        }) &&
        enabled("save") === !!pane
      );
    }, pane);
  const prepare = async (data) => {
    await page.evaluate((data) => {
      document.querySelector("#import-tools").open = true;
      document.querySelector("#source-text").value = data;
    }, data);
    await click("#import-submit");
    await page.waitForFunction(
      () => !document.querySelector("#import-submit").disabled,
    );
  };
  const edit = async () => {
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
  };
  const dirty = () =>
    page.evaluate(
      () =>
        !document.querySelector("#draft-undo").disabled &&
        !document.querySelector('#draft-atom option[value="atom:0"]'),
    );
  await ready();
  check(
    "empty_has_no_accepted_source_drawing_inspector_or_export",
    await visible(null),
  );
  await page.screenshot({ path: join(output, "start.png") });
  await prepare("C(");
  check("refused_first_import_stays_empty", await visible(null));
  await prepare("CCO");
  await status("Molecule prepared.");
  check("direct_import_fills_only_molecule", await visible("molecular"));
  await save("#save", "molecular.json");
  await save("#molecular-svg", "molecular.svg");
  const molecule = json("molecular.json");
  check(
    "single_molecule_files",
    molecule.kind === "molecular-view-snapshot" &&
      !("interaction" in molecule) &&
      molecule.document.original.data === "CCO" &&
      readFileSync(join(output, "molecular.svg"), "utf8").includes("<svg"),
  );
  await prepare("C(");
  check(
    "invalid_import_keeps_single_molecule",
    isDeepStrictEqual(
      molecule,
      await page.evaluate(() =>
        workspaceExample.workspace.views.molecular.exportSnapshot(),
      ),
    ),
  );
  await edit();
  check(
    "molecular_draft_has_separate_saves_and_visible_state",
    await page.evaluate(() => {
      const get = (id) => document.getElementById(id);
      return (
        get("draft-notice").innerText === "Unsaved draft changes." &&
        get("save").innerText === "Save original molecule" &&
        get("molecular-svg").textContent === "Export original molecule SVG" &&
        get("export-tables").hidden &&
        ["save-active-draft", "draft-save", "draft-guard-save"].every(
          (id) => get(id).textContent === "Save draft with molecule",
        ) &&
        ["save-active-draft", "open-file", "draft-notice"].every(
          (id) => !!get(id).getClientRects().length,
        )
      );
    }),
  );
  let prompts = 0;
  if (desktop) {
    await desktop("close", "Cancel");
    check("close_cancel_keeps_edits", await dirty());
    await desktop("reload", "Cancel");
    check("reload_cancel_keeps_edits", await dirty());
    await load("#save-active-draft", join(output, "failure.json"));
    await page.waitForFunction(() =>
      document
        .querySelector("#draft-save-state")
        .textContent.includes("could not be saved"),
    );
    await desktop("close", "Cancel");
    check("failed_write_still_protected", await dirty());
  } else {
    const attempt = async (accept) => {
      const dialog = page.waitForEvent("dialog");
      await page.evaluate(() => {
        setTimeout(() => location.reload(), 0);
      });
      const prompt = await dialog;
      if (prompt.type() !== "beforeunload")
        throw Error("Expected a navigation prompt.");
      ++prompts;
      if (accept) await prompt.accept();
      else await prompt.dismiss();
    };
    await attempt(false);
    check("native_prompt_cancel_keeps_edits", await dirty());
    await save("#save-active-draft", "molecular-draft.json");
    await page.waitForFunction(() =>
      document
        .querySelector("#draft-save-state")
        .textContent.includes("Download requested"),
    );
    const loaded = page.waitForEvent("load");
    await attempt(true);
    await loaded;
    check("requested_download_still_protected", prompts === 2);
    page.on("dialog", async (dialog) => {
      ++prompts;
      await dialog.dismiss();
    });
  }
  const cleanReload = async () => {
    if (desktop) await desktop("reload", "clean");
    else await page.reload();
    await ready();
  };
  if (desktop) {
    await save("#save-active-draft", "molecular-draft.json");
    await page.waitForFunction(() =>
      document
        .querySelector("#draft-save-state")
        .textContent.startsWith("Draft saved."),
    );
    await cleanReload();
  }
  await ready();
  const draft = json("molecular-draft.json");
  check(
    "reload_clears_session_saved_draft_contains_only_exact_source",
    (await visible(null)) &&
      draft.kind === "molecular-view-draft" &&
      isDeepStrictEqual(draft.molecular, molecule) &&
      draft.draft.graph.atoms.length === 2,
  );
  check(
    "one_json_picker_for_saved_views_and_drafts",
    await page.evaluate(
      () =>
        document.querySelectorAll("#open-tools input[type=file]").length ===
          1 &&
        document.querySelector("#start-hint").innerText.includes("drafts"),
    ),
  );
  const refused = "The workspace could not be opened.";
  // A filename carries no authority. Retry the same path after a refused open.
  file("work.json", { ...draft, schemaVersion: 99 });
  await open("work.json", "The draft could not be opened.");
  check(
    "unsupported_draft_has_no_source_fallback",
    (await visible(null)) &&
      (await page.evaluate(() =>
        document
          .querySelector("#open-problem")
          .innerText.includes("Unsupported file version"),
      )),
  );
  file("work.json", draft);
  await open("work.json", "Draft opened.");
  check(
    "recover_single_draft_without_revalidating",
    (await visible("molecular")) &&
      (await page.evaluate(
        () =>
          !document.querySelector("#draft-tools").hidden &&
          !document.querySelector("#open-problem").textContent &&
          !document.querySelector('#draft-atom option[value="atom:0"]') &&
          document.querySelector("#draft-export-owner").disabled &&
          document.querySelector("#draft-notice").innerText ===
            "No unsaved changes." &&
          document
            .querySelector("#draft-save-state")
            .textContent.startsWith("No unsaved changes."),
      )),
  );
  await cleanReload();
  check(
    "clean_recovered_draft_reloads_without_prompt",
    (await visible(null)) && (desktop ? true : prompts === 2),
  );
  const pair = await page.evaluate(() => workspaceExample.samples.interface);
  file("previous.json", pair);
  file("page.json", pair.interaction);
  file("bad.json", { ...pair.interaction, schemaVersion: 99 });
  await open("page.json", "Diagram opened.");
  check("diagram_first", await visible("interaction"));
  await save("#save", "interaction.json");
  await save("#interaction-svg", "interaction.svg");
  check(
    "single_diagram_files",
    isDeepStrictEqual(json("interaction.json"), pair.interaction) &&
      readFileSync(join(output, "interaction.svg"), "utf8").includes("<svg"),
  );
  await page.evaluate(() => {
    const view = workspaceExample.workspace.views.interaction;
    const { scene } = view.state.accepted;
    view.setSelection(scene.incidences[0].id, scene.generation);
    const { selection, accepted } = view.state;
    window.sameDrawing = () =>
      view === workspaceExample.workspace.views.interaction &&
      view.state.selection === selection &&
      view.state.accepted === accepted;
  });
  await open("bad.json", "The workspace could not be opened.");
  check(
    "refused_diagram_keeps_selection",
    (await visible("interaction")) &&
      (await page.evaluate(() => sameDrawing())),
  );
  // Legal trailing whitespace isolates file byte limits from graph limits.
  // Reuse a misleading name for both formats and both refusal paths.
  const padded = async (data, bytes, expected) => {
    const text = JSON.stringify(data);
    const name = "copy-of-draft.json";
    writeFileSync(
      join(output, name),
      text + " ".repeat(bytes - Buffer.byteLength(text)),
    );
    await open(name, expected);
  };
  for (const [data, size] of [
    [molecule, 6_500_001],
    [draft, 6_600_001],
  ]) {
    await padded(data, size, refused);
    check(
      "refuse_above_" + (size - 1) + "_before_replacement",
      (await visible("interaction")) &&
        (await page.evaluate(
          () =>
            sameDrawing() &&
            document
              .querySelector("#open-problem")
              .innerText.includes("limits"),
        )),
    );
  }
  await padded(draft, 6_600_000, "Draft opened.");
  check(
    "single_draft_at_limit_keeps_selected_diagram",
    await page.evaluate(
      () =>
        sameDrawing() &&
        !document.querySelector("#draft-tools").hidden &&
        !document.querySelector('#draft-atom option[value="atom:0"]') &&
        document.querySelector("#draft-export-owner").disabled,
    ),
  );
  await padded(molecule, 6_500_000, "Molecule opened.");
  check(
    "source_named_like_a_draft_at_limit_retains_live_diagram",
    (await visible("both")) &&
      (await page.evaluate(
        () => sameDrawing() && document.querySelector("#draft-tools").hidden,
      )) &&
      isDeepStrictEqual(
        molecule,
        await page.evaluate(() =>
          workspaceExample.workspace.views.molecular.exportSnapshot(),
        ),
      ),
  );
  await cleanReload();
  await open("interaction.json", "Diagram opened.");
  const target = await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const view = workspace.views.interaction;
    const { scene } = view.state.accepted;
    for (const { id } of scene.incidences) {
      view.setSelection(id, scene.generation);
      const role = workspace.selectedRole;
      if (role?.kind !== "prepared") continue;
      const { selection } = view.state;
      window.sameRole = () => view.state.selection === selection;
      return { document: role.parent.molecule, atom: role.atoms[0].id };
    }
    throw Error("The prepared role control is missing.");
  });
  await click("[data-follow-role]");
  await page.waitForFunction(
    (atom) =>
      workspaceExample.workspace.views.molecular.state.selection?.semanticId ===
      atom,
    target.atom,
  );
  check(
    "follow_prepared_role_opens_first_molecular_view",
    (await visible("both")) &&
      (await page.evaluate(() => sameRole())) &&
      isDeepStrictEqual(
        target.document,
        await page.evaluate(
          () =>
            workspaceExample.workspace.views.molecular.state.accepted.document,
        ),
      ),
  );
  await open("previous.json", "Workspace opened.");
  check(
    "original_two_view_snapshot_exact",
    isDeepStrictEqual(
      pair,
      await page.evaluate(() => workspaceExample.workspace.exportSnapshot()),
    ),
  );
  // Each file fits on its own. Exercise both aggregate limits and both
  // opening orders without raising the input budget for ordinary files.
  for (const kind of ["text", "nodes"]) {
    await cleanReload();
    const large = structuredClone(molecule);
    const diagram = structuredClone(pair.interaction);
    large.document.provider.options.test =
      kind === "text" ? "x".repeat(900_000) : Array(90_000).fill(0);
    diagram.document.page.native.page.parameters.test =
      kind === "text" ? "x".repeat(120_000) : Array(12_000).fill(0);
    file(kind + "-molecule.json", large);
    file(kind + "-page.json", diagram);
    const sources = [
      [kind + "-molecule.json", "Molecule opened."],
      [kind + "-page.json", "Diagram opened."],
    ];
    if (kind === "nodes") sources.reverse();
    for (const args of sources) await open(...args);
    await edit();
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      molecular.setSelection(
        { kind: "atom", semanticId: "atom:0" },
        molecular.state.accepted.scene.generation,
      );
      const { scene } = interaction.state.accepted;
      interaction.setSelection(scene.incidences[0].id, scene.generation);
      const picks = [molecular.state.selection, interaction.state.selection];
      const before = [molecular.state.accepted, interaction.state.accepted];
      window.recoveryPicks = () =>
        picks.every(Boolean) &&
        workspaceExample.workspace.views.molecular === molecular &&
        workspaceExample.workspace.views.interaction === interaction &&
        molecular.state.accepted === before[0] &&
        interaction.state.accepted === before[1] &&
        molecular.state.selection === picks[0] &&
        interaction.state.selection === picks[1];
    });
    const invalid = await page.evaluate(
      () => workspaceExample.samples["1brs-bts"],
    );
    if (kind === "text") {
      // Use the actual saved views and draft. Adding a second member to
      // the file must fail before the dirty-draft or source dialog opens.
      for (const [name, original, field] of [
        ["molecule", molecule, "kind"],
        ["diagram", pair.interaction, "schemaVersion"],
        ["workspace", pair, "molecular"],
        ["draft", draft, "nextAtom"],
      ]) {
        const key = JSON.stringify(field) + ":";
        const text = JSON.stringify(original);
        const repeated = text.replace(key, key + "null,\n" + key);
        assert.notEqual(repeated, text);
        assert.deepEqual(JSON.parse(repeated), original);
        const filename = "repeated-" + name + ".json";
        writeFileSync(join(output, filename), repeated);
        await open(filename, refused);
        check(
          "repeated_" + name + "_keeps_modified_draft_and_both_picks",
          (await dirty()) &&
            (await page.evaluate(
              (field) =>
                recoveryPicks() &&
                !document.querySelector("#draft-guard").open &&
                document
                  .querySelector("#open-problem")
                  .innerText.includes(
                    "“" + field + "” in the file at line 2, column 1",
                  ),
              field,
            )),
        );
      }
    }
    const native = invalid.interaction.document.page.native;
    if (kind === "text") native.evaluationScope.universe_indices = [];
    else {
      native.page.atom_source_indices[17] = native.page.atom_source_indices[16];
      invalid.interaction.document.page.correspondence.atoms.find(
        (a) => a.index === 17,
      ).sourceIndex = native.page.atom_source_indices[16];
    }
    for (const [name, data] of [
      ["single", invalid.interaction],
      ["pair", invalid],
    ]) {
      const reason = kind === "text" ? "scope" : "map";
      const invalidFile = reason + "-" + name + ".json";
      file(invalidFile, data);
      await open(invalidFile, "The workspace could not be opened.");
      check(
        reason + "_" + name + "_refusal_preserves_modified_draft_and_picks",
        (await dirty()) &&
          (await page.evaluate(
            () =>
              recoveryPicks() && !document.querySelector("#draft-guard").open,
          )),
      );
    }
    await click("#save");
    check(
      kind + "_separate_save_offered",
      await page.evaluate(
        () =>
          !document.querySelector("#save-recovery").hidden &&
          document
            .querySelector("#save-problem")
            .textContent.includes("combined file limit"),
      ),
    );
    await click("#save-active-draft");
    await page.waitForFunction(() =>
      document
        .querySelector("#draft-save-state")
        .textContent.includes("too large"),
    );
    const prefix = kind + "-recovered-";
    await save(
      "#save-molecule-only",
      prefix + "molecular.json",
      "molecular.json",
    );
    await save(
      "#save-diagram-only",
      prefix + "interaction.json",
      "interaction.json",
    );
    await save(
      "#save-draft-only",
      prefix + "molecular-draft.json",
      "molecular-draft.json",
    );
    const recovered = json(prefix + "molecular-draft.json");
    check(
      kind + "_separate_files_preserve_graph_and_picks",
      isDeepStrictEqual(json(prefix + "molecular.json"), large) &&
        isDeepStrictEqual(json(prefix + "interaction.json"), diagram) &&
        recovered.kind === "molecular-view-draft" &&
        isDeepStrictEqual(recovered.molecular, large) &&
        recovered.draft.graph.atoms.length === 2 &&
        (await dirty()) &&
        (await page.evaluate(() => recoveryPicks())),
    );
    await click("#draft-discard");
    await cleanReload();
    await open(prefix + "molecular-draft.json", "Draft opened.");
    await open(prefix + "interaction.json", "Diagram opened.");
    check(
      kind + "_separate_files_reopen",
      (await visible("both")) &&
        (await page.evaluate(
          () =>
            !document.querySelector("#draft-tools").hidden &&
            !document.querySelector('#draft-atom option[value="atom:0"]') &&
            document.querySelector("#save-recovery").hidden,
        )),
    );
    await open("previous.json", "Workspace opened.");
    await save("#save", prefix + "workspace.json", "workspace.json");
    check(
      kind + "_normal_pair_after_recovery",
      isDeepStrictEqual(json(prefix + "workspace.json"), pair),
    );
  }
  await cleanReload();
  await page.evaluate(() => {
    document.querySelector("#sample").value = "ethanol-water";
    document.querySelector("#example-scope").value = "molecular";
  });
  await click("#open-example");
  await status("Molecule opened.");
  await edit();
  await load("#open-file", join(output, "molecular.json"));
  await page.waitForFunction(() => document.querySelector("#draft-guard").open);
  await click("#draft-guard-cancel");
  await status("Opening canceled.");
  check(
    "cancel_single_source_replacement_keeps_draft",
    (await visible("molecular")) && (await dirty()),
  );
  await page.evaluate(
    () => (document.querySelector("#example-scope").value = "interaction"),
  );
  await click("#open-example");
  await status("Diagram opened.");
  check(
    "attach_matching_diagram_preserves_modified_draft_and_marks_historical",
    (await visible("both")) &&
      (await dirty()) &&
      (await page.evaluate(
        () => !!document.querySelector('[data-draft-context="historical"]'),
      )),
  );
  if (desktop) await desktop("close", "Discard");
  else {
    await click("#draft-discard");
    await cleanReload();
    check(
      "explicit_discard_disarms_prompt",
      prompts === 2 && (await visible(null)),
    );
  }
}

if (import.meta.main) {
  const [site, output] = process.argv.slice(2).map((s) => resolve(s));
  await withLoopbackExample(site, (loopbackUrl) =>
    receiveBrowserExample({
      site,
      output,
      kind: "workspace-example",
      loopbackUrl,
      async receive(ctx) {
        const { page } = ctx;
        const click = workspaceClick(page, (s) => page.locator(s).click());
        await receiveStart({
          ...ctx,
          click,
          load: (s, path) => page.locator(s).setInputFiles(path),
          save: async (s, name, suggested = name) => {
            const [download] = await Promise.all([
              page.waitForEvent("download"),
              click(s),
            ]);
            if (download.suggestedFilename() !== suggested)
              throw Error(
                "Unexpected suggested name: " + download.suggestedFilename(),
              );
            await download.saveAs(join(output, name));
          },
        });
      },
    }),
  );
}
