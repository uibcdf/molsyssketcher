import { resolve } from "node:path";
import { openInterfaceExample } from "./workspace-journeys.mjs";
import { receiveBrowserExample } from "./browser-example.mjs";

const [site, output] = process.argv.slice(2);
if (!site || !output)
  throw Error("Supply a staged workspace site and a new evidence directory.");

await receiveBrowserExample({
  site: resolve(site),
  output: resolve(output),
  kind: "workspace-example",
  backForwardCache: true,
  async receive({ page, check }) {
    const destination = "http://history-control.example/";
    await page.route(destination, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>History control</title><p>History control</p>",
      }),
    );
    await openInterfaceExample(page);
    const initial = await page.evaluate(() =>
      JSON.stringify(workspaceExample.workspace.exportSnapshot()),
    );
    await page.locator("#show-examples").click();
    await page.locator("#sample").selectOption("historical");
    await page.locator("#open-example").click();
    await page.waitForFunction(
      () =>
        workspaceExample.workspace.canUndo &&
        document.querySelector("#status").textContent === "Workspace opened.",
    );
    for (const pane of ["molecular", "interaction"]) {
      await page
        .locator(`[data-workspace-panel="${pane}"]`)
        .getByRole("button", { name: "Select target", exact: true })
        .click();
    }
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { molecular, interaction } = workspace.views;
      window.workspaceHistory = {
        workspace,
        views: workspace.views,
        selections: [molecular.state.selection, interaction.state.selection],
        snapshot: JSON.stringify(workspace.exportSnapshot()),
        roots: [...document.querySelectorAll("[data-workspace-panel] > svg")],
        transitions: [],
      };
      for (const type of ["pagehide", "pageshow"])
        window.addEventListener(type, (event) => {
          workspaceHistory.transitions.push([event.type, event.persisted]);
        });
    });
    for (const cycle of [1, 2]) {
      await page.goto(destination);
      await page.goBack({ waitUntil: "commit" });
      await page.waitForFunction(
        (cycle) => window.workspaceHistory?.transitions.length >= cycle * 2,
        cycle,
      );
      check(
        `cached_return_${cycle}_retains_original_views_selection_and_undo`,
        await page.evaluate(() => {
          const history = workspaceHistory;
          const { workspace } = workspaceExample;
          const { molecular, interaction } = workspace.views;
          const roots = [
            ...document.querySelectorAll("[data-workspace-panel] > svg"),
          ];
          return (
            JSON.stringify(history.transitions.slice(-2)) ===
              JSON.stringify([
                ["pagehide", true],
                ["pageshow", true],
              ]) &&
            workspace === history.workspace &&
            workspace.views === history.views &&
            history.selections.every(Boolean) &&
            molecular.state.selection === history.selections[0] &&
            interaction.state.selection === history.selections[1] &&
            workspace.canUndo &&
            roots.length === 2 &&
            roots.every((root, index) => root === history.roots[index]) &&
            JSON.stringify(workspace.exportSnapshot()) === history.snapshot
          );
        }),
      );
    }
    await page.locator("#undo").click();
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent ===
        "Previous workspace restored.",
    );
    check(
      "undo_after_cached_returns_restores_the_original_snapshot",
      await page.evaluate(
        (expected) =>
          JSON.stringify(workspaceExample.workspace.exportSnapshot()) ===
            expected && !workspaceExample.workspace.canUndo,
        initial,
      ),
    );
    await page.evaluate(() => {
      window.addEventListener(
        "pagehide",
        (event) => {
          const { molecular, interaction } = workspaceExample.workspace.views;
          sessionStorage.setItem(
            "workspace-history-reload",
            JSON.stringify({
              persisted: event.persisted,
              lifecycle: [
                molecular.state.lifecycle,
                interaction.state.lifecycle,
              ],
              mounts: document.querySelectorAll(
                "[data-molsyssketcher-workspace]",
              ).length,
            }),
          );
        },
        { once: true },
      );
    });
    await page.reload();
    await page.waitForFunction(() => !!window.workspaceExample);
    check(
      "noncached_leave_disposes_both_views_after_cached_returns",
      await page.evaluate(() => {
        const saved = sessionStorage.getItem("workspace-history-reload");
        sessionStorage.removeItem("workspace-history-reload");
        const previous = JSON.parse(saved);
        return (
          previous.persisted === false &&
          previous.lifecycle.join() === "disposed,disposed" &&
          previous.mounts === 0 &&
          document.querySelectorAll("[data-workspace-panel] > svg").length ===
            0 &&
          document.querySelector("#save").disabled
        );
      }),
    );
  },
});
