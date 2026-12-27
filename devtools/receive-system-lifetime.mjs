import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { receiveQtExample } from "./qt-example.mjs";
import { inspectRole } from "./receive-system-interface.mjs";
import { sessionReader } from "./receive-system-session.mjs";
import { intercept } from "./receive-system-structures.mjs";

// Use the other application's files, including the altered copy and the
// relocated original. The same journey runs in the Sabueso Qt host below.
export async function receiveLifetime(ctx) {
  const { page, check, click, load, previous, output, save } = ctx;
  const { restore, source, prompt, finish, opened, state } =
    await sessionReader(ctx);
  const expected = JSON.parse(readFileSync(join(previous, "workspace.json")));
  const pair = () =>
    page.evaluate(() => workspaceExample.workspace.exportSnapshot());
  await restore("ionic");
  await inspectRole(ctx, "OD1", "negative");
  await click('[data-role-atom="OD1"]');
  const original = await state();
  check(
    "verified_link_before_departure",
    original.verified &&
      original.atom === "OD1" &&
      original.link === "mapped" &&
      isDeepStrictEqual(await pair(), expected),
  );
  async function hold() {
    await prompt("temporal");
    await page.evaluate(intercept, "delay");
    await source("temporal");
    await page.waitForFunction(() => !!window.releaseStructure);
  }
  await hold();
  // Inject a cached departure, then deliver the deliberately late reply.
  // A real reload below exercises the non-cached branch independently.
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.releaseStructure();
  });
  await page.waitForFunction(() => document.querySelector("#cancel").disabled);
  check(
    "late_result_after_cached_departure_preserves_live_pair",
    isDeepStrictEqual(original, await state()) &&
      (await page.evaluate(
        () => !document.querySelector("#session-picker").open,
      )),
  );
  await hold();
  await page.evaluate(() => {
    window.addEventListener(
      "pagehide",
      (event) => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        sessionStorage.setItem(
          "system-departure",
          JSON.stringify({
            persisted: event.persisted,
            views: [molecular.state.lifecycle, interaction.state.lifecycle],
            picker: document.querySelector("#session-picker").open,
            mounts: document.querySelectorAll("[data-molsyssketcher-workspace]")
              .length,
          }),
        );
      },
      { once: true },
    );
  });
  if (ctx.desktop) await ctx.desktop("reload", "clean");
  else if (ctx.reload) await ctx.reload();
  else await page.reload();
  await page.waitForFunction(() => !!window.workspaceExample);
  check(
    "reload_disposes_both_views_and_pending_picker",
    await page.evaluate(() => {
      const last = JSON.parse(sessionStorage.getItem("system-departure"));
      sessionStorage.removeItem("system-departure");
      return (
        last?.persisted === false &&
        last.views.join() === "disposed,disposed" &&
        last.mounts === 0 &&
        !last.picker
      );
    }),
  );
  check(
    "new_document_has_no_inherited_selection_or_source",
    await page.evaluate(() => {
      const get = (id) => document.getElementById(id);
      return (
        !document.querySelector("[data-workspace-panel] > svg") &&
        get("save").disabled &&
        get("save-session").hidden &&
        get("system-catalogue").hidden &&
        !get("session-picker").open &&
        Object.values(workspaceExample.workspace.views).every(
          (v) => !v.state.accepted && !v.state.selection,
        )
      );
    }),
  );
  await prompt("ionic");
  await load("#session-source", join(previous, "1brs-ionic.h5msm"));
  check(
    "changed_bytes_leave_empty_reader_retryable",
    (await finish()).startsWith("Different file contents.") &&
      (await page.evaluate(() => document.querySelector("#save").disabled)),
  );
  // Qt acknowledges the file choice before its dialog delivers the DOM
  // change event. The previous refusal is still visible in that interval.
  await page.evaluate(() => {
    document.querySelector("#session-source").addEventListener(
      "change",
      () => {
        window.retryDelivered = true;
      },
      { once: true },
    );
  });
  await source("ionic");
  await page.waitForFunction(() => window.retryDelivered === true);
  const outcome = await finish();
  if (outcome !== opened) throw Error("Session retry failed. " + outcome);
  check(
    "retry_in_same_dialog_reverifies_pair",
    isDeepStrictEqual(await pair(), expected),
  );
  const fresh = await state();
  check(
    "relinked_pair_has_no_old_picks",
    fresh.verified &&
      fresh.link === "mapped" &&
      !fresh.atom &&
      !fresh.members.length,
  );
  if (save) {
    await save("#save-session", "resumed.json");
    const session = JSON.parse(readFileSync(join(previous, "ionic.json")));
    session.source.name = "ionic.h5msm";
    check(
      "session_resaved_with_only_the_relocated_name_changed",
      isDeepStrictEqual(
        session,
        JSON.parse(readFileSync(join(output, "resumed.json"))),
      ),
    );
  }
  await restore("temporal");
  const temporal = await state();
  check(
    "recomputed_sample_after_restart",
    temporal.verified &&
      temporal.link !== "mapped" &&
      temporal.active === "0" &&
      temporal.summary.includes("2 / 3") &&
      temporal.summary.includes("1 / 2"),
  );
}

// Sabueso supplies the Qt window. File objects go through the DOM control.
// Native dialog and download checks belong to the standalone receivers.
if (import.meta.main) {
  const [site, output, sabueso, previous] = process.argv
    .slice(2)
    .map((p) => resolve(p));
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope: "workspace-system-lifetime",
    offscreen: true,
    async receive(ctx) {
      const { page, until } = ctx;
      await receiveLifetime({
        ...ctx,
        previous,
        click: (selector) =>
          page.evaluate((s) => document.querySelector(s).click(), selector),
        async load(selector, path) {
          const { root } = await page.send("DOM.getDocument");
          const { nodeId } = await page.send("DOM.querySelector", {
            nodeId: root.nodeId,
            selector,
          });
          await page.send("DOM.setFileInputFiles", { nodeId, files: [path] });
        },
        async reload() {
          await page.evaluate(() => (window.departingForTest = true));
          await page.send("Page.reload");
          await until(async () => {
            try {
              return await page.evaluate(
                () => !window.departingForTest && !!window.workspaceExample,
              );
            } catch {
              return false;
            }
          }, "fresh workspace after reload");
        },
      });
    },
  });
}
