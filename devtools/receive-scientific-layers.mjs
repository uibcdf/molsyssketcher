import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receive({ page, check, output }, click) {
  await page.waitForFunction(() => !!window.scientificLayers);
  const points = await page.evaluate(() => {
    const { molecular, interaction } = scientificLayers;
    const scene = molecular.state.accepted.scene;
    const diagram = interaction.state.accepted.scene;
    const client = (selector, p) => {
      const point = new DOMPoint(p.x, p.y).matrixTransform(
        document.querySelector(selector).getScreenCTM(),
      );
      return { x: point.x, y: point.y };
    };
    const role = diagram.incidences[0];
    const fragment = diagram.fragments[0];
    const participant = fragment.scene.atoms[0];
    return {
      atom: client("#molecule svg", scene.atoms[0].position),
      participant: client("#diagram svg", {
        x: participant.position.x + fragment.offset.x,
        y: participant.position.y + fragment.offset.y,
      }),
      role: client("#diagram svg", {
        x: role.row.x + role.row.width / 2,
        y: role.row.y + role.row.height / 2,
      }),
      atomId: scene.atoms[0].semanticId,
      parentIndex: fragment.parentIndex,
      participantAtom: participant.semanticId,
      incidence: role.id,
    };
  });
  await click(points.atom);
  await click(points.participant);
  check(
    "actual_participant_atom_pick_resolves_the_shared_quantity",
    await page.evaluate((target) => {
      const pick = scientificLayers.interaction.state.selection;
      return (
        pick?.kind === "molecular" &&
        pick.parentIndex === target.parentIndex &&
        pick.molecular.semanticId === target.participantAtom &&
        document.querySelector("#diagram-pick").textContent.includes("dalton")
      );
    }, points),
  );
  await click(points.role);
  check(
    "actual_pointer_reaches_chemical_atom_and_native_role_under_overlays",
    await page.evaluate((targets) => {
      const { molecular, interaction } = scientificLayers;
      return (
        molecular.state.selection?.semanticId === targets.atomId &&
        interaction.state.selection?.visualId === targets.incidence &&
        document
          .querySelector("#molecular-pick")
          .textContent.includes("dalton") &&
        document
          .querySelector("#diagram-pick")
          .textContent.includes(interaction.state.selection.member.role)
      );
    }, points),
  );
  await page.screenshot({ path: join(output, "scientific-layers.png") });
  const result = await page.evaluate(async () => {
    const { molecular, interaction, input, selectDiagram } = scientificLayers;
    const mol = molecular.state.accepted;
    const diagram = interaction.state.accepted;
    const annotations = molecular.state.annotations;
    const layers = interaction.state.atomLayers;
    const molRoot = document.querySelector("#molecule > svg");
    const diagramRoot = () => document.querySelector("#diagram > svg");
    const haloSelector = '[data-layer="scientific-atoms"] circle';
    const haloCount = () => diagramRoot().querySelectorAll(haloSelector).length;
    const metadata = (figure) =>
      JSON.parse(
        new DOMParser()
          .parseFromString(figure, "image/svg+xml")
          .querySelector("metadata").textContent,
      );
    const m = (kind) =>
      molRoot.querySelector(`[data-annotation-kind="${kind}"]`);
    const region = m("region").querySelector("rect").getBBox();
    const label = m("label").querySelector("text");
    const arrow = m("arrow").querySelector("polygon");
    const anchors = new Map(
      mol.scene.atoms.map((a) => [a.semanticId, a.position]),
    );
    const regionInput = annotations.marks.find(
      (mark) => mark.kind === "region",
    );
    const arrowInput = annotations.marks.find((mark) => mark.kind === "arrow");
    const tip = arrow.points.getItem(0);
    const distance = (p) => Math.hypot(tip.x - p.x, tip.y - p.y);
    const marksCorrect =
      label.textContent === "Reading anchor" &&
      label.getBBox().width > 0 &&
      distance(anchors.get(arrowInput.to)) <
        distance(anchors.get(arrowInput.from)) &&
      regionInput.atomIds.every((id) => {
        const p = anchors.get(id);
        return (
          p.x >= region.x &&
          p.x <= region.x + region.width &&
          p.y >= region.y &&
          p.y <= region.y + region.height
        );
      }) &&
      getComputedStyle(label.parentNode.parentNode).pointerEvents === "none";

    const mappedColors = (root, scene, layer) => {
      const halos = new Map(
        Array.from(root.querySelectorAll(haloSelector), (halo) => [
          halo.getAttribute("data-layer-display-id"),
          halo,
        ]),
      );
      return (
        halos.size === scene.atoms.length &&
        layer.atoms.every((row) => {
          const mark = halos.get(row.displayId);
          const atom = scene.atoms.find((a) => a.displayId === row.displayId);
          const color = [1, 3, 5].map((i) => {
            const a = parseInt(layer.legend[0].color.slice(i, i + 2), 16);
            const b = parseInt(layer.legend[1].color.slice(i, i + 2), 16);
            return Math.round(a + (b - a) * row.fraction);
          });
          return (
            row.status === "present" &&
            mark &&
            mark.getAttribute("stroke") === `rgb(${color.join(", ")})` &&
            Number(mark.getAttribute("cx")) === atom.position.x &&
            Number(mark.getAttribute("cy")) === atom.position.y
          );
        })
      );
    };
    const diagramColors = () =>
      interaction.state.atomLayers.layers.every(({ parentIndex, layer }) => {
        const fragment = interaction.state.accepted.scene.fragments.find(
          (f) => f.parentIndex === parentIndex,
        );
        const root = diagramRoot().querySelector(
          `svg[data-parent-index="${parentIndex}"]`,
        );
        return mappedColors(root, fragment.scene, layer);
      });
    const colorsCorrect =
      mappedColors(molRoot, mol.scene, molecular.state.atomLayer) &&
      layers.layers.length === 4 &&
      haloCount() === 14 &&
      diagramColors() &&
      document
        .querySelector("#ramp")
        .style.background.includes("linear-gradient");
    const figures = {
      molecule: molecular.exportSvg(),
      diagram: interaction.exportSvg(),
    };
    const exportsCorrect =
      JSON.stringify(metadata(figures.molecule).annotations) ===
        JSON.stringify(annotations) &&
      metadata(figures.molecule).atomLayer.scale.domain[1] === 40 &&
      JSON.stringify(metadata(figures.diagram).atomLayers) ===
        JSON.stringify(layers);

    const refuse = (operation) => {
      try {
        operation();
        return false;
      } catch (error) {
        return error.code === "invalid-input";
      }
    };
    const changedScale = structuredClone(layers);
    changedScale.layers[1].layer.quantity.unit = "kilogram";
    const wrongAnnotation = structuredClone(annotations);
    wrongAnnotation.marks[0].atomId = "unknown";
    const refused =
      refuse(() =>
        interaction.setAtomLayers(changedScale, diagram.scene.generation),
      ) &&
      interaction.state.atomLayers === layers &&
      refuse(() =>
        molecular.setAnnotations(wrongAnnotation, mol.scene.generation),
      ) &&
      molecular.state.annotations === annotations;
    const failed = await interaction.replace(null);
    const failedMolecule = await molecular.replace(null);
    const retained =
      failed.status === "failed" &&
      interaction.state.accepted === diagram &&
      interaction.state.atomLayers === layers &&
      failedMolecule.status === "failed" &&
      molecular.state.annotations === annotations;

    const molCamera = molecular.state.viewport;
    const molPick = molecular.state.selection;
    const diagramPick = interaction.state.selection;
    const quantity = document.querySelector("#quantity");
    quantity.click();
    const removed =
      molecular.state.atomLayer === null &&
      interaction.state.atomLayers === null &&
      haloCount() === 0 &&
      m("label") !== null;
    quantity.click();
    const toggle = document.querySelector("#annotations");
    toggle.click();
    const removedAnnotation =
      m("label") === null && molecular.state.atomLayer !== null;
    toggle.click();
    const independent =
      removed &&
      removedAnnotation &&
      haloCount() === 14 &&
      m("label") !== null &&
      molecular.state.viewport === molCamera &&
      molecular.state.selection === molPick &&
      interaction.state.selection === diagramPick;

    const expanded = interaction.state.atomLayers;
    const unavailable = structuredClone(expanded);
    for (const { layer, parentIndex } of unavailable.layers) {
      layer.result = {
        owner: "synthetic-control",
        id: "missing-data",
        generation: String(parentIndex),
      };
      if (parentIndex !== 1) continue;
      layer.quantity.record = null;
      delete layer.quantity.recordText;
      layer.atoms = layer.atoms.map(({ atomId, displayId, providerIndex }) => ({
        atomId,
        displayId,
        providerIndex,
        status: "missing",
        reason: "Unavailable in this control.",
      }));
    }
    interaction.setAtomLayers(
      unavailable,
      interaction.state.accepted.scene.generation,
    );
    const dashed =
      diagramRoot().querySelectorAll(
        'svg[data-parent-index="1"] [data-status="missing"][stroke-dasharray="2 3"]',
      ).length === 3 && haloCount() === 14;
    interaction.setAtomLayers(
      expanded,
      interaction.state.accepted.scene.generation,
    );
    const active = interaction.state.atomLayers;
    const summary = interaction.setPresentation(
      { collapsedParents: [1] },
      interaction.state.accepted.scene.generation,
    );
    const hidden =
      !diagramRoot().querySelector('svg[data-parent-index="1"]') &&
      interaction.state.atomLayers === active &&
      haloCount() === 11;
    const restored = interaction.setPresentation(
      { collapsedParents: [] },
      summary.scene.generation,
    );
    interaction.setFilter({ occurrenceIndices: [] }, restored.scene.generation);
    const recompose =
      hidden &&
      interaction.state.atomLayers === active &&
      haloCount() === 14 &&
      diagramColors();

    const moleculeReplaced = await molecular.replace(mol.document);
    const retired =
      moleculeReplaced.status === "accepted" &&
      !molRoot.isConnected &&
      molecular.state.annotations === null &&
      molecular.state.atomLayer === null &&
      refuse(() => molecular.setAnnotations(annotations, mol.scene.generation));
    await selectDiagram(1);
    const ligandMode =
      interaction.state.accepted.document.composition.mode ===
        "ligand-centered" &&
      interaction.state.atomLayers.layers.length === 2 &&
      haloCount() === 12 &&
      diagramColors() &&
      refuse(() =>
        interaction.setAtomLayers(
          layers,
          interaction.state.accepted.scene.generation,
        ),
      );
    const ligandFigure = interaction.exportSvg();
    molecular.dispose();
    interaction.dispose();
    return {
      figures: { ...figures, ligand: ligandFigure },
      checks: {
        all_annotation_kinds_match_semantic_geometry: marksCorrect,
        linear_colors_match_four_interface_participants_and_molecular_anchors:
          colorsCorrect,
        figures_include_annotations_units_records_and_calibration:
          exportsCorrect,
        foreign_inputs_and_failed_replacements_preserve_accepted_overlays:
          refused && retained,
        toggles_preserve_existing_pick_camera_and_other_overlays: independent,
        summary_and_filter_recomposition_preserve_exact_parent_layers:
          recompose,
        missing_parent_values_render_dashed_without_an_opaque_record: dashed,
        new_scene_retires_molecular_overlays_and_ligand_mode_rebinds:
          retired && ligandMode,
        disposal_retires_both_owned_roots:
          !document.querySelector(".mount > svg"),
      },
    };
  });
  for (const [name, value] of Object.entries(result.checks)) check(name, value);
  for (const [name, svg] of Object.entries(result.figures))
    writeFileSync(join(output, `${name}.svg`), svg);
}

const [host, site, output, sabueso] = process.argv.slice(2);
if (host === "chromium") {
  const receipt = await receiveBrowserExample({
    site,
    output,
    kind: "scientific-layer-example",
    receive: (transport) =>
      receive(transport, ({ x, y }) => transport.page.mouse.click(x, y)),
  });
  console.log(
    `Received ${Object.keys(receipt.checks).length} scientific layer controls in Chromium.`,
  );
} else if (host === "qt") {
  await receiveQtExample({
    site,
    sabueso,
    offscreen: process.argv.includes("--offscreen"),
    output,
    scope: "Shared scientific layers in the Sabueso Qt development window",
    receive: (transport) =>
      receive(transport, async ({ x, y }) => {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
          await transport.page.send("Input.dispatchMouseEvent", {
            type,
            x,
            y,
            ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
          });
      }),
  });
} else
  throw Error(
    "Use chromium or qt with a staged site and a new evidence directory. Qt also needs the Sabueso checkout and accepts --offscreen.",
  );
