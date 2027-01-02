import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import { workspaceKeys } from "./workspace-journeys.mjs";
import { openSystem } from "./receive-system-structures.mjs";

export async function receiveNotes(ctx) {
  const { page, check, click, output, load, save } = ctx;
  const key = workspaceKeys(
    page.send ? page : await page.context().newCDPSession(page),
  );
  const file = (name) => readFileSync(join(output, name), "utf8");
  const read = (name) => JSON.parse(file(name));
  const wait = (text) =>
    page.waitForFunction(
      (t) => document.querySelector("#status").textContent === t,
      text,
    );
  const reset = () =>
    page.evaluate(() => (document.querySelector("#status").textContent = ""));
  const open = async (id) => {
    await reset();
    await page.evaluate(
      (id) => (document.querySelector("#sample").value = id),
      id,
    );
    await click("#open-example");
    await wait("Workspace opened.");
  };
  const expand = async () => {
    for (const section of ["[data-observation-filter]", "[data-contact-notes]"])
      if (
        !(await page.evaluate((s) => document.querySelector(s).open, section))
      )
        await click(section + " > summary");
  };
  const row = (n) => '[data-contact-row="' + n + '"]';
  const choose = (n, part) =>
    click(
      row(n) +
        (part === undefined
          ? " [data-inspect-contact]"
          : ' [data-participant="' + part + '"]'),
    );
  const type = (text) =>
    page.evaluate((text) => {
      const field = document.querySelector("[data-note-text]");
      field.focus();
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
  const add = async (text) => {
    await type(text);
    await key("Enter", 13);
  };
  const state = () =>
    page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { interaction, molecular } = workspace.views;
      const { accepted, selection } = interaction.state;
      const get = (s) => document.querySelector("[data-" + s + "]");
      return {
        notes: interaction.notes,
        schema: interaction.exportSnapshot().schemaVersion,
        filter: accepted.scene.filter.occurrenceIndices,
        generation: accepted.scene.generation,
        picked: selection?.member?.occurrenceIndex,
        role: selection?.member?.role,
        molecule: molecular.state.accepted?.document,
        verified: accepted.pageVerifiedByHost,
        enabled: !get("note-text").disabled,
        undo: !get("note-undo").disabled,
        redo: !get("note-redo").disabled,
        target: get("note-target").textContent,
        text: get("note-text").value,
        heading: get("contact-notes").querySelector("summary").textContent,
      };
    });
  const blockedSave = async (selector) => {
    await page.evaluate(
      () => (document.querySelector("#save-recovery").hidden = true),
    );
    await click(selector);
    await page.waitForFunction(
      () => !document.querySelector("#save-recovery").hidden,
    );
    return page.evaluate(
      () =>
        document
          .querySelector("#save-problem")
          .textContent.includes("contact note") &&
        document.querySelector("#save-separately").hidden &&
        document.querySelector("[data-note-text]").value === "Pending note",
    );
  };
  const guard = async () => {
    await page.waitForFunction(
      () => document.querySelector("#annotation-guard").open,
    );
    check(
      "protect_" + (await page.evaluate(() => ++window.guardCount)),
      await page.evaluate(
        () => !document.querySelector("#annotation-contact").hidden,
      ),
    );
  };
  const reopen = async (name, status, confirm = false) => {
    await reset();
    await load("#open-file", join(output, name));
    if (confirm) {
      await guard();
      await click('#annotation-guard button[value="leave"]');
    }
    await wait(status);
    await expand();
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await page.evaluate(() => (window.guardCount = 0));
  await open("1iep-bts");
  await expand();
  if (page.setViewportSize)
    await page.setViewportSize({ width: 390, height: 780 });
  else
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 780,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const original = await state();
  check("no_implicit_target", !original.enabled && !original.notes);
  await choose(3);
  await type("Independent <BTS> & α");
  await choose(4, 2);
  const held = await state();
  check(
    "anchor_frozen",
    held.target.includes("Occurrence 3") && held.picked === 4,
  );
  await click("[data-note-submit]");
  const first = await state();
  check(
    "whole_contact",
    first.notes.notes[0].participantIndex === null &&
      first.notes.notes[0].occurrenceIndex === 3 &&
      first.schema === 7,
  );
  check(
    "preserve_other_view",
    same(first.molecule, original.molecule) &&
      first.generation === original.generation,
  );
  await type("Pending note");
  check(
    "workspace_blocks_pending_note",
    (await blockedSave("#save")) && same((await state()).notes, first.notes),
  );
  check("svg_blocks_pending_note", await blockedSave("#interaction-svg"));
  await add("O accepts");
  await choose(3, 2);
  await add("N accepts");
  const all = await state();
  check(
    "exact_roles",
    same(
      all.notes.notes.map((n) => [n.occurrenceIndex, n.participantIndex]),
      [
        [3, null],
        [4, 2],
        [3, 2],
      ],
    ) && all.role === "acceptor",
  );
  await click("[data-note-list] li:first-child [data-note-edit]");
  await type("Change the first note");
  check(
    "unfinished_text_protected",
    await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "[data-note-undo], [data-note-edit], [data-note-remove], [data-save-noted-diagram]",
        ),
      ].every((b) => b.disabled),
    ),
  );

  await key("Escape", 27);
  check("cancel_edit", same((await state()).notes, all.notes));
  await click("[data-note-list] li:first-child [data-note-edit]");
  await add("Contact <3> & α");
  const edited = await state();
  check(
    "edit_in_place",
    edited.notes.notes[0].text === "Contact <3> & α" &&
      edited.notes.notes[0].participantIndex === null &&
      edited.notes.notes.length === 3,
  );
  await click("[data-note-list] li:first-child [data-note-remove]");
  check("remove", (await state()).notes.notes.length === 2);
  await click("[data-note-undo]");
  check("undo", same((await state()).notes, edited.notes));
  await click("[data-note-redo]");
  check("redo", (await state()).notes.notes.length === 2);
  await click("[data-note-undo]");
  await add("N accepts · checked");
  const saved = await state();
  check(
    "new_branch",
    !saved.redo &&
      saved.notes.notes.length === 3 &&
      saved.notes.notes[2].text === "N accepts · checked",
  );
  check(
    "narrow_note_controls",
    await page.evaluate(() => {
      const notes = document.querySelector("[data-contact-notes]");
      return (
        notes.clientWidth > 0 &&
        notes.scrollWidth <= notes.clientWidth + 1 &&
        [...notes.querySelectorAll("button,input")].every(
          (el) => el.getBoundingClientRect().right <= innerWidth + 1,
        )
      );
    }),
  );
  if (page.setViewportSize)
    await page.setViewportSize({ width: 1240, height: 780 });
  else
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 1240,
      height: 780,
      deviceScaleFactor: 1,
      mobile: false,
    });
  await click("[data-only]");
  const filtered = await state();
  check(
    "filter_keeps_notes",
    same(filtered.filter, [3]) &&
      same(filtered.notes, saved.notes) &&
      filtered.heading.includes("2 visible of 3"),
  );
  await click("[data-note-list] li:nth-child(2) [data-note-edit]");
  await type("Pending note");
  check(
    "hidden_role_blocks_pair_save",
    (await blockedSave("#save")) &&
      (await state()).target.includes("Occurrence 4"),
  );
  await click("[data-note-cancel]");
  check("hidden_role_cancel_preserves_history", same(filtered, await state()));
  await click("[data-pin]");
  await click("[data-follow-role]");
  await page.waitForFunction(
    () => !!document.querySelector("[data-current-role]"),
  );
  await click("[data-current-role]");
  await click("[data-return]");
  await wait("Returned to BTS.");
  check("return_preserves_filtered_notes", same(filtered, await state()));
  await save("[data-save-noted-diagram]", "interaction.json");
  await save("#save", "workspace.json");
  await save("#interaction-svg", "interaction.svg");
  const pair = read("workspace.json");
  check(
    "saved_page",
    same(pair.interaction, read("interaction.json")) &&
      same(pair.interaction.notes, saved.notes) &&
      same(pair.molecular.document, original.molecule),
  );
  const svg = await page.evaluate((text) => {
    const root = new DOMParser().parseFromString(text, "image/svg+xml");
    return {
      notes: JSON.parse(root.querySelector("metadata").textContent).figure
        .authorNotes,
      captions: [...root.querySelectorAll("[data-author-note]")].map((e) => [
        e.dataset.authorNote,
        e.dataset.noteParticipant ?? null,
        e.textContent,
      ]),
      printed: root.querySelector('[data-layer="figure-legend"]').textContent,
    };
  }, file("interaction.svg"));
  check(
    "visible_note_key",
    same(svg.notes, saved.notes) &&
      same(svg.captions, [
        ["3", null, "Contact <3> & α"],
        ["3", "2", "N accepts · checked"],
      ]) &&
      !svg.printed.includes("O accepts") &&
      svg.printed.includes("Author notes · 2 visible of 3 retained"),
  );
  await click("[data-note-list] li:nth-child(2) [data-note-visit]");
  const returned = await state();
  check(
    "return_hidden_role",
    returned.picked === 4 &&
      returned.role === "acceptor" &&
      returned.filter === null &&
      returned.generation !== original.generation,
  );
  await click("[data-restore-filter]");
  check(
    "return_filter",
    same((await state()).filter, [3]) &&
      same((await state()).notes, saved.notes),
  );
  await choose(3, 2);
  const beforeRefusal = await state();
  const swapped = structuredClone(pair.interaction);
  const atoms = swapped.document.page.native.page.participant_atoms;
  [atoms[2], atoms[5]] = [atoms[5], atoms[2]];
  const legacy = structuredClone(pair.interaction);
  legacy.schemaVersion = 6;
  for (const note of legacy.notes.notes) delete note.bindings;
  for (const field of ["parents", "query", "frames"])
    delete legacy.notes.target[field];
  const bad = structuredClone(pair.interaction);
  bad.notes.notes[0].relationIndex += 100;
  for (const [name, copy] of [
    ["swapped", swapped],
    ["legacy", legacy],
    ["bad", bad],
  ]) {
    const path = join(output, name + ".json");
    writeFileSync(path, JSON.stringify(copy));
    // The native picker can acknowledge a file before its asynchronous read.
    await page.evaluate(
      () => (document.querySelector("#open-problem").textContent = ""),
    );
    await load("#open-file", path);
    await page.waitForFunction(
      () =>
        !!document.querySelector("#open-problem").textContent &&
        document.querySelector("#cancel").disabled,
    );
    const kept = await state();
    check(
      "reject_" + name,
      same(kept, beforeRefusal) &&
        kept.undo &&
        kept.role === "acceptor" &&
        kept.picked === 3 &&
        same(kept.filter, [3]) &&
        (await page.evaluate(
          (legacy) =>
            document
              .querySelector("#open-problem")
              .textContent.includes(
                legacy
                  ? "older notes without exact bindings"
                  : "original participant bindings",
              ),
          name === "legacy",
        )),
    );
  }
  await reset();
  await load("#open-file", join(output, "interaction.json"));
  await guard();
  await key("Escape", 27);
  await wait("Opening canceled.");
  check(
    "cancel_replacement",
    same((await state()).notes, saved.notes) && (await state()).undo,
  );
  await page.evaluate(
    () => (window.oldEdit = document.querySelector("[data-note-edit]")),
  );
  await reopen("interaction.json", "Diagram opened.", true);
  const restored = await state();
  check(
    "diagram_only",
    same(restored.notes, saved.notes) &&
      !restored.undo &&
      same(restored.molecule, original.molecule),
  );
  check(
    "retired_note",
    await page.evaluate(() => {
      const old = window.oldEdit;
      old.click();
      return (
        !old.isConnected && !document.querySelector("[data-note-text]").value
      );
    }),
  );
  await reopen("workspace.json", "Workspace opened.");
  await save("#interaction-svg", "reopened.svg");
  check(
    "workspace_reopen",
    same((await state()).notes, saved.notes) &&
      same((await state()).filter, [3]),
  );
  for (let i = 0; i < 3; i++)
    await click("[data-note-list] li:first-child [data-note-remove]");
  const cleared = await state();
  check(
    "legacy_after_removal",
    !cleared.notes && cleared.schema === original.schema,
  );
  await click("[data-note-undo]");
  check("recover_last_note", (await state()).notes.notes.length === 1);
  await reset();
  await page.evaluate(
    () => (document.querySelector("#sample").value = "ethanol-water"),
  );
  await click("#open-example");
  await guard();
  await click('#annotation-guard button[value="leave"]');
  await wait("Workspace opened.");
  await expand();
  await choose(0);
  await add("Original hydrogen bond");
  await click("#draft-start");
  await page.waitForFunction(
    () => !!document.querySelector('#draft-atom option[value="atom:0"]'),
  );
  await page.evaluate(() => {
    const select = document.querySelector("#draft-atom");
    select.value = "atom:0";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("#draft-remove-atom");
  await page.waitForFunction(
    () => !document.querySelector("#draft-undo").disabled,
  );
  await type("Pending note");
  check(
    "paired_draft_blocks_pending_note",
    await blockedSave("#save-active-draft"),
  );
  await click("[data-note-cancel]");
  await save("#save-active-draft", "marked-draft.json");
  await save("#interaction-svg", "historical.svg");
  const draft = read("marked-draft.json");
  check(
    "draft_context",
    draft.workspace.interaction.notes.notes[0].text ===
      "Original hydrogen bond" &&
      !draft.draft.graph.atoms.some((a) => a.id === "atom:0") &&
      file("historical.svg").includes(
        "Historical interactions · original molecular context",
      ),
  );
  await click("[data-note-undo]");
  check(
    "independent_history",
    !(await state()).notes &&
      (await page.evaluate(
        () => !document.querySelector("#draft-undo").disabled,
      )),
  );
  await click("#draft-discard");
  await openSystem(ctx, "1brs-historical");
  await click("#system-open");
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.interaction.state.accepted
        ?.pageVerifiedByHost &&
      document.querySelector("#system-cancel").disabled,
  );
  await expand();
  await choose(0, 0);
  await add("Historical donor");
  const history = await state();
  await type("Pending note");
  check("session_blocks_pending_note", await blockedSave("#save-session"));
  await click("[data-note-cancel]");
  await save("#save-session", "session.json");
  check(
    "system_session_preserves_note",
    same(read("session.json").interaction.notes, history.notes) &&
      read("session.json").interaction.schemaVersion === 7,
  );
  await click("#system-later");
  await guard();
  await key("Escape", 27);
  await page.waitForFunction(
    () => document.querySelector("#system-cancel").disabled,
  );
  check(
    "cancel_page_turn",
    same((await state()).notes, history.notes) && (await state()).verified,
  );
  await click("#system-later");
  await guard();
  await click('#annotation-guard button[value="leave"]');
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.interaction.state.accepted.document.page
        .native.page.offset === 8,
  );
  await expand();
  check("page_retires_notes", !(await state()).notes && !(await state()).undo);
  await page.evaluate(
    () => (document.querySelector("#system-status").textContent = ""),
  );
  await load("#open-file", join(output, "session.json"));
  await page.waitForFunction(
    () => document.querySelector("#session-picker").open,
  );
  await click("#session-reuse");
  await page.waitForFunction(() =>
    document
      .querySelector("#status")
      .textContent.startsWith("System session opened."),
  );
  await expand();
  const replay = await state();
  check(
    "session_reopened",
    replay.verified && same(replay.notes, history.notes) && !replay.undo,
  );
}

// Open the other host's downloads in a new process. A round trip must
// retain the same native page and anchors even with a fresh drawing.
export async function reopenNotes({
  page,
  previous,
  click,
  load,
  save,
  check,
}) {
  const read = (name) => JSON.parse(readFileSync(join(previous, name), "utf8"));
  const open = async (name, status) => {
    await page.evaluate(
      () => (document.querySelector("#status").textContent = ""),
    );
    await load("#open-file", join(previous, name));
    await page.waitForFunction(
      (text) => document.querySelector("#status").textContent === text,
      status,
    );
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await open("interaction.json", "Diagram opened.");
  check(
    "other_diagram",
    same(
      read("interaction.json"),
      await page.evaluate(() =>
        workspaceExample.workspace.views.interaction.exportSnapshot(),
      ),
    ),
  );
  await open("workspace.json", "Workspace opened.");
  check(
    "other_workspace",
    same(
      read("workspace.json"),
      await page.evaluate(() => workspaceExample.workspace.exportSnapshot()),
    ),
  );
  await click("[data-observation-filter] > summary");
  await click("[data-contact-notes] > summary");
  check(
    "fresh_history",
    await page.evaluate(
      () =>
        document.querySelector("[data-note-undo]").disabled &&
        document.querySelector("[data-note-redo]").disabled &&
        document.querySelectorAll("[data-note-visit]").length === 3,
    ),
  );
  await save("#interaction-svg", "other.svg");
  await click("[data-note-list] li:nth-child(2) [data-note-visit]");
  check(
    "other_hidden_anchor",
    await page.evaluate(() => {
      const { selection } = workspaceExample.workspace.views.interaction.state;
      return (
        selection?.member.occurrenceIndex === 4 &&
        selection.member.role === "acceptor"
      );
    }),
  );
  await open("marked-draft.json", "Draft opened.");
  const draft = read("marked-draft.json");
  check(
    "other_draft",
    same(
      draft.workspace,
      await page.evaluate(() => workspaceExample.workspace.exportSnapshot()),
    ) &&
      (await page.evaluate(
        () =>
          document.querySelector("[data-draft-context=historical]") !== null,
      )),
  );
  await save("#interaction-svg", "other-historical.svg");
}
