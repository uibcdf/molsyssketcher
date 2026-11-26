import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const [mode, site, output, sabueso] = process.argv.slice(2);
const kind = "interface-surface-example";
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply a host, staged site, evidence directory and Qt checkout when applicable.",
  );

async function receive({ page, check, output }, send) {
  await page.waitForFunction(() => !!window.interfaceSurface);
  const waitFrame = (frame) =>
    page.waitForFunction(
      (frame) =>
        interfaceSurface.view.state.accepted?.document.page.structureIndex ===
          frame &&
        document
          .querySelector("#status")
          .textContent.startsWith(`Source structure ${frame}`),
      frame,
    );
  async function select(frame) {
    await page.evaluate((value) => {
      const list = document.querySelector("#frame");
      list.value = String(value);
      list.dispatchEvent(new Event("change"));
    }, frame);
    await waitFrame(frame);
  }
  async function chooseFile(name, bytes) {
    const path = resolve(output, name);
    writeFileSync(path, bytes);
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#open",
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }
  async function clickAt(point) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      ...point,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      ...point,
      button: "left",
      clickCount: 1,
    });
  }
  const click = async (selector) =>
    clickAt(
      await page.evaluate((selector) => {
        const node = document.querySelector(selector);
        node.scrollIntoView({ block: "center" });
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector),
    );
  await page.evaluate(() => {
    window.surfaceDownloads = [];
    const createUrl = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const url = createUrl.call(URL, blob);
      surfaceDownloads.push({ url, type: blob.type, text: blob.text() });
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      surfaceDownloads.find(({ url }) => url === this.href).name =
        this.download;
    };
    window.pinned = interfaceSurface.molecule.state;
  });
  const lastDownload = () =>
    page.evaluate(async () => {
      const { name, type, text } = surfaceDownloads.at(-1);
      return { name, type, text: await text };
    });

  check(
    "observed_contact_and_native_surface_are_distinct_and_exact",
    await page.evaluate(() => {
      const { view } = interfaceSurface;
      const inspection = view.inspect();
      const surface = view.inspectSurface();
      return (
        surface.definition === "bindingmt.cartesian_sasa_burial@1" &&
        surface.sides
          .map(({ sourceAtomIndices }) => sourceAtomIndices.join(","))
          .join("|") === "1|0" &&
        inspection.observations[0].measurements[0].unit === "nm" &&
        surface.sides[0].areaNm2 > 0 &&
        surface.sides[1].areaNm2 > 0 &&
        document.querySelectorAll("#interface [data-layer-display-id]")
          .length === 2 &&
        document
          .querySelector("#surface")
          .textContent.includes("240 sphere points") &&
        document.querySelector("#surface").textContent.includes("0.401981 nm²")
      );
    }),
  );
  const atom = await page.evaluate(() => {
    const { scene } = interfaceSurface.view.state.accepted;
    const parent = scene.fragments[0];
    const element = document.querySelector(
      '#interface svg[data-parent-index="0"]',
    );
    const { position } = parent.scene.atoms[0];
    const point = new DOMPoint(position.x, position.y).matrixTransform(
      element.getScreenCTM(),
    );
    return { x: point.x, y: point.y };
  });
  await clickAt(atom);
  await send("Accessibility.enable");
  const { root } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: "#interface > svg",
  });
  const { nodes } = await send("Accessibility.getPartialAXTree", {
    nodeId,
    fetchRelatives: false,
  });
  check(
    "trusted_atom_pick_exposes_the_exact_area_and_unit_to_accessibility",
    nodes[0].description?.value.includes(
      "Buried solvent-accessible area 0.401981 nm²",
    ) &&
      (await page.evaluate(
        () => interfaceSurface.view.state.selection?.kind === "molecular",
      )),
  );

  await select(1);
  check(
    "changing_chemical_state_changes_both_sources_and_preserves_pinned_peer",
    await page.evaluate(() => {
      const { view, molecule } = interfaceSurface;
      return (
        view.inspectSurface().chemicalStateIndex === 1 &&
        view
          .inspectSurface()
          .sides.map((side) => side.sourceAtomIndices.join())
          .join("|") === "2|3" &&
        molecule.state.accepted === window.pinned.accepted &&
        molecule.state.atomLayer === window.pinned.atomLayer &&
        document.querySelector("#molecule-title").textContent.endsWith("0")
      );
    }),
  );
  const positive = await page.evaluate(() =>
    interfaceSurface.view.exportSnapshot(),
  );
  await select(2);
  check(
    "evaluated_empty_contacts_and_native_zero_area_are_present",
    await page.evaluate(() => {
      const { view } = interfaceSurface;
      const info = view.inspect();
      return (
        info.pagination.status === "evaluated-empty" &&
        view.inspectSurface().chemicalStateIndex === 1 &&
        view.inspectSurface().sides.every(({ areaNm2 }) => areaNm2 === 0) &&
        document
          .querySelector("#status")
          .textContent.includes("Evaluated without contacts") &&
        document.querySelectorAll(
          '#interface [data-layer-display-id][data-status="present"]',
        ).length === 2 &&
        !document.querySelector('#interface [data-status="missing"]')
      );
    }),
  );
  check(
    "stale_positive_surface_is_refused_on_same_atom_and_state_axis",
    await page.evaluate((old) => {
      const { view } = interfaceSurface;
      const existing = view.state.atomLayers;
      try {
        view.setAtomLayers(
          old.atomLayers,
          view.state.accepted.scene.generation,
        );
      } catch (error) {
        return (
          error.code === "invalid-input" &&
          view.state.atomLayers === existing &&
          view.inspectSurface().sides[0].areaNm2 === 0
        );
      }
      return false;
    }, positive),
  );

  await click("#figure");
  const svg = await lastDownload();
  writeFileSync(join(output, "zero-area.svg"), svg.text);
  check(
    "complete_figure_keeps_zero_area_scope_and_owner_evidence",
    svg.name === "binding-surface.svg" &&
      svg.type === "image/svg+xml" &&
      (await page.evaluate((svg) => {
        const { view } = interfaceSurface;
        const document = new DOMParser().parseFromString(svg, "image/svg+xml");
        const legend = document.querySelector(
          "[data-layer=figure-legend]",
        ).textContent;
        const metadata = JSON.parse(
          document.querySelector("metadata").textContent,
        );
        return (
          legend.includes("0 shown of 0 retained") &&
          legend.includes("BindingMT · Shrake–Rupley") &&
          legend.includes("0.14 nm") &&
          legend.includes("0.00000 nm²") &&
          legend.includes("nonphysical") &&
          JSON.stringify(metadata.atomLayers.surface.record) ===
            JSON.stringify(view.inspectSurface().record) &&
          !document.querySelector("[tabindex]")
        );
      }, svg.text)),
  );

  await click("#save");
  const saved = await lastDownload();
  check(
    "actual_save_retains_complete_surface_record_in_the_file",
    saved.type === "application/json" &&
      saved.name === "binding-surface.interactions.json" &&
      JSON.parse(saved.text).atomLayers.schemaVersion === 2,
  );
  await select(1);
  await chooseFile("binding-surface.interactions.json", saved.text);
  await waitFrame(2);
  check(
    "actual_file_picker_reopens_the_exact_native_zero_and_keeps_peer",
    await page.evaluate((bytes) => {
      const { view, molecule } = interfaceSurface;
      window.reopened = {
        accepted: view.state.accepted,
        layer: view.state.atomLayers,
      };
      return (
        JSON.stringify(view.exportSnapshot()) === bytes.trim() &&
        view.state.selection === null &&
        view.state.viewport.zoom === 1 &&
        view.inspectSurface().sides[0].areaNm2 === 0 &&
        molecule.state.accepted === window.pinned.accepted
      );
    }, saved.text),
  );
  const bad = JSON.parse(saved.text);
  bad.atomLayers.surface.record.analyses.surface.calculation.context.source_structure_index = 1;
  await chooseFile("foreign-surface.interactions.json", JSON.stringify(bad));
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "This saved surface diagram could not be read.",
  );
  check(
    "mismatched_owner_record_refuses_without_changing_the_reopened_view",
    await page.evaluate(() => {
      const { view } = interfaceSurface;
      return (
        view.state.accepted === window.reopened.accepted &&
        view.state.atomLayers === window.reopened.layer
      );
    }),
  );

  await click("#pin");
  await page.waitForFunction(() =>
    document.querySelector("#molecule-title").textContent.endsWith("2"),
  );
  check(
    "explicit_pin_receives_same_prepared_ion_and_zero_atom_layer",
    await page.evaluate(() => {
      const { view, molecule } = interfaceSurface;
      const layer = molecule.state.atomLayer;
      return (
        JSON.stringify(molecule.state.accepted.document) ===
          JSON.stringify(view.state.accepted.document.parents[0].molecule) &&
        layer.atoms[0].formattedValue === "0" &&
        layer.atoms[0].status === "present" &&
        layer.quantity.unit === "nm²"
      );
    }),
  );
  await page.screenshot({ path: join(output, "zero-area.png") });
  check(
    "disposing_the_diagram_preserves_the_newly_pinned_molecular_view",
    await page.evaluate(() => {
      const { view, molecule } = interfaceSurface;
      const retained = molecule.state.accepted;
      view.dispose();
      const good =
        retained &&
        molecule.state.accepted === retained &&
        !document.querySelector("#interface > svg");
      molecule.dispose();
      return !!good;
    }),
  );
}

const receipt =
  mode === "qt"
    ? await receiveQtExample({
        site,
        output,
        sabueso,
        scope: kind,
        receive: (context) =>
          receive(context, (method, params) =>
            context.page.send(method, params),
          ),
      })
    : await receiveBrowserExample({
        site,
        output,
        kind,
        receive: async (context) => {
          const cdp = await context.page.context().newCDPSession(context.page);
          await receive(context, (method, params) => cdp.send(method, params));
        },
      });
console.log(
  `Received ${Object.keys(receipt.checks).length} BindingMT surface checks.`,
);
