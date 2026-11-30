import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { receiveQtExample } from "./qt-example.mjs";
import {
  checkLinkedExample,
  checkLinkedTeardown,
} from "./check-linked-example.mjs";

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
    await checkLinkedTeardown({ page, check, receipt });
  },
});
