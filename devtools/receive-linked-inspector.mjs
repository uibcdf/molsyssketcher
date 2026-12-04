import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { checkLinkedTeardown } from "./check-linked-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { desktop: { type: "boolean" } },
});
const [mode, siteArg, output, sabueso] = positionals;
assert.ok(
  ["chromium", "qt"].includes(mode) && siteArg && output,
  "Supply a host, staged site, evidence directory and Qt checkout if applicable.",
);
const site = resolve(siteArg);
const scope = "Linked 1BRS inspector and mapped selection lifecycle";

async function receive({ page, check, receipt }) {
  const data = JSON.parse(readFileSync(join(site, "linked.json")));
  await page.waitForFunction(() => window.linkedExample?.target());
  const fieldset = "#interaction-inspector fieldset";
  const select = `${fieldset} button:first-of-type`;
  const clear = `${fieldset} button:last-of-type`;
  const ready = () => page.waitForFunction(() => !!linkedExample.target());
  const click = async (selector) => {
    await page.evaluate((selector) => {
      document.querySelector(selector).scrollIntoView({ block: "center" });
    }, selector);
    await page.locator(selector).click();
  };
  const snapshot = () =>
    page.evaluate(() => {
      const status = document.querySelector(
        "#interaction-inspector [data-inspector-status]",
      );
      return {
        status: status?.textContent,
        applied: linkedExample.applied,
      };
    });
  const chooseFirstRole = () =>
    page.evaluate(() => {
      const picker = document.querySelector("#interaction-inspector select");
      picker.value = picker.querySelector(
        'optgroup[label="Participant roles"] option',
      ).value;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    });

  await chooseFirstRole();
  await click(select);
  await ready();
  const selected = await snapshot();
  check(
    "inspector_displays_the_exact_role_and_maps_the_native_atom",
    selected.status.startsWith("Selected ") &&
      selected.applied.length === 1 &&
      selected.applied[0] === 29,
  );
  await click(select);
  await ready();
  const repeated = await snapshot();
  check(
    "selecting_the_same_target_preserves_the_display_and_mapping",
    repeated.status === selected.status &&
      repeated.applied.length === 1 &&
      repeated.applied[0] === 29,
  );
  await click(clear);
  await ready();
  const cleared = await snapshot();
  check(
    "clear_updates_the_text_and_clears_the_linked_pick",
    cleared.status === "No selection." && cleared.applied.length === 0,
  );

  await chooseFirstRole();
  await click(select);
  await ready();
  await page.evaluate(() => {
    window.inspectorProbeModel = linkedExample.viewer.getStructureData();
  });
  assert.equal(
    await page.evaluate(async (diagramDocument) => {
      return (await linkedExample.diagram.replace(diagramDocument)).status;
    }, data.diagram),
    "accepted",
  );
  await ready();
  const replaced = await snapshot();
  check(
    "diagram_replacement_clears_the_current_selection",
    replaced.status === "No selection.",
  );
  check(
    "diagram_replacement_keeps_the_exact_viewer_model",
    await page.evaluate(
      () =>
        linkedExample.viewer.getStructureData() ===
          window.inspectorProbeModel &&
        linkedExample.viewer.getStructureData().elementCount === 48,
    ),
  );
  await chooseFirstRole();
  await click(select);
  await ready();
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkLinkedTeardown({ page, check, receipt });
  const closed = await snapshot();
  check(
    "closing_the_preview_retires_its_inspector",
    closed.status === undefined,
  );
  receipt.inspector = {
    selection: selected.status,
    mappedAtom: selected.applied[0],
    clear: cleared.status,
    replacement: replaced.status,
  };
}

if (mode === "qt") {
  await receiveQtExample({
    site,
    sabueso,
    output,
    scope,
    desktop: values.desktop,
    receive,
  });
} else {
  await withLoopbackExample(site, (loopbackUrl) =>
    receiveBrowserExample({
      site,
      output,
      kind: "linked-interaction-example",
      loopbackUrl,
      desktop: values.desktop,
      receive,
    }),
  );
}
