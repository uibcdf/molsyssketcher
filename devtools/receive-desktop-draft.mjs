import { workspaceClick } from "./workspace-journeys.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { receiveWorkspaceDraft } from "./receive-workspace-draft.mjs";
import { receiveCycle } from "./receive-workspace-cycle.mjs";
import { receiveStart } from "./receive-workspace-start.mjs";
import { systemJourneys } from "./receive-system-catalogue.mjs";
import { verify } from "./receive-workspace-providers.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    staged: { type: "boolean" },
    desktop: { type: "boolean" },
  },
});
const { staged, desktop: onDisplay } = values;
const [installedArg, outputArg, sabuesoArg, cycle, previous] = positionals;
if (onDisplay && !process.env.DISPLAY)
  throw Error("Desktop receiving needs an X11 display.");
if (
  cycle &&
  !systemJourneys.has(cycle) &&
  !["write", "reopen", "start", "verify"].includes(cycle)
)
  throw Error(
    "Use write, reopen, start, verify or a workspace journey from receive-system-catalogue.mjs.",
  );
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
  displayProfile: onDisplay ? "qt-xcb-display" : "qt-offscreen",
  application: staged ? "staged-source" : "installed",
  manifestSha256: sha("site/handoff-manifest.json"),
  workerSha256:
    cycle === "annotations-open" &&
    !existsSync(join(pkg, "system-inventory.pyz"))
      ? null
      : sha(
          systemJourneys.has(cycle)
            ? "system-inventory.pyz"
            : cycle === "verify"
              ? "verify-page.pyz"
              : "draft-preparer.pyz",
        ),
  checks: {},
  errors: [],
};
const check = (name, value) => {
  receipt.checks[name] = value === true;
  assert.equal(value, true, name);
};
const chooseSaveTarget = cycle
  ? `
import runpy
import sys
from pathlib import Path
from PySide6.QtCore import QTimer
from PySide6.QtWidgets import QApplication, QFileDialog, QLineEdit, QMainWindow, QMessageBox
from PySide6.QtWebEngineCore import QWebEngineDownloadRequest

launcher, destination = sys.argv[1:]
root = Path(destination)
command = root / "choose.txt"
run = QApplication.exec
request = root / "departure.txt"
reply = root / "response.txt"
set_directory = QWebEngineDownloadRequest.setDownloadDirectory

def select_directory(download, directory):
    if (root / "fail-write").exists():
        (root / "fail-write").unlink()
        directory = str(root / "molecular.json" / "unavailable")
    set_directory(download, directory)

QWebEngineDownloadRequest.setDownloadDirectory = select_directory

def depart(window):
    action, choice = request.read_text().split()
    request.unlink()
    view = window.centralWidget()
    def loaded(ok):
        view.loadFinished.disconnect(loaded)
        if not reply.exists():
            reply.write_text("clean" if ok else "failed")
    if choice == "clean":
        view.loadFinished.connect(loaded)
    else:
        def answer():
            for widget in QApplication.topLevelWidgets():
                if isinstance(widget, QMessageBox) and widget.isVisible():
                    assert widget.windowTitle() == "Unsaved changes"
                    assert widget.defaultButton() == widget.button(QMessageBox.StandardButton.Cancel)
                    reply.write_text(choice)
                    widget.button(getattr(QMessageBox.StandardButton, choice)).click()
                    return
            QTimer.singleShot(30, answer)
        QTimer.singleShot(30, answer)
    if action == "close":
        window.close()
    else:
        view.reload()

def receive():
    windows = QApplication.topLevelWidgets()
    if request.exists():
        depart(next(w for w in windows if isinstance(w, QMainWindow)))
        return
    if (root / "close").exists():
        for window in windows:
            if isinstance(window, QMainWindow):
                window.close()
        return
    if not command.is_file():
        return
    for dialog in windows:
        if not isinstance(dialog, QFileDialog) or not dialog.isVisible():
            continue
        path = Path(command.read_text())
        command.unlink()
        if path.name == "failure.json":
            (root / "fail-write").touch()
        if dialog.acceptMode() == QFileDialog.AcceptMode.AcceptSave:
            (root / "suggestion.txt").write_text(Path(dialog.selectedFiles()[0]).name)
        dialog.setDirectory(str(path.parent))
        dialog.selectFile(path.name)
        # The visible save dialog already has a focused suggested name.
        dialog.findChild(QLineEdit, "fileNameEdit").setText(path.name)
        with (root / "dialogs.txt").open("a") as log:
            print(dialog.acceptMode().name, path.name, file=log)
        QTimer.singleShot(100, dialog.accept)
        return

def automate(self):
    timer = QTimer(self)
    timer.timeout.connect(receive)
    timer.start(50)
    return run()

QApplication.exec = automate
sys.argv = [launcher]
runpy.run_path(launcher, run_name="__main__")
`
  : `
import runpy
import sys
from pathlib import Path
from PySide6.QtCore import QTimer
from PySide6.QtWebEngineCore import QWebEngineDownloadRequest
from PySide6.QtWidgets import QFileDialog

launcher, destination = sys.argv[1:]
exec_dialog = QFileDialog.exec
set_directory = QWebEngineDownloadRequest.setDownloadDirectory
draft_attempt = 0
expected = {
    "workspace.json": "Save workspace",
    "molecular-draft.json": "Save draft",
    "interaction.svg": "Export interaction SVG",
    "molecular-draft.mol": "Export draft MOL",
    "molecular-draft.smi": "Export draft SMILES",
    "molecular-source.smi": "Export original SMILES",
    "validated-molecular-draft.json": "Export for MolSysMT",
}

def select_directory(request, directory):
    if request.suggestedFileName() == "molecular-draft.json" and draft_attempt == 2:
        # The previously saved regular file cannot contain a download directory.
        directory = str(Path(destination) / "workspace.json" / "unavailable")
    set_directory(request, directory)

def save_to_test_directory(dialog):
    global draft_attempt
    name = Path(dialog.selectedFiles()[0]).name
    assert dialog.windowTitle() == expected[name]
    draft = name == "molecular-draft.json"
    if draft:
        draft_attempt += 1

    def accept():
        dialog.setDirectory(destination)
        dialog.selectFile(name)
        dialog.accept()

    dialog.setOption(QFileDialog.Option.DontUseNativeDialog)
    QTimer.singleShot(0, dialog.reject if draft and draft_attempt == 1 else accept)
    result = exec_dialog(dialog)
    if result and not (draft and draft_attempt == 2):
        with (Path(destination) / "native-save-dialogs.txt").open("a") as log:
            log.write(f"{name}\\n")
    return result

QFileDialog.exec = save_to_test_directory
QWebEngineDownloadRequest.setDownloadDirectory = select_directory
sys.argv = [launcher]
runpy.run_path(launcher, run_name="__main__")
`;
mkdirSync(output, { mode: 0o700 });
const reservation = createServer();
await new Promise((done) => reservation.listen(0, "127.0.0.1", done));
const port = reservation.address().port;
await new Promise((done) => reservation.close(done));
const { child, assertRunning, closeLog } = launchOwned(
  "python",
  [
    "-c",
    chooseSaveTarget,
    staged
      ? join(installed, "__main__.py")
      : join(installed, "bin", "molsyssketcher"),
    output,
  ],
  {
    name: "standalone MolSysSketcher",
    logPath: join(output, "desktop.log"),
    cwd: dirname(output),
    env: {
      ...process.env,
      PYTHONPATH: installed,
      QT_QPA_PLATFORM: onDisplay ? "xcb" : "offscreen",
      LIBGL_ALWAYS_SOFTWARE: "1",
      LIBGL_DRIVERS_PATH: "/usr/lib/x86_64-linux-gnu/dri",
      QTWEBENGINE_REMOTE_DEBUGGING: `127.0.0.1:${port}`,
      QTWEBENGINE_CHROMIUM_FLAGS:
        cycle === "viewer" || cycle === "session-order"
          ? "--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-compositing --num-raster-threads=1"
          : "--disable-gpu --disable-gpu-compositing --num-raster-threads=1",
    },
  },
);
const exited = once(child, "exit");

// Hold the first native method acknowledgement of two fresh documents.
// Deliver the earlier one while the new method is still awaiting its reply.
async function probeReload(page, desktop) {
  const capture = async (old) => {
    await page.waitForFunction(() => !!window.workspaceExample);
    return page.evaluate(async (old) => {
      const provider = await window.molsyssketcherProvider;
      const transport = qt.webChannelTransport;
      const deliver = transport.onmessage;
      let resolve;
      const pending = new Promise((done) => (resolve = done));
      transport.onmessage = (event) => {
        const data =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data.type !== QWebChannelMessageTypes.response)
          return deliver.call(transport, event);
        transport.onmessage = deliver;
        resolve(data);
      };
      let received = 0;
      const request = provider.cancel("no-active-job").then(() => ++received);
      const current = await pending;
      if (old) {
        deliver.call(transport, { data: old });
        await Promise.resolve();
        if (received)
          throw Error("A retired reply completed the current call.");
      }
      deliver.call(transport, { data: current });
      await request;
      if (old) deliver.call(transport, { data: current });
      return { current, received };
    }, old);
  };
  const first = await capture(null);
  await desktop("reload", "clean");
  const next = await capture(first.current);
  check(
    "reload_retires_old_callback_and_delivers_once",
    first.received === 1 &&
      next.received === 1 &&
      next.current.id !== first.current.id,
  );
}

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
  const receiveDownload = async (activate, path) => {
    await activate();
    const deadline = Date.now() + 10_000;
    while (!existsSync(path) && Date.now() < deadline) await delay(50);
    assert(existsSync(path), "The Qt save dialog did not deliver " + path);
  };
  if (cycle) {
    const click = workspaceClick(page, async (selector) => {
      await page.waitForFunction((s) => {
        const node = document.querySelector(s);
        return !!node && !node.disabled && node.getClientRects().length > 0;
      }, selector);
      const point = await page.evaluate((s) => {
        const node = document.querySelector(s);
        node.scrollIntoView({ block: "center" });
        const rect = node.getBoundingClientRect();
        return {
          x: rect.x + Math.min(50, rect.width / 2),
          y: rect.y + rect.height / 2,
        };
      }, selector);
      for (const type of ["mousePressed", "mouseReleased"])
        await page.send("Input.dispatchMouseEvent", {
          ...point,
          type,
          button: "left",
          buttons: type === "mousePressed" ? 1 : 0,
          clickCount: 1,
        });
    });
    const choose = async (selector, path) => {
      const command = join(output, "choose.txt");
      writeFileSync(command, resolve(path), { flag: "wx" });
      await click(selector);
      const deadline = Date.now() + 8000;
      while (existsSync(command) && Date.now() < deadline) await delay(50);
      assert(
        !existsSync(command),
        "Qt did not open the file dialog for " + selector,
      );
    };
    const desktop = async (action, choice) => {
      const reply = join(output, "response.txt");
      writeFileSync(join(output, "departure.txt"), action + " " + choice, {
        flag: "wx",
      });
      const deadline = Date.now() + 8000;
      while (!existsSync(reply) && Date.now() < deadline) await delay(50);
      check(
        "qt_" +
          action +
          "_" +
          choice +
          "_" +
          Object.keys(receipt.checks).length,
        existsSync(reply) && readFileSync(reply, "utf8") === choice,
      );
      unlinkSync(reply);
    };
    if (cycle === "start") await probeReload(page, desktop);
    const journey =
      cycle === "verify"
        ? async (ctx) => {
            await verify(ctx, previous);
            await page.evaluate(
              () => (document.querySelector("#status").textContent = ""),
            );
            await choose("#open-file", join(output, "verified.workspace.json"));
            await page.waitForFunction(
              () =>
                document.querySelector("#status").textContent ===
                "Workspace opened.",
            );
            await ctx.save("#interaction-svg", "verified.svg");
            check(
              "native_verified_file_and_figure",
              (await page.evaluate(
                () =>
                  workspaceExample.workspace.views.interaction.state.accepted
                    .pageVerifiedByHost === true,
              )) &&
                !readFileSync(join(output, "verified.svg"), "utf8").includes(
                  "Unverified page measurements",
                ),
            );
          }
        : cycle === "start"
          ? receiveStart
          : (systemJourneys.get(cycle) ?? receiveCycle);
    await journey({
      page,
      check,
      output,
      click,
      load: choose,
      previous,
      desktop,
      save: async (selector, name) => {
        const path = join(output, name);
        await receiveDownload(() => choose(selector, path), path);
        return readFileSync(join(output, "suggestion.txt"), "utf8");
      },
    });
    receipt.dialogs = readFileSync(join(output, "dialogs.txt"), "utf8")
      .trim()
      .split("\n");
    check(
      "qt_open_and_save_dialogs",
      receipt.dialogs.some((row) => row.startsWith("AcceptOpen ")) &&
        receipt.dialogs.some((row) => row.startsWith("AcceptSave ")),
    );
    await browser.close();
    browser = null;
    if (cycle !== "start") writeFileSync(join(output, "close"), "");
    const [rc] = await Promise.race([exited, delay(8000).then(() => [-1])]);
    check("normal_window_close", rc === 0);
  } else {
    await receiveWorkspaceDraft(
      { page, check, receipt, output, receiveDownload },
      (method, params) => page.send(method, params),
    );
    check(
      "native_save_dialogs_deliver_the_expected_files",
      readFileSync(join(output, "native-save-dialogs.txt"), "utf8")
        .trim()
        .split("\n")
        .sort()
        .join(",") ===
        "interaction.svg,molecular-draft.json,molecular-draft.mol,molecular-draft.smi,molecular-source.smi,validated-molecular-draft.json,workspace.json",
    );
  }
  assert.deepEqual(receipt.errors, []);
  receipt.state = "passed";
} catch (error) {
  receipt.errors.push(String(error.stack ?? error));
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
