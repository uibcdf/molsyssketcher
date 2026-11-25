// Retained BTS receiving through the shared developer Qt operation.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { captureMolecularDrawing } from "./svg-drawing.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { receiveMolecularAtomLayer } from "./receive-molecular-atom-layer.mjs";
const [site, sabueso, output] = process.argv.slice(2);
await receiveQtExample({
  site,
  sabueso,
  output,
  scope:
    "Retained BTS source example and current public ESM in the existing Sabueso QWebEngine window; no React Card/Deck product integration, 3D, release or full primary-view qualification",
  receive: async ({ page, receipt, check, site, output, until }) => {
    await page.waitForFunction(
      () =>
        window.molecularExample?.view.state.accepted !== null &&
        document.querySelector("#status").textContent.startsWith("Ready"),
    );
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
    await page.waitForFunction(
      () => !document.querySelector("#original").hidden,
    );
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
            .textContent.includes(
              molecularExample.binding.consumerContext.card,
            ),
      ),
    );
    await page.screenshot({ path: join(output, "original-source.png") });
    await page
      .getByRole("button", { name: "Back to the same drawing" })
      .click();
    await page.waitForFunction(
      () => !document.querySelector("#reading").hidden,
    );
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
      const module = await import(
        "./assets/share/molsyssketcher/dist/index.js"
      );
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
          JSON.stringify(accepted.document.original) ===
          sourceReceiving.original,
        export_has_no_access_url: !svg.includes(
          location.pathname.split("/")[1],
        ),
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
    await receiveMolecularAtomLayer(page, check, output);
    await page.screenshot({ path: join(output, "drawing.png") });
    writeFileSync(join(output, "capture-request"), "capture");
    await until(
      () => existsSync(join(output, "native.png")),
      "native window capture",
    );
  },
});
