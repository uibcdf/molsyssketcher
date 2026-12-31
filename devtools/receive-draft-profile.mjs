import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export async function receiveDraftProfile({
  page,
  check,
  click,
  load,
  desktop,
  save,
  output,
}) {
  const elapsed = {};
  const measure = async (action, run) => {
    const start = performance.now();
    await run();
    (elapsed[action] ??= []).push(Math.round(performance.now() - start));
  };
  const json = (name) => JSON.parse(readFileSync(join(output, name), "utf8"));
  const value = (selector, text) =>
    page.evaluate(
      ({ selector, text }) => {
        const field = document.querySelector(selector);
        field.value = text;
        if (field.value !== text)
          throw Error("Unavailable editor option " + text);
        field.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { selector, text },
    );
  const validated = () =>
    page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
  const open = async (name) => {
    await measure("reopen", async () => {
      await load("#open-file", join(output, name));
      await page.waitForFunction(
        () => document.querySelector("#status").textContent === "Draft opened.",
      );
      await page.waitForFunction(() =>
        document
          .querySelector("#draft-status")
          .textContent.startsWith("Draft restored."),
      );
    });
    check(
      name + "_requires_validation",
      await page.evaluate(
        () =>
          document.querySelector("[data-draft-preview]").hidden &&
          document.querySelector("#draft-export-owner").disabled,
      ),
    );
    await measure("validate", async () => {
      await click("#draft-validate");
      await validated();
    });
  };
  const start = async () => {
    await click("#draft-start");
    await page.waitForFunction(
      () => !!document.querySelector("#draft-atom option[value='atom:2']"),
    );
  };
  const replace = async (element) => {
    await value("#draft-replacement", element);
    await measure("replaceAndRefresh", async () => {
      await click("#draft-apply-replacement");
      await validated();
    });
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await click("#quick-start button:nth-child(3)");
  await page.waitForFunction(
    () => !!document.querySelector("#draft-atom option[value='atom:2']"),
  );
  await value("#draft-atom", "atom:1");
  check(
    "internal_atom_has_no_replacement",
    await page.evaluate(() => document.querySelector("#draft-replace").hidden),
  );
  await value("#draft-atom", "atom:2");
  await replace("N");
  check(
    "replacement_preserves_source_and_retires_observations",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "draft-atom:1" &&
        !document.querySelector("#draft-atom option[value='atom:2']") &&
        document.querySelector("#draft-counts").textContent ===
          "3 explicit atoms · 2 bonds" &&
        !!document.querySelector('[data-draft-context="historical"]') &&
        workspaceExample.workspace.views.molecular.state.accepted.document.original.data.trim() ===
          "CCO",
    ),
  );
  await save("#save-active-draft", "nitrogen.json");
  check(
    "replacement_uses_existing_draft_version",
    json("nitrogen.json").schemaVersion === 1,
  );
  await click("#draft-undo");
  await page.waitForFunction(() =>
    document
      .querySelector("#draft-status")
      .textContent.startsWith("Edit undone. Previous drawing restored."),
  );
  check(
    "one_undo_restores_oxygen",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "atom:2" &&
        document.querySelector("#draft-undo").disabled &&
        document.querySelector("#draft-export-owner").disabled &&
        !!document.querySelector(
          '[data-draft-preview] [data-atom-id="atom:2"]',
        ),
    ),
  );
  await click("#draft-redo");
  await page.waitForFunction(() =>
    document
      .querySelector("#draft-status")
      .textContent.startsWith("Edit redone. Previous drawing restored."),
  );
  check(
    "one_redo_restores_nitrogen",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "draft-atom:1" &&
        !!document.querySelector(
          '[data-draft-preview] [data-atom-id="draft-atom:1"]',
        ),
    ),
  );
  await click("#draft-undo");
  await page.waitForFunction(() =>
    document
      .querySelector("#draft-status")
      .textContent.startsWith("Edit undone. Previous drawing restored."),
  );
  await replace("F");
  check(
    "branch_allocates_fresh_ids",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "draft-atom:2" &&
        !!document.querySelector("#draft-bond option[value='draft-bond:2']") &&
        document.querySelector("#draft-redo").disabled,
    ),
  );
  await click("#draft-discard");
  await open("nitrogen.json");
  await click("#draft-discard");
  await start();
  await value("#draft-atom", "atom:0");
  await click("#draft-attach button[value='Cl']");
  await validated();
  check(
    "attached_chlorine_is_terminal",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "draft-atom:1" &&
        document.querySelector("#draft-attach").hidden &&
        document
          .querySelector('[data-draft-preview] [data-atom-id="draft-atom:1"]')
          .textContent.includes("Cl"),
    ),
  );
  await click("#draft-discard");
  for (const symbol of ["F", "Cl", "Br", "I"]) {
    await start();
    await value("#draft-atom", "atom:2");
    await replace(symbol);
    const name = symbol + ".json";
    await measure("save", () => save("#save-active-draft", name));
    await save("#draft-export-owner", symbol + "-owner.json");
    await save("#draft-export-smiles", symbol + ".smi");
    await save("#draft-export-mol", symbol + ".mol");
    const saved = json(name);
    const owner = json(symbol + "-owner.json");
    check(
      symbol + "_new_version_and_identity",
      saved.schemaVersion === 2 &&
        owner.schemaVersion === 2 &&
        saved.draft.selection.semanticId === "draft-atom:1" &&
        saved.draft.graph.atoms.at(-1).element === symbol &&
        saved.draft.graph.bonds.at(-1).id === "draft-bond:1" &&
        saved.draft.sourceEdited &&
        owner.exports.smiles === "CC" + symbol &&
        readFileSync(join(output, symbol + ".smi"), "utf8").trim() ===
          owner.exports.smiles &&
        readFileSync(join(output, symbol + ".mol"), "utf8") ===
          owner.exports.mol,
    );
    await click("#draft-discard");
    await open(name);
    check(
      symbol + "_reopened_target",
      await page.evaluate(
        (symbol) =>
          document.querySelector("#draft-atom").value === "draft-atom:1" &&
          document
            .querySelector('[data-draft-preview] [data-atom-id="draft-atom:1"]')
            .textContent.includes(symbol) &&
          document.querySelector("#draft-attach").hidden,
        symbol,
      ),
    );
    await value("#draft-bond", "draft-bond:1");
    check(
      symbol + "_no_extra_bond_or_order",
      await page.evaluate(
        () =>
          document.querySelector("#draft-remove-bond").disabled &&
          document.querySelector("#draft-bond-order button[value='2']")
            .disabled,
      ),
    );
    await click("#draft-discard");
  }
  if (desktop) await desktop("reload", "clean");
  else await page.reload();
  await page.waitForFunction(() => !!window.workspaceExample);
  await page.evaluate(() => {
    document.querySelector("#import-tools").open = true;
    document.querySelector("#source-text").value = "CCCl";
  });
  await click("#import-submit");
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Molecule prepared.",
  );
  await start();
  await value("#draft-atom", "atom:2");
  await click("#draft-remove-atom");
  await validated();
  await save("#save-active-draft", "source-halogen.json");
  const file = json("source-halogen.json");
  check(
    "halogen_in_source_requires_new_version_after_removal",
    file.schemaVersion === 2 &&
      file.kind === "molecular-view-draft" &&
      file.molecular.document.original.data.trim() === "CCCl" &&
      file.draft.graph.atoms.length === 2,
  );
  await click("#draft-discard");
  await open("source-halogen.json");
  await click("#draft-discard");
  writeFileSync(join(output, "elapsed-ms.json"), JSON.stringify(elapsed));
}
