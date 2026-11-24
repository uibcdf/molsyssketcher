// Developer receiving through Sabueso's existing Qt window and CDP primitives.
// Does not install a product adapter or change the consumer checkout.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { execFileSync } from "node:child_process";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const [siteArg, sabuesoArg, outputArg] = process.argv.slice(2);
if (!siteArg || !sabuesoArg || !outputArg)
  throw Error(
    "Usage: receive-molecular-example-qt.mjs SITE SABUESO_CHECKOUT NEW_EVIDENCE_DIRECTORY",
  );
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
  scope:
    "Retained BTS source example and current public ESM in the existing Sabueso QWebEngine window; no React Card/Deck product integration, 3D, release or full primary-view qualification",
  hostHead: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: sabueso,
    encoding: "utf8",
  }).trim(),
  hostModuleSha256: sha(hostBytes),
  preservedConsumerWork: execFileSync("git", ["status", "--porcelain"], {
    cwd: sabueso,
    encoding: "utf8",
  })
    .trim()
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
  const server = launch(process.execPath, [join(site, "server.mjs")], "server");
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
  const env = {
    ...process.env,
    LIBGL_ALWAYS_SOFTWARE: "1",
    LIBGL_DRIVERS_PATH: "/usr/lib/x86_64-linux-gnu/dri",
    QT_QPA_PLATFORM: "xcb",
    QTWEBENGINE_CHROMIUM_FLAGS:
      "--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-compositing --num-raster-threads=1",
  };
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
    () =>
      window.molecularExample?.view.state.accepted !== null &&
      document.querySelector("#status").textContent.startsWith("Ready"),
  );
  receipt.browser = await page.send("Browser.getVersion");
  const initial = await page.evaluate(() => {
    const { view, binding } = molecularExample,
      { document: input, scene } = view.state.accepted;
    window.sourceReceiving = {
      accepted: view.state.accepted,
      original: JSON.stringify(input.original),
      camera: JSON.stringify(view.state.viewport),
    };
    return {
      atoms: scene.atoms.length,
      bonds: scene.bonds.length,
      original: input.original,
      binding,
    };
  });
  receipt.source = initial;
  const reference = JSON.parse(readFileSync(join(site, "reference.json")));
  const drawing = await page.evaluate(
    `() => (${captureMolecularDrawing.toString()})(molecularExample.view.state.accepted.scene, document.querySelector('#drawing svg'), molecularExample.view.state.accepted.document, ${JSON.stringify(reference.isomericSmiles)}, 'retained-bts-qt')`,
  );
  writeFileSync(
    join(output, "drawing.json"),
    JSON.stringify(drawing, null, 2) + "\n",
  );
  check("retained_bts_counts", initial.atoms === 17 && initial.bonds === 18);
  const point = await page.evaluate(() => {
    const { view } = molecularExample,
      atom = view.state.accepted.scene.atoms[0];
    const p = new DOMPoint(atom.position.x, atom.position.y).matrixTransform(
      document.querySelector("#drawing svg").getScreenCTM(),
    );
    return { x: p.x, y: p.y, semanticId: atom.semanticId };
  });
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {
      type,
      x: point.x,
      y: point.y,
      ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
    });
  check(
    "actual_pointer_selects_exact_atom",
    await page.evaluate(
      (id) =>
        molecularExample.view.state.selection?.kind === "atom" &&
        molecularExample.view.state.selection.semanticId === id,
      point.semanticId,
    ),
  );
  const atomInspection = await page.evaluate(() =>
    molecularExample.view.inspectSelection(
      molecularExample.view.state.selection,
    ),
  );
  check(
    "selection_resolves_retained_source_and_display",
    atomInspection.original.data === initial.original.data &&
      atomInspection.selection.displayId === atomInspection.depiction.id &&
      atomInspection.selection.semanticId === atomInspection.semantic.id,
  );
  await page.evaluate(() => {
    sourceReceiving.selection = JSON.stringify(
      molecularExample.view.state.selection,
    );
    sourceReceiving.camera = JSON.stringify(
      molecularExample.view.state.viewport,
    );
  });
  await page.getByRole("button", { name: "Original declaration" }).click();
  await page.waitForFunction(() => !document.querySelector("#original").hidden);
  check(
    "source_navigation_retains_accepted_drawing",
    await page.evaluate(
      () =>
        molecularExample.view.state.accepted === sourceReceiving.accepted &&
        document
          .querySelector("#capture")
          .textContent.includes(molecularExample.binding.sourceSha256),
    ),
  );
  check(
    "consumer_context_remains_explicit",
    await page.evaluate(
      () =>
        molecularExample.binding.consumerContext === null ||
        document
          .querySelector("#capture")
          .textContent.includes(molecularExample.binding.consumerContext.card),
    ),
  );
  await page.screenshot({ path: join(output, "original-source.png") });
  await page.getByRole("button", { name: "Back to the same drawing" }).click();
  await page.waitForFunction(() => !document.querySelector("#reading").hidden);
  check(
    "back_retains_same_document_and_selection",
    await page.evaluate(
      () =>
        molecularExample.view.state.accepted === sourceReceiving.accepted &&
        JSON.stringify(molecularExample.view.state.selection) ===
          sourceReceiving.selection &&
        JSON.stringify(molecularExample.view.state.viewport) ===
          sourceReceiving.camera,
    ),
  );
  check(
    "back_retains_original_declaration",
    await page.evaluate(
      () =>
        JSON.stringify(
          molecularExample.view.state.accepted.document.original,
        ) === sourceReceiving.original,
    ),
  );
  const bond = await page.evaluate(() => {
    const { view } = molecularExample,
      b = view.state.accepted.scene.bonds[0];
    const a = view.state.accepted.scene.atoms.find(
        (a) => a.displayId === b.atoms[0],
      ),
      c = view.state.accepted.scene.atoms.find(
        (a) => a.displayId === b.atoms[1],
      );
    const p = new DOMPoint(
      (a.position.x + c.position.x) / 2,
      (a.position.y + c.position.y) / 2,
    ).matrixTransform(document.querySelector("#drawing svg").getScreenCTM());
    return { x: p.x, y: p.y, id: b.semanticId };
  });
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {
      type,
      x: bond.x,
      y: bond.y,
      button: "left",
      clickCount: 1,
    });
  check(
    "actual_pointer_selects_exact_bond",
    await page.evaluate(
      (id) =>
        molecularExample.view.state.selection?.kind === "bond" &&
        molecularExample.view.inspectSelection(
          molecularExample.view.state.selection,
        ).semantic.id === id,
      bond.id,
    ),
  );
  await page.evaluate(() => document.querySelector("#drawing svg").focus());
  await page.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "ArrowRight",
    code: "ArrowRight",
    windowsVirtualKeyCode: 39,
    nativeVirtualKeyCode: 39,
  });
  await page.keyboard.press("Enter");
  check(
    "actual_keyboard_selects_atom",
    await page.evaluate(
      () => molecularExample.view.state.selection?.kind === "atom",
    ),
  );
  const robustness = await page.evaluate(async () => {
    const { view } = molecularExample,
      accepted = view.state.accepted,
      pick = view.state.selection;
    const bad = structuredClone(accepted.document);
    bad.depiction.atoms[0].atomId = "unmapped";
    const failed = await view.replace(bad);
    const retained =
      view.state.accepted === accepted &&
      view.inspectSelection(pick).kind === "atom";
    const before = JSON.stringify(view.state.viewport);
    view.zoomBy(1.25);
    view.panBy(12, 8);
    const moved = JSON.stringify(view.state.viewport) !== before;
    view.fit();
    view.resize(780, 400);
    const independent = document.createElement("div");
    independent.style.cssText = "height:240px;width:400px";
    document.body.append(independent);
    const module = await import("./assets/share/molsyssketcher/dist/index.js");
    const other = module.createMolecularSvgView(independent, {
      instanceId: "independent-source-reference",
    });
    await other.replace(accepted.document);
    await view.replace(accepted.document);
    let stale = false;
    try {
      view.inspectSelection(pick);
    } catch {
      stale = true;
    }
    const svg = view.exportSvg();
    view.dispose();
    const survived =
      other.state.accepted !== null && other.state.lifecycle === "ready";
    other.dispose();
    independent.remove();
    let disposed = false;
    try {
      view.inspectSelection(pick);
    } catch {
      disposed = true;
    }
    return {
      failed_preserves_source: failed.status === "failed" && retained,
      public_zoom_pan_fit_resize: moved,
      stale_selection_refuses: stale,
      independent_instance_survives_disposal: survived,
      disposed_inspection_refuses: disposed,
      original_still_unchanged:
        JSON.stringify(accepted.document.original) === sourceReceiving.original,
      export_has_no_access_url: !svg.includes(location.pathname.split("/")[1]),
      svg,
    };
  });
  writeFileSync(join(output, "figure.svg"), robustness.svg);
  delete robustness.svg;
  for (const [name, value] of Object.entries(robustness)) check(name, value);
  await page.evaluate(async () => {
    document.querySelector("#theme").value = "dark";
    document.querySelector("#theme").dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(
    () => molecularExample.view.state.accepted !== null,
  );
  await page.screenshot({ path: join(output, "drawing.png") });
  writeFileSync(join(output, "capture-request"), "capture");
  await until(
    () => existsSync(join(output, "native.png")),
    "native window capture",
  );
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
  if (browser) await browser.close();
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
