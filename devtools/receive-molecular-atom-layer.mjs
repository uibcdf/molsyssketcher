import { writeFileSync } from "node:fs";
import { join } from "node:path";

export async function receiveMolecularAtomLayer(page, check, output) {
  if (!(await page.evaluate(() => !!molecularExample.binding.atomLayer)))
    return;
  const { figure, checks } = await page.evaluate(async () => {
    const { view } = molecularExample;
    const { accepted, atomLayer } = view.state;
    const { scene, document: molecule } = accepted;
    const root = document.querySelector("#drawing > svg");
    const group = root.querySelector('[data-layer="scientific-atoms"]');
    const rows = new Map(atomLayer.atoms.map((row) => [row.displayId, row]));
    const categories = new Map(
      atomLayer.legend.map((item) => [item.id, item.color]),
    );
    const marks = new Map(
      Array.from(group.children, (mark) => [
        mark.getAttribute("data-layer-display-id"),
        mark,
      ]),
    );
    const exactAnchors =
      getComputedStyle(group).pointerEvents === "none" &&
      group.nextElementSibling.getAttribute("data-layer") ===
        "chemical-bonds" &&
      marks.size === 17 &&
      scene.atoms.every(({ displayId, position }) => {
        const mark = marks.get(displayId);
        const row = rows.get(displayId);
        return (
          mark &&
          row.status === "present" &&
          Number(mark.getAttribute("cx")) === position.x &&
          Number(mark.getAttribute("cy")) === position.y &&
          mark.getAttribute("stroke") === categories.get(row.category)
        );
      });
    view.setSelection(
      { kind: "atom", semanticId: scene.atoms[0].semanticId },
      scene.generation,
    );
    view.zoomBy(1.25);
    const { selection, viewport } = view.state;
    const panel = JSON.parse(document.querySelector("#selection").textContent);
    const legend = document.querySelector("#layer-legend");
    const exactInspection =
      !legend.hidden &&
      legend.querySelectorAll("li").length === 3 &&
      document
        .getElementById(legend.getAttribute("aria-labelledby"))
        .textContent.includes("dalton") &&
      panel.measurement.field === "atomic_mass" &&
      panel.measurement.unit === "dalton" &&
      JSON.stringify(panel.measurement.row) ===
        JSON.stringify(rows.get(selection.displayId));
    const figure = view.exportSvg();
    const exported = new DOMParser().parseFromString(figure, "image/svg+xml");
    const exportedMetadata = JSON.parse(
      exported.querySelector("metadata").textContent,
    );
    const exactExport =
      exported.querySelectorAll('[data-layer="scientific-atoms"] > circle')
        .length === 17 &&
      JSON.stringify(exportedMetadata.atomLayer) ===
        JSON.stringify(atomLayer) &&
      exportedMetadata.viewport.camera.zoom === viewport.zoom;

    const foreign = structuredClone(atomLayer);
    foreign.target.context.structure = "wrong-layer-structure";
    const refuses = (operation) => {
      try {
        operation();
        return false;
      } catch (error) {
        return error.code === "invalid-input";
      }
    };
    const invalidKeptLayer =
      refuses(() => view.setAtomLayer(foreign, scene.generation)) &&
      view.state.atomLayer === atomLayer &&
      group.isConnected;
    const failed = await view.replace(null);
    const failedKeptLayer =
      failed.status === "failed" &&
      view.state.accepted === accepted &&
      view.state.atomLayer === atomLayer &&
      group.isConnected;

    const missing = {
      ...atomLayer,
      result: {
        owner: "synthetic-control",
        id: "unavailable",
        generation: "1",
      },
      legend: [],
      quantity: { ...atomLayer.quantity, record: null },
      atoms: atomLayer.atoms.map(({ atomId, displayId, providerIndex }) => ({
        atomId,
        displayId,
        providerIndex,
        status: "missing",
        reason: "Control unavailable.",
      })),
    };
    view.setAtomLayer(missing, scene.generation);
    const marksMissing =
      root.querySelectorAll('[data-status="missing"][stroke-dasharray="2 3"]')
        .length === 17 &&
      view.state.atomLayer.quantity.record === null &&
      view.state.selection === selection &&
      view.state.viewport === viewport;
    const toggle = document.querySelector("#show-layer");
    toggle.click();
    const removed =
      !root.querySelector('[data-layer="scientific-atoms"]') &&
      view.state.atomLayer === null &&
      legend.hidden &&
      view.state.selection === selection;
    toggle.click();
    const restored =
      root.querySelectorAll('[data-layer="scientific-atoms"] > circle')
        .length === 17 &&
      !legend.hidden &&
      view.state.selection === selection &&
      view.state.viewport === viewport;

    const replacement = await view.replace(molecule);
    const retired =
      replacement.status === "accepted" &&
      view.state.atomLayer === null &&
      !root.isConnected &&
      refuses(() => view.setAtomLayer(atomLayer, scene.generation));
    view.setAtomLayer(atomLayer, view.state.accepted.scene.generation);
    return {
      figure,
      checks: {
        layer_uses_exact_anchors_and_ignores_pointers: exactAnchors,
        layer_legend_and_selection_name_the_quantity: exactInspection,
        layer_export_preserves_marks_legend_record_and_camera: exactExport,
        invalid_or_failed_replacement_preserves_the_layer:
          invalidKeptLayer && failedKeptLayer,
        unavailable_atoms_render_as_dashed_without_values: marksMissing,
        layer_toggle_preserves_the_camera_and_selection: removed && restored,
        accepted_molecule_replacement_retires_the_layer: retired,
      },
    };
  });
  for (const [name, value] of Object.entries(checks)) check(name, value);
  writeFileSync(join(output, "atom-layer.svg"), figure);
}
