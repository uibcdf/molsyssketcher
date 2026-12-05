import assert from "node:assert/strict";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const kind = "workspace-example";

export async function receiveWorkspaceDraft(
  { page, check, receipt, output },
  send,
) {
  async function click(selector) {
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
  }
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
  const validate = async () => {
    await click("#draft-validate");
    await status("Draft validated by RDKit");
  };
  const style = (id) =>
    page.evaluate(
      (id) =>
        document.querySelector(`[data-draft-preview] [data-bond-id="${id}"]`)
          ?.dataset.bondStyle ?? null,
      id,
    );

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
  await click("#draft-start");
  await status("Draft opened from the original source.");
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

  await choose("#draft-bond", "bond:0");
  await choose("#draft-order", "2");
  await click("#draft-change-bond");
  await validate();
  check(
    "changing_bond_order_draws_the_native_double_bond",
    (await style("bond:0")) === "double",
  );
  receipt.provider = await page.evaluate(
    () => document.querySelector("#draft-status").textContent,
  );

  await choose("#draft-bond", "bond:1");
  await choose("#draft-order", "3");
  await click("#draft-change-bond");
  await click("#draft-validate");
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

  await choose("#draft-order", "1");
  await click("#draft-change-bond");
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

  await click("#draft-discard");
  check(
    "discard_preserves_source_and_interaction_workspace",
    (await selectedOxygen()) &&
      (await page.evaluate(
        (before) =>
          document.querySelector("#draft-tools").hidden &&
          document.querySelector("[data-draft-preview]").hidden &&
          JSON.stringify(window.workspaceExample.workspace.exportSnapshot()) ===
            before,
        original,
      )),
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
          await receiveWorkspaceDraft(context, (method, params) =>
            cdp.send(method, params),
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
