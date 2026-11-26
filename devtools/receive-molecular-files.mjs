import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const kind = "molecular-import-example";
const [mode, site, output, scientificPath, sabueso] = process.argv.slice(2);
if (!["chromium", "qt"].includes(mode) || !site || !output || !scientificPath)
  throw Error(
    "Supply a host, staged site, new output directory and native scientific inputs.",
  );
const { molecular, diagrams } = JSON.parse(readFileSync(scientificPath));
const {
  reference: { isomericSmiles },
} = JSON.parse(
  readFileSync(new URL("../examples/data/bts-prepared.json", import.meta.url)),
);
const { controls } = JSON.parse(readFileSync(join(site, "controls.json")));
const sdf = controls.find(({ id }) => id === "sdf-crlf-alkene");

async function receive({ page, check, output }, send) {
  await page.waitForFunction(() => !!window.molecularImport);
  const drawings = [];

  async function click(selector) {
    const { x, y } = await page.evaluate((selector) => {
      const control = document.querySelector(selector);
      control.scrollIntoView({ block: "center" });
      const box = control.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }, selector);
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        type,
        button: "left",
        clickCount: 1,
        x,
        y,
      });
  }
  async function choose(selector, name, content) {
    const path = resolve(output, name);
    writeFileSync(path, content);
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }
  const status = (text) =>
    page.waitForFunction(
      (text) => document.querySelector("#status").textContent === text,
      text,
    );
  async function capture(reference, id) {
    const geometry = await send("Runtime.evaluate", {
      expression: `(() => {
        const { scene, document: prepared } = molecularImport.view.state.accepted;
        return (${captureMolecularDrawing.toString()})(scene, document.querySelector("#figure-probe [data-molsyssketcher-view=molecular]"), prepared, ${JSON.stringify(reference)}, ${JSON.stringify(id)});
      })()`,
      returnByValue: true,
    });
    if (geometry.exceptionDetails)
      throw Error("Could not receive live figure geometry.");
    drawings.push(geometry.result.value);
  }

  // Observe the bytes that the actual controls pass to the browser download API.
  await page.evaluate(() => {
    const createUrl = URL.createObjectURL;
    window.savedDownloads = [];
    URL.createObjectURL = (blob) => {
      const url = createUrl.call(URL, blob);
      savedDownloads.push({ url, type: blob.type, text: blob.text() });
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      savedDownloads.find(({ url }) => url === this.href).name = this.download;
    };
  });
  const latestDownload = () =>
    page.evaluate(async () => {
      const { name, type, text } = window.savedDownloads.at(-1);
      return { name, type, text: await text };
    });
  await page.evaluate(() => {
    document.querySelector("#format").value = "sdf";
  });
  await choose("#file", "source.sdf", sdf.request.original.data);
  await click("#import button");
  await status("Molecule prepared.");
  await click("#save-view");
  const imported = await latestDownload();
  check(
    "actual_save_control_writes_versioned_file_with_exact_crlf",
    imported.name === "molecule.view.json" &&
      imported.type === "application/json" &&
      JSON.parse(imported.text).document.original.data ===
        sdf.request.original.data &&
      JSON.parse(imported.text).coordinateSystem ===
        "nonphysical-drawing-units",
  );
  await page.evaluate(() => {
    const { view } = molecularImport;
    window.priorSourceScene = view.state.accepted.scene;
    view.zoomBy(2);
    view.setSelection(
      {
        kind: "atom",
        semanticId: view.state.accepted.scene.atoms[0].semanticId,
      },
      view.state.accepted.scene.generation,
    );
  });
  await choose("#open-view", "source-view.json", imported.text);
  await status("Saved view opened.");
  check(
    "actual_open_control_restores_source_and_fits_fresh_generation",
    await page.evaluate((source) => {
      const { view } = molecularImport;
      return (
        view.state.selection === null &&
        view.state.viewport.zoom === 1 &&
        view.state.accepted.scene.generation >
          window.priorSourceScene.generation &&
        !view.state.accepted.chemicalExports &&
        document.querySelector('[data-export="smiles"]').hidden &&
        !document.querySelector('[data-export="original"]').hidden &&
        view.exportChemical("original") === source &&
        document.querySelector("#status").getAttribute("role") === "status"
      );
    }, sdf.request.original.data),
  );
  await page.evaluate(() => {
    const mount = document.createElement("section");
    mount.id = "figure-probe";
    document.body.append(mount);
    const root = new DOMParser().parseFromString(
      molecularImport.view.exportFigureSvg(),
      "image/svg+xml",
    ).documentElement;
    mount.append(document.importNode(root, true));
  });
  await capture(sdf.referenceSmiles, "sdf-complete-figure");
  await page.evaluate(() => document.querySelector("#figure-probe").remove());

  const science = await page.evaluate(
    async ({ molecular, diagram }) => {
      const { view } = molecularImport;
      const api = await import("./assets/share/molsyssketcher/dist/index.js");
      const mount = document.createElement("section");
      mount.style.height = "340px";
      document.body.append(mount);
      const interaction = api.createInteractionSvgView(mount, {
        instanceId: "file-diagram",
      });
      if ((await interaction.replace(diagram.document)).status !== "accepted")
        return false;
      interaction.setAtomLayers(
        diagram.atomLayers,
        interaction.state.accepted.scene.generation,
      );
      if ((await view.replace(molecular.document)).status !== "accepted")
        return false;
      const generation = view.state.accepted.scene.generation;
      view.setAtomLayer(molecular.atomLayer, generation);
      view.setAnnotations(molecular.annotations, generation);
      window.fileScience = {
        interaction,
        interactionSnapshot: interaction.state.accepted,
        interactionLayer: interaction.state.atomLayers,
      };
      return true;
    },
    { molecular, diagram: diagrams[0] },
  );
  check("live_native_science_layers_and_interaction_base", science);
  await click("#save-view");
  const saved = await latestDownload();
  await page.evaluate(() => {
    const { view } = molecularImport;
    window.fileScience.oldRoot = document.querySelector("#drawing > svg");
    view.zoomBy(3);
    view.panBy(26, -17);
    const generation = view.state.accepted.scene.generation;
    view.setAtomLayer(null, generation);
    view.setAnnotations(null, generation);
    window.fileScience.events = [];
    window.fileScience.unsubscribe = view.subscribeInteraction((event) => {
      if (event.kind === "scene")
        window.fileScience.events.push({
          generation: event.sceneGeneration,
          halos: document.querySelectorAll("#drawing [data-layer-display-id]")
            .length,
          marks: document.querySelectorAll("#drawing [data-annotation-id]")
            .length,
        });
    });
  });
  await choose("#open-view", "scientific-view.json", saved.text);
  await status("Saved view opened.");
  check(
    "native_record_and_annotations_reopen_in_one_scene_event",
    await page.evaluate((expected) => {
      const { view } = molecularImport;
      const probe = window.fileScience;
      const current = JSON.stringify(view.exportSnapshot());
      return (
        current === expected.trim() &&
        !probe.oldRoot.isConnected &&
        probe.events.length === 1 &&
        probe.events[0].halos === view.state.accepted.document.atoms.length &&
        probe.events[0].marks === 3 &&
        probe.events[0].generation === view.state.accepted.scene.generation &&
        probe.interaction.state.accepted === probe.interactionSnapshot &&
        probe.interaction.state.atomLayers === probe.interactionLayer &&
        view.state.viewport.zoom === 1
      );
    }, saved.text),
  );
  const pointer = await page.evaluate(() => {
    const root = document.querySelector("#drawing > svg");
    root.scrollIntoView({ block: "center" });
    const box = root.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await send("Input.dispatchMouseEvent", {
    ...pointer,
    type: "mouseWheel",
    deltaX: 0,
    deltaY: -120,
  });
  await page.waitForFunction(
    () => molecularImport.view.state.viewport.zoom > 1,
  );
  const zoomCenter = await page.evaluate(() =>
    JSON.stringify(molecularImport.view.state.viewport.center),
  );
  await send("Input.dispatchMouseEvent", { ...pointer, type: "mouseMoved" });
  await send("Input.dispatchMouseEvent", {
    ...pointer,
    type: "mousePressed",
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  for (const offset of [14, 28, 42])
    await send("Input.dispatchMouseEvent", {
      x: pointer.x + offset,
      y: pointer.y + offset / 2,
      type: "mouseMoved",
      button: "left",
      buttons: 1,
    });
  await send("Input.dispatchMouseEvent", {
    x: pointer.x + 42,
    y: pointer.y + 21,
    type: "mouseReleased",
    button: "left",
    clickCount: 1,
  });
  check(
    "trusted_wheel_and_drag_pan_the_reopened_view",
    await page.evaluate(
      (center) =>
        JSON.stringify(molecularImport.view.state.viewport.center) !== center &&
        molecularImport.view.state.viewport.zoom > 1,
      zoomCenter,
    ),
  );
  await page.evaluate(() => document.querySelector("#drawing > svg").focus());
  for (const type of ["keyDown", "keyUp"])
    await send("Input.dispatchKeyEvent", {
      type,
      key: "Home",
      code: "Home",
      windowsVirtualKeyCode: 36,
      nativeVirtualKeyCode: 36,
    });
  check(
    "trusted_keyboard_fit_preserves_layers_after_resize",
    await page.evaluate(() => {
      const { view } = molecularImport;
      const state = view.state;
      const root = document.querySelector("#drawing > svg");
      view.resize(640, 350);
      return (
        view.state.viewport.zoom === 1 &&
        view.state.accepted === state.accepted &&
        view.state.atomLayer === state.atomLayer &&
        view.state.annotations === state.annotations &&
        root.getBoundingClientRect().width === 640
      );
    }),
  );
  await page.evaluate(() => {
    const { view } = molecularImport;
    view.zoomBy(2);
    view.panBy(20, 16);
    view.setSelection(
      {
        kind: "atom",
        semanticId: view.state.accepted.scene.atoms[0].semanticId,
      },
      view.state.accepted.scene.generation,
    );
  });
  await click("#figure");
  const figure = await latestDownload();
  writeFileSync(join(output, "complete.svg"), figure.text);
  check(
    "full_figure_download_keeps_measured_bounds_and_visible_science",
    figure.name === "molecule.svg" &&
      figure.type === "image/svg+xml" &&
      (await page.evaluate((text) => {
        const { view } = molecularImport;
        const parser = new DOMParser();
        const root = parser.parseFromString(
          text,
          "image/svg+xml",
        ).documentElement;
        const cropped = parser.parseFromString(
          view.exportSvg(),
          "image/svg+xml",
        ).documentElement;
        const { scene } = view.state.accepted;
        const nested = root.querySelector(
          "[data-molsyssketcher-view=molecular]",
        );
        const metadata = JSON.parse(root.querySelector("metadata").textContent);
        const mount = document.createElement("section");
        mount.id = "figure-probe";
        document.body.append(mount);
        mount.append(document.importNode(root, true));
        const drawn = mount.querySelector(
          "[data-molsyssketcher-view=molecular]",
        );
        const box = drawn.viewBox.baseVal;
        const inside = (node) => {
          const item = node.getBBox();
          return (
            item.width > 0 &&
            item.x >= box.x - 0.01 &&
            item.y >= box.y - 0.01 &&
            item.x + item.width <= box.x + box.width + 0.01 &&
            item.y + item.height <= box.y + box.height + 0.01
          );
        };
        return (
          root.getAttribute("role") === "img" &&
          root.getAttribute("data-molsyssketcher-figure") === "molecular" &&
          nested.getAttribute("viewBox") !== cropped.getAttribute("viewBox") &&
          nested.getAttribute("viewBox") ===
            [
              scene.bounds.x,
              scene.bounds.y,
              scene.bounds.width,
              scene.bounds.height,
            ].join(" ") &&
          metadata.figure.scope === "complete-molecule" &&
          JSON.stringify(metadata.atomLayer) ===
            JSON.stringify(view.state.atomLayer) &&
          JSON.stringify(metadata.annotations) ===
            JSON.stringify(view.state.annotations) &&
          root
            .querySelector("[data-layer=figure-legend]")
            .textContent.includes("dalton") &&
          nested.querySelectorAll("[data-label-mask]").length ===
            scene.glyphs.length &&
          Array.from(
            drawn.querySelectorAll(
              "[data-layer=chemical-labels] > text, [data-annotation-id] text",
            ),
          ).every(inside) &&
          !root.querySelector(
            "[tabindex], [data-selection-target], [data-layer=selection]",
          ) &&
          view.state.viewport.zoom === 2
        );
      }, figure.text)),
  );
  await capture(isomericSmiles, "bts-complete-figure");
  writeFileSync(join(output, "drawings.json"), JSON.stringify(drawings) + "\n");
  await page.evaluate(() =>
    document.querySelector("#figure-probe").scrollIntoView({ block: "center" }),
  );
  await page.screenshot({ path: join(output, "complete-figure.png") });

  await page.evaluate(() => {
    const { view } = molecularImport;
    const { fileScience: probe } = window;
    probe.current = view.state.accepted;
    probe.camera = view.state.viewport;
    probe.pick = view.state.selection;
    probe.svg = document.querySelector("#drawing > svg");
  });
  await choose("#open-view", "malformed.json", "{invalid-json!");
  await status("This saved view could not be read.");
  const foreign = JSON.parse(saved.text);
  foreign.atomLayer.target.depictionGeneration += "-stale";
  await choose("#open-view", "foreign.json", JSON.stringify(foreign));
  await status("This saved view could not be opened.");
  const oversizedMark = JSON.parse(saved.text);
  oversizedMark.annotations.marks[0].text = "W".repeat(96);
  await choose(
    "#open-view",
    "cannot-measure.json",
    JSON.stringify(oversizedMark),
  );
  await status("This saved view could not be opened.");
  check(
    "failed_json_scope_and_measured_candidate_preserve_both_views",
    await page.evaluate(() => {
      const { view } = molecularImport;
      const probe = window.fileScience;
      const kept =
        view.state.accepted === probe.current &&
        view.state.viewport === probe.camera &&
        view.state.selection === probe.pick &&
        document.querySelector("#drawing > svg") === probe.svg &&
        probe.events.length === 1 &&
        probe.interaction.state.accepted === probe.interactionSnapshot;
      probe.unsubscribe();
      return kept;
    }),
  );

  check(
    "missing_value_is_visible_and_never_becomes_zero",
    await page.evaluate(() => {
      const { view } = molecularImport;
      const layer = structuredClone(view.state.atomLayer);
      layer.result = {
        owner: "synthetic-control",
        id: "all-missing",
        generation: "1",
      };
      layer.quantity.record = null;
      delete layer.quantity.recordText;
      layer.atoms = layer.atoms.map(({ atomId, displayId, providerIndex }) => ({
        atomId,
        displayId,
        providerIndex,
        status: "missing",
        reason: "Unavailable in this control.",
      }));
      view.setAtomLayer(layer, view.state.accepted.scene.generation);
      const root = new DOMParser().parseFromString(
        view.exportFigureSvg(),
        "image/svg+xml",
      );
      const restored = view.exportSnapshot();
      return (
        restored.atomLayer.quantity.record === null &&
        restored.atomLayer.atoms.every(({ status }) => status === "missing") &&
        root.querySelectorAll('[data-status="missing"][stroke-dasharray="2 3"]')
          .length === layer.atoms.length &&
        root
          .querySelector("[data-layer=figure-legend]")
          .textContent.includes("Value unavailable")
      );
    }),
  );

  check(
    "saved_view_supersedes_late_rdkit_and_keeps_independent_diagram",
    await page.evaluate(async ({ request }) => {
      const api = await import("./assets/share/molsyssketcher/dist/index.js");
      const { view, prepareSource } = molecularImport;
      const mount = document.createElement("section");
      document.body.append(mount);
      let run, release;
      const started = new Promise((done) => {
        run = done;
      });
      const gate = new Promise((done) => {
        release = done;
      });
      const receiver = api.createMolecularSvgView(
        mount,
        { instanceId: "file-and-source" },
        async (input) => {
          try {
            return await prepareSource(input);
          } finally {
            run();
            await gate;
          }
        },
      );
      const scenes = [];
      receiver.subscribeInteraction((event) => {
        if (event.kind === "scene") scenes.push(event.sceneGeneration);
      });
      const pending = receiver.replace(request);
      await started;
      const latest = receiver.replace(view.exportSnapshot());
      const occupied =
        receiver.state.work.running === 1 && receiver.state.work.queued === 1;
      release();
      const [older, saved] = await Promise.all([pending, latest]);
      const probe = window.fileScience;
      const accepted =
        occupied &&
        older.status === "superseded" &&
        saved.status === "accepted" &&
        receiver.state.annotations.marks.length === 3 &&
        !receiver.state.accepted.chemicalExports &&
        scenes.length === 1 &&
        probe.interaction.state.accepted === probe.interactionSnapshot;
      receiver.dispose();
      probe.interaction.dispose();
      mount.remove();
      return accepted;
    }, sdf),
  );
}

const receipt =
  mode === "qt"
    ? await receiveQtExample({
        site,
        output,
        sabueso,
        scope: "molecular-files-example",
        receive: (context) =>
          receive(context, (method, params) =>
            context.page.send(method, params),
          ),
      })
    : await withLoopbackExample(site, (url) =>
        receiveBrowserExample({
          site,
          output,
          kind,
          loopbackUrl: url,
          receive: async (context) => {
            const cdp = await context.page
              .context()
              .newCDPSession(context.page);
            await receive(context, (method, params) =>
              cdp.send(method, params),
            );
          },
        }),
      );
console.log(
  `Received ${Object.keys(receipt.checks).length} molecular file and figure checks.`,
);
