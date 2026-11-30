import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { receiveBrowserExample } from "../../devtools/browser-example.mjs";

test("Chromium receipts distinguish a checked run from an interrupted run", async (t) => {
  const site = mkdtempSync(join(tmpdir(), "sketcher-receiving-"));
  t.after(() => rmSync(site, { recursive: true, force: true }));
  const html = "<!doctype html><title>Receiving control</title>";
  const sha256 = createHash("sha256").update(html).digest("hex");
  const kind = "receiving-control";
  writeFileSync(join(site, "index.html"), html);
  writeFileSync(
    join(site, "handoff-manifest.json"),
    JSON.stringify({ kind, files: [{ path: "index.html", sha256 }] }),
  );
  const interrupted = join(site, "interrupted");
  const reason = "Capture interrupted after the page closed";
  await assert.rejects(
    receiveBrowserExample({
      site,
      output: interrupted,
      kind,
      receive: async ({ page, check }) => {
        check(
          "staged fixture reached",
          (await page.title()) === "Receiving control",
        );
        await page.close();
        throw new Error(reason);
      },
    }),
    { message: reason },
  );
  const failed = JSON.parse(readFileSync(join(interrupted, "receipt.json")));
  assert.equal(failed.state, "failed");
  assert.deepEqual(failed.checks, { "staged fixture reached": true });
  assert.deepEqual(failed.errors, [reason]);

  const output = join(site, "accepted");
  const receipt = await receiveBrowserExample({
    site,
    output,
    kind,
    receive: async ({ page, check }) => {
      check(
        "staged fixture reached",
        (await page.title()) === "Receiving control",
      );
    },
  });
  assert.equal(receipt.state, "passed");
  assert.deepEqual(receipt.errors, []);
  assert.deepEqual(
    JSON.parse(readFileSync(join(output, "receipt.json"))),
    receipt,
  );
});
