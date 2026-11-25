import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { receiveQtExample } from "./qt-example.mjs";
import { checkLinkedExample } from "./check-linked-example.mjs";

const [site, sabueso, output] = process.argv.slice(2);
await receiveQtExample({
  site,
  sabueso,
  output,
  scope:
    "Actual native interaction role linked to the live MolSysViewer canvas in the Qt development host",
  receive: async ({ page, check, site, output, until, receipt }) => {
    const data = JSON.parse(readFileSync(join(site, "linked.json")));
    await checkLinkedExample({ page, check, data });
    receipt.viewerRuntime = data.runtime;
    await page.screenshot({ path: join(output, "linked.png") });
    writeFileSync(join(output, "capture-request"), "capture");
    await until(() => existsSync(join(output, "native.png")), "native capture");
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
