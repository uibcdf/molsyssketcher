import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { stageExample } from "./staged-example.mjs";

const [host, input, output, sabueso] = process.argv.slice(2);
assert.ok(["chromium", "qt"].includes(host) && input && output);
const kind = "linked-interaction-example";
const site = resolve(input);
const manifest = JSON.parse(readFileSync(join(site, "handoff-manifest.json")));
assert.equal(manifest.kind, kind);
const hashes = new Map(
  manifest.files.map(({ path, sha256 }) => [path, sha256]),
);
const files = {};
for (const path of [
  "index.html",
  "linked.mjs",
  "linked.json",
  "viewer.js",
  "structure.html",
  "structure.mjs",
]) {
  const data = readFileSync(join(site, path));
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    hashes.get(path),
  );
  files[path] = data;
}

const entry = 'import { MolSysViewerController } from "./viewer.js";';
const source = files["structure.mjs"].toString("utf8");
assert.ok(source.startsWith(entry));
files["structure.mjs"] = source.replace(
  entry,
  `${entry}
const create = MolSysViewerController.create.bind(MolSysViewerController);
MolSysViewerController.create = async (...args) => {
  const viewer = await create(...args);
  const gate = Promise.withResolvers();
  const observed = { release: gate.resolve, disposed: 0, operations: [] };
  const dispose = viewer.dispose.bind(viewer);
  viewer.dispose = () => {
    ++observed.disposed;
    dispose();
  };
  const send = viewer.handleMessage.bind(viewer);
  viewer.handleMessage = (message, options) => {
    observed.operations.push(message.op);
    return send(message, options);
  };
  parent.heldStartup = observed;
  await gate.promise;
  return viewer;
};`,
);

async function receive({ page, check, receipt }) {
  await page.waitForFunction(() => !!window.heldStartup);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    window.heldStartup.release();
  });
  await page.waitForFunction(() => {
    const { disposed, operations } = window.heldStartup;
    return disposed || operations.length;
  });
  const result = await page.evaluate(() => {
    const { disposed, operations } = window.heldStartup;
    return {
      disposed,
      operations,
      diagramPublished: !!window.linkedExample,
      retiredFrame: !document.querySelector("#structure"),
    };
  });
  receipt.heldStartup = result;
  check(
    "pagehide_before_viewer_ready_retires_late_instance",
    result.disposed === 1 &&
      result.operations.length === 0 &&
      !result.diagramPublished &&
      result.retiredFrame,
  );
}

const work = mkdtempSync(join(tmpdir(), "sketcher-linked-startup-"));
try {
  const trial = join(work, "site");
  stageExample(trial, { kind, files, installedPrefix: join(site, "assets") });
  if (host === "chromium")
    await receiveBrowserExample({ site: trial, output, kind, receive });
  else
    await receiveQtExample({
      site: trial,
      output,
      sabueso,
      scope: "Pagehide before the real linked viewer returns its controller",
      receive,
    });
} finally {
  rmSync(work, { recursive: true, force: true });
}
