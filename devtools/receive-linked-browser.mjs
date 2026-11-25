import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { chromium } from "playwright";
import { checkLinkedExample } from "./check-linked-example.mjs";

const [site, output] = process.argv.slice(2);
if (!site || !output)
  throw Error("Supply a staged site and a new output directory.");
mkdirSync(output, { mode: 0o700 });
const manifest = JSON.parse(readFileSync(join(site, "handoff-manifest.json")));
const files = new Map(
  manifest.files.map(({ path, sha256 }) => {
    const bytes = readFileSync(join(site, path));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
    return [path, bytes];
  }),
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--num-raster-threads=1",
  ],
});
const receipt = { browser: browser.version(), checks: {}, errors: [] };
try {
  const page = await browser.newPage({
    viewport: { width: 1240, height: 850 },
  });
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => receipt.errors.push(error.message));
  const origin = "http://linked.example";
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
  await page.goto(origin);
  await page.waitForFunction(() => window.linkedExample?.target());
  await page.screenshot({ path: join(output, "initial.png") });
  const check = (name, value) => {
    receipt.checks[name] = value;
    assert.equal(value, true, name);
  };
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
  assert.deepEqual(receipt.errors, []);
} finally {
  await browser.close();
  writeFileSync(
    join(output, "receipt.json"),
    JSON.stringify(receipt, null, 2) + "\n",
  );
}
console.log(
  `Received ${Object.keys(receipt.checks).length} live linked browser checks.`,
);
