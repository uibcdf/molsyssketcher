// Finite native diagrams in the existing Qt host; no consumer product adapter.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";
const [site, sabueso, output] = process.argv.slice(2);
await receiveQtExample({
  site,
  sabueso,
  output,
  scope:
    "Both finite Interaction View modes and shared camera/lifecycle in the existing Sabueso QWebEngine window; no actual complex/interface Card workspace, 3D, public artifact or complete primary-view qualification",
  receive: async ({ page, receipt, check, site, output, until }) => {
    const corpus = JSON.parse(readFileSync(join(site, "diagrams.json")));
    const drawings = [],
      filteredDrawings = [],
      inspections = [],
      cases = [];
    const mouse = async (type, p, extra = {}) =>
      page.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, ...extra });
    const click = async (p) => {
      await mouse("mouseMoved", p);
      await mouse("mousePressed", p, {
        button: "left",
        buttons: 1,
        clickCount: 1,
      });
      await mouse("mouseReleased", p, { button: "left", clickCount: 1 });
    };
    const key = async (name, code, vk) => {
      for (const type of ["keyDown", "keyUp"])
        await page.send("Input.dispatchKeyEvent", {
          type,
          key: name,
          code,
          windowsVirtualKeyCode: vk,
          nativeVirtualKeyCode: vk,
        });
    };
    receipt.progress = "gallery readiness";
    await page.waitForFunction(
      () =>
        window.interactionExample?.view?.state.accepted !== null &&
        document
          .querySelector("#status")
          ?.textContent.includes("ligand-centered"),
    );
    for (const c of corpus.cases) {
      receipt.progress = `${c.id}/source selection`;
      await page.evaluate((id) => {
        const choice = document.querySelector("#case");
        choice.value = id;
        choice.dispatchEvent(new Event("change"));
      }, c.id);
      await page.waitForFunction(
        (id) => interactionExample.view.state.accepted?.document.id === id,
        c.input.id,
      );
      await page.evaluate(() => {
        interactionExample.view.resize(900, 360);
        document
          .querySelector("#diagram > svg")
          .scrollIntoView({ block: "center" });
      });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      const initial = await page.evaluate(() => {
        const v = interactionExample.view;
        window.qtReading = {
          saved: JSON.stringify(v.exportSnapshot()),
          accepted: v.state.accepted,
        };
        const root = document.querySelector("#diagram > svg"),
          r = v.state.accepted.scene.incidences[0]?.row;
        const rect = root.getBoundingClientRect();
        const p = r
          ? new DOMPoint(r.x + 30, r.y + 12).matrixTransform(
              root.getScreenCTM(),
            )
          : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        return {
          x: p.x,
          y: p.y,
          roles: v.state.accepted.scene.incidences.length,
        };
      });
      await mouse("mouseMoved", initial);
      await mouse("mouseWheel", initial, { deltaX: 0, deltaY: -100 });
      await page.waitForFunction(
        () => interactionExample.view.state.viewport.zoom > 1,
      );
      check(
        `${c.id}/actual_wheel_and_source`,
        await page.evaluate(
          () =>
            interactionExample.view.state.accepted === qtReading.accepted &&
            JSON.stringify(interactionExample.view.exportSnapshot()) ===
              qtReading.saved,
        ),
      );
      if (initial.roles) {
        const point = await page.evaluate(() => {
          const r =
              interactionExample.view.state.accepted.scene.incidences[0].row,
            p = new DOMPoint(r.x + 30, r.y + 12).matrixTransform(
              document.querySelector("#diagram > svg").getScreenCTM(),
            );
          const target =
            interactionExample.view.state.accepted.scene.incidences[0];
          return { x: p.x, y: p.y, id: target.id, role: target.member.role };
        });
        await click(point);
        check(
          `${c.id}/actual_native_role_pick`,
          await page.evaluate(
            (expected) =>
              interactionExample.view.state.selection?.kind === "participant" &&
              interactionExample.view.state.selection.visualId ===
                expected.id &&
              interactionExample.view.state.selection.member.role ===
                expected.role,
            point,
          ),
        );
        await page.evaluate(() => {
          window.qtSelection = JSON.stringify(
            interactionExample.view.state.selection,
          );
          window.qtCamera = JSON.stringify(
            interactionExample.view.state.viewport,
          );
        });
        const rect = await page.evaluate(() => {
          const r = document
            .querySelector("#diagram > svg")
            .getBoundingClientRect();
          return { x: r.x + 20, y: r.y + 20 };
        });
        await mouse("mouseMoved", rect);
        await mouse("mousePressed", rect, {
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
        await mouse(
          "mouseMoved",
          { x: rect.x + 55, y: rect.y + 20 },
          { button: "left", buttons: 1 },
        );
        await mouse(
          "mouseReleased",
          { x: rect.x + 55, y: rect.y + 20 },
          { button: "left", clickCount: 1 },
        );
        check(
          `${c.id}/actual_drag_preserves_selection`,
          await page.evaluate(
            () =>
              JSON.stringify(interactionExample.view.state.viewport) !==
                qtCamera &&
              JSON.stringify(interactionExample.view.state.selection) ===
                qtSelection,
          ),
        );
        await key("Home", "Home", 36);
        await key("ArrowRight", "ArrowRight", 39);
        await key("Enter", "Enter", 13);
        check(
          `${c.id}/actual_keyboard_role_and_fit`,
          await page.evaluate(
            () =>
              interactionExample.view.state.viewport.zoom === 1 &&
              interactionExample.view.state.selection?.kind === "observation",
          ),
        );
      }
      await page.evaluate(() => interactionExample.view.fit());
      const atom = await page.evaluate(() => {
        const f = interactionExample.view.state.accepted.scene.fragments[0],
          a = f.scene.atoms[0];
        const p = new DOMPoint(
          a.position.x + f.offset.x,
          a.position.y + f.offset.y,
        ).matrixTransform(
          document.querySelector("#diagram > svg").getScreenCTM(),
        );
        return { x: p.x, y: p.y, id: a.semanticId, parent: f.parentIndex };
      });
      await click(atom);
      check(
        `${c.id}/actual_chemical_pick`,
        await page.evaluate((expected) => {
          const pick = interactionExample.view.state.selection;
          return (
            pick?.kind === "molecular" &&
            pick.parentIndex === expected.parent &&
            pick.molecular.semanticId === expected.id
          );
        }, atom),
      );
      const capture = (profile) =>
        page.evaluate(`() => {
        const view=interactionExample.view;
        view.zoomBy(1.3); view.panBy(12,-8);
        const scene=view.state.accepted.scene, root=document.querySelector('#diagram > svg');
        return scene.fragments.map(fragment=>{
          const nested=[...root.querySelector('[data-layer="molecular-fragments"]').children].find(n=>Number(n.dataset.parentIndex)===fragment.parentIndex);
          const document=scene.document.parents.find(p=>p.parentIndex===fragment.parentIndex).molecule;
          const reference=${JSON.stringify(c.references)}.find(r=>r.parentIndex===fragment.parentIndex).referenceSmiles;
          return (${captureMolecularDrawing.toString()})(fragment.scene,nested,document,reference,${JSON.stringify(c.id)}+'/'+${JSON.stringify(profile)}+'/parent-'+fragment.parentIndex);
        });
      }`);
      const captured = await capture("qt-navigation");
      drawings.push(...captured);
      const stability = await page.evaluate(async () => {
        const view = interactionExample.view,
          accepted = view.state.accepted,
          camera = JSON.stringify(view.state.viewport),
          saved = JSON.stringify(view.exportSnapshot()),
          root = document.querySelector("#diagram > svg");
        const failed = await view.replace({});
        const preserved =
          failed.status === "failed" &&
          view.state.accepted === accepted &&
          JSON.stringify(view.state.viewport) === camera &&
          root === document.querySelector("#diagram > svg");
        await view.replace(JSON.parse(saved));
        const generation =
          view.state.accepted.scene.generation > accepted.scene.generation;
        const fresh =
          view.state.viewport.zoom === 1 &&
          JSON.stringify(view.exportSnapshot()) === saved;
        return { preserved, generation, fresh };
      });
      check(
        `${c.id}/failure_and_snapshot_lifetime`,
        Object.values(stability).every(Boolean),
      );
      const clickControl = async (selector) => {
        const position = await page.evaluate((selector) => {
          const node = document.querySelector(selector);
          node.scrollIntoView({ block: "center" });
          const b = node.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        }, selector);
        await click(position);
      };
      await clickControl("#show-none");
      await page.waitForFunction(
        () =>
          interactionExample.view.state.accepted.scene.filter.occurrenceIndices
            ?.length === 0,
      );
      check(
        `${c.id}/actual_filter_empty_and_retained_source`,
        await page.evaluate(() => {
          const v = interactionExample.view,
            info = v.inspect();
          const original = JSON.parse(qtReading.saved);
          return (
            info.display.status === "filtered-empty" &&
            info.display.visibleCount === 0 &&
            JSON.stringify(v.state.accepted.document) ===
              JSON.stringify(original.document) &&
            JSON.stringify(info.quantities.records) ===
              JSON.stringify(original.document.page.native.quantityRecords) &&
            document
              .querySelector("#figure-legend")
              .textContent.includes(
                `Showing 0 of ${info.display.retainedCount}`,
              )
          );
        }),
      );
      if (c.input.page.native.page.occurrence_indices.length) {
        const index = c.input.page.native.page.occurrence_indices[0];
        await clickControl(
          `#observation-filter [data-occurrence-index="${index}"]`,
        );
        await page.waitForFunction(
          (index) =>
            interactionExample.view.state.accepted.scene.observations[0]
              ?.occurrenceIndex === index,
          index,
        );
        check(
          `${c.id}/actual_whole_native_observation_checkbox`,
          await page.evaluate((index) => {
            const v = interactionExample.view,
              s = v.state.accepted.scene;
            return (
              s.observations.length === 1 &&
              s.observations[0].occurrenceIndex === index &&
              s.incidences.length ===
                s.topology.observations.find((o) => o.occurrenceIndex === index)
                  .participants.length
            );
          }, index),
        );
      }
      const context = await page.evaluate(async () => {
        const v = interactionExample.view,
          saved = v.exportSnapshot();
        if (
          saved.schemaVersion !== 2 ||
          (await v.replace(saved)).status !== "accepted"
        )
          throw Error("Filtered Qt reopen failed");
        const info = v.inspect();
        const metadata = JSON.parse(
          new DOMParser()
            .parseFromString(v.exportSvg(), "image/svg+xml")
            .querySelector("metadata").textContent,
        );
        if (JSON.stringify(metadata.inspection) !== JSON.stringify(info))
          throw Error("Qt figure context differs");
        document
          .querySelector("#diagram > svg")
          .scrollIntoView({ block: "center" });
        return info;
      });
      inspections.push({ id: c.id, context });
      check(
        `${c.id}/filtered_snapshot_and_figure_context`,
        context.display.status === "filtered" ||
          context.display.status === "filtered-empty",
      );
      filteredDrawings.push(...(await capture("qt-filter")));
      cases.push({
        id: c.id,
        roles: initial.roles,
        fragments: captured.length,
      });
    }
    receipt.nativeCases = cases;
    receipt.progress = "independent lifecycle and native capture";
    writeFileSync(
      join(output, "drawings.json"),
      JSON.stringify(drawings, null, 2) + "\n",
    );
    writeFileSync(
      join(output, "filtered-drawings.json"),
      JSON.stringify(filteredDrawings, null, 2) + "\n",
    );
    writeFileSync(
      join(output, "inspections.json"),
      JSON.stringify(inspections, null, 2) + "\n",
    );
    const lifecycle = await page.evaluate(async () => {
      const view = interactionExample.view,
        saved = view.exportSnapshot(),
        original = JSON.stringify(saved),
        host = document.createElement("div");
      document.body.append(host);
      const api = await import("./assets/share/molsyssketcher/dist/index.js");
      const other = api.createInteractionSvgView(host, {
        instanceId: "qt-independent",
      });
      await other.replace(saved);
      view.dispose();
      other.zoomBy(2);
      const survives =
        other.state.viewport.zoom === 2 &&
        JSON.stringify(other.exportSnapshot()) === original;
      other.dispose();
      host.remove();
      return survives;
    });
    check("independent_disposal", lifecycle);
    await page.evaluate(() => {
      const theme = document.querySelector("#theme");
      theme.value = "dark";
      theme.dispatchEvent(new Event("change"));
    });
    await page.waitForFunction(
      () => interactionExample.view.state.accepted !== null,
    );
    await page.evaluate(() => {
      interactionExample.view.resize(900, 360);
      document
        .querySelector("#diagram > svg")
        .scrollIntoView({ block: "center" });
    });
    await page.screenshot({ path: join(output, "interaction-dark.png") });
    writeFileSync(join(output, "capture-request"), "capture");
    await until(
      () => existsSync(join(output, "native.png")),
      "native interaction capture",
    );
  },
});
