import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receive({ page, check, output }) {
  await page.waitForFunction(() => !!window.investigationExample);
  const initial = await page.evaluate(() => {
    const { views, input } = investigationExample;
    const view = views.left;
    const role = view.state.accepted.scene.incidences[0];
    view.setSelection(role.id, view.state.accepted.scene.generation);
    view.zoomBy(1.3);
    const saved = view.exportSnapshot();
    const native = saved.document.page.native;
    const incompatible = structuredClone(saved);
    incompatible.document.page.native.quantityRecordsText =
      input.incompatibleQuantityRecordsText;
    incompatible.document.page.native.quantityRecords = JSON.parse(
      input.incompatibleQuantityRecordsText,
    );
    const badSeal = structuredClone(saved);
    const digest = native.quantityRecords.distance.digest;
    const altered = digest.slice(0, -1) + (digest.endsWith("0") ? "1" : "0");
    badSeal.document.page.native.quantityRecords.distance.digest = altered;
    badSeal.document.page.native.quantityRecordsText =
      native.quantityRecordsText.replace(digest, altered);
    const differentColumn = structuredClone(saved);
    differentColumn.document.page.native.page.measurements.distance[0] += 0.01;
    const missingText = structuredClone(saved);
    delete missingText.document.page.native.quantityRecordsText;
    window.verificationProbe = {
      current: view.state.accepted,
      selection: view.state.selection,
      camera: view.state.viewport,
      svg: document.querySelector("#left-view > svg"),
      saved,
      cases: { badSeal, incompatible, differentColumn, missingText },
    };
    return {
      observed: view.state.accepted.pageVerifiedByHost === true,
      empty:
        views.right.state.accepted.pageVerifiedByHost === true &&
        views.right.inspect().coverage === "evaluated-empty",
      persisted:
        Object.hasOwn(saved, "pageVerifiedByHost") ||
        Object.hasOwn(saved.document, "pageVerifiedByHost"),
    };
  });
  check(
    "native_observations_and_evaluated_empty_are_host_verified",
    initial.observed && initial.empty,
  );
  check("live_verification_marker_is_not_persisted", !initial.persisted);
  async function open(name) {
    await page.evaluate((key) => {
      const probe = verificationProbe;
      const input = document.querySelector("#open-left");
      const files = new DataTransfer();
      files.items.add(
        new File(
          [JSON.stringify(key === "valid" ? probe.saved : probe.cases[key])],
          `${key}.json`,
          { type: "application/json" },
        ),
      );
      input.files = files.files;
      input.dispatchEvent(new Event("change"));
    }, name);
    await page.waitForFunction(() =>
      /Diagram (opened|refused)\./.test(
        document.querySelector("#open-status").textContent,
      ),
    );
  }
  for (const name of [
    "badSeal",
    "incompatible",
    "differentColumn",
    "missingText",
  ]) {
    await open(name);
    check(
      `${name}_preserves_previous_scene_selection_and_camera`,
      await page.evaluate(() => {
        const { left } = investigationExample.views;
        const { current, selection, camera, svg } = verificationProbe;
        return (
          left.state.operation.status === "failed" &&
          left.state.accepted === current &&
          left.state.selection === selection &&
          left.state.viewport === camera &&
          document.querySelector("#left-view > svg") === svg
        );
      }),
    );
  }
  await open("valid");
  check(
    "reopen_verifies_same_original_text_before_fresh_scene",
    await page.evaluate(() => {
      const { left } = investigationExample.views;
      return (
        left.state.accepted.pageVerifiedByHost === true &&
        left.state.accepted.documentGeneration >
          verificationProbe.current.documentGeneration &&
        JSON.stringify(left.exportSnapshot()) ===
          JSON.stringify(verificationProbe.saved)
      );
    }),
  );
  const joint = await page.evaluate(async () => {
    const { createSketcherWorkspace, createInteractionSvgView } = await import(
      "./assets/share/molsyssketcher/dist/index.js"
    );
    const { verifyPage } = investigationExample;
    const { document: molecule } = await (
      await fetch("./molecular.json")
    ).json();
    const container = document.createElement("div");
    document.body.append(container);
    const workspace = createSketcherWorkspace(
      container,
      { instanceId: "verified-workspace" },
      verifyPage,
    );
    const snapshot = {
      schemaVersion: 1,
      kind: "sketcher-workspace-snapshot",
      molecular: {
        schemaVersion: 1,
        kind: "molecular-view-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        document: molecule,
        atomLayer: null,
        annotations: null,
      },
      interaction: verificationProbe.saved,
    };
    try {
      const result = await workspace.replace(snapshot);
      const views = workspace.views;
      const failed = await workspace.replace({
        ...snapshot,
        interaction: verificationProbe.cases.badSeal,
      });
      const bothStable =
        result.status === "accepted" &&
        failed.status === "failed" &&
        workspace.views === views &&
        views.interaction.state.accepted.pageVerifiedByHost === true &&
        !!views.molecular.state.accepted;
      const figures = workspace.exportFigures();
      workspace.dispose();
      const standalone = createInteractionSvgView(container, {
        instanceId: "offline-opaque",
      });
      const offline = await standalone.replace(figures.snapshot.interaction);
      standalone.dispose();
      return {
        bothStable,
        noLiveProof:
          offline.status === "accepted" && !offline.accepted.pageVerifiedByHost,
        figures,
      };
    } finally {
      workspace.dispose();
      container.remove();
    }
  });
  check("workspace_refusal_preserves_both_panes", joint.bothStable);
  check("standalone_reopen_has_no_live_host_verification", joint.noLiveProof);
  writeFileSync(
    join(output, "workspace.json"),
    JSON.stringify(joint.figures) + "\n",
  );
}

const [mode, site, output, sabueso] = process.argv.slice(2);
const scope = "interaction-investigation-example";
if (mode === "chromium")
  await withLoopbackExample(site, (loopbackUrl) =>
    receiveBrowserExample({ site, output, kind: scope, loopbackUrl, receive }),
  );
else if (mode === "qt")
  await receiveQtExample({ site, output, sabueso, scope, receive });
else
  throw Error(
    "Supply chromium or qt, staged site, new evidence directory and Qt checkout if applicable.",
  );
