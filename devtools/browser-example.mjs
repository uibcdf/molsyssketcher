import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { chromium } from "playwright";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function browserDisplayArgs() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      desktop: { type: "boolean" },
      "single-process": { type: "boolean" },
    },
  });
  if (values.desktop && !(process.env.DISPLAY || process.env.WAYLAND_DISPLAY))
    throw Error("Desktop receiving needs a graphical session.");
  if (values["single-process"] && !values.desktop)
    throw Error("Use --single-process with --desktop and trusted test files.");
  return {
    positionals,
    display: {
      desktop: values.desktop,
      singleProcess: values["single-process"],
    },
  };
}

export async function withLoopbackExample(site, receive) {
  const server = spawn(process.execPath, [join(site, "server.mjs")], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = once(server, "close");
  const lines = createInterface({ input: server.stdout });
  try {
    const [line] = await Promise.race([
      once(lines, "line", { signal: AbortSignal.timeout(10000) }),
      closed.then(() => {
        throw Error("Local example server ended before readiness.");
      }),
    ]);
    const { accessFile } = JSON.parse(line);
    const { url } = JSON.parse(readFileSync(accessFile));
    return await receive(url);
  } finally {
    lines.close();
    server.kill();
    await closed;
  }
}

export async function receiveBrowserExample({
  site,
  output,
  kind,
  receive,
  loopbackUrl,
  nativeAccessibility = false,
  desktop = false,
  singleProcess = false,
  backForwardCache = false,
  softwareCompositing = false,
  forwardedLoopback = false,
}) {
  if (!site || !output)
    throw Error("Supply a staged site and a new output directory.");
  const raw = readFileSync(join(site, "handoff-manifest.json"));
  const manifest = JSON.parse(raw);
  assert.equal(manifest.kind, kind);
  const files = new Map(
    manifest.files.map(({ path, sha256 }) => {
      const bytes = readFileSync(join(site, path));
      assert.equal(hash(bytes), sha256);
      return [path, bytes];
    }),
  );
  mkdirSync(output, { mode: 0o700 });
  const options = {
    headless: !nativeAccessibility && !desktop,
    ignoreDefaultArgs: backForwardCache
      ? ["--disable-back-forward-cache"]
      : undefined,
    env: nativeAccessibility
      ? { ...process.env, LD_LIBRARY_PATH: "", LP_NUM_THREADS: "1" }
      : undefined,
    executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
    args: [
      ...(forwardedLoopback
        ? ["--host-resolver-rules=MAP 127.0.0.1 127.0.0.2"]
        : []),
      ...(desktop
        ? []
        : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
      ...(softwareCompositing ? ["--disable-gpu-compositing"] : []),
      // Opt in only for trusted local fixtures on task-limited hosts.
      // Keep this diagnostic separate from ordinary multiprocess results.
      ...(singleProcess
        ? [
            "--single-process",
            "--in-process-gpu",
            "--enable-features=NetworkServiceInProcess",
            "--disable-threaded-animation",
            "--disable-threaded-scrolling",
          ]
        : []),
      "--num-raster-threads=1",
      ...(desktop && !nativeAccessibility ? ["--window-size=1280,900"] : []),
      ...(nativeAccessibility
        ? [
            "--force-renderer-accessibility",
            "--disable-gpu",
            "--disable-software-rasterizer",
            "--disable-threaded-compositing",
            "--single-process",
          ]
        : []),
    ],
  };
  const receipt = {
    state: "failed",
    manifestSha256: hash(raw),
    ...(desktop && { displayProfile: "existing-desktop" }),
    ...(singleProcess && { singleProcess: true }),
    checks: {},
    errors: [],
  };
  const recordError = (error) => {
    const message = error instanceof Error ? error.message : String(error);
    receipt.errors.push(
      loopbackUrl
        ? message.replaceAll(loopbackUrl, "[owned-origin]/")
        : message,
    );
  };
  let browser;
  let failure;
  let received = false;
  try {
    browser = await chromium.launch(options);
    receipt.browser = browser.version();
    const page = await browser.newPage({
      viewport: desktop ? null : { width: 1240, height: 850 },
    });
    page.setDefaultTimeout(20000);
    page.on("pageerror", recordError);
    const origin = "http://sketcher.example";
    if (!loopbackUrl)
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        const path = url.pathname.slice(1) || "index.html";
        if (url.origin !== origin || !files.has(path)) return route.abort();
        await route.fulfill({
          status: 200,
          body: files.get(path),
          contentType: path.endsWith(".html")
            ? "text/html"
            : path.endsWith(".json")
              ? "application/json"
              : "application/javascript",
        });
      });
    const response = await page.goto(loopbackUrl ?? origin);
    if (forwardedLoopback) {
      const server = await response.serverAddr();
      assert.equal(server?.ipAddress, "127.0.0.2");
      receipt.forwardedLoopback = true;
    }
    if (desktop) await page.bringToFront();
    const check = (name, value) => {
      receipt.checks[name] = value;
      assert.equal(value, true, name);
    };
    await receive({ page, check, files, output, receipt });
    received = true;
  } catch (error) {
    failure = error;
    recordError(error);
  }
  try {
    await browser?.close();
    if (received) assert.deepEqual(receipt.errors, []);
  } catch (error) {
    if (received) failure = error;
    received = false;
    recordError(error);
  }
  if (received) receipt.state = "passed";
  writeFileSync(
    join(output, "receipt.json"),
    JSON.stringify(receipt, null, 2) + "\n",
  );
  if (!received) throw failure;
  return receipt;
}
