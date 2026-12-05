// Developer receiving through Sabueso's existing Qt window and CDP primitives.
// Does not install a product adapter or change the consumer checkout.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { execFileSync } from "node:child_process";

export async function receiveQtExample({
  site: siteArg,
  sabueso: sabuesoArg,
  output: outputArg,
  scope,
  receive,
  desktop = false,
  offscreen = false,
}) {
  if (!siteArg || !sabuesoArg || !outputArg)
    throw Error("Supply site, Sabueso checkout and a new evidence directory.");
  const site = resolve(siteArg),
    sabueso = resolve(sabuesoArg),
    output = resolve(outputArg);
  mkdirSync(output, { mode: 0o700 });
  const { connectNative } = await import(
    pathToFileURL(join(sabueso, "devtools/standalone_probe/cdp_driver.mjs"))
  );
  const { launchOwned } = await import(
    pathToFileURL(join(sabueso, "devtools/standalone_probe/owned_process.mjs"))
  );
  const sha = (raw) => createHash("sha256").update(raw).digest("hex");
  const hostPath = "sabueso/explorer/_qt.py",
    hostBytes = readFileSync(join(sabueso, hostPath));
  const committedHost = execFileSync("git", ["show", `HEAD:${hostPath}`], {
    cwd: sabueso,
  });
  if (!hostBytes.equals(committedHost))
    throw Error(
      "Receive an unchanged committed Qt module; preserve unrelated consumer work.",
    );
  const manifest = readFileSync(join(site, "handoff-manifest.json"));
  const receipt = {
    schemaVersion: 1,
    scope,
    ...(desktop && { displayProfile: "existing-desktop" }),
    ...(offscreen && { displayProfile: "qt-offscreen" }),
    hostHead: execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: sabueso,
      encoding: "utf8",
    }).trim(),
    hostModuleSha256: sha(hostBytes),
    preservedConsumerWork: execFileSync("git", ["status", "--porcelain"], {
      cwd: sabueso,
      encoding: "utf8",
    })
      .trimEnd()
      .split("\n")
      .filter(Boolean),
    manifestSha256: sha(manifest),
    checks: {},
    errors: [],
  };
  const owned = [];
  let browser, accessUrl;
  const launch = (cmd, args, name, env = process.env) => {
    const job = launchOwned(cmd, args, {
      name,
      env,
      logPath: join(output, `${name}.log`),
    });
    owned.push(job);
    return job.child;
  };
  const check = (name, value) => {
    receipt.checks[name] = value === true;
    if (!value) throw Error(`Failed receiving: ${name}`);
  };
  const until = async (work, label) => {
    const stop = Date.now() + 30000;
    while (Date.now() < stop) {
      for (const job of owned) job.assertRunning(label);
      if (await work()) return;
      await delay(100);
    }
    throw Error(`Timed out: ${label}`);
  };
  try {
    const server = launch(
      process.execPath,
      [join(site, "server.mjs")],
      "server",
    );
    let serverText = "";
    server.stdout.on("data", (raw) => {
      serverText += raw;
    });
    await until(
      () => serverText.includes('"accessFile"'),
      "static example readiness",
    );
    const accessFile = JSON.parse(serverText.trim()).accessFile;
    const { url } = JSON.parse(readFileSync(accessFile));
    accessUrl = url;
    const origin = new URL(url).origin;
    check(
      "unauthenticated_origin_refuses",
      (await fetch(origin + "/")).status === 404,
    );
    check(
      "foreign_origin_refuses",
      (await fetch(url, { headers: { Origin: "https://invalid.example" } }))
        .status === 403,
    );
    check(
      "write_methods_refuse",
      (await fetch(url, { method: "POST" })).status === 405,
    );
    const env = { ...process.env };
    if (!desktop) {
      Object.assign(env, {
        LIBGL_ALWAYS_SOFTWARE: "1",
        LIBGL_DRIVERS_PATH: "/usr/lib/x86_64-linux-gnu/dri",
        QT_QPA_PLATFORM: offscreen ? "offscreen" : "xcb",
        QTWEBENGINE_CHROMIUM_FLAGS:
          "--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-compositing --num-raster-threads=1",
      });
    }
    if (!desktop && !offscreen) {
      const xvfb = launch(
        "Xvfb",
        ["-displayfd", "3", "-screen", "0", "1280x900x24", "-nolisten", "tcp"],
        "xvfb",
        env,
      );
      let display = "";
      xvfb.stdio[3].on("data", (raw) => {
        display += raw;
      });
      await until(() => /^\d+\n$/.test(display), "owned X display");
      env.DISPLAY = ":" + display.trim();
    }
    const portReservation = createServer();
    await new Promise((done) => portReservation.listen(0, "127.0.0.1", done));
    const port = portReservation.address().port;
    await new Promise((done) => portReservation.close(done));
    launch(
      "python",
      [
        "-c",
        "import sys; from pathlib import Path; from sabueso.explorer._qt import _window; _window(sys.argv[1], debug_port=int(sys.argv[2]), capture_directory=Path(sys.argv[3]))",
        url,
        String(port),
        output,
      ],
      "qt",
      env,
    );
    await until(async () => {
      try {
        browser = await connectNative(`http://127.0.0.1:${port}`);
        return true;
      } catch {
        return false;
      }
    }, "Qt observation endpoint");
    const page = browser.contexts()[0].pages()[0];
    page.on("pageerror", (error) =>
      receipt.errors.push(String(error).replaceAll(url, "[owned-origin]/")),
    );
    await page.waitForFunction(
      (expected) => location.href === expected,
      accessUrl,
    );
    check("owned_frame_verified", true);
    receipt.browser = await page.send("Browser.getVersion");
    await receive({ page, receipt, check, site, output, until });
    check(
      "example_assets_and_host_module_unchanged",
      JSON.parse(manifest).files.every(
        (f) => sha(readFileSync(join(site, f.path))) === f.sha256,
      ) &&
        sha(readFileSync(join(site, "handoff-manifest.json"))) ===
          receipt.manifestSha256 &&
        sha(readFileSync(join(sabueso, hostPath))) === receipt.hostModuleSha256,
    );
    check("no_page_script_errors", receipt.errors.length === 0);
    receipt.state = "passed";
  } catch (error) {
    receipt.state = "failed";
    receipt.errors.push(
      accessUrl
        ? String(error).replaceAll(accessUrl, "[owned-origin]/")
        : String(error),
    );
    process.exitCode = 1;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        receipt.state = "failed";
        receipt.errors.push(
          accessUrl
            ? String(error).replaceAll(accessUrl, "[owned-origin]/")
            : String(error),
        );
        process.exitCode = 1;
      }
    }
    for (const job of [...owned].reverse()) {
      const child = job.child;
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
        await Promise.race([
          new Promise((done) => child.once("exit", done)),
          delay(5000),
        ]);
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
          await new Promise((done) => child.once("exit", done));
        }
      }
      job.closeLog();
    }
    receipt.ownedProcessesTerminated = owned.every(
      (job) => job.child.exitCode !== null || job.child.signalCode !== null,
    );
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
  }

  return receipt;
}
