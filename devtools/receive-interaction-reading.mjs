import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const [host, site, output, input, sabueso] = process.argv.slice(2);
const { controls, layers } = JSON.parse(readFileSync(input));

async function receive({ page, check, receipt }, send) {
  await page.waitForFunction(
    () => !!window.interactionExample?.view?.state.accepted,
  );
  await send("Accessibility.enable");
  async function ax() {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#diagram > svg",
    });
    const { nodes } = await send("Accessibility.getPartialAXTree", {
      nodeId,
      fetchRelatives: false,
    });
    return nodes[0].description.value;
  }
  async function key(key, code, vk) {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key,
        code,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      });
  }
  async function clickAt(point) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    for (const [type, buttons] of [
      ["mousePressed", 1],
      ["mouseReleased", 0],
    ])
      await send("Input.dispatchMouseEvent", {
        type,
        ...point,
        button: "left",
        buttons,
        clickCount: 1,
      });
  }

  const scopes = await page.evaluate(async (controls) => {
    const { view } = interactionExample;
    const received = [];
    for (const input of controls) {
      const result = await view.replace(input);
      if (result.status !== "accepted")
        throw new Error(result.error?.message ?? result.status);
      const { pagination, query, display } = view.inspect();
      received.push({
        id: input.id,
        status: pagination.status,
        total: pagination.total,
        query,
        shown: display.visibleCount,
      });
      if (
        input.id === "window-empty" &&
        !document
          .querySelector("#diagram > svg desc")
          .textContent.includes("outside this retained window")
      )
        throw new Error("Missing unretained-window description.");
    }
    const previous = view.state.accepted;
    const foreign = structuredClone(controls.at(-1));
    foreign.page.query.atomIndices = [0, 1];
    const failure = await view.replace(foreign);
    const refused =
      failure.status === "failed" && view.state.accepted === previous;
    view.setFilter({ occurrenceIndices: [] }, previous.scene.generation);
    const filtered = view.inspect();
    return {
      received,
      refused,
      display: filtered.display,
      pagination: filtered.pagination,
    };
  }, controls);
  check(
    "native_scope_distinguishes_evaluation_window_and_display_filter",
    scopes.received.map((row) => row.status).join(",") ===
      "observations,evaluated-empty,unevaluated,window-empty,observations" &&
      scopes.received.map((row) => row.total).join(",") === "2,0,0,2,1" &&
      scopes.received[3].shown === 0 &&
      scopes.display.status === "filtered-empty" &&
      scopes.pagination.status === "observations",
  );
  check(
    "exact_native_atom_query_survives_and_conflicting_scope_refuses_atomically",
    scopes.refused &&
      JSON.stringify(scopes.received.at(-1).query.atomIndices) === "[1,2]" &&
      scopes.pagination.total === 1,
  );

  const glyphs = await page.evaluate(async (controls) => {
    const { view } = interactionExample;
    const cases = (await (await fetch("./diagrams.json")).json()).cases;
    const examples = [
      controls[0],
      ...[
        "rings-parallel-ligand-centered",
        "hydrogen-bonds-interface-centered",
        "two-water-interface-centered",
      ].map((id) => cases.find((entry) => entry.id === id).input),
    ];
    const results = [];
    for (const example of examples) {
      const result = await view.replace(example);
      if (result.status !== "accepted")
        throw new Error(result.error?.message ?? result.status);
      const row = view.inspect().observations[0];
      const card = document.querySelector("#diagram [data-observation-id]");
      results.push({
        kind: row.interactionType,
        path: card.querySelector("[data-interaction-symbol]").getAttribute("d"),
        physical: row.measurements.every(({ field, value, unit }) =>
          card
            .querySelector("title")
            .textContent.includes(
              field.replaceAll("_", " ") + " " + value + " " + unit,
            ),
        ),
        count: row.measurements.length,
      });
    }
    await view.replace(controls.at(-1));
    const root = document.querySelector("#diagram > svg");
    view.resize(900, 360);
    root.scrollIntoView({ block: "center" });
    root.focus({ preventScroll: true });
    return results;
  }, controls);
  check(
    "four_native_symbols_and_all_native_numeric_columns_reach_the_cards",
    glyphs.map((row) => row.kind).join(",") ===
      "ionic_contact,pi_pi,hbond,water_bridge" &&
      new Set(glyphs.map(({ path }) => path)).size === 4 &&
      glyphs.every((row) => row.physical && row.count > 0),
  );

  await key("ArrowRight", "ArrowRight", 39);
  const focus = await ax();
  check(
    "computed_ax_focus_reaches_exact_nonzero_native_occurrence_and_units",
    focus.startsWith("Focused Ionic contact, occurrence 1") &&
      focus.includes("distance 0.3 nm"),
  );
  await key(" ", "Space", 32);
  check(
    "space_selects_focused_observation_and_host_renders_numeric_columns",
    (await ax()).includes("Selected Ionic contact, occurrence 1") &&
      (await page.evaluate(() => {
        const info = document.querySelector("#inspection");
        return (
          interactionExample.view.state.selection?.kind === "observation" &&
          info.textContent.includes("distance: 0.3 nm") &&
          info.getAttribute("aria-live") === "polite"
        );
      })),
  );
  const point = await page.evaluate(() => {
    const svg = document.querySelector("#diagram > svg");
    const { row } = interactionExample.view.state.accepted.scene.incidences[0];
    const p = new DOMPoint(row.x + 22, row.y + row.height / 2).matrixTransform(
      svg.getScreenCTM(),
    );
    return { x: p.x, y: p.y };
  });
  await clickAt(point);
  check(
    "actual_pointer_role_exposes_exact_named_source_atom",
    (await ax()).includes("Selected positive, occurrence 1, Cations K") &&
      (await page.evaluate(
        () =>
          interactionExample.view.state.selection?.member?.atoms[0].atomId ===
          "K",
      )),
  );
  await key("Escape", "Escape", 27);
  check(
    "escape_clears_focus_selection_and_description",
    !(await ax()).includes("Focused Ionic contact") &&
      (await page.evaluate(
        () =>
          !interactionExample.view.state.selection &&
          !document.querySelector(
            "#diagram [data-selection-target], #diagram [data-keyboard-target]",
          ),
      )),
  );

  const rotated = await page.evaluate(async (input) => {
    const { view } = interactionExample;
    const opening = await view.replace(input);
    if (opening.status !== "accepted")
      throw new Error(opening.error?.message ?? opening.status);
    const host = document.querySelector("#diagram");
    const svg = host.querySelector("svg");
    view.resize(900, 360);
    svg.scrollIntoView({ block: "center" });
    host.style.transform = "rotate(25deg) skewX(8deg) scale(0.82)";
    const matrix = svg.getScreenCTM();
    const { scene } = opening.accepted;
    const incidence = scene.incidences[0];
    const { row } = incidence;
    const { atomId, parentIndex } = incidence.member.atoms[0];
    const fragment = scene.fragments.find(
      (part) => part.parentIndex === parentIndex,
    );
    const { position } = fragment.scene.atoms.find(
      (atom) => atom.semanticId === atomId,
    );
    const at = (x, y) => {
      const p = new DOMPoint(x, y).matrixTransform(matrix);
      if (!svg.contains(document.elementFromPoint(p.x, p.y)))
        throw new Error("The transformed target is outside the live SVG.");
      return { x: p.x, y: p.y };
    };
    return {
      b: matrix.b,
      c: matrix.c,
      role: at(row.x + 22, row.y + row.height / 2),
      atom: at(position.x + fragment.offset.x, position.y + fragment.offset.y),
      roleId: incidence.id,
      parentIndex,
      atomId,
    };
  }, layers[0].document);
  await clickAt(rotated.role);
  const role = await page.evaluate(
    () => interactionExample.view.state.selection,
  );
  await clickAt(rotated.atom);
  const atom = await page.evaluate(
    () => interactionExample.view.state.selection,
  );
  await page.evaluate(() =>
    document.querySelector("#diagram").style.removeProperty("transform"),
  );
  receipt.transformedPicks = {
    b: rotated.b,
    c: rotated.c,
    expectedRole: rotated.roleId,
    expectedAtom: rotated.atomId,
    expectedParent: rotated.parentIndex,
    selectedRole: role?.visualId ?? null,
    selectedAtom: atom?.molecular?.semanticId ?? null,
    selectedParent: atom?.parentIndex ?? null,
  };
  check(
    "rotated_ancestor_preserves_exact_pointer_role_and_fragment_atom",
    rotated.b !== 0 &&
      rotated.c !== 0 &&
      role?.kind === "participant" &&
      role.visualId === rotated.roleId &&
      atom?.kind === "molecular" &&
      atom.parentIndex === rotated.parentIndex &&
      atom.molecular.semanticId === rotated.atomId &&
      atom.memberships.some(({ atoms }) =>
        atoms.some(
          ({ parentIndex, atomId }) =>
            parentIndex === rotated.parentIndex && atomId === rotated.atomId,
        ),
      ),
  );

  const roundtrip = await page.evaluate(
    async ({ document: input, atomLayers }) => {
      const { view } = interactionExample;
      const initial = await view.replace(input);
      if (initial.status !== "accepted")
        throw new Error(initial.error?.message ?? initial.status);
      view.setAtomLayers(atomLayers, initial.accepted.scene.generation);
      const occurrence = initial.accepted.scene.observations[0].occurrenceIndex;
      view.setFilter(
        { occurrenceIndices: [occurrence] },
        initial.accepted.scene.generation,
      );
      const { scene } = view.state.accepted;
      view.setSelection(scene.observations[0].id, scene.generation);
      view.zoomBy(2);
      view.panBy(30, -15);
      const current = view.exportSvg();
      const figure = view.exportFigureSvg();
      const inspectSvg = (text) =>
        new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
      const parsed = inspectSvg(figure),
        nested = parsed.querySelector(":scope > svg"),
        exported = inspectSvg(current);
      const context = JSON.parse(
        parsed.querySelector(":scope > metadata").textContent,
      );
      const svgOk =
        parsed.tagName === "svg" &&
        nested.getAttribute("viewBox") !== exported.getAttribute("viewBox") &&
        scene.bounds.width === Number(nested.getAttribute("width")) &&
        context.figure.scope === "complete-visible-diagram" &&
        context.inspection.display.visibleCount === 1 &&
        context.inspection.display.retainedCount ===
          scene.topology.observations.length &&
        JSON.stringify(context.atomLayers) ===
          JSON.stringify(view.state.atomLayers) &&
        !!parsed.querySelector(
          '[data-layer="figure-legend"] [data-interaction-symbol="water_bridge"]',
        ) &&
        parsed
          .querySelector('[data-layer="figure-legend"]')
          .textContent.includes("Reference atomic mass (dalton) · 0 to 40") &&
        !parsed.querySelector(
          "[data-selection-target], [data-keyboard-target]",
        );
      const saved = view.exportSnapshot();
      const before = JSON.stringify(saved);
      const altered = structuredClone(saved);
      altered.atomLayers.target.pageOffset += 1;
      const previous = view.state.accepted;
      const result = await view.replace(altered);
      const kept =
        result.status === "failed" &&
        view.state.accepted === previous &&
        !!view.state.selection &&
        JSON.stringify(view.exportSnapshot()) === before;
      const files = new DataTransfer();
      files.items.add(
        new File([before], "diagram-with-layers.json", {
          type: "application/json",
        }),
      );
      const field = document.querySelector("#open-snapshot");
      field.files = files.files;
      field.dispatchEvent(new Event("change"));
      window.savedReading = { before, generation: previous.scene.generation };
      return { figure, svgOk, kept, version: saved.schemaVersion };
    },
    layers[0],
  );
  check(
    "complete_static_figure_keeps_scope_and_layer_without_live_camera_or_targets",
    roundtrip.svgOk,
  );
  check(
    "invalid_saved_layer_keeps_current_science_selection_and_saved_presentation",
    roundtrip.kept && roundtrip.version === 4,
  );
  await page.waitForFunction(() =>
    document
      .querySelector("#status")
      .textContent.startsWith("Saved diagram reopened"),
  );
  check(
    "gallery_opens_layered_file_as_fresh_scene",
    await page.evaluate(() => {
      const { view } = interactionExample;
      return (
        JSON.stringify(view.exportSnapshot()) === savedReading.before &&
        view.state.accepted.scene.generation > savedReading.generation &&
        view.state.selection === null &&
        view.state.viewport.zoom === 1 &&
        !!document.querySelector('#diagram svg [data-layer="scientific-atoms"]')
      );
    }),
  );
  await page.evaluate(() => {
    const select = document.querySelector("#case");
    select.value = "barnase-barstar-interface-page-0";
    select.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(
    () =>
      interactionExample.view.state.accepted?.document.id ===
      "barnase-barstar-interface-page-0",
  );
  const realFigure = await page.evaluate(() => {
    const figure = interactionExample.view.exportFigureSvg();
    const root = new DOMParser().parseFromString(
      figure,
      "image/svg+xml",
    ).documentElement;
    const legend = root.querySelector('[data-layer="figure-legend"]');
    const context = JSON.parse(
      root.querySelector(":scope > metadata").textContent,
    );
    return {
      figure,
      retained: context.inspection.display.retainedCount,
      total: context.inspection.pagination.total,
      scope: context.inspection.evaluationScope,
      unavailable: context.inspection.depictions.every(
        (p) => p.chemicalDetail === "unavailable",
      ),
      legibleCounts: legend.textContent.includes(
        "2 shown of 2 retained · 16 in native query",
      ),
      panels: root.querySelectorAll('[data-parent-detail="source-summary"]')
        .length,
    };
  });
  check(
    "real_interface_figure_exposes_partial_native_scope_and_unavailable_chemistry",
    realFigure.retained === 2 &&
      realFigure.total === 16 &&
      realFigure.panels > 1 &&
      realFigure.unavailable &&
      realFigure.legibleCounts &&
      realFigure.scope.mode === "between",
  );
  writeFileSync(join(output, "complete-figure.svg"), roundtrip.figure);
  writeFileSync(join(output, "1brs-figure.svg"), realFigure.figure);
  writeFileSync(
    join(output, "reading.json"),
    JSON.stringify({ scopes, glyphs }, null, 2) + "\n",
  );
  await send("Accessibility.disable");
}

if (host === "chromium") {
  await receiveBrowserExample({
    site,
    output,
    kind: "interaction-navigation-example",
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
} else if (host === "qt") {
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope:
      "Native interaction figures, reading, and layered file reopen in the Sabueso Qt development window",
    receive: (transport) =>
      receive(transport, transport.page.send.bind(transport.page)),
  });
} else
  throw new Error(
    "Use chromium or qt with a staged site, new output directory, and native receiving inputs.",
  );
