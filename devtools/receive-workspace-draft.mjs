import { workspaceClick } from "./workspace-journeys.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const kind = "workspace-example";

export async function receiveWorkspaceDraft(
  { page, check, receipt, output, receiveDownload },
  send,
) {
  const click = workspaceClick(page, async (selector) => {
    const { x, y } = await page.evaluate((selector) => {
      const target = document.querySelector(selector);
      if (!target || target.disabled || !target.getClientRects().length)
        throw Error("The required editor control is unavailable.");
      target.scrollIntoView({ block: "center" });
      const box = target.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }, selector);
    try {
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          buttons: type === "mousePressed" ? 1 : 0,
          clickCount: 1,
        });
    } catch (error) {
      throw Error(`Could not activate ${selector}. ${error.message}`, {
        cause: error,
      });
    }
  });
  const choose = (selector, value) =>
    page.evaluate(
      ({ selector, value }) => {
        const input = document.querySelector(selector);
        input.value = value;
        if (input.value !== value)
          throw Error("The draft target is unavailable.");
        input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { selector, value },
    );
  const status = (prefix) =>
    page.waitForFunction(
      (expected) =>
        document
          .querySelector("#draft-status")
          ?.textContent.startsWith(expected),
      prefix,
    );
  const validate = () => status("Draft validated by RDKit");
  const style = (id) =>
    page.evaluate(
      (id) =>
        document.querySelector(`[data-draft-preview] [data-bond-id="${id}"]`)
          ?.dataset.bondStyle ?? null,
      id,
    );
  async function download(selector, name) {
    const path = resolve(output, name);
    assert(!existsSync(path));
    if (receiveDownload) {
      await receiveDownload(() => click(selector), path, name);
    } else {
      await send("Page.setDownloadBehavior", {
        behavior: "allow",
        downloadPath: resolve(output),
      });
      await click(selector);
      const stop = Date.now() + 10_000;
      while (!existsSync(path) && Date.now() < stop) await delay(50);
      assert(existsSync(path), `The host did not save ${name}.`);
    }
    return path;
  }
  async function chooseFile(selector, path) {
    const { root } = await send("DOM.getDocument", { depth: 1 });
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }
  const guard = () =>
    page.waitForFunction(() => document.querySelector("#draft-guard").open);
  const guardStatus = (message) =>
    page.waitForFunction(
      (message) =>
        document
          .querySelector("#draft-guard-status")
          .textContent.startsWith(message),
      message,
    );
  async function openDraft(path, expected = "Draft opened.", discard = false) {
    await chooseFile("#open-file", path);
    if (discard) {
      await guard();
      await click("#draft-guard-discard");
    }
    await page.waitForFunction(
      (message) => document.querySelector("#status").textContent === message,
      expected,
    );
  }
  const isHistorical = () =>
    page.evaluate(() =>
      Boolean(
        document.querySelector(
          '[data-draft-context="historical"] [data-draft-context-note]:not([hidden])',
        ),
      ),
    );
  const workspaceText = () =>
    page.evaluate(() =>
      JSON.stringify(window.workspaceExample.workspace.exportSnapshot()),
    );
  const httpProvider = !(await page.evaluate(
    () => !!window.molsyssketcherDraftChannel,
  ));
  async function holdNextDraftReply(submitted = true) {
    await page.evaluate((submitted) => {
      delete window.releaseDraftReply;
      delete window.heldDraftReply;
      const original = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        const reply = await original(url, options);
        if (
          url !== "./prepare-draft" ||
          !!JSON.parse(options.body).graph !== submitted
        )
          return reply;
        window.fetch = original;
        const payload = await reply.text();
        window.heldDraftReply = JSON.parse(payload);
        return new Promise((done) => {
          window.releaseDraftReply = () =>
            done(new Response(payload, { status: reply.status }));
        });
      };
    }, submitted);
  }
  const releaseDraftReply = () =>
    page.evaluate(async () => {
      window.releaseDraftReply();
      await new Promise((done) => setTimeout(done, 20));
    });
  const draftDrawing = (includeAtomTarget = true) =>
    page.evaluate((includeAtomTarget) => {
      const svg = document.querySelector(
        "[data-draft-preview]:not([hidden]) svg",
      );
      if (!svg) return null;
      return {
        atoms: Array.from(svg.querySelectorAll("[data-atom-id]"), (atom) => ({
          id: atom.dataset.atomId,
          geometry: atom.outerHTML,
        })),
        bonds: svg.querySelector('[data-layer="chemical-bonds"]').innerHTML,
        selection: svg.querySelector('[data-layer="selection"]').innerHTML,
        ...(includeAtomTarget && {
          targetedAtom: document.querySelector("#draft-atom").value,
        }),
      };
    }, includeAtomTarget);
  async function historyDrawing(action, message) {
    await click(action);
    await status(message);
    return draftDrawing();
  }

  await page.waitForFunction(() => !!window.workspaceExample);
  await choose("#sample", "ethanol");
  await click("#open-example");
  await page.waitForFunction(
    () =>
      window.workspaceExample.workspace.views.molecular.state.accepted.document
        .id === "ethanol-draft",
  );
  const original = await page.evaluate(() => {
    const { workspace } = window.workspaceExample;
    const view = workspace.views.molecular;
    view.setSelection(
      { kind: "atom", semanticId: "atom:2" },
      view.state.accepted.scene.generation,
    );
    return JSON.stringify(workspace.exportSnapshot());
  });
  const selectedOxygen = () =>
    page.evaluate(
      () =>
        window.workspaceExample.workspace.views.molecular.state.selection
          .semanticId === "atom:2",
    );
  check(
    "opening_example_does_not_start_a_draft",
    await page.evaluate(
      () =>
        document.querySelector("#draft-tools").hidden &&
        document.querySelector("#draft-start").textContent === "Edit molecule",
    ),
  );
  await click("#draft-start");
  await status("Select an atom or bond on the drawing.");
  check(
    "source_oxygen_starts_clean_draft_at_the_same_atom",
    await page.evaluate(
      () =>
        document.activeElement === document.querySelector("#draft-atom") &&
        document.activeElement.value === "atom:2" &&
        document.querySelector("#draft-save-state").textContent ===
          "No unsaved changes.",
    ),
  );
  check(
    "source_rdkit_graph_is_available_in_the_workspace",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").options.length === 4 &&
        document.querySelector("#draft-bond").options.length === 3 &&
        window.workspaceExample.workspace.views.molecular.state.accepted
          .document.original.data === "CCO\n",
    ),
  );

  if (httpProvider) {
    await holdNextDraftReply();
    await choose("#draft-bond", "bond:0");
    await click('#draft-bond-order button[value="2"]');
    await page.waitForFunction(() => !!window.releaseDraftReply);
    check(
      "automatic_preparation_retires_old_drawing_and_exports",
      await page.evaluate(
        () =>
          document.querySelector("#draft-status").textContent ===
            "Validating with RDKit…" &&
          !document.querySelector("[data-draft-preview] svg") &&
          document.querySelector("#draft-export-owner").disabled &&
          document.querySelector("#draft-validate").disabled,
      ),
    );
    await click('#draft-bond-order button[value="1"]');
    await validate();
    await releaseDraftReply();
    check(
      "late_automatic_result_cannot_replace_newer_edit",
      (await style("bond:0")) === "single" &&
        (await page.evaluate(
          () =>
            document
              .querySelector("#draft-bond")
              .selectedOptions[0].textContent.endsWith("single") &&
            !document.querySelector("#draft-export-owner").disabled &&
            window.heldDraftReply.graph.bonds[0].order === 2,
        )),
    );
    await click("#draft-discard");
    await click("#draft-start");
    await status("Select an atom or bond on the drawing.");
  }

  await choose("#draft-bond", "bond:0");
  await click('#draft-bond-order button[value="2"]');
  await validate();
  check(
    "changing_bond_order_draws_the_native_double_bond",
    (await style("bond:0")) === "double",
  );
  receipt.provider = await page.evaluate(
    () => document.querySelector("#draft-status").textContent,
  );

  await choose("#draft-bond", "bond:1");
  await click('#draft-bond-order button[value="3"]');
  await status("RDKit could not validate");
  check(
    "a_native_valence_refusal_keeps_the_draft_and_original_selection",
    (await selectedOxygen()) &&
      (await page.evaluate(
        () =>
          document
            .querySelector("#draft-bond")
            .selectedOptions[0].textContent.endsWith("triple") &&
          document.querySelector("[data-draft-preview]").hidden &&
          document.querySelector("#draft-atom").options.length === 4,
      )),
  );

  await click('#draft-bond-order button[value="1"]');
  await validate();
  check(
    "correcting_valence_refreshes_the_draft",
    (await style("bond:1")) === "single" && (await selectedOxygen()),
  );
  await choose("#draft-atom", "atom:0");
  await click("#draft-remove-atom");
  await validate();
  check(
    "terminal_atom_removal_keeps_surviving_atom_and_bond_identifiers",
    await page.evaluate(
      () =>
        Array.from(
          document.querySelector("#draft-atom").options,
          ({ value }) => value,
        ).join(",") === ",atom:1,atom:2" &&
        Array.from(
          document.querySelector("#draft-bond").options,
          ({ value }) => value,
        ).join(",") === ",bond:1" &&
        Boolean(
          document.querySelector(
            '[data-draft-preview] [data-atom-id="atom:2"]',
          ),
        ),
    ),
  );

  await click("#draft-add summary");
  await choose("#draft-element", "N");
  await click("#draft-add-atom");
  await choose("#draft-partner", "atom:1");
  await click("#draft-add-bond");
  await validate();
  check(
    "adding_an_atom_and_bond_prepares_the_new_identifiers",
    (await style("draft-bond:1")) === "single" &&
      (await page.evaluate(() =>
        Boolean(
          document.querySelector(
            '[data-draft-preview] [data-atom-id="draft-atom:1"]',
          ),
        ),
      )),
  );
  await choose("#draft-bond", "draft-bond:1");
  await click("#draft-remove-bond");
  await validate();
  check(
    "removing_a_bond_keeps_its_atoms_in_the_draft",
    (await style("draft-bond:1")) === null &&
      (await page.evaluate(
        () =>
          Boolean(
            document.querySelector(
              '[data-draft-preview] [data-atom-id="draft-atom:1"]',
            ),
          ) && document.querySelector("#draft-atom").options.length === 4,
      )),
  );
  await page.screenshot({ path: `${output}/molecular-draft.png` });
  check(
    "editing_an_independent_molecule_leaves_the_interaction_scope_current",
    !(await isHistorical()),
  );

  await click("[data-pin]");
  await choose("[data-participants]", "0");
  await click("[data-visit]");
  await guard();
  await click("#draft-guard-cancel");
  check(
    "canceling_a_visit_preserves_the_editor_history_and_oxygen_selection",
    (await selectedOxygen()) &&
      (await workspaceText()) === original &&
      (await page.evaluate(
        () =>
          !document.querySelector("#draft-undo").disabled &&
          !document.querySelector("#draft-tools").hidden &&
          document.querySelector("[data-return]").hidden,
      )),
  );
  await click("#draft-discard");
  check(
    "discard_preserves_source_and_interaction_workspace",
    (await selectedOxygen()) &&
      (await page.evaluate(
        (before) =>
          document.activeElement === document.querySelector("#draft-start") &&
          document.querySelector("#draft-tools").hidden &&
          document.querySelector("[data-draft-preview]").hidden &&
          JSON.stringify(window.workspaceExample.workspace.exportSnapshot()) ===
            before,
        original,
      )),
  );

  if (httpProvider) {
    await holdNextDraftReply(false);
    await click("#draft-start");
    await page.waitForFunction(() => !!window.releaseDraftReply);
    await click("#draft-start");
    await releaseDraftReply();
    check(
      "cancel_opening_ignores_late_source_graph",
      (await selectedOxygen()) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-tools").hidden &&
            document.querySelector("#draft-start").textContent ===
              "Edit molecule",
        )),
    );
    await holdNextDraftReply(false);
  }
  await click("#draft-start");
  if (httpProvider) {
    await page.waitForFunction(() => !!window.releaseDraftReply);
    await page.evaluate(() => document.querySelector("#show-examples").focus());
    await releaseDraftReply();
  }
  await status("Select an atom or bond on the drawing.");
  if (httpProvider)
    check(
      "source_reply_respects_moved_focus",
      await page.evaluate(
        () =>
          document.activeElement === document.querySelector("#show-examples"),
      ),
    );
  check(
    "new_draft_drops_previous_edit_choices",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "atom:2" &&
        !document.querySelector("#draft-bond").value &&
        !document.querySelector("#draft-partner").value &&
        document.querySelector("#draft-element").value === "C" &&
        document.querySelector("#draft-order").value === "1",
    ),
  );
  await choose("#draft-atom", "atom:0");
  await click("#draft-remove-atom");
  // Change the selected role while the prompt is open. The earlier
  // decision cannot authorize a different target or discard the draft.
  async function selectRole(role) {
    await page.evaluate((role) => {
      const { interaction } = workspaceExample.workspace.views;
      const { scene } = interaction.state.accepted;
      const target = scene.incidences.find(
        ({ member }) => member.role === role,
      );
      interaction.setSelection(target.id, scene.generation);
    }, role);
  }
  await selectRole("leg_1_donor");
  await click("[data-follow-role]");
  await guard();
  await selectRole("leg_1_acceptor");
  await click("#draft-guard-discard");
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "The target changed. Choose it again.",
  );
  check(
    "a_changed_role_cannot_consume_the_draft_decision",
    (await selectedOxygen()) &&
      (await workspaceText()) === original &&
      (await page.evaluate(
        () =>
          !document.querySelector("#draft-undo").disabled &&
          !document.querySelector("#draft-tools").hidden &&
          document.querySelector("[data-return]").hidden &&
          workspaceExample.workspace.selectedRole.member.role ===
            "leg_1_acceptor",
      )),
  );
  await selectRole("leg_1_donor");
  await click("[data-follow-role]");
  await guard();
  await click("#draft-guard-discard");
  await page.waitForFunction(
    () => !document.querySelector("[data-return]").hidden,
  );
  check(
    "confirming_the_current_role_selects_ammonia_nitrogen_after_discard",
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { molecular } = workspace.views;
      const { selection } = molecular.state;
      return (
        workspace.selectedRole.parent.label === "Ammonia" &&
        selection?.semanticId === "atom:0" &&
        molecular.inspectSelection(selection).semantic.element === "N"
      );
    }),
  );
  await click("[data-return]");
  await page.waitForFunction(
    () =>
      !document.querySelector("#draft-start")?.hidden &&
      document.querySelector("[data-return]").hidden,
  );
  check(
    "discard_for_a_visit_returns_to_one_fresh_editor_for_the_original_molecule",
    (await selectedOxygen()) &&
      (await workspaceText()) === original &&
      (await page.evaluate(
        () =>
          document.querySelectorAll("#draft-start").length === 1 &&
          document.querySelectorAll("[data-draft-context-note]").length === 1 &&
          document.querySelector("#draft-tools").hidden &&
          document.querySelector("#save-active-draft").hidden,
      )),
  );

  await choose("#sample", "ethanol-water");
  await click("#open-example");
  await page.waitForFunction(
    () =>
      window.workspaceExample.workspace.views.interaction.state.accepted
        .document.id === "ethanol-water-editor",
  );
  const sourceWorkspace = await workspaceText();
  await click("#draft-start");
  await status("Select an atom or bond on the drawing.");
  check(
    "opening_an_unedited_draft_leaves_its_exact_source_page_current",
    !(await isHistorical()),
  );

  await click("#draft-add summary");
  await click("#draft-add-atom");
  await click("#draft-remove-atom");
  await choose("#draft-bond", "bond:1");
  await click('#draft-bond-order button[value="3"]');
  await status("RDKit could not validate");
  check(
    "editing_retires_the_exact_native_context_without_altering_its_records",
    (await isHistorical()) && (await workspaceText()) === sourceWorkspace,
  );

  const svg = readFileSync(
    await download("#interaction-svg", "interaction.svg"),
    "utf8",
  );
  check(
    "the_exported_figure_carries_the_historical_status",
    await page.evaluate((svg) => {
      const figure = new DOMParser().parseFromString(svg, "image/svg+xml");
      const meta = JSON.parse(figure.querySelector("metadata").textContent);
      return (
        meta.figure.draftContext === "historical" &&
        figure
          .querySelector('[data-layer="figure-legend"]')
          .textContent.includes("Historical interactions")
      );
    }, svg),
  );

  const unchangedDraft = async () =>
    (await isHistorical()) &&
    (await workspaceText()) === sourceWorkspace &&
    (await page.evaluate(
      () =>
        document.querySelector("#draft-bond").value === "bond:1" &&
        document.querySelector('#draft-bond-order button[aria-pressed="true"]')
          ?.value === "3" &&
        !document.querySelector("#draft-undo").disabled &&
        document.querySelector("#draft-export-owner").disabled,
    ));
  const originalFile = await download("#save", "workspace.json");
  check(
    "source_save_excludes_edits_and_leaves_the_draft_unsaved",
    JSON.stringify(JSON.parse(readFileSync(originalFile, "utf8"))) ===
      sourceWorkspace &&
      (await page.evaluate(
        () =>
          document.querySelector("#save").innerText ===
            "Save workspace (no edits)" &&
          !document.querySelector("#save-active-draft").hidden &&
          document
            .querySelector("#draft-save-state")
            .textContent.startsWith("Unsaved draft changes."),
      )),
  );
  const incomplete = join(output, "incomplete.json");
  writeFileSync(
    incomplete,
    JSON.stringify({
      schemaVersion: 1,
      kind: "sketcher-workspace-draft",
      workspace: JSON.parse(sourceWorkspace),
      draft: null,
    }),
  );
  await openDraft(incomplete, "The draft could not be opened.");
  check(
    "invalid_edits_never_load_the_embedded_source_or_prompt_for_discard",
    (await unchangedDraft()) &&
      (await page.evaluate(
        () =>
          !document.querySelector("#draft-guard").open &&
          document
            .querySelector("#open-problem")
            .innerText.includes("Your current work is still open.") &&
          document.querySelector("#draft-notice").innerText ===
            "Unsaved draft changes.",
      )),
  );
  for (const [name, start] of [
    ["undo", () => click("#undo")],
    ["workspace", () => chooseFile("#open-file", originalFile)],
  ]) {
    await start();
    await guard();
    await click("#draft-guard-cancel");
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Opening canceled.",
    );
    check(
      `cancel_${name}_keeps_edit_selection_history_and_interactions`,
      await unchangedDraft(),
    );
  }
  await choose("#sample", "interface");
  await click("#open-example");
  await guard();
  // Invalidate the candidate after the prompt, at the real controller boundary.
  await page.evaluate(() => {
    const { workspace } = window.workspaceExample;
    const replace = workspace.replace.bind(workspace);
    workspace.replace = (input) => {
      delete workspace.replace;
      return replace({ ...input, schemaVersion: 99 });
    };
  });
  await click("#draft-guard-discard");
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "The workspace could not be opened.",
  );
  check(
    "discard_waits_for_both_views_to_accept_the_replacement",
    await unchangedDraft(),
  );

  await click("#open-example");
  await guard();
  if (httpProvider) {
    await page.evaluate(() => {
      const original = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        HTMLAnchorElement.prototype.click = original;
        throw Error("Injected download failure");
      };
    });
  } else {
    await click("#draft-guard-save");
    await guardStatus("Save canceled.");
    check(
      "native_save_cancel_keeps_pending_open_and_draft",
      await unchangedDraft(),
    );
  }
  await click("#draft-guard-save");
  await guardStatus("The draft could not be saved.");
  check(
    "failed_save_preserves_the_draft_for_retry",
    (await unchangedDraft()) &&
      (await page.evaluate(
        () =>
          document.querySelector("#draft-guard").open &&
          document.querySelector("#draft-guard-confirm").hidden,
      )),
  );
  const path = await download("#draft-guard-save", "molecular-draft.json");
  const written = JSON.parse(readFileSync(path, "utf8"));
  const sourceData = JSON.parse(sourceWorkspace);
  check(
    "native_download_saves_invalid_bond_selection_and_exact_workspace",
    written.kind === "sketcher-workspace-draft" &&
      JSON.stringify(written.workspace) === JSON.stringify(sourceData) &&
      written.draft.sourceEdited &&
      written.draft.nextAtom === 2 &&
      written.draft.graph.bonds.some(
        (bond) => bond.id === "bond:1" && bond.order === 3,
      ) &&
      written.draft.selection.kind === "bond" &&
      written.draft.selection.semanticId === "bond:1",
  );

  if (httpProvider) {
    await guardStatus("Download requested.");
    check(
      "download_request_alone_cannot_replace_a_draft",
      (await unchangedDraft()) &&
        (await page.evaluate(
          () => document.querySelector("#draft-guard").open,
        )),
    );
    await click("#draft-guard-confirm");
  }
  await page.waitForFunction(
    () =>
      window.workspaceExample.workspace.views.interaction.state.accepted
        .document.id !== "ethanol-water-editor",
  );
  await click("#undo");
  await status("Draft restored.");
  check(
    "undo_of_workspace_opening_restores_its_draft_context",
    (await isHistorical()) && (await workspaceText()) === sourceWorkspace,
  );
  check(
    "undo_restores_the_save_boundary_separately_from_historical_status",
    await page.evaluate(
      (http) =>
        document
          .querySelector("#draft-save-state")
          .textContent.startsWith(
            http ? "Unsaved draft changes." : "No unsaved changes.",
          ),
      httpProvider,
    ),
  );

  await choose("#draft-atom", "atom:1");
  await choose("#sample", "interface");
  await click("#open-example");
  await guard();
  await click("#draft-guard-discard");
  await page.waitForFunction(
    () =>
      window.workspaceExample.workspace.views.interaction.state.accepted
        .document.id !== "ethanol-water-editor",
  );
  await openDraft(path);
  await status("Draft restored.");
  check(
    "reopened_historical_draft_starts_clean",
    await page.evaluate(() =>
      document
        .querySelector("#draft-save-state")
        .textContent.startsWith("No unsaved changes."),
    ),
  );
  check(
    "reopening_a_draft_keeps_exact_source_selection_and_retirement",
    (await isHistorical()) &&
      (await workspaceText()) === sourceWorkspace &&
      (await page.evaluate(
        () =>
          document.querySelector("#draft-bond").value === "bond:1" &&
          document.querySelector(
            '#draft-bond-order button[aria-pressed="true"]',
          )?.value === "3" &&
          document.querySelector("[data-draft-preview]").hidden,
      )),
  );

  const corrupt = join(output, "unsupported-draft.json");
  writeFileSync(corrupt, JSON.stringify({ ...written, schemaVersion: 99 }));
  await openDraft(corrupt, "The draft could not be opened.");
  check(
    "a_refused_draft_file_leaves_the_active_draft_and_views_intact",
    (await isHistorical()) &&
      (await workspaceText()) === sourceWorkspace &&
      (await page.evaluate(
        () =>
          document.querySelector("#draft-bond").value === "bond:1" &&
          document.querySelector(
            '#draft-bond-order button[aria-pressed="true"]',
          )?.value === "3",
      )),
  );
  await click("#draft-add summary");
  await click("#draft-add-atom");
  check(
    "reopened_drafts_never_reuse_retired_atom_identifiers",
    await page.evaluate(
      () => document.querySelector("#draft-atom").value === "draft-atom:2",
    ),
  );
  await click("#draft-remove-atom");
  await status("RDKit could not validate");
  check(
    "restored_draft_requires_a_fresh_native_validation",
    await isHistorical(),
  );

  if (httpProvider) {
    await holdNextDraftReply();
    await choose("#draft-bond", "bond:1");
    await click('#draft-bond-order button[value="1"]');
    await page.waitForFunction(() => !!window.releaseDraftReply);
    check(
      "late_response_contains_a_real_native_preparation",
      await page.evaluate(
        () =>
          window.heldDraftReply.kind === "molecular-draft-result" &&
          !!window.heldDraftReply.document,
      ),
    );
    await openDraft(path, "Draft opened.", true);
    await releaseDraftReply();
    check(
      "a_late_provider_reply_cannot_validate_the_reopened_draft",
      (await isHistorical()) &&
        (await page.evaluate(
          () =>
            document
              .querySelector("#draft-status")
              .textContent.startsWith("Draft restored.") &&
            document.querySelector(
              '#draft-bond-order button[aria-pressed="true"]',
            )?.value === "3" &&
            document.querySelector("#draft-export-owner").disabled &&
            document.querySelector("[data-draft-preview]").hidden,
        )),
    );
  }

  await click("#draft-discard");
  await click("#draft-start");
  await status("Select an atom or bond on the drawing.");
  await choose("#draft-atom", "atom:0");
  await click("#draft-validate");
  await validate();
  const beforeRemoval = await draftDrawing();
  assert(beforeRemoval?.selection && beforeRemoval.targetedAtom === "atom:0");
  await click("#draft-remove-atom");
  await choose("#draft-atom", "atom:2");
  await validate();
  const afterRemoval = await draftDrawing();
  assert(afterRemoval?.selection && afterRemoval.targetedAtom === "atom:2");
  await page.evaluate(() => {
    window.retiredDraftSvg = document.querySelector("[data-draft-preview] svg");
  });

  const undoMessage = "Edit undone. Previous drawing restored.";
  const redoMessage = "Edit redone. Previous drawing restored.";
  const undone = await historyDrawing("#draft-undo", undoMessage);
  check(
    "undo_restores_the_graph_exact_drawing_geometry_and_atom_selection",
    JSON.stringify(undone) === JSON.stringify(beforeRemoval) &&
      (await isHistorical()),
  );
  await page.evaluate(() => {
    for (const key of ["ArrowRight", "Enter"])
      window.retiredDraftSvg.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true }),
      );
  });
  check(
    "a_retired_drawing_cannot_change_the_restored_selection",
    (await page.evaluate(() => !window.retiredDraftSvg.isConnected)) &&
      JSON.stringify(await draftDrawing()) === JSON.stringify(beforeRemoval),
  );
  const redone = await historyDrawing("#draft-redo", redoMessage);
  check(
    "redo_restores_the_matching_reduced_drawing_and_oxygen_selection",
    JSON.stringify(redone) === JSON.stringify(afterRemoval) &&
      (await isHistorical()),
  );

  await historyDrawing("#draft-undo", undoMessage);
  await choose("#draft-bond", "bond:0");
  await click('#draft-bond-order button[value="1"]');
  check(
    "a_noop_edit_preserves_the_redo_branch",
    await page.evaluate(() => !document.querySelector("#draft-redo").disabled),
  );
  const beforeBranch = await draftDrawing(false);
  if (httpProvider) await holdNextDraftReply();
  await click('#draft-bond-order button[value="2"]');
  check(
    "a_new_chemical_edit_discards_the_redo_branch",
    await page.evaluate(() => document.querySelector("#draft-redo").disabled),
  );

  if (httpProvider) {
    await page.waitForFunction(() => !!window.releaseDraftReply);
    check(
      "the_held_history_response_validates_the_edited_graph",
      await page.evaluate(() =>
        window.heldDraftReply.graph.bonds.some(
          (bond) => bond.id === "bond:0" && bond.order === 2,
        ),
      ),
    );
    await historyDrawing("#draft-undo", undoMessage);
    await releaseDraftReply();
    check(
      "undo_retires_the_pending_native_revision_and_keeps_the_restored_drawing",
      (await isHistorical()) &&
        (await style("bond:0")) === "single" &&
        JSON.stringify(await draftDrawing(false)) ===
          JSON.stringify(beforeBranch) &&
        (await page.evaluate(
          () =>
            document.querySelector("#draft-bond").value === "bond:0" &&
            document
              .querySelector("#draft-status")
              .textContent.startsWith("Edit undone.") &&
            document.querySelector("#draft-export-owner").disabled,
        )),
    );
  }

  await click("#draft-discard");
  await click("#draft-start");
  await status("Select an atom or bond on the drawing.");
  const exportsDisabled = () =>
    page.evaluate(
      () =>
        document.querySelector("#draft-export-smiles").disabled &&
        document.querySelector("#draft-export-mol").disabled &&
        document.querySelector("#draft-export-owner").disabled,
    );
  check(
    "chemical_export_requires_a_current_native_validation",
    await exportsDisabled(),
  );
  await click("#draft-validate");
  await validate();
  await choose("#draft-atom", "atom:0");
  if (httpProvider) await holdNextDraftReply();
  await click("#draft-remove-atom");
  if (httpProvider)
    await page.waitForFunction(() => !!window.releaseDraftReply);
  check("editing_withdraws_the_validated_snapshot", await exportsDisabled());
  if (httpProvider) await releaseDraftReply();
  await validate();
  const draftSmiles = readFileSync(
    await download("#draft-export-smiles", "molecular-draft.smi"),
    "utf8",
  );
  const draftMol = readFileSync(
    await download("#draft-export-mol", "molecular-draft.mol"),
    "utf8",
  );
  check(
    "chemical_exports_contain_the_validated_methanol_draft",
    draftSmiles === "CO\n" &&
      draftMol.includes("M  END") &&
      (await workspaceText()) === sourceWorkspace,
  );
  const ownerFile = await download(
    "#draft-export-owner",
    "validated-molecular-draft.json",
  );
  const ownerDraft = JSON.parse(readFileSync(ownerFile, "utf8"));
  const source = JSON.parse(sourceWorkspace).molecular.document;
  check(
    "the_explicit_owner_file_binds_the_validated_graph_and_original_workspace",
    ownerDraft.kind === "validated-molecular-draft" &&
      ownerDraft.schemaVersion === 1 &&
      typeof ownerDraft.revision === "string" &&
      ownerDraft.revision.length === 36 &&
      ownerDraft.provider.name === "RDKit" &&
      JSON.stringify(ownerDraft.source) ===
        JSON.stringify({
          schemaVersion: 1,
          kind: "molecular-preparation-request",
          documentId: source.id,
          original: source.original,
          context: source.context,
        }) &&
      ownerDraft.graph.atoms.map((atom) => atom.id).join(",") ===
        "atom:1,atom:2" &&
      JSON.stringify(ownerDraft.graph.bonds) ===
        JSON.stringify([
          { id: "bond:1", atoms: ["atom:1", "atom:2"], order: 1 },
        ]) &&
      ownerDraft.exports.smiles + "\n" === draftSmiles &&
      ownerDraft.exports.mol === draftMol &&
      (await isHistorical()) &&
      (await workspaceText()) === sourceWorkspace,
  );
  await chooseFile("#open-file", ownerFile);
  await page.waitForFunction(() =>
    document
      .querySelector("#open-problem")
      .innerText.includes("export for MolSysMT"),
  );
  check(
    "owner_export_explains_how_to_resume_without_retiring_validation",
    (await isHistorical()) &&
      (await workspaceText()) === sourceWorkspace &&
      (await page.evaluate(
        () =>
          document
            .querySelector("#open-problem")
            .innerText.includes("Save draft") &&
          !document.querySelector("#draft-guard").open &&
          !document.querySelector("#draft-export-owner").disabled,
      )),
  );
  if (httpProvider) {
    await holdNextDraftReply();
    await click("#draft-validate");
    await page.waitForFunction(() => !!window.releaseDraftReply);
    check(
      "a_pending_native_revalidation_withdraws_the_previous_owner_snapshot",
      (await exportsDisabled()) &&
        (await page.evaluate(
          () =>
            !!window.heldDraftReply.exports && !!window.heldDraftReply.document,
        )),
    );
    await releaseDraftReply();
    await status("Draft validated by RDKit");
  }

  await historyDrawing("#draft-undo", undoMessage);
  check(
    "the_restored_drawing_has_no_current_chemical_exports",
    await exportsDisabled(),
  );
  await choose("#draft-atom", "atom:2");
  await click("#draft-remove-atom");
  await click("#draft-add summary");
  await click("#draft-add-atom");
  await choose("#draft-partner", "atom:1");
  await choose("#draft-order", "2");
  await click("#draft-add-bond");
  await click("#draft-add-atom");
  await choose("#draft-partner", "draft-atom:1");
  await choose("#draft-order", "1");
  await click("#draft-add-bond");
  await status("Stereo-sensitive editing is unavailable");
  check(
    "a_new_potential_stereo_center_keeps_the_draft_available_without_exports",
    (await exportsDisabled()) &&
      (await page.evaluate(
        () => document.querySelector("#draft-atom").options.length === 5,
      )) &&
      (await workspaceText()) === sourceWorkspace,
  );

  for (const [sample, feature] of [
    ["tetra-a", "tetrahedral"],
    ["alkene-a", "double-bond"],
  ]) {
    await choose("#sample", sample);
    await click("#open-example");
    if (sample === "tetra-a") {
      await guard();
      await click("#draft-guard-discard");
    }
    await page.waitForFunction(
      (sample) =>
        window.workspaceExample.workspace.views.molecular.state.accepted
          .document.id ===
        window.workspaceExample.samples[sample].molecular.document.id,
      sample,
    );
    check(
      `declared_${feature}_stereochemistry_is_retained_in_read_only_mode`,
      await page.evaluate(
        ({ sample, feature }) => {
          const { workspace, samples } = window.workspaceExample;
          const { document: source } = workspace.views.molecular.state.accepted;
          return (
            (feature === "tetrahedral"
              ? source.atoms.some((atom) => !!atom.assignedTetrahedralStereo)
              : source.bonds.some((bond) => !!bond.assignedDoubleStereo)) &&
            JSON.stringify(source) ===
              JSON.stringify(samples[sample].molecular.document) &&
            document
              .querySelector("[data-draft-stereo-scope]")
              ?.textContent.includes(
                "Stereo-sensitive editing is unavailable",
              ) &&
            !document.querySelector("#draft-start")
          );
        },
        { sample, feature },
      ),
    );
    if (sample === "tetra-a") {
      const original = readFileSync(
        await download("#draft-source-declaration", "molecular-source.smi"),
        "utf8",
      );
      check(
        "the_original_stereo_declaration_downloads_byte_for_byte",
        await page.evaluate(
          (text) =>
            text ===
            window.workspaceExample.samples["tetra-a"].molecular.document
              .original.data,
          original,
        ),
      );
    }
  }

  await choose("#sample", "ethanol");
  await click("#open-example");
  await page.waitForFunction(() => !!document.querySelector("#draft-start"));
  await click("[data-pin]");
  await choose("[data-participants]", "0");
  await click("[data-visit]");
  await page.waitForFunction(
    () => !document.querySelector("[data-return]").hidden,
  );
  await page.evaluate(() => {
    const { interaction } = workspaceExample.workspace.views;
    const { instanceId, generation } = interaction.state.accepted.scene;
    interaction.invalidate({
      kind: "frame",
      instanceId,
      sceneGeneration: generation,
    });
  });
  await click("[data-return]");
  await page.waitForFunction(
    () => document.querySelector("[data-return]").hidden,
  );
  check(
    "return_restores_the_editor_without_reviving_a_retired_diagram",
    await page.evaluate(() => {
      const { workspace, samples } = workspaceExample;
      return (
        !workspace.views.interaction.state.accepted &&
        workspace.visibleParticipants.length === 0 &&
        JSON.stringify(workspace.views.molecular.exportSnapshot()) ===
          JSON.stringify(samples.ethanol.molecular) &&
        document.querySelectorAll("#draft-start").length === 1 &&
        document.querySelector("[data-workspace-relationship]").textContent ===
          "No current diagram"
      );
    }),
  );
}

if (import.meta.main) {
  const [mode, site, output, sabueso] = process.argv.slice(2);
  if (!["chromium", "qt"].includes(mode) || !site || !output)
    throw Error(
      "Supply a host, staged editor workspace and fresh evidence directory.",
    );
  if (mode === "chromium")
    await withLoopbackExample(site, (loopbackUrl) =>
      receiveBrowserExample({
        site,
        output,
        kind,
        loopbackUrl,
        receive: async (context) => {
          const cdp = await context.page.context().newCDPSession(context.page);
          const receiveDownload = async (activate, path, expectedName) => {
            const [download] = await Promise.all([
              context.page.waitForEvent("download"),
              activate(),
            ]);
            assert.equal(download.suggestedFilename(), expectedName);
            await download.saveAs(path);
          };
          await receiveWorkspaceDraft(
            { ...context, receiveDownload },
            (method, params) => cdp.send(method, params),
          );
        },
      }),
    );
  else {
    assert(sabueso, "Supply the Sabueso checkout for Qt receiving.");
    await receiveQtExample({
      site,
      sabueso,
      output,
      scope: { kind: "molecular-draft", nativeProvider: "RDKit" },
      offscreen: true,
      receive: (context) =>
        receiveWorkspaceDraft(context, (method, params) =>
          context.page.send(method, params),
        ),
    });
  }
}
