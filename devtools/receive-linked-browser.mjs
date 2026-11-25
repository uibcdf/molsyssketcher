import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { checkLinkedExample } from "./check-linked-example.mjs";

const [site, output] = process.argv.slice(2);
const receipt = await receiveBrowserExample({
  site,
  output,
  kind: "linked-interaction-example",
  receive: async ({ page, check, files }) => {
    await page.waitForFunction(() => window.linkedExample?.target());
    await page.screenshot({ path: join(output, "initial.png") });
    await checkLinkedExample({
      page,
      check,
      data: JSON.parse(files.get("linked.json")),
    });
    await page.screenshot({ path: join(output, "linked.png") });
    await page.evaluate(() => linkedExample.dispose());
    check(
      "both_views_disposed",
      await page.evaluate(
        () =>
          linkedExample.diagram.state.lifecycle === "disposed" &&
          !document.querySelector("#structure"),
      ),
    );
  },
});
console.log(
  `Received ${Object.keys(receipt.checks).length} live linked browser checks.`,
);
