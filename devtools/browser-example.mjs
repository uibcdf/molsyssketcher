import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function receiveBrowserExample({
  site,
  output,
  kind,
  receive,
  loopbackUrl,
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
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--num-raster-threads=1",
    ],
  });
  const receipt = {
    browser: browser.version(),
    manifestSha256: hash(raw),
    checks: {},
    errors: [],
  };
  try {
    const page = await browser.newPage({
      viewport: { width: 1240, height: 850 },
    });
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) =>
      receipt.errors.push(
        loopbackUrl
          ? error.message.replaceAll(loopbackUrl, "[owned-origin]/")
          : error.message,
      ),
    );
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
    await page.goto(loopbackUrl ?? origin);
    const check = (name, value) => {
      receipt.checks[name] = value;
      assert.equal(value, true, name);
    };
    await receive({ page, check, files, output });
    assert.deepEqual(receipt.errors, []);
  } finally {
    await browser.close();
    writeFileSync(
      join(output, "receipt.json"),
      JSON.stringify(receipt, null, 2) + "\n",
    );
  }
  return receipt;
}
