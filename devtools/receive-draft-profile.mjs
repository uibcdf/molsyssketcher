import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Observe only the real host request and the resulting DOM commits. No
// source, draft content or provider reply is stored in the timing report.
async function observeDraft(page) {
  await page.evaluate(async () => {
    const runs = (window.draftPhases = []);
    let action;
    document.addEventListener(
      "click",
      ({ target }) => {
        const button = target.closest("button");
        if (
          !button ||
          !button.closest("#draft-tools, #draft-entry, #quick-start")
        )
          return;
        const id =
          button.id || button.closest("#draft-attach")?.id || "shortcut";
        if (
          ![
            "draft-start",
            "draft-validate",
            "draft-apply-replacement",
            "draft-attach",
            "draft-remove-atom",
            "shortcut",
          ].includes(id)
        )
          return;
        action = { id, start: performance.now() };
      },
      true,
    );
    const requests = new Map();
    function send(key, body) {
      const submitted = JSON.parse(body).graph !== null;
      const start = performance.now();
      const run = {
        action: action.id,
        submitted,
        waitMs: start - action.start,
        sent: start,
      };
      requests.set(key, run);
    }
    function reply(key) {
      const run = requests.get(key);
      if (!run) return;
      requests.delete(key);
      run.received = performance.now();
      run.transportMs = run.received - run.sent;
      runs.push(run);
    }
    const qt = window.molsyssketcherDraftChannel;
    if (qt) {
      const bridge = await qt;
      const submit = bridge.submit.bind(bridge);
      bridge.submit = (key, body) => {
        send(key, body);
        return submit(key, body);
      };
      bridge.prepared.connect(reply);
    } else {
      const fetch = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        if (url !== "./prepare-draft") return fetch(url, options);
        const key = JSON.parse(options.body).revision;
        send(key, options.body);
        const response = await fetch(url, options);
        const json = response.json.bind(response);
        response.json = async () => {
          const result = await json();
          reply(key);
          return result;
        };
        return response;
      };
    }
    new MutationObserver((changes) => {
      const run = runs.at(-1);
      if (!run || run.readyMs !== undefined) return;
      const preview = document.querySelector("[data-draft-preview]");
      if (!preview) return;
      if (
        run.drawingMs === undefined &&
        changes.some(({ addedNodes }) =>
          Array.from(addedNodes).some(
            (node) => node.matches?.("svg") && preview.contains(node),
          ),
        )
      ) {
        run.drawingMs = performance.now() - run.received;
      }
      if (run.drawingMs === undefined || preview.hidden) return;
      if (
        run.submitted
          ? document.querySelector("#draft-export-owner").disabled
          : document.querySelector("#draft-atom").options.length < 2
      )
        return;
      run.readyMs = performance.now() - run.received;
      delete run.sent;
      delete run.received;
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled", "hidden"],
    });
  });
}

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
  await observeDraft(page);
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
  const phases = await page.evaluate(() => window.draftPhases);
  if (desktop) await desktop("reload", "clean");
  else await page.reload();
  await page.waitForFunction(() => !!window.workspaceExample);
  await observeDraft(page);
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
  phases.push(...(await page.evaluate(() => window.draftPhases)));
  writeFileSync(join(output, "phases.json"), JSON.stringify(phases, null, 2));
  check(
    "phase_boundaries",
    phases.length === 21 &&
      phases.every(
        (run) =>
          run.waitMs >= 0 &&
          run.transportMs > 0 &&
          run.drawingMs >= 0 &&
          run.readyMs >= run.drawingMs,
      ),
  );
  writeFileSync(join(output, "elapsed-ms.json"), JSON.stringify(elapsed));
}

// A different process and host must receive the file without inheriting
// its preview or validated exports. Only the new native reply can export.
export async function reopenDraftProfile({
  page,
  check,
  click,
  save,
  load,
  output,
  previous,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  for (const [name, smiles] of [
    ["nitrogen", "CCN"],
    ["F", "CCF"],
    ["Cl", "CCCl"],
    ["Br", "CCBr"],
    ["I", "CCI"],
    ["source-halogen", "CC"],
  ]) {
    const path = join(previous, name + ".json");
    const saved = JSON.parse(readFileSync(path, "utf8"));
    await page.evaluate(() => {
      document.querySelector("#status").textContent = "";
    });
    await load("#open-file", path);
    await page.waitForFunction(
      () => document.querySelector("#status").textContent === "Draft opened.",
    );
    check(
      name + "_requires_confirmation",
      await page.evaluate(
        ({ saved }) => {
          const { workspace } = workspaceExample;
          const molecule = workspace.views.molecular.exportSnapshot();
          const target = saved.draft.selection;
          return (
            document.querySelector("[data-draft-preview]").hidden &&
            document.querySelector("#draft-export-owner").disabled &&
            document.querySelector("#draft-atom").value ===
              (target?.semanticId ?? "") &&
            JSON.stringify(molecule) ===
              JSON.stringify(saved.workspace?.molecular ?? saved.molecular) &&
            (!saved.workspace ||
              JSON.stringify(workspace.exportSnapshot()) ===
                JSON.stringify(saved.workspace))
          );
        },
        { saved },
      ),
    );
    await click("#draft-validate");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
    await save("#draft-export-owner", name + "-owner.json");
    const owner = JSON.parse(
      readFileSync(join(output, name + "-owner.json"), "utf8"),
    );
    const source = (saved.workspace?.molecular ?? saved.molecular).document;
    check(
      name + "_validated",
      owner.schemaVersion === saved.schemaVersion &&
        owner.exports.smiles === smiles &&
        owner.source.documentId === source.id &&
        JSON.stringify(owner.source.original) ===
          JSON.stringify(source.original) &&
        JSON.stringify(owner.source.context) ===
          JSON.stringify(source.context) &&
        JSON.stringify(owner.graph) === JSON.stringify(saved.draft.graph),
    );
    if (name !== "nitrogen" && name !== "source-halogen") {
      const first = JSON.parse(
        readFileSync(join(previous, name + "-owner.json"), "utf8"),
      );
      check(
        name + "_fresh_revision",
        first.revision !== owner.revision &&
          JSON.stringify(first.exports) === JSON.stringify(owner.exports),
      );
    }
    await click("#draft-discard");
  }
}
