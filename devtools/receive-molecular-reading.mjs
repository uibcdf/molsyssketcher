import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

async function receive({ page, output, check }, send) {
  await page.waitForFunction(() => !!window.molecularReading);
  check(
    "molecule_menu_is_alphabetical_and_preserves_the_starting_case",
    await page.evaluate(() => {
      const selector = document.querySelector("#molecule");
      const labels = Array.from(selector.options, (option) => option.text);
      const { cases, view } = molecularReading;
      return (
        labels.length === cases.length &&
        labels.every(
          (label, index) =>
            index === 0 || labels[index - 1].localeCompare(label, "en") <= 0,
        ) &&
        selector.value === cases[0].id &&
        view.state.accepted.document.id === cases[0].document.id
      );
    }),
  );
  check(
    "atom_map_picker_selects_exact_atoms_and_retires_with_the_case",
    await page.evaluate(async () => {
      const { cases, choose, view } = molecularReading;
      const control = document.querySelector("#atom-map-control");
      const picker = document.querySelector("#atom-map");
      const mapped = cases.find(({ document }) =>
        document.atoms.some((atom) => atom.atomMapNumber !== undefined),
      );
      if (!mapped) return control.hidden;
      await choose(mapped.id);
      const atoms = mapped.document.atoms.filter(
        (atom) => atom.atomMapNumber !== undefined,
      );
      const options = Array.from(picker.options).slice(1);
      const selected = atoms.every(({ id, element, atomMapNumber }, index) => {
        if (options[index]?.text !== `${atomMapNumber} · ${element} · ${id}`)
          return false;
        picker.value = id;
        picker.dispatchEvent(new Event("change"));
        return (
          view.state.selection?.semanticId === id &&
          document
            .querySelector("#selection")
            .textContent.includes(`atom map ${atomMapNumber}`) &&
          !!document.querySelector('#drawing [data-layer="selection"] > *')
        );
      });
      const allMappedAtoms = !control.hidden && options.length === atoms.length;
      await choose(cases[0].id);
      return (
        allMappedAtoms && selected && control.hidden && picker.value === ""
      );
    }),
  );
  await send("Accessibility.enable");
  async function ax(selector) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    const { nodes } = await send("Accessibility.getPartialAXTree", {
      nodeId,
      fetchRelatives: false,
    });
    return nodes[0];
  }
  async function key(name, code) {
    const value = {
      key: name,
      code: name,
      windowsVirtualKeyCode: code,
      nativeVirtualKeyCode: code,
    };
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
    await send("Input.dispatchKeyEvent", { ...value, type: "keyDown" });
    await send("Input.dispatchKeyEvent", { ...value, type: "keyUp" });
  }
  const focusSvg = () =>
    page.evaluate(() => document.querySelector("#drawing > svg").focus());
  await focusSvg();
  await key("ArrowRight", 39);
  const focused = await ax("#drawing > svg");
  check(
    "actual_keyboard_ax_focus_exposes_exact_atom_and_unit",
    focused.description?.value.includes("Focused atom atom:0") &&
      focused.description.value.includes(
        "Reference atomic mass 12.01100 dalton",
      ),
  );
  await key("Enter", 13);
  const selected = await ax("#drawing > svg"),
    status = await ax("#announcement");
  check(
    "keyboard_selection_reaches_ax_status_and_live_value",
    selected.description?.value.includes("Selected atom atom:0") &&
      status.role.value === "status" &&
      status.properties.some(
        (p) => p.name === "live" && p.value.value === "polite",
      ) &&
      (await page.evaluate(() =>
        document
          .querySelector("#announcement")
          .textContent.includes("12.01100 dalton"),
      )),
  );
  await page.screenshot({ path: join(output, "selected-bts.png") });
  const current = await page.evaluate(() => {
    const { view } = molecularReading;
    const pick = view.state.selection;
    const info = view.inspectSelection(pick);
    const bound =
      info.measurement.unit === "dalton" &&
      info.measurement.row.atomId === info.semantic.id &&
      info.measurement.row.displayId === info.depiction.id &&
      JSON.parse(document.querySelector("#source").textContent).original
        .data === info.original.data;
    const layer = structuredClone(view.state.atomLayer);
    layer.result = {
      owner: "synthetic-control",
      id: "unavailable",
      generation: "1",
    };
    layer.quantity.record = null;
    delete layer.quantity.recordText;
    layer.atoms = layer.atoms.map(({ atomId, displayId, providerIndex }) => ({
      atomId,
      displayId,
      providerIndex,
      status: "missing",
      reason: "Missing in this control.",
    }));
    view.setAtomLayer(layer, pick.sceneGeneration);
    return {
      bound,
      missing:
        view.state.selection === pick &&
        document
          .querySelector("#selection")
          .textContent.includes("Missing in this control."),
      figure: view.exportSvg(),
    };
  });
  check(
    "source_measurement_and_missing_state_retain_exact_target",
    current.bound &&
      current.missing &&
      (await ax("#drawing > svg")).description.value.includes(
        "Reference atomic mass unavailable",
      ),
  );
  check(
    "export_keeps_declared_font_and_layer_without_transient_targets",
    current.figure.includes("MolSys Reading Serif") &&
      current.figure.includes("atomLayer") &&
      !current.figure.includes("data-keyboard-target") &&
      !current.figure.includes("data-selection-target"),
  );
  await key("Escape", 27);
  check(
    "escape_clears_both_targets_and_live_selection",
    await page.evaluate(
      () =>
        molecularReading.view.state.selection === null &&
        molecularReading.view.state.focus === null &&
        document.querySelector("#announcement").textContent ===
          "Selection cleared.",
    ),
  );
  await page.evaluate(() => molecularReading.choose("isotope"));
  await focusSvg();
  await key("ArrowRight", 39);
  check(
    "keyboard_inspection_exposes_isotope",
    (await ax("#drawing > svg")).description.value.includes("isotope 13"),
  );
  check(
    "directed_bond_description_uses_the_semantic_origin",
    await page.evaluate(async () => {
      const { view, choose } = molecularReading;
      await choose("wedge");
      const { document: molecule, scene } = view.state.accepted;
      const wedge = molecule.depiction.bonds.find(({ from }) => from);
      const origin = molecule.depiction.atoms.find(
        ({ id }) => id === wedge.from,
      ).atomId;
      view.setSelection(
        { kind: "bond", semanticId: wedge.bondId },
        scene.generation,
      );
      return view
        .describeSelection(view.state.selection)
        .includes(`directed from ${origin}`);
    }),
  );

  const density = await page.evaluate(async () => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const { view, cases, choose } = molecularReading;
    const family = "MolSys Reading Serif";
    const measurer = api.createBrowserTextMeasurer(document, family);
    await measurer.ready;
    const options = {
      instanceId: "density-report",
      generation: 1,
      fontFamily: family,
      fontSize: 32,
    };
    const measurements = [];
    try {
      for (const id of ["charged-branches", "polyphosphate", "hydroxy-ring"]) {
        const item = cases.find((item) => item.id === id);
        await choose(id);
        const baseline = api.buildMolecularScene(
          item.document,
          measurer.measure,
          options,
        );
        const { scene } = view.state.accepted;
        const elements = Array.from(
          document.querySelectorAll(
            "#drawing [data-layer=chemical-labels] > text",
          ),
        );
        let largestBboxError = 0;
        const measuredFont = elements.every((element, i) => {
          const box = element.getBBox(),
            glyph = scene.glyphs[i];
          for (const key of ["x", "y", "width", "height"])
            largestBboxError = Math.max(
              largestBboxError,
              Math.abs(box[key] - glyph.box[key]),
            );
          return (
            getComputedStyle(element).fontFamily.includes(family) &&
            element.textContent === glyph.text
          );
        });
        measurements.push({
          id,
          ...scene.labelLayout,
          effectiveSize: scene.font.size,
          glyphs: elements.length,
          masks: document.querySelectorAll("#drawing mask [data-label-mask]")
            .length,
          largestBboxError,
          measuredFont:
            measuredFont && scene.font.policy === "browser-host-font",
          sameGeometry:
            JSON.stringify(baseline.atoms) === JSON.stringify(scene.atoms) &&
            JSON.stringify(baseline.bonds) === JSON.stringify(scene.bonds),
          sameLabelText:
            baseline.glyphs.map(({ text }) => text).join("|") ===
            scene.glyphs.map(({ text }) => text).join("|"),
        });
      }
      const crowded = structuredClone(
        cases.find(({ id }) => id === "salt").document,
      );
      const [first, second] = crowded.depiction.atoms;
      second.x = first.x;
      second.y = first.y;
      await view.replace(crowded);
      return {
        measurements,
        unresolved:
          view.state.accepted.scene.labelLayout.remainingOverlaps > 0 &&
          view.state.accepted.scene.warnings.includes("overlapping-labels"),
      };
    } finally {
      measurer.dispose();
    }
  });
  writeFileSync(
    join(output, "label-layout.json"),
    JSON.stringify(density, null, 2) + "\n",
  );
  check(
    "custom_font_matches_live_glyph_masks_and_retains_native_geometry",
    density.measurements.every(
      (m) =>
        m.sameGeometry &&
        m.sameLabelText &&
        m.measuredFont &&
        m.largestBboxError < 0.01 &&
        m.masks === m.glyphs,
    ),
  );
  check(
    "fit_reduces_real_crowding_and_announces_unresolved_overlaps",
    density.measurements.some((m) => m.initialOverlaps > m.remainingOverlaps) &&
      density.unresolved &&
      density.measurements.every(
        (m) =>
          m.initialOverlaps >= m.remainingOverlaps && m.effectiveSize >= 10,
      ) &&
      (await ax("#drawing > svg")).description.value.includes(
        "Some labels overlap",
      ),
  );
  const drawings = [];
  for (const id of [
    "charged-branches",
    "polyphosphate",
    "hydroxy-ring",
    "wedge",
  ]) {
    await page.evaluate(async (name) => {
      await molecularReading.choose(name);
    }, id);
    const capture = await send("Runtime.evaluate", {
      expression: `(() => {
      const {view,cases} = molecularReading;
      const {scene,document:input} = view.state.accepted;
      const item = cases.find(({id}) => id === input.id);
      return (${captureMolecularDrawing.toString()})(scene, document.querySelector("#drawing > svg"), input, item.referenceSmiles, item.id);
    })()`,
      returnByValue: true,
    });
    if (capture.exceptionDetails || !capture.result.value) {
      throw new Error("The renderer did not return the native drawing.");
    }
    drawings.push(capture.result.value);
  }
  writeFileSync(
    join(output, "drawings.json"),
    JSON.stringify(drawings, null, 2) + "\n",
  );

  const point = await page.evaluate(async () => {
    const { view, choose } = molecularReading;
    await choose("bts");
    window.readingEvents = [];
    view.subscribeInteraction((event) => readingEvents.push(event));
    const { position } = view.state.accepted.scene.atoms[0];
    const p = new DOMPoint(position.x, position.y).matrixTransform(
      document.querySelector("#drawing > svg").getScreenCTM(),
    );
    return { x: p.x, y: p.y };
  });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  check(
    "real_pointer_hover_exposes_the_exact_scene_generation",
    await page.evaluate(() => {
      const event = readingEvents.find(({ kind }) => kind === "hover");
      return (
        event?.pick?.semanticId === "atom:0" &&
        event.sceneGeneration ===
          molecularReading.view.state.accepted.scene.generation
      );
    }),
  );
  const events = await page.evaluate(async () => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const { view, cases, choose } = molecularReading;
    const { scene, document: molecule } = view.state.accepted;
    const calls = [];
    let removeLegacy;
    const removeEarly = view.subscribeSelection((pick) => {
      if (pick?.semanticId === scene.atoms[0].semanticId) {
        removeLegacy();
        view.setSelection(
          { kind: "atom", semanticId: scene.atoms[1].semanticId },
          scene.generation,
        );
      }
    });
    removeLegacy = view.subscribeSelection(() => calls.push("stale"));
    view.subscribeSelection((pick) => calls.push(pick?.semanticId));
    view.setSelection(
      { kind: "atom", semanticId: scene.atoms[0].semanticId },
      scene.generation,
    );
    removeEarly();
    const unified = readingEvents.filter(({ kind }) => kind === "selection");
    const exact =
      calls.length === 1 &&
      calls[0] === scene.atoms[1].semanticId &&
      unified.length === 1 &&
      unified[0].pick.semanticId === calls[0] &&
      Object.isFrozen(unified[0]);
    const temporary = document.createElement("div");
    document.body.append(temporary);
    const unavailable = api.createMolecularSvgView(temporary, {
      instanceId: "missing-font",
      fontFamily: "Unregistered Molecular Font",
    });
    const failed = await unavailable.replace(molecule);
    unavailable.dispose();
    const independent = api.createMolecularSvgView(temporary, {
      instanceId: "peer",
      theme: "dark",
    });
    await independent.replace(cases[0].document);
    const refreshed = [];
    const unsubscribe = view.subscribeInteraction((event) => {
      if (event.kind === "atom-layer" && event.layer)
        view.setAtomLayer(null, event.sceneGeneration);
    });
    view.subscribeInteraction((event) => refreshed.push(event));
    view.setAtomLayer(cases[0].atomLayer, scene.generation);
    const updates = refreshed.filter(({ kind }) => kind === "atom-layer");
    const latest =
      updates.length === 1 &&
      updates[0].layer === null &&
      view.state.atomLayer === null;
    unsubscribe();
    view.setAnnotations(
      {
        schemaVersion: 1,
        kind: "molecular-annotations",
        id: "reading-annotation",
        target: cases[0].atomLayer.target,
        marks: [
          {
            id: "reading",
            kind: "label",
            atomId: scene.atoms[0].semanticId,
            text: "Inspection",
          },
        ],
      },
      scene.generation,
    );
    const annotation = refreshed.some(
      (event) =>
        event.kind === "annotations" &&
        event.annotations.id === "reading-annotation",
    );
    await choose("salt");
    const replacement = refreshed.some(
      (event) =>
        event.kind === "scene" && event.accepted.document.id === "salt",
    );
    view.dispose();
    const survives =
      independent.state.accepted !== null && !!temporary.querySelector("svg");
    independent.dispose();
    temporary.remove();
    return {
      exact,
      latest,
      annotation,
      replacement,
      survives,
      missingFont:
        failed.status === "failed" &&
        failed.error.code === "unsupported-feature",
    };
  });
  check(
    "reentrant_selection_delivers_only_current_pick_and_respects_unsubscribe",
    events.exact,
  );
  check(
    "reentrant_layers_annotations_and_scene_publish_generation_bound_events",
    events.latest && events.annotation && events.replacement,
  );
  check(
    "missing_host_font_refuses_and_independent_view_survives_disposal",
    events.missingFont && events.survives,
  );
  await send("Accessibility.disable");
}

const [host, site, output, sabueso] = process.argv.slice(2);
if (host === "chromium") {
  const receipt = await receiveBrowserExample({
    site,
    output,
    kind: "molecular-reading-example",
    receive: async (transport) => {
      const session = await transport.page
        .context()
        .newCDPSession(transport.page);
      try {
        await receive(transport, session.send.bind(session));
      } finally {
        await session.detach();
      }
    },
  });
  console.log(
    `Received ${Object.keys(receipt.checks).length} molecular reading controls in Chromium.`,
  );
} else if (host === "qt") {
  await receiveQtExample({
    site,
    sabueso,
    output,
    scope:
      "Molecular reading, typography and AX API in the Sabueso Qt development window",
    receive: (transport) =>
      receive(transport, transport.page.send.bind(transport.page)),
  });
} else
  throw Error(
    "Use chromium or qt with a staged site and a new evidence directory.",
  );
