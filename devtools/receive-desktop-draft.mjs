import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { receiveWorkspaceDraft } from "./receive-workspace-draft.mjs";

const [installedArg, outputArg, sabuesoArg] = process.argv.slice(2);
if (!installedArg || !outputArg || !sabuesoArg)
  throw Error(
    "Supply the private desktop installation, evidence path and Sabueso test driver checkout.",
  );
const installed = resolve(installedArg);
const output = resolve(outputArg);
const driver = resolve(sabuesoArg, "devtools/standalone_probe");
const { connectNative } = await import(
  pathToFileURL(join(driver, "cdp_driver.mjs"))
);
const { launchOwned } = await import(
  pathToFileURL(join(driver, "owned_process.mjs"))
);
const pkg = join(installed, "molsyssketcher_desktop");
const sha = (file) =>
  createHash("sha256")
    .update(readFileSync(join(pkg, file)))
    .digest("hex");
const receipt = {
  state: "failed",
  displayProfile: "qt-offscreen",
  manifestSha256: sha("site/handoff-manifest.json"),
  workerSha256: sha("draft-preparer.pyz"),
  checks: {},
  errors: [],
};
const check = (name, value) => {
  receipt.checks[name] = value === true;
  assert.equal(value, true, name);
};
mkdirSync(output, { mode: 0o700 });
const reservation = createServer();
await new Promise((done) => reservation.listen(0, "127.0.0.1", done));
const port = reservation.address().port;
await new Promise((done) => reservation.close(done));
const { child, assertRunning, closeLog } = launchOwned(
  "python",
  [join(installed, "bin", "molsyssketcher")],
  {
    name: "standalone MolSysSketcher",
    logPath: join(output, "desktop.log"),
    cwd: dirname(output),
    env: {
      ...process.env,
      PYTHONPATH: installed,
      QT_QPA_PLATFORM: "offscreen",
      LIBGL_ALWAYS_SOFTWARE: "1",
      LIBGL_DRIVERS_PATH: "/usr/lib/x86_64-linux-gnu/dri",
      QTWEBENGINE_REMOTE_DEBUGGING: `127.0.0.1:${port}`,
      QTWEBENGINE_CHROMIUM_FLAGS:
        "--disable-gpu --disable-gpu-compositing --num-raster-threads=1",
    },
  },
);
const exited = once(child, "exit");
let browser;
try {
  const deadline = Date.now() + 15000;
  while (!browser && Date.now() < deadline) {
    assertRunning("desktop readiness");
    try {
      browser = await connectNative(`http://127.0.0.1:${port}`);
    } catch {
      await delay(100);
    }
  }
  assert(browser, "The standalone Qt page did not become available.");
  const page = browser.contexts()[0].pages()[0];
  page.on("pageerror", (error) => receipt.errors.push(String(error)));
  await page.waitForFunction(
    () => location.href === "molsyssketcher://workspace/index.html",
  );
  receipt.browser = await page.send("Browser.getVersion");
  await receiveWorkspaceDraft(
    { page, check, receipt, output },
    (method, params) => page.send(method, params),
  );
  assert.deepEqual(receipt.errors, []);
  receipt.state = "passed";
} catch (error) {
  receipt.errors.push(String(error));
} finally {
  try {
    await browser?.close();
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([exited, delay(3000)]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await exited;
      }
    }
    closeLog();
    writeFileSync(
      join(output, "receipt.json"),
      JSON.stringify(receipt, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        state: receipt.state,
        checks: Object.keys(receipt.checks).length,
        errors: receipt.errors,
      }),
    );
    if (receipt.state !== "passed") process.exitCode = 1;
  }
}
