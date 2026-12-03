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
const scope = "Linked 1BRS development inspector and cancelable announcements";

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
        "#interaction-inspector [role=status]",
      );
      return {
        messages: linkedInspectorProbe.messages,
        status: status?.textContent,
        live: status?.getAttribute("aria-live"),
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

  await page.evaluate(() => {
    window.linkedInspectorProbe = { consume: true, messages: [] };
    document.addEventListener(
      "molsyssketcher-inspector-announcement",
      (event) => {
        if (linkedInspectorProbe.consume) event.preventDefault();
        linkedInspectorProbe.messages.push({
          text: event.detail,
          cancelable: event.cancelable,
          accepted: event.defaultPrevented,
          fromDocument: event.target === document,
        });
      },
    );
  });
  await chooseFirstRole();
  await click(select);
  await ready();
  const selected = await snapshot();
  check(
    "inspector_emits_exact_cancelable_selection_and_maps_the_native_atom",
    selected.messages.length === 1 &&
      selected.messages[0].text === selected.status &&
      selected.status.startsWith("Selected ") &&
      selected.messages[0].cancelable &&
      selected.messages[0].accepted &&
      selected.messages[0].fromDocument &&
      selected.live === "off" &&
      selected.applied.length === 1 &&
      selected.applied[0] === 29,
  );
  await click(select);
  await ready();
  check(
    "same_selection_sends_no_duplicate_announcement",
    (await snapshot()).messages.length === 1,
  );
  await page.evaluate(() => {
    linkedInspectorProbe.consume = false;
  });
  await click(clear);
  await ready();
  const cleared = await snapshot();
  check(
    "uncanceled_clear_preserves_the_browser_status_and_clears_the_linked_pick",
    cleared.messages.length === 2 &&
      cleared.messages[1].text === "No selection." &&
      !cleared.messages[1].accepted &&
      cleared.status === cleared.messages[1].text &&
      cleared.applied.length === 0,
  );

  await chooseFirstRole();
  await click(select);
  await ready();
  await page.evaluate(() => {
    window.inspectorProbeModel = linkedExample.viewer.getStructureData();
  });
  const beforeReplace = (await snapshot()).messages.length;
  assert.equal(
    await page.evaluate(async (diagramDocument) => {
      return (await linkedExample.diagram.replace(diagramDocument)).status;
    }, data.diagram),
    "accepted",
  );
  await ready();
  const replaced = await snapshot();
  check(
    "diagram_replacement_emits_one_current_clear",
    replaced.messages.length === beforeReplace + 1 &&
      replaced.messages.at(-1).text === "No selection." &&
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
  const beforeClose = await snapshot();
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkLinkedTeardown({ page, check, receipt });
  const closed = await snapshot();
  check(
    "closing_the_preview_retires_its_inspector_silently",
    closed.status === undefined &&
      closed.messages.length === beforeClose.messages.length,
  );
  receipt.inspectorAnnouncements = {
    selection: selected.messages[0],
    clear: cleared.messages[1],
    replacement: replaced.messages.at(-1),
    additionalAfterClose: closed.messages.length - beforeClose.messages.length,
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
