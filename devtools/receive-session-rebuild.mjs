import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import {
  alterVerification,
  editAtom,
  sessionReader,
} from "./receive-system-session.mjs";
import { inspectRole } from "./receive-system-interface.mjs";
import { intercept } from "./receive-system-structures.mjs";

const json = (dir, key) => JSON.parse(readFileSync(join(dir, key + ".json")));
const version = (file) => file.interaction.document.page.reader.version;

// The two review pairs require a real reader with a different stamp.
// Only the separate RDKit and conflict controls edit copies of the files.
export async function rebuildSession(ctx) {
  const { page, click, previous, output, save, check } = ctx;
  const original = await sessionReader(ctx);
  const copy = await sessionReader({ ...ctx, previous: output });
  const { finish, state, chooseSource, cancel } = original;
  const source = (key) => join(previous, json(previous, key).source.name);
  const offered = () =>
    page.evaluate(() => {
      const dialog = document.querySelector("#session-picker");
      const button = document.querySelector("#session-rebuild");
      return (
        dialog.open &&
        !!button.getClientRects().length &&
        !document.querySelector("#session-choose").getClientRects().length &&
        document.activeElement.id === "session-cancel" &&
        dialog.scrollWidth <= dialog.clientWidth
      );
    });
  async function offer(key, file = key) {
    await (key === file ? original : copy).prompt(file);
    await chooseSource(source(key));
    const message = await finish();
    if (!(await offered()))
      throw Error(file + " expected version choice, got " + message);
    return message;
  }
  async function accept() {
    await click("#session-rebuild");
    const message = await finish();
    if (!message.startsWith("New session opened with current versions."))
      throw Error(message);
    const result = await state();
    if (!result.system || !result.verified)
      throw Error("Missing verified source");
    return result;
  }
  async function saveAndCheck(key, message) {
    const name = await save("#save-session", "new-" + key + ".json");
    const saved = json(output, "new-" + key);
    const expected = json(previous, key);
    const changed = version(saved) !== version(expected);
    const label = `MolSysMT\nSaved · ${version(expected)}\nCurrent · ${version(saved)}`;
    expected.interaction.document.page.reader.version = version(saved);
    check(
      key + "_only_the_reader_changed",
      changed &&
        message.startsWith(label) &&
        (version(saved) !== "0+unknown" ||
          message.includes("build unidentified")) &&
        name === "new-system-session.json" &&
        same(saved, expected),
    );
    return saved;
  }
  const temporal = await offer("temporal");
  if (page.screenshot)
    await page.screenshot({ path: join(output, "choice.png") });
  const scope = await accept();
  check(
    "fresh_summary_and_filter",
    scope.summary.includes("1 / 2") &&
      scope.summary.includes("2 / 3") &&
      same(scope.filter, [1]),
  );
  await saveAndCheck("temporal", temporal);

  await page.evaluate(() => {
    document.querySelector("#import-tools").open = true;
    document.querySelector("#source-text").value = "CCO";
  });
  await click("#import-submit");
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Molecule prepared.",
  );
  await editAtom(ctx);
  const dirty = await state();
  const both = json(previous, "ionic");
  both.molecular.document.provider.version = "0.0.0+control";
  writeFileSync(join(output, "both.json"), JSON.stringify(both));
  const changes = await offer("ionic", "both");
  if (await page.evaluate(() => !!window.molsyssketcherDraftChannel))
    check(
      "qt_session_waits_for_current_draft_validation",
      await page.evaluate(
        () =>
          document
            .querySelector("#draft-status")
            .textContent.startsWith("Draft validated by RDKit") &&
          !document.querySelector("#draft-export-owner").disabled &&
          document.querySelector("#draft-counts").textContent ===
            "2 explicit atoms · 1 bond" &&
          document.querySelector("#session-picker").open,
      ),
    );
  const originalSize = page.viewportSize?.();
  const narrow = { width: 360, height: 640 };
  if (originalSize) await page.setViewportSize(narrow);
  else
    await page.send("Emulation.setDeviceMetricsOverride", {
      ...narrow,
      deviceScaleFactor: 1,
      mobile: false,
    });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))),
      ),
  );
  check(
    "both_versions_fit_a_narrow_dialog",
    changes.includes("MolSysMT\nSaved · ") &&
      changes.includes("RDKit\nSaved · 0.0.0+control") &&
      (await offered()) &&
      (await page.evaluate(() => {
        const dialog = document.querySelector("#session-picker");
        const box = dialog.getBoundingClientRect();
        return (
          innerWidth === 360 &&
          dialog.scrollHeight <= dialog.clientHeight &&
          box.top >= 0 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.bottom <= innerHeight
        );
      })),
  );
  if (page.screenshot)
    await page.screenshot({ path: join(output, "narrow.png") });
  if (originalSize) await page.setViewportSize(originalSize);
  else await page.send("Emulation.clearDeviceMetricsOverride", {});
  await click("#session-rebuild");
  check(
    "new_pair_still_requires_draft_consent",
    dirty.draft && (await finish()) === "guard",
  );
  await click("#draft-guard-cancel");
  check(
    "cancel_keeps_draft_and_sample",
    (await finish()) === original.canceled && same(await state(), dirty),
  );
  await click("#draft-discard");

  const ionic = await offer("ionic");
  const pair = await accept();
  check(
    "new_pair_restores_binding_and_layout",
    pair.link === "mapped" &&
      same(pair.layout, ["split", "57", true, "interaction"]),
  );
  const linked = await saveAndCheck("ionic", ionic);
  await copy.prompt("new-ionic");
  await click("#session-reuse");
  check(
    "new_copy_reopens_strictly",
    (await finish()) === original.opened &&
      (await save("#save-session", "strict.json")) === "system-session.json" &&
      same(json(output, "strict"), linked),
  );
  await inspectRole(ctx, "OD1", "negative");
  await click('[data-role-atom="OD1"]');
  const selected = await state();
  const intact = async () =>
    selected.atom === "OD1" && same(await state(), selected);
  await original.prompt("ionic");
  await click("#session-reuse");
  check(
    "reuse_requires_separate_version_consent",
    (await finish()).includes("MolSysMT") && (await offered()),
  );
  await cancel();
  check("canceled_reuse_preserves_selected_oxygen", await intact());
  await offer("temporal");
  if (page.keyboard) await page.keyboard.press("Enter");
  else
    for (const type of ["keyDown", "keyUp"])
      await page.send("Input.dispatchKeyEvent", {
        type,
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        ...(type === "keyDown" && { text: "\r" }),
      });
  check(
    "enter_cancels_by_default",
    (await finish()) === original.canceled && (await intact()),
  );
  await original.prompt("temporal");
  await chooseSource(source("ionic"));
  check(
    "wrong_retry_retires_offer",
    (await finish()).startsWith("Different file contents.") &&
      (await page.evaluate(() => {
        const button = document.querySelector("#session-rebuild");
        return button.hidden && !button.onclick;
      })) &&
      (await intact()),
  );
  await cancel();
  await original.prompt("temporal");
  await page.evaluate(intercept, "alter");
  await chooseSource(source("temporal"));
  check(
    "changed_reader_and_measurement_refused",
    (await finish()).includes("does not match") &&
      !(await offered()) &&
      (await intact()),
  );
  await cancel();
  await original.prompt("temporal");
  await page.evaluate(intercept, "replay-reader");
  await chooseSource(source("temporal"));
  check(
    "reader_change_between_page_and_summary_refused",
    (await finish()).includes("reader changed during verification") &&
      !(await offered()) &&
      (await intact()),
  );
  await cancel();
  await offer("temporal");
  await alterVerification(page);
  await click("#session-rebuild");
  check(
    "fresh_verification_refusal_keeps_both_selections",
    (await finish()) === original.refused &&
      (await page.evaluate(() => !!window.changedVerifierRequest)) &&
      (await intact()),
  );

  const edited = structuredClone(linked);
  const provider = edited.molecular.document.provider;
  const current = provider.version;
  provider.version = "0.0.0+control";
  const write = (key) =>
    writeFileSync(join(output, key + ".json"), JSON.stringify(edited));
  write("rdkit");
  edited.molecular.document.depiction.atoms[0].x += 0.01;
  write("geometry");
  await copy.prompt("geometry");
  await click("#session-reuse");
  check(
    "different_drawing_refused",
    (await finish()).includes("does not match") &&
      !(await offered()) &&
      (await intact()),
  );
  await cancel();
  const message = await offer("ionic", "rdkit");
  check(
    "drawing_version_alone_needs_consent",
    message === `RDKit\nSaved · ${provider.version}\nCurrent · ${current}` &&
      (await intact()),
  );
  await accept();
  await save("#save-session", "drawing.json");
  check(
    "fresh_drawing_matches_original",
    same(json(output, "drawing"), linked),
  );
}
