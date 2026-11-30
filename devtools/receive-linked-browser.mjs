import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import {
  checkLinkedExample,
  checkLinkedTeardown,
} from "./check-linked-example.mjs";

const [site, output] = process.argv.slice(2);
const receipt = await receiveBrowserExample({
  site,
  output,
  kind: "linked-interaction-example",
  receive: async ({ page, check, files, receipt }) => {
    await page.waitForFunction(() => window.linkedExample?.target());
    await page.screenshot({ path: join(output, "initial.png") });
    await checkLinkedExample({
      page,
      check,
      data: JSON.parse(files.get("linked.json")),
    });
    await page.screenshot({ path: join(output, "linked.png") });
    await checkLinkedTeardown({ page, check, receipt });
  },
});
console.log(
  `Received ${Object.keys(receipt.checks).length} live linked browser checks.`,
);
