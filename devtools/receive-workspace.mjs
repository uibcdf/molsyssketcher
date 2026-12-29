import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import {
  lifecycleUnitSampler,
  measureRendererLifetime,
} from "./frame-latency/lifecycle.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import {
  workspaceClick,
  openInterfaceExample,
  receiveWorkspaceLinks,
} from "./workspace-journeys.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    desktop: { type: "boolean" },
    "initial-open": { type: "boolean" },
    "ionic-review": { type: "string" },
    "participant-review": { type: "boolean" },
    "native-downloads": { type: "boolean" },
    "lifecycle-cycles": { type: "string" },
    "lifecycle-unit": { type: "string" },
  },
});
const [mode, site, output, sabueso] = positionals;
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply a host, staged site, evidence directory and Qt checkout when applicable.",
  );
const kind = "workspace-example";
const lifecycleCycles = values["lifecycle-cycles"];
const ionicReview = values["ionic-review"];
const participantReview = values["participant-review"];
assert.ok(!participantReview || !ionicReview, "Select one review profile.");
assert.ok(
  !(ionicReview || participantReview) ||
    (!values["initial-open"] &&
      !values["native-downloads"] &&
      lifecycleCycles === undefined),
  "Select a review or a general workspace profile.",
);
assert.ok(
  lifecycleCycles === undefined ||
    (/^\d+$/u.test(lifecycleCycles) &&
      Number(lifecycleCycles) >= 6 &&
      Number(lifecycleCycles) <= 96),
  "Select between 6 and 96 workspace lifetime cycles",
);
assert.ok(
  lifecycleCycles !== undefined || values["lifecycle-unit"] === undefined,
  "A workspace lifetime service requires lifecycle cycles",
);
assert.ok(
  !values["initial-open"] || lifecycleCycles === undefined,
  "Select either initial opening or lifetime measurements",
);
assert.ok(
  !values["native-downloads"] ||
    (!values["initial-open"] && lifecycleCycles === undefined),
  "Native downloads require the complete workspace selector",
);
const lifetimeUnit = lifecycleUnitSampler(values["lifecycle-unit"]);
const exportControls = [
  { selector: "#save", name: "workspace.json", type: "application/json" },
  { selector: "#molecular-svg", name: "molecular.svg", type: "image/svg+xml" },
  {
    selector: "#interaction-svg",
    name: "interaction.svg",
    type: "image/svg+xml",
  },
];

async function receiveNativeDownload(page, send, click, output, control) {
  const { selector, name } = control;
  const path = join(output, name);
  assert.ok(!existsSync(path), `Expected a fresh download path for ${name}`);
  if (mode === "chromium") {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      click(selector),
    ]);
    assert.equal(download.suggestedFilename(), name);
    await download.saveAs(path);
  } else {
    await send("Page.setDownloadBehavior", {
      behavior: "allow",
      downloadPath: output,
    });
    await click(selector);
    const deadline = Date.now() + 10000;
    while (!existsSync(path) && Date.now() < deadline) await delay(50);
    assert.ok(existsSync(path), `Qt did not finish writing ${name}`);
  }
  return readFileSync(path, "utf8");
}

async function receiveFigureCaptions(page, check, output) {
  const result = await page.evaluate(async () => {
    const { createSketcherWorkspace } = await import(
      "./assets/share/molsyssketcher/dist/index.js"
    );
    const input = structuredClone(workspaceExample.samples.historical);
    input.molecular.atomLayer = null;
    input.molecular.annotations = null;
    const title = `Review caption ${"Wide source identity ".repeat(10).trim()}`;
    const source = `declared-${"W".repeat(190)}-terminal`;
    const reason = `Prepared receptor chemistry is unavailable in this independent caption control. ${"The supplied source mapping remains exact. ".repeat(5)}Final retained qualifier.`;
    input.molecular.document.id = title;
    input.molecular.document.original.source.id = source;
    const diagram = input.interaction.document;
    diagram.id = title;
    const parent = diagram.parents.find(({ summary }) => summary);
    parent.summary.reason = reason;
    const holder = document.createElement("div");
    holder.style.cssText =
      "position:fixed;left:-3000px;top:0;width:1100px;visibility:hidden";
    document.body.append(holder);
    const workspace = createSketcherWorkspace(holder, {
      instanceId: "legend-test-workspace",
    });
    try {
      const opened = await workspace.replace(input);
      if (opened.status !== "accepted")
        throw Error(opened.error?.message ?? opened.status);
      const figures = workspace.exportFigures();
      function measure(svg) {
        const figure = document.importNode(
          new DOMParser().parseFromString(svg, "image/svg+xml").documentElement,
          true,
        );
        holder.append(figure);
        const width = figure.width.baseVal.value;
        const height = figure.height.baseVal.value;
        const artwork = figure.querySelector(":scope > svg");
        const rows = [
          ...figure.querySelectorAll('[data-layer="figure-legend"] > text'),
        ];
        const bounded = rows.every((block) => {
          const box = block.getBBox();
          return (
            box.width > 0 &&
            box.x >= 0 &&
            box.x + box.width <= width - 16 &&
            box.y >= 0 &&
            box.y + box.height <= height - 12
          );
        });
        const boxes = rows.map((block) => block.getBBox());
        const ordered = boxes.every(
          (box, index) =>
            !index || boxes[index - 1].y + boxes[index - 1].height < box.y,
        );
        const titleBox = boxes[0];
        const artworkY = artwork.y.baseVal.value;
        const artworkBottom = artworkY + artwork.height.baseVal.value;
        return {
          bounded,
          ordered,
          clearArtwork:
            titleBox.y + titleBox.height < artworkY &&
            artworkBottom < boxes[1].y,
          naturalWidth: !figure.querySelector(
            '[data-layer="figure-legend"] [textLength]',
          ),
          titleWrapped:
            rows[0].querySelectorAll("tspan").length > 1 &&
            rows[0].textContent.includes(title),
          legend: rows.map((block) => block.textContent),
          metadata: JSON.parse(
            figure.querySelector(":scope > metadata").textContent,
          ),
        };
      }
      const molecular = measure(figures.molecularSvg);
      const interaction = measure(figures.interactionSvg);
      const science = diagram.page.native;
      return {
        figures,
        measuredLegends: [molecular, interaction].every(
          (figure) =>
            figure.bounded &&
            figure.ordered &&
            figure.clearArtwork &&
            figure.naturalWidth &&
            figure.titleWrapped,
        ),
        exactLabelsAndScience:
          molecular.legend.some((line) => line.includes(source)) &&
          molecular.metadata.source.id === source &&
          interaction.legend.some((line) => line.includes(reason)) &&
          interaction.metadata.inspection.quantities.recordsText ===
            science.quantityRecordsText &&
          interaction.metadata.inspection.pagination.total ===
            science.page.total_count,
      };
    } finally {
      workspace.dispose();
      holder.remove();
    }
  });
  check(
    "measured_multiline_figure_legends_fit_the_page_without_squeezing_or_touching_artwork",
    result.measuredLegends,
  );
  check(
    "long_source_identity_summary_reason_and_native_quantities_are_retained",
    result.exactLabelsAndScience,
  );
  writeFileSync(
    join(output, "molecular-captions.svg"),
    result.figures.molecularSvg,
  );
  writeFileSync(
    join(output, "interaction-captions.svg"),
    result.figures.interactionSvg,
  );
}

async function receiveInspectorLifecycle(page, check, receipt) {
  const result = await page.evaluate(async () => {
    const { samples } = workspaceExample;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const host = document.createElement("div");
    document.body.append(host);
    const workspace = api.createSketcherWorkspace(host, {
      instanceId: "workspace-inspector-lifecycle",
      rememberPrevious: true,
    });
    const inspectors = [];
    function observeCurrent() {
      return [
        ["molecular", api.createMolecularInspector],
        ["interaction", api.createInteractionInspector],
      ].map(([name, createInspector]) => {
        const panel = host.querySelector(`[data-workspace-panel="${name}"]`);
        const inspector = createInspector(panel, workspace.views[name]);
        inspectors.push(inspector);
        const select = panel.querySelector("button");
        const status = panel.querySelector("[data-inspector-status]");
        select.click();
        return { panel, status };
      });
    }
    const currentStatus = (observed) =>
      observed.map(({ status }) => status.textContent);
    const disconnected = (observed) =>
      observed.every(({ panel }) => !panel.isConnected);
    try {
      const opened = await workspace.replace(samples.interface);
      if (opened.status !== "accepted")
        throw Error("Initial pair was refused.");
      const before = observeCurrent();
      await Promise.resolve();
      const selectedBefore = currentStatus(before);
      const refused = await workspace.replace({});
      const preserved =
        refused.status === "failed" &&
        before.every(({ panel }) => panel.isConnected) &&
        currentStatus(before).every(
          (status, i) => status === selectedBefore[i],
        );
      const replaced = await workspace.replace(samples.ligand);
      if (replaced.status !== "accepted")
        throw Error("Replacement pair was refused.");
      const after = observeCurrent();
      await Promise.resolve();
      const selectedAfter = currentStatus(after);
      const undone = await workspace.undo();
      const restored =
        undone.status === "accepted" &&
        workspace.views.interaction.state.accepted.document.id ===
          samples.interface.interaction.document.id;
      const final = observeCurrent();
      await Promise.resolve();
      const selectedFinal = currentStatus(final);
      workspace.dispose();
      await Promise.resolve();
      return {
        selectionTexts: [...selectedBefore, ...selectedAfter, ...selectedFinal],
        preserved,
        restored,
        retired: [before, after, final].every(disconnected),
        mountsRemaining: host.childElementCount,
      };
    } finally {
      for (const inspector of inspectors) inspector.dispose();
      workspace.dispose();
      host.remove();
    }
  });
  receipt.workspaceInspectorLifecycle = result;
  check(
    "both_workspace_inspectors_display_the_current_selection",
    result.selectionTexts.length === 6 &&
      result.selectionTexts.every((text) => text.startsWith("Selected ")),
  );
  check(
    "workspace_refusal_undo_and_disposal_preserve_the_expected_mounts",
    result.preserved &&
      result.restored &&
      result.retired &&
      !result.mountsRemaining,
  );
}

async function receive({ page, check, output, receipt }, send) {
  await openInterfaceExample(page);
  const status = (value) =>
    page.waitForFunction(
      (value) => document.querySelector("#status").textContent === value,
      value,
    );
  async function clickPoint(point) {
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
  }
  const click = workspaceClick(page, async (selector) => {
    await clickPoint(
      await page.evaluate((selector) => {
        const node = document.querySelector(selector);
        node.scrollIntoView({ block: "center" });
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector),
    );
  });
  async function key(name, number) {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key: name,
        code: name,
        ...(name === "Enter" && type === "keyDown" && { text: "\r" }),
        windowsVirtualKeyCode: number,
        nativeVirtualKeyCode: number,
      });
  }
  async function search(panel, text) {
    await click(`[data-workspace-panel=${panel}] input[type=search]`);
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key: "a",
        code: "KeyA",
        modifiers: 2,
        windowsVirtualKeyCode: 65,
        nativeVirtualKeyCode: 65,
      });
    if (text) await send("Input.insertText", { text });
    else
      for (const type of ["keyDown", "keyUp"])
        await send("Input.dispatchKeyEvent", {
          type,
          key: "Backspace",
          code: "Backspace",
          windowsVirtualKeyCode: 8,
          nativeVirtualKeyCode: 8,
        });
  }
  async function chooseFile(path) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#open-file",
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }
  function openFile(name, text) {
    const path = resolve(output, name);
    writeFileSync(path, text);
    return chooseFile(path);
  }
  async function checkReopenedInspector(panel) {
    const fieldset = `[data-workspace-panel=${panel}] fieldset`;
    const selector = `${fieldset} select`;
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    async function inspect() {
      const view = await page.evaluate(
        ({ fieldset, selector, panel }) => {
          const group = document.querySelector(fieldset);
          const picker = document.querySelector(selector);
          return {
            focus: document.activeElement === picker,
            value: picker.value,
            detail: picker.parentElement.nextElementSibling.textContent,
            scope: group.querySelector("p").textContent,
            selection: workspaceExample.workspace.views[panel].state.selection,
          };
        },
        { fieldset, selector, panel },
      );
      const {
        nodes: [node],
      } = await send("Accessibility.getPartialAXTree", {
        nodeId,
        fetchRelatives: false,
      });
      return {
        ...view,
        description: node.description?.value ?? null,
        expected: `${view.scope} ${view.detail}`.replace(/\s+/g, " ").trim(),
      };
    }

    await click(`${fieldset} input[type=search]`);
    await key("Tab", 9);
    const first = await inspect();
    await key("End", 35);
    const last = await inspect();
    (receipt.reopenedInspectors ??= {})[panel] = { first, last };
    check(
      `reopened_${panel}_list_exposes_scope_and_keyboard_target_in_ax_description`,
      first.focus &&
        last.focus &&
        first.selection === null &&
        last.selection === null &&
        first.value !== last.value &&
        !!first.detail &&
        !!last.detail &&
        first.detail !== last.detail &&
        first.description === first.expected &&
        last.description === last.expected,
    );
  }

  await status("Workspace opened.");
  if (participantReview) {
    const samples = JSON.parse(readFileSync(join(site, "samples.json")));
    const independent = "Independent reference";
    const cases = [
      ["1iep-bts", "BTS", 17, independent],
      [
        "1iep-sti",
        "STI/explicit-hydrogens",
        69,
        "Diagram participant · STI · 1IEP reference ligand",
      ],
      ["1brs-bts", "BTS", 17, independent],
      [
        "1brs-arg",
        "1brs-ionic/ARG-A83",
        11,
        "Diagram participant · Barnase · ARG A:83",
      ],
      [
        "1brs-asp",
        "1brs-ionic/ASP-D39",
        8,
        "Diagram participant · Barstar · ASP D:39",
      ],
    ];
    async function expectPair([name, id, count, relationship]) {
      await page.waitForFunction(
        ({ id, diagram }) =>
          document.querySelector("[data-workspace-panel=molecular] > h2")
            ?.textContent === `Molecular View · ${id}` &&
          workspaceExample.workspace.views.interaction.state.accepted?.document
            .id === diagram,
        { id, diagram: samples[name].interaction.document.id },
      );
      const current = await page.evaluate(() => {
        const { workspace } = workspaceExample;
        const text = (selector) => document.querySelector(selector).innerText;
        return {
          snapshot: workspace.exportSnapshot(),
          relationship: text("[data-workspace-relationship]"),
          heading: text("[data-workspace-panel=interaction] > h2"),
          analysis: text("[data-workspace-analysis]"),
          atoms: workspace.views.molecular.state.accepted.scene.atoms.length,
          drawings: document.querySelectorAll("[data-workspace-panel] > svg")
            .length,
        };
      });
      assert.deepEqual(current.snapshot, samples[name]);
      const type = name.startsWith("1iep") ? "Hydrogen bond" : "Ionic contact";
      const source = samples[name].interaction.document.page;
      assert.equal(current.heading, `Interaction View · ${type}`);
      assert.equal(
        current.analysis,
        `${source.analysis.id} · Structure ${source.structureIndex}`,
      );
      assert.equal(current.relationship, relationship);
      return current.atoms === count && current.drawings === 2;
    }
    for (const entry of cases) {
      await page.evaluate((key) => {
        document.querySelector("#sample").value = key;
      }, entry[0]);
      await click("#open-example");
      check(`paired_workspace_${entry[0]}`, await expectPair(entry));
    }
    const saved = await receiveNativeDownload(
      page,
      send,
      click,
      output,
      exportControls[0],
    );
    assert.deepEqual(JSON.parse(saved), samples["1brs-asp"]);
    await click("#undo");
    await status("Previous workspace restored.");
    check("undo_restores_arg_and_ionic_page", await expectPair(cases[3]));
    await chooseFile(join(output, "workspace.json"));
    check("reopen_recovers_asp_and_ionic_page", await expectPair(cases[4]));
    const stale = JSON.parse(saved);
    stale.molecular.document.context.preparation.generation = "different";
    await openFile("stale-boundaries.json", JSON.stringify(stale));
    await status("The workspace could not be opened.");
    check(
      "stale_continuations_refused_before_relabeling",
      await expectPair(cases[4]),
    );
    for (const [kind, message, change] of [
      [
        "different-context",
        "Independent reference · Different molecular context",
        (source) => {
          // The separate preparation must still agree with its own boundaries.
          source.context.preparation.generation = "different";
          source.depiction.generation = "different";
          const target = source.depiction.covalentContinuations.target;
          target.context = structuredClone(source.context);
          target.depictionGeneration = source.depiction.generation;
        },
      ],
      [
        "conflict",
        "Unconfirmed match · Prepared documents differ",
        (source) => (source.original.source.generation = "other"),
      ],
    ]) {
      const collision = JSON.parse(saved);
      change(collision.molecular.document);
      await openFile(`${kind}.json`, JSON.stringify(collision));
      await status("Workspace opened.");
      assert.deepEqual(
        await page.evaluate(
          () =>
            document.querySelector("[data-workspace-relationship]").dataset
              .workspaceRelationship,
        ),
        kind,
      );
      await openFile(`refused-${kind}.json`, '{"schemaVersion":2}');
      await status("The workspace could not be opened.");
      const retained = await page.evaluate(() => ({
        snapshot: workspaceExample.workspace.exportSnapshot(),
        label: document.querySelector("[data-workspace-relationship]")
          .innerText,
      }));
      assert.deepEqual(retained.snapshot, collision);
      check(`same_name_${kind}_survives_refusal`, retained.label === message);
      await click("#undo");
      await status("Previous workspace restored.");
      check(`undo_${kind}_recovers_exact_match`, await expectPair(cases[4]));
    }
    check(
      "independent_replacement_and_retirement_clear_the_match",
      await page.evaluate(async () => {
        const { workspace, samples } = workspaceExample;
        const { molecular, interaction } = workspace.views;
        const label = document.querySelector("[data-workspace-relationship]");
        const replacement = await molecular.replace(
          samples.interface.molecular.document,
        );
        if (
          replacement.status !== "accepted" ||
          label.innerText !== "Independent reference" ||
          document.querySelector("[data-workspace-panel=molecular] > h2")
            .innerText !== "Molecular View · BTS"
        )
          return false;
        const { scene } = interaction.state.accepted;
        interaction.invalidate({
          kind: "parent",
          parentIndex: 0,
          instanceId: scene.instanceId,
          sceneGeneration: scene.generation,
        });
        await Promise.resolve();
        return (
          label.dataset.workspaceRelationship === "unavailable" &&
          document.querySelector("[data-workspace-analysis]").innerText ===
            "No current diagram"
        );
      }),
    );
    // Start each visit from the independent pair. The prepared pairs above
    // are comparison oracles only, never inputs to the live switch.
    async function openReference(entry) {
      await page.evaluate((key) => {
        document.querySelector("#sample").value = key;
      }, entry[0]);
      await click("#open-example");
      await status("Workspace opened.");
      assert(await expectPair(entry));
      await click("[data-pin]");
      await page.waitForFunction(
        () =>
          document.querySelector("[data-pin]").getAttribute("aria-pressed") ===
          "true",
      );
    }
    async function visit(parentIndex, expected) {
      await page.evaluate((index) => {
        const picker = document.querySelector("[data-participants]");
        picker.value = String(index);
        if (!picker.value) throw Error("Missing prepared participant");
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      }, parentIndex);
      await click("[data-visit]");
      await page.waitForFunction(
        (id) =>
          workspaceExample.workspace.views.molecular.state.accepted.document
            .context.molecule.id === id &&
          !document.querySelector("[data-return]").hidden,
        expected[1],
      );
      assert.deepEqual(
        await page.evaluate(() =>
          workspaceExample.workspace.views.molecular.exportSnapshot(),
        ),
        samples[expected[0]].molecular,
      );
    }
    await openReference(cases[0]);
    check(
      "visible_participants_exclude_source_summaries_and_filtered_roles",
      await page.evaluate(() => {
        const { workspace } = workspaceExample;
        const { interaction } = workspace.views;
        const filter = (occurrenceIndices) =>
          interaction.setFilter(
            { occurrenceIndices },
            interaction.state.accepted.scene.generation,
          );
        filter([]);
        const empty = workspace.visibleParticipants.length === 0;
        filter([3]);
        const parents = workspace.visibleParticipants;
        return (
          empty &&
          Object.isFrozen(parents) &&
          parents.length === 1 &&
          parents[0].parentIndex === 0
        );
      }),
    );
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { molecular, interaction } = workspace.views;
      const { scene } = interaction.state.accepted;
      const fragment = scene.fragments.at(-1);
      interaction.setLayoutPins(
        [
          {
            kind: "parent",
            parentIndex: fragment.parentIndex,
            position: {
              x: scene.bounds.x + scene.bounds.width + 100,
              y: fragment.box.y,
            },
          },
        ],
        scene.generation,
      );
      const updated = interaction.state.accepted.scene;
      interaction.setSelection(updated.observations[0].id, updated.generation);
      interaction.zoomBy(1.35);
      molecular.zoomBy(1.8);
      molecular.panBy(24, -16);
      molecular.setSelection(
        { kind: "atom", semanticId: "atom:0" },
        molecular.state.accepted.scene.generation,
      );
      const root = document.querySelector(
        "[data-workspace-panel=interaction] > svg",
      );
      const position = () => {
        const box = root.getBoundingClientRect();
        return [box.x + scrollX, box.y + scrollY, box.width, box.height];
      };
      const initial = position();
      const state = interaction.state;
      const snapshot = workspace.exportSnapshot();
      window.referenceControl = {
        initial,
        position,
        snapshot,
        camera: molecular.state.viewport,
        selection: molecular.state.selection,
        first: document.querySelector("[data-workspace-panel=molecular] > svg"),
        stable: () =>
          position().every(
            (value, index) => Math.abs(value - initial[index]) < 0.5,
          ) &&
          workspace.views.interaction === interaction &&
          document.querySelector("[data-workspace-panel=interaction] > svg") ===
            root &&
          interaction.state.accepted === state.accepted &&
          interaction.state.selection === state.selection &&
          interaction.state.viewport === state.viewport &&
          JSON.stringify(interaction.exportSnapshot()) ===
            JSON.stringify(snapshot.interaction) &&
          snapshot.interaction.pins.length === 1 &&
          snapshot.interaction.filter.occurrenceIndices.join() === "3",
      };
    });
    await visit(0, cases[1]);
    receipt.temporaryDiagram = await page.evaluate(() => ({
      width: innerWidth,
      layout: document.querySelector("#workspace").dataset.layout,
      before: referenceControl.initial,
      duringVisit: referenceControl.position(),
    }));
    check(
      "temporary_sti_keeps_live_diagram_selection_filter_camera_and_pin",
      await page.evaluate(
        () =>
          referenceControl.stable() &&
          !referenceControl.first.isConnected &&
          document.querySelector("[data-visit]").disabled &&
          document.querySelector("[data-visit]").innerText ===
            "In Molecular View" &&
          !workspaceExample.workspace.views.molecular.state.selection &&
          document.querySelector("[data-return]").innerText ===
            "Return to BTS" &&
          document
            .querySelector("[data-return]")
            .parentElement.innerText.includes("displayed pair"),
      ),
    );
    const visitDirectory = join(output, "temporary");
    mkdirSync(visitDirectory);
    const recorded = JSON.parse(
      await receiveNativeDownload(
        page,
        send,
        click,
        visitDirectory,
        exportControls[0],
      ),
    );
    assert.deepEqual(recorded.molecular, samples["1iep-sti"].molecular);
    assert.deepEqual(
      recorded,
      await page.evaluate(() => workspaceExample.workspace.exportSnapshot()),
    );
    check(
      "save_during_visit_contains_the_displayed_pair_only",
      Object.keys(recorded).length === 4,
    );
    await openFile("bad-visit.json", '{"schemaVersion":99}');
    await status("The workspace could not be opened.");
    receipt.temporaryDiagram.afterRefusal = await page.evaluate(() =>
      referenceControl.position(),
    );
    check(
      "refusal_keeps_return_available",
      await page.evaluate(
        () =>
          referenceControl.stable() &&
          !document.querySelector("[data-return]").hidden,
      ),
    );
    await click("[data-return]");
    await status("Returned to BTS.");
    check(
      "return_restores_camera_rebinds_carbon_and_recovers_all_overlays",
      await page.evaluate(() => {
        const { workspace } = workspaceExample;
        const { molecular } = workspace.views;
        const { stable, snapshot, camera, selection, first } = referenceControl;
        first.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
        const { state } = molecular;
        delete window.referenceControl;
        return (
          stable() &&
          JSON.stringify(workspace.exportSnapshot()) ===
            JSON.stringify(snapshot) &&
          JSON.stringify(state.viewport) === JSON.stringify(camera) &&
          camera.zoom === 1.8 &&
          state.selection.semanticId === selection.semanticId &&
          state.selection.semanticId === "atom:0" &&
          state.selection.sceneGeneration !== selection.sceneGeneration &&
          state.selection.sceneGeneration === state.accepted.scene.generation &&
          state.atomLayer.quantity.unit === "dalton" &&
          state.annotations.marks.length === 3 &&
          !!document.querySelector(
            "[data-workspace-panel=molecular] [data-layer=selection] > *",
          ) &&
          document
            .querySelector(
              "[data-workspace-panel=molecular] [data-inspector-status]",
            )
            .textContent.includes("12.011")
        );
      }),
    );
    await openReference(cases[2]);
    await visit(0, cases[3]);
    await visit(1, cases[4]);
    await click("[data-return]");
    await status("Returned to BTS.");
    check(
      "multiple_visits_keep_the_first_reference",
      await expectPair(cases[2]),
    );
    await visit(0, cases[3]);
    await page.evaluate(() => {
      window.retiredReturn = document.querySelector("[data-return]");
      window.retiredRestore =
        workspaceExample.workspace.views.molecular.createReturnPoint();
    });
    await chooseFile(join(visitDirectory, "workspace.json"));
    await status("Workspace opened.");
    check(
      "new_workspace_retires_the_previous_return_action",
      await page.evaluate(async () => {
        const { workspace } = workspaceExample;
        const { molecular } = workspace.views;
        const before = molecular.state.accepted;
        window.retiredReturn.click();
        const detached = !window.retiredReturn.isConnected;
        const retired = await window.retiredRestore();
        delete window.retiredRestore;
        delete window.retiredReturn;
        await Promise.resolve();
        return (
          detached &&
          retired.status === "disposed" &&
          before.document.context.molecule.id === "STI/explicit-hydrogens" &&
          before === molecular.state.accepted &&
          !molecular.state.selection &&
          document.querySelector("[data-return]").hidden &&
          document.querySelector("[data-pin]").getAttribute("aria-pressed") ===
            "false"
        );
      }),
    );
    await click("#undo");
    await status("Previous workspace restored.");
    check(
      "undo_opening_recovers_the_displayed_pair_without_a_session_pin",
      (await expectPair(cases[3])) &&
        (await page.evaluate(
          () =>
            document.querySelector("[data-return]").hidden &&
            document
              .querySelector("[data-pin]")
              .getAttribute("aria-pressed") === "false",
        )),
    );
    // Use the visible role rows and the inspector, never the parent picker.
    async function clickRole(occurrence, role) {
      const point = await page.evaluate(
        ({ occurrence, role }) => {
          const { scene } =
            workspaceExample.workspace.views.interaction.state.accepted;
          const { row } = scene.incidences.find(
            ({ member }) =>
              member.occurrenceIndex === occurrence && member.role === role,
          );
          const svg = document.querySelector(
            "[data-workspace-panel=interaction] > svg",
          );
          svg.scrollIntoView({ block: "center" });
          const { x, y } = new DOMPoint(
            row.x + row.width / 2,
            row.y + row.height / 2,
          ).matrixTransform(svg.getScreenCTM());
          return { x, y };
        },
        { occurrence, role },
      );
      await clickPoint(point);
    }

    async function acceptor(occurrence, keyboard, reuse, pinned) {
      const [id, element] =
        occurrence === 3 ? ["atom:4", "N"] : ["atom:35", "O"];
      await page.evaluate(() => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        const before = molecular.state;
        const diagram = interaction.state;
        const root = document.querySelector(
          "[data-workspace-panel=interaction] > svg",
        );
        let selections = 0;
        const stop = molecular.subscribeSelection(() => selections++);
        window.roleControl = {
          passive: () =>
            before.accepted === molecular.state.accepted &&
            before.selection === molecular.state.selection &&
            selections === 0,
          check(reuse) {
            stop();
            return (
              selections === 1 &&
              diagram.accepted === interaction.state.accepted &&
              diagram.viewport === interaction.state.viewport &&
              document.querySelector(
                "[data-workspace-panel=interaction] > svg",
              ) === root &&
              (reuse
                ? before.accepted === molecular.state.accepted &&
                  before.viewport === molecular.state.viewport
                : before.accepted !== molecular.state.accepted)
            );
          },
        };
      });
      if (keyboard) {
        await search("interaction", "acceptor");
        await key("Tab", 9);
        if (occurrence === 3) await key("Home", 36);
        else await key("End", 35);
        await key("Tab", 9);
        await key("Enter", 13);
        // The visit now follows the same role in the drawing's contact strip.
        check(
          "inspector_updates_contact_picker_" + occurrence,
          await page.evaluate(() => {
            const picker = document.querySelector(".contact-scope select");
            picker.focus();
            return (
              picker.value ===
              workspaceExample.workspace.views.interaction.state.selection
                .visualId
            );
          }),
        );
        await key("Tab", 9);
      } else await clickRole(occurrence, "acceptor");
      const method = keyboard ? "keyboard" : "pointer";
      const action = "[data-follow-role]";
      check(
        `${method}_acceptor_${occurrence}_maps_before_any_molecular_change`,
        await page.evaluate(
          ({ occurrence, id, element, action, keyboard, reuse, pinned }) => {
            const role = workspaceExample.workspace.selectedRole;
            const button = document.querySelector(action);
            const label =
              document.querySelector("[data-role-target]").innerText;
            return (
              window.roleControl.passive() &&
              role?.kind === "prepared" &&
              Object.isFrozen(role.atoms) &&
              role.member.occurrenceIndex === occurrence &&
              role.member.role === "acceptor" &&
              role.parent.parentIndex === 0 &&
              role.atoms.length === 1 &&
              role.atoms[0].id === id &&
              role.atoms[0].element === element &&
              label.includes(`${element} ${id}`) &&
              button?.innerText ===
                (reuse
                  ? "Select atom in Molecular View"
                  : pinned
                    ? "Inspect temporarily"
                    : "Show in Molecular View") &&
              (!keyboard || document.activeElement === button)
            );
          },
          { occurrence, id, element, action, keyboard, reuse, pinned },
        ),
      );
      if (keyboard) await key("Enter", 13);
      else await click(action);
      await status(`Selected ${element} ${id} in STI/explicit-hydrogens.`);
      check(
        `${method}_acceptor_${occurrence}_highlights_exact_sti_atom_once`,
        await page.evaluate(
          ({ id, element, occurrence, reuse }) => {
            const { workspace } = workspaceExample;
            const { molecular, interaction } = workspace.views;
            const { selection, accepted } = molecular.state;
            const svg = document.querySelector(
              "[data-workspace-panel=molecular] > svg",
            );
            const detail = document.querySelector(
              "[data-workspace-panel=molecular] [data-inspector-status]",
            );
            const stable = window.roleControl.check(reuse);
            delete window.roleControl;
            return (
              stable &&
              selection?.semanticId === id &&
              selection.sceneGeneration === accepted.scene.generation &&
              molecular.inspectSelection(selection).semantic.element ===
                element &&
              svg.querySelector('[data-layer="selection"]')
                .childElementCount === 1 &&
              svg === document.activeElement &&
              detail.innerText.includes(`atom ${id}, ${element}`) &&
              interaction.state.selection.member.occurrenceIndex ===
                occurrence &&
              workspace.selectedRole.member.role === "acceptor"
            );
          },
          { id, element, occurrence, reuse },
        ),
      );
      await expectPair(cases[1]);
    }

    await openReference(cases[0]);
    await acceptor(3, false, false, true);
    await acceptor(4, true, true, true);
    for (const [occurrence, name] of [
      [3, "MET 318 · chain A"],
      [4, "ASP 381 · chain A"],
    ]) {
      for (const role of ["donor", "hydrogen"]) {
        await clickRole(occurrence, role);
        check(
          `occurrence_${occurrence}_${role}_explains_summary_and_keeps_oxygen`,
          await page.evaluate(
            ({ occurrence, name, role }) => {
              const { workspace } = workspaceExample;
              const target = workspace.selectedRole;
              const text =
                document.querySelector("[data-role-target]").innerText;
              return (
                target?.kind === "summary" &&
                target.parent.label === name &&
                target.member.occurrenceIndex === occurrence &&
                target.member.role === role &&
                text.includes(name) &&
                text.includes(target.parent.summary.reason) &&
                !document.querySelector("[data-follow-role]") &&
                workspace.views.molecular.state.selection?.semanticId ===
                  "atom:35"
              );
            },
            { occurrence, name, role },
          ),
        );
      }
    }
    await click("[data-return]");
    await status("Returned to BTS.");
    check("role_visit_returns_to_bts", await expectPair(cases[0]));

    await click("[data-pin]");
    await acceptor(3, true, false, false);
    await acceptor(4, false, true, false);
    check(
      "retired_role_buttons_cannot_select_after_clear_or_filter",
      await page.evaluate(async () => {
        const { workspace } = workspaceExample;
        const { molecular, interaction } = workspace.views;
        const scene = interaction.state.accepted.scene;
        const selection = interaction.state.selection;
        const button = () => document.querySelector("[data-follow-role]");
        const first = button();
        molecular.setSelection(null, molecular.state.accepted.scene.generation);
        interaction.setSelection(null, scene.generation);
        first.click();
        await Promise.resolve();
        if (workspace.selectedRole || button() || molecular.state.selection)
          return false;
        interaction.setSelection(selection.visualId, scene.generation);
        await Promise.resolve();
        const second = button();
        interaction.setFilter({ occurrenceIndices: [3] }, scene.generation);
        second.click();
        await Promise.resolve();
        first.click();
        second.click();
        return (
          !workspace.selectedRole &&
          !button() &&
          !molecular.state.selection &&
          document.querySelector("[data-return]").hidden
        );
      }),
    );
    const conflicting = structuredClone(samples["1iep-sti"]);
    conflicting.molecular.document.original.source.generation = "different";
    await openFile("conflicting-sti.json", JSON.stringify(conflicting));
    await status("Workspace opened.");
    await clickRole(3, "acceptor");
    check(
      "conflicting_sti_cannot_receive_a_role_pick",
      await page.evaluate(() => {
        const { workspace } = workspaceExample;
        return (
          workspace.selectedRole?.kind === "prepared" &&
          document
            .querySelector("[data-role-target]")
            .innerText.includes("documents disagree") &&
          !document.querySelector("[data-follow-role]") &&
          !workspace.views.molecular.state.selection
        );
      }),
    );
    await receiveWorkspaceLinks({ page, check, click });
    return;
  }
  if (ionicReview) {
    const titleSelector = "[data-workspace-panel=molecular] > h2";
    const boundaries = "[data-deposited-boundaries]";
    const bonds = [621, 633, 2947, 2963];
    const expectPanel = (name, cuts) =>
      page.evaluate(
        ({ titleSelector, boundaries, name, cuts }) => {
          const section = document.querySelector(boundaries);
          const rows = [...section.querySelectorAll("[data-boundary-bond]")];
          return (
            document.querySelector(titleSelector).textContent ===
              `Molecular View · ${name}` &&
            section.hidden === (cuts.length === 0) &&
            rows.map((row) => Number(row.dataset.boundaryBond)).join() ===
              cuts.join()
          );
        },
        { titleSelector, boundaries, name, cuts },
      );
    check(
      "initial_heading_names_bts_and_empty_boundaries_are_hidden",
      await expectPanel("BTS", []),
    );
    await chooseFile(resolve(ionicReview));
    await page.waitForFunction(
      (selector) => !document.querySelector(selector).hidden,
      boundaries,
    );
    check(
      "ionic_file_shows_four_deposited_boundaries_beside_bts",
      await expectPanel("BTS", bonds),
    );
    for (const [index, bond] of bonds.entries()) {
      await click(`${boundaries} [data-boundary-bond="${bond}"]`);
      check(
        `boundary_${bond}_selects_its_exact_retained_atom`,
        await page.evaluate(
          ({ bond, index }) => {
            const { state } = workspaceExample.workspace.views.interaction;
            const { parentIndex, molecular } = state.selection ?? {};
            return (
              parentIndex === Math.floor(index / 2) &&
              molecular?.semanticId === (index % 2 ? "C" : "N") &&
              document.activeElement.dataset.boundaryBond === String(bond)
            );
          },
          { bond, index },
        ),
      );
    }
    const saved = await receiveNativeDownload(
      page,
      send,
      click,
      output,
      exportControls[0],
    );
    assert.deepEqual(JSON.parse(saved), JSON.parse(readFileSync(ionicReview)));
    check("ionic_workspace_save_keeps_the_exact_scientific_snapshot", true);
    await openFile("refused-review.json", '{"schemaVersion":2}');
    await status("The workspace could not be opened.");
    check(
      "refusal_preserves_the_molecular_heading_and_boundaries",
      await expectPanel("BTS", bonds),
    );
    await click("#undo");
    await status("Previous workspace restored.");
    check(
      "undo_clears_the_retired_boundary_list",
      await expectPanel("BTS", []),
    );
    await chooseFile(join(output, "workspace.json"));
    await status("Workspace opened.");
    check(
      "file_reopen_recovers_the_exact_four_boundaries",
      await expectPanel("BTS", bonds),
    );

    const other = JSON.parse(saved);
    other.molecular.document.context.molecule.id = "Review control";
    other.molecular.atomLayer = null;
    other.molecular.annotations = null;
    await openFile("another-molecule.json", JSON.stringify(other));
    await page.waitForFunction(
      (selector) =>
        document.querySelector(selector).textContent.endsWith("Review control"),
      titleSelector,
    );
    check(
      "heading_uses_the_newly_accepted_molecule_identity",
      await expectPanel("Review control", bonds),
    );
    return;
  }
  if (values["initial-open"]) {
    const initial = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      const { workspace, initialReadyAt } = workspaceExample;
      const roots = [
        ...document.querySelectorAll("[data-workspace-panel] > svg"),
      ];
      return {
        navigationToDocumentResponseEndMs: navigation.responseEnd,
        entry: "explicit-interface-example",
        navigationToReadyMs: initialReadyAt,
        documentResponseEndToReadyMs: initialReadyAt - navigation.responseEnd,
        viewport: [innerWidth, innerHeight],
        devicePixelRatio,
        atomCount: workspace.views.molecular.state.accepted.scene.atoms.length,
        observationCount:
          workspace.views.interaction.state.accepted.scene.observations.length,
        usable:
          roots.length === 2 &&
          roots.every((root) => {
            const bounds = root.getBoundingClientRect();
            return bounds.width > 0 && bounds.height > 0;
          }) &&
          document.querySelectorAll("[data-workspace-panel] > fieldset")
            .length === 2 &&
          !document.querySelector("#save").disabled,
      };
    });
    check(
      "initial_open_publishes_two_drawings_inspectors_and_save",
      initial.usable &&
        initial.atomCount === 17 &&
        initial.observationCount === 1,
    );
    check(
      "navigation_and_workspace_ready_timestamps_are_ordered",
      initial.navigationToDocumentResponseEndMs > 0 &&
        initial.documentResponseEndToReadyMs > 0,
    );
    receipt.initialOpen = initial;
    return;
  }
  if (lifecycleCycles !== undefined) {
    const historical = resolve(output, "historical-workspace.json");
    const refused = resolve(output, "unsupported-workspace.json");
    writeFileSync(
      historical,
      await page.evaluate(() => {
        const { workspace, samples } = workspaceExample;
        window.workspaceLifetime = {
          initial: JSON.stringify(workspace.exportSnapshot()),
          before: null,
        };
        return JSON.stringify(samples.historical);
      }),
    );
    writeFileSync(refused, '{"schemaVersion":2}');
    const lifetime = await measureRendererLifetime({
      send,
      measuredCycles: Number(lifecycleCycles),
      unit: lifetimeUnit,
      async exercise(cycles) {
        for (let cycle = 0; cycle < cycles; cycle++) {
          await page.evaluate(() => {
            workspaceLifetime.before = workspaceExample.workspace.views;
          });
          await chooseFile(historical);
          await page.waitForFunction(
            () =>
              document.querySelector("#status").textContent ===
                "Workspace opened." &&
              workspaceExample.workspace.views !== workspaceLifetime.before,
          );
          assert.ok(
            await page.evaluate(() => {
              const { workspace, samples } = workspaceExample;
              const { before } = workspaceLifetime;
              workspaceLifetime.before = workspace.views;
              return (
                before.molecular.state.lifecycle === "disposed" &&
                before.interaction.state.lifecycle === "disposed" &&
                workspace.canUndo &&
                JSON.stringify(
                  workspace.views.interaction.state.accepted.document,
                ) === JSON.stringify(samples.historical.interaction.document)
              );
            }),
            "The historical file replaces both views and preserves the native page",
          );
          await chooseFile(refused);
          await status("The workspace could not be opened.");
          assert.ok(
            await page.evaluate(
              () =>
                workspaceExample.workspace.views === workspaceLifetime.before &&
                workspaceExample.workspace.canUndo &&
                !document.querySelector("#undo").disabled,
            ),
            "A refused file preserves the visible views and undo history",
          );
          await click("#undo");
          await status("Previous workspace restored.");
          assert.ok(
            await page.evaluate(() => {
              const { workspace } = workspaceExample;
              const { before, initial } = workspaceLifetime;
              workspaceLifetime.before = null;
              return (
                before.molecular.state.lifecycle === "disposed" &&
                before.interaction.state.lifecycle === "disposed" &&
                !workspace.canUndo &&
                document.querySelector("#undo").disabled &&
                document.querySelectorAll("[data-molsyssketcher-workspace]")
                  .length === 1 &&
                document.querySelectorAll("[data-workspace-panel] > svg")
                  .length === 2 &&
                document.querySelectorAll("[data-workspace-panel] > fieldset")
                  .length === 2 &&
                JSON.stringify(workspace.exportSnapshot()) === initial
              );
            }),
            "Undo restores the exact workspace and retires both displaced views",
          );
        }
      },
    });
    check("exact_file_reopen_refusal_and_undo_in_each_workspace_cycle", true);
    writeFileSync(
      join(output, "lifecycle-memory.json"),
      JSON.stringify(
        { schemaVersion: 1, scenario: "workspace", ...lifetime },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
    return;
  }
  await receiveFigureCaptions(page, check, output);
  await receiveInspectorLifecycle(page, check, receipt);
  check(
    "independent_prepared_molecular_and_interface_panels_are_visible",
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      return (
        molecular.state.accepted.document.id !==
          interaction.state.accepted.document.id &&
        molecular.state.atomLayer.quantity.unit === "dalton" &&
        interaction.state.atomLayers.layers.length > 1 &&
        interaction.state.accepted.document.composition.mode ===
          "interface-centered" &&
        [...document.querySelectorAll("[data-workspace-panel] > svg")].every(
          (node) => node.getBoundingClientRect().height > 100,
        ) &&
        document.querySelectorAll("[data-workspace-panel] fieldset select")
          .length === 2
      );
    }),
  );
  await click(
    "[data-workspace-panel=interaction] fieldset button:first-of-type",
  );
  check(
    "trusted_observation_inspection_exposes_native_method_values_and_exact_analysis_reference",
    await page.evaluate(() => {
      const { workspace, samples } = workspaceExample;
      const { interaction } = workspace.views;
      const { analysis, producer, method, observations } =
        interaction.inspect();
      const native = samples.interface.interaction.document.page;
      const row = observations[0];
      const name = document.querySelector(
        "[data-workspace-panel=interaction] [data-inspector-status]",
      ).textContent;
      return (
        interaction.state.selection?.kind === "observation" &&
        method === native.native.page.method &&
        JSON.stringify(analysis) === JSON.stringify(native.analysis) &&
        JSON.stringify(producer) ===
          JSON.stringify(native.native.page.software) &&
        row.measurements.length > 0 &&
        row.measurements.every(({ value, unit }) =>
          name.includes(`${value} ${unit}`),
        )
      );
    }),
  );
  const searchSamples = await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const { molecular, interaction } = workspace.views;
    const { incidences } = interaction.state.accepted.scene;
    const { id, member } = incidences[0];
    const atom = member.atoms[0];
    const molecularScene = molecular.state.accepted.scene;
    const display = molecularScene.atoms[0].displayId;
    const panel = (kind) =>
      document.querySelector(`[data-workspace-panel=${kind}]`);
    const sizes = ["molecular", "interaction"].map(
      (name) => panel(name).querySelector("fieldset select").options.length,
    );
    window.workspaceSearchControl = {
      interaction: interaction.state.accepted,
      molecular: molecular.state.accepted,
      selected: interaction.state.selection,
      snapshot: JSON.stringify(workspace.exportSnapshot()),
      sizes,
    };
    return {
      interaction:
        `${member.role.replaceAll("_", " ")} SOURCE ${atom.sourceIndex}`.toUpperCase(),
      molecular: display.toUpperCase(),
      interactionKey: id,
      molecularKey: `atom:${molecularScene.atoms[0].semanticId}`,
    };
  });
  await search("interaction", searchSamples.interaction);
  check(
    "trusted_search_matches_exact_native_role_and_source_axis",
    await page.evaluate((key) => {
      const panel = document.querySelector(
        "[data-workspace-panel=interaction]",
      );
      const picker = panel.querySelector("fieldset select");
      const count = picker.options.length;
      return (
        count > 0 &&
        count < workspaceSearchControl.sizes[1] &&
        [...picker.options].some((option) => option.value === key) &&
        panel.querySelector("[data-inspector-matches]").textContent ===
          `${count} of ${workspaceSearchControl.sizes[1]} targets shown.` &&
        workspaceExample.workspace.views.interaction.state.selection ===
          workspaceSearchControl.selected
      );
    }, searchSamples.interactionKey),
  );
  await search("molecular", searchSamples.molecular);
  check(
    "molecular_display_identity_search_is_independent_of_native_role_search",
    await page.evaluate(({ molecularKey, interaction }) => {
      const diagram = document.querySelector(
        "[data-workspace-panel=interaction]",
      );
      const molecule = document.querySelector(
        "[data-workspace-panel=molecular]",
      );
      const picker = molecule.querySelector("fieldset select");
      return (
        picker.options.length < workspaceSearchControl.sizes[0] &&
        [...picker.options].some((option) => option.value === molecularKey) &&
        diagram.querySelector('input[type="search"]').value === interaction &&
        !workspaceExample.workspace.views.molecular.state.selection
      );
    }, searchSamples),
  );
  await search("interaction", "no-such-native-participant");
  check(
    "no_match_disables_new_selection_and_preserves_accepted_native_observation",
    await page.evaluate(() => {
      const panel = document.querySelector(
        "[data-workspace-panel=interaction]",
      );
      const { selected, interaction, molecular, snapshot } =
        workspaceSearchControl;
      const { workspace } = workspaceExample;
      return (
        panel.querySelector("fieldset select").disabled &&
        panel.querySelector("fieldset button").disabled &&
        panel.textContent.includes("No targets match this search.") &&
        workspace.views.interaction.state.selection === selected &&
        workspace.views.interaction.state.accepted === interaction &&
        workspace.views.molecular.state.accepted === molecular &&
        JSON.stringify(workspace.exportSnapshot()) === snapshot
      );
    }),
  );
  await search("interaction", "");
  await search("molecular", "");
  check(
    "clearing_search_restores_the_full_lists_and_the_previous_selected_target",
    await page.evaluate(() => {
      const { sizes, selected } = workspaceSearchControl;
      const lists = [
        ...document.querySelectorAll("[data-workspace-panel] fieldset select"),
      ];
      delete window.workspaceSearchControl;
      return (
        lists.every((list, index) => list.options.length === sizes[index]) &&
        lists[1].value === selected.visualId &&
        !lists[0].disabled &&
        !lists[1].disabled
      );
    }),
  );

  check(
    "pane_resize_updates_owned_svg_sizes_without_replacing_either_scientific_scene",
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      const molecule = molecular.state.accepted;
      const diagram = interaction.state.accepted;
      molecular.resize(420, 315);
      interaction.resize(565, 315);
      const sizes = [
        ...document.querySelectorAll("[data-workspace-panel] > svg"),
      ].map((node) => node.getBoundingClientRect().height);
      return (
        sizes.join() === "315,315" &&
        molecular.state.accepted === molecule &&
        interaction.state.accepted === diagram
      );
    }),
  );

  const staged = await page.evaluate(async () => {
    const { workspace, samples } = workspaceExample;
    const views = workspace.views;
    const { molecular, interaction } = views;
    const molecule = molecular.state.accepted;
    const diagram = interaction.state.accepted;
    molecular.panBy(11, 8);
    molecular.setSelection(
      { kind: "atom", semanticId: molecule.scene.atoms[0].semanticId },
      molecule.scene.generation,
    );
    interaction.setSelection(
      diagram.scene.observations[0].id,
      diagram.scene.generation,
    );
    const selections = [molecular.state.selection, interaction.state.selection];
    const camera = molecular.state.viewport;
    const svg = [...document.querySelectorAll("[data-workspace-panel] > svg")];
    const conflict = structuredClone(samples.interface);
    conflict.interaction.pins = [0, 1].map((parentIndex) => ({
      kind: "parent",
      parentIndex,
      position: { x: 0, y: 0 },
    }));
    const opening = workspace.replace(conflict);
    const candidate = document.querySelector(
      "[data-molsyssketcher-workspace][hidden]",
    );
    const hidden =
      candidate &&
      candidate.inert &&
      getComputedStyle(candidate).display === "none";
    const rejected = await opening;
    const visible = [
      ...document.querySelectorAll("[data-workspace-panel] > svg"),
    ];
    return {
      hidden: hidden === true,
      rollback:
        rejected.status === "failed" &&
        /pin/i.test(rejected.error.message) &&
        workspace.views === views &&
        molecular.state.accepted === molecule &&
        interaction.state.accepted === diagram &&
        molecular.state.viewport === camera &&
        molecular.state.selection === selections[0] &&
        interaction.state.selection === selections[1] &&
        visible.length === 2 &&
        svg.every((node, i) => node === visible[i]) &&
        !candidate.isConnected,
    };
  });
  check(
    "preparation_mount_is_hidden_and_inert_even_with_host_grid_styles",
    staged.hidden,
  );
  check(
    "measured_second_pane_failure_preserves_existing_pair_and_resources",
    staged.rollback,
  );

  const edited = await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const { molecular, interaction } = workspace.views;
    const selected = molecular.state.selection;
    const molecule = molecular.state.accepted;
    const { scene } = interaction.state.accepted;
    const shown = scene.observations[0].occurrenceIndex;
    interaction.setFilter({ occurrenceIndices: [shown] }, scene.generation);
    interaction.setPresentation(
      { collapsedParents: [0] },
      interaction.state.accepted.scene.generation,
    );
    const current = interaction.state.accepted.scene;
    const fragment = current.fragments.at(-1);
    interaction.setLayoutPins(
      [
        {
          kind: "parent",
          parentIndex: fragment.parentIndex,
          position: {
            x: current.bounds.x + current.bounds.width + 100,
            y: fragment.box.y,
          },
        },
      ],
      current.generation,
    );
    const snapshot = workspace.exportSnapshot();
    return (
      molecular.state.accepted === molecule &&
      molecular.state.selection === selected &&
      snapshot.interaction.filter.occurrenceIndices.join() === String(shown) &&
      snapshot.interaction.presentation.collapsedParents.join() === "0" &&
      snapshot.interaction.pins.length === 1 &&
      interaction.inspect().display.visibleCount === 1
    );
  });
  check(
    "filter_collapse_and_pin_preserve_molecular_selection_and_exact_visible_subset",
    edited,
  );

  const nativeDownloads = values["native-downloads"];
  let saved, molecularSvg, interactionSvg;
  if (nativeDownloads) {
    const downloads = [];
    for (const control of exportControls)
      downloads.push(
        await receiveNativeDownload(page, send, click, output, control),
      );
    [saved, molecularSvg, interactionSvg] = downloads;
    check(
      "workspace_and_both_figures_written_by_host_downloads",
      downloads.every((text) => text.length > 0),
    );
    receipt.downloadProfile = "native-files";
  } else {
    await page.evaluate(() => {
      const old = URL.createObjectURL;
      window.workspaceDownloads = [];
      URL.createObjectURL = (blob) => {
        const url = old.call(URL, blob);
        workspaceDownloads.push({ url, type: blob.type, text: blob.text() });
        return url;
      };
      HTMLAnchorElement.prototype.click = function () {
        workspaceDownloads.find(({ url }) => url === this.href).name =
          this.download;
      };
    });
    for (const { selector } of exportControls) await click(selector);
    const downloads = await page.evaluate(() =>
      Promise.all(
        workspaceDownloads.map(async ({ name, type, text }) => ({
          name,
          type,
          text: await text,
        })),
      ),
    );
    check(
      "save_and_both_figures_use_the_host_download_controls",
      JSON.stringify(downloads.map(({ name, type }) => ({ name, type }))) ===
        JSON.stringify(
          exportControls.map(({ name, type }) => ({ name, type })),
        ),
    );
    [saved, molecularSvg, interactionSvg] = downloads.map(({ text }) => text);
    for (const { name, text } of downloads)
      writeFileSync(join(output, name), text);
  }
  check(
    "figure_capture_matches_the_save_with_exact_criteria_units_and_visible_legend",
    await page.evaluate(
      ({ saved, molecularSvg, interactionSvg }) => {
        const { workspace } = workspaceExample;
        const pair = workspace.exportFigures();
        const parse = (text) =>
          new DOMParser().parseFromString(text, "image/svg+xml");
        const canonicalSvg = (text) => {
          const ids = new Map();
          return text.replace(/mss-(svg|interactions)-\d+/g, (id) => {
            if (!ids.has(id)) ids.set(id, `generated-${ids.size}`);
            return ids.get(id);
          });
        };
        const figure = parse(interactionSvg);
        const { inspection } = JSON.parse(
          figure.querySelector("metadata").textContent,
        );
        const page = pair.snapshot.interaction.document.page;
        const legend = figure.querySelector(
          '[data-layer="figure-legend"]',
        ).textContent;
        return (
          JSON.stringify(pair.snapshot) === JSON.stringify(JSON.parse(saved)) &&
          canonicalSvg(pair.molecularSvg) === canonicalSvg(molecularSvg) &&
          canonicalSvg(pair.interactionSvg) === canonicalSvg(interactionSvg) &&
          parse(molecularSvg)
            .querySelector('[data-layer="figure-legend"]')
            .textContent.includes("dalton") &&
          inspection.display.visibleCount === 1 &&
          inspection.pagination.total === page.native.page.total_count &&
          JSON.stringify(inspection.parameters) ===
            JSON.stringify(page.native.page.parameters) &&
          JSON.stringify(inspection.quantities.measureUnits) ===
            JSON.stringify(page.native.page.measure_units) &&
          legend.includes("1 shown of") &&
          legend.includes("nonphysical")
        );
      },
      { saved, molecularSvg, interactionSvg },
    ),
  );
  await page.screenshot({ path: join(output, "workspace.png") });

  await page.evaluate(() => {
    window.beforeWorkspaceSwitch = workspaceExample.workspace.views;
    document.querySelector("#sample").value = "ligand";
  });
  await click("#open-example");
  await status("Workspace opened.");
  check(
    "actual_example_switch_retires_both_old_views_and_opens_ligand_pane",
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      return (
        workspace.views.interaction.state.accepted.document.composition.mode ===
          "ligand-centered" &&
        beforeWorkspaceSwitch.molecular.state.lifecycle === "disposed" &&
        beforeWorkspaceSwitch.interaction.state.lifecycle === "disposed"
      );
    }),
  );
  await click(
    "[data-workspace-panel=interaction] fieldset button:first-of-type",
  );
  check(
    "ligand_open_retains_independent_analysis_parent_state_and_complete_ring_roles",
    await page.evaluate(() => {
      const { workspace, samples } = workspaceExample;
      const { interaction } = workspace.views;
      const parsed = interaction.inspect();
      const native = samples.ligand.interaction.document.page;
      return (
        interaction.state.selection?.kind === "observation" &&
        JSON.stringify(parsed.analysis) === JSON.stringify(native.analysis) &&
        JSON.stringify(parsed.parents) ===
          JSON.stringify(native.document.parents) &&
        parsed.observations[0].participants.every(
          ({ atoms }) => atoms.length === 6,
        ) &&
        parsed.observations[0].participants.length === 2 &&
        samples.interface.interaction.document.page.analysis.id !==
          native.analysis.id
      );
    }),
  );
  await page.evaluate(() => {
    window.beforeUndo = workspaceExample.workspace.views;
  });
  await openFile("corrupt-before-undo.json", '{"schemaVersion":2}');
  await status("The workspace could not be opened.");
  check(
    "failed_opening_preserves_the_single_undo_entry",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views === beforeUndo &&
        workspaceExample.workspace.canUndo &&
        !document.querySelector("#undo").disabled,
    ),
  );
  await click("#undo");
  await status("Previous workspace restored.");
  check(
    "trusted_undo_restores_exact_prior_snapshot_with_fresh_views_and_no_redo",
    await page.evaluate((saved) => {
      const { workspace } = workspaceExample;
      return (
        JSON.stringify(workspace.exportSnapshot()) ===
          JSON.stringify(JSON.parse(saved)) &&
        workspace.views !== beforeUndo &&
        beforeUndo.molecular.state.lifecycle === "disposed" &&
        beforeUndo.interaction.state.lifecycle === "disposed" &&
        workspace.views.interaction.state.selection === null &&
        !workspace.canUndo &&
        document.querySelector("#undo").disabled
      );
    }, saved),
  );

  if (nativeDownloads) await chooseFile(resolve(output, "workspace.json"));
  else await openFile("reopen.json", saved);
  await status("Workspace opened.");
  check(
    "actual_file_reopen_restores_exact_sources_layers_and_presentation",
    await page.evaluate((saved) => {
      const { workspace } = workspaceExample;
      return (
        JSON.stringify(workspace.exportSnapshot()) ===
          JSON.stringify(JSON.parse(saved)) &&
        workspace.views.molecular.state.selection === null &&
        workspace.views.interaction.state.selection === null &&
        workspace.views.molecular.state.viewport.zoom === 1 &&
        workspace.views.interaction.state.viewport.zoom === 1
      );
    }, saved),
  );
  await checkReopenedInspector("molecular");
  await checkReopenedInspector("interaction");
  await page.evaluate(() => {
    window.beforeBadFile = workspaceExample.workspace.views;
  });
  await openFile("corrupt.json", '{"schemaVersion":2}');
  await status("The workspace could not be opened.");
  check(
    "bad_file_leaves_the_current_panes_visibly_usable",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views === beforeBadFile &&
        !document.querySelector("#save").disabled &&
        document.querySelectorAll("[data-workspace-panel] > svg").length === 2,
    ),
  );

  if (await page.evaluate(() => !!workspaceExample.samples["missing-mass"])) {
    await page.evaluate(() => {
      document.querySelector("#sample").value = "missing-mass";
    });
    await click("#open-example");
    await status("Workspace opened.");
    await page.evaluate(() => {
      const picker = document.querySelector(
        "[data-workspace-panel=molecular] fieldset select",
      );
      picker.value = "atom:atom:0";
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(
      "[data-workspace-panel=molecular] fieldset button:first-of-type",
    );
    check(
      "missing_mass_example_keeps_atom_axis_and_exposes_the_reason",
      await page.evaluate(() => {
        const { workspace, samples } = workspaceExample;
        const { molecular } = workspace.views;
        const { scene } = molecular.state.accepted;
        const panel = document.querySelector(
          "[data-workspace-panel=molecular]",
        );
        const marks = panel.querySelectorAll(
          '[data-layer-display-id][data-status="missing"][stroke-dasharray="2 3"]',
        );
        return (
          marks.length === scene.atoms.length &&
          molecular.state.selection?.semanticId === "atom:0" &&
          panel
            .querySelector("[data-inspector-status]")
            .textContent.includes(
              "Mass values are intentionally absent in this demonstration.",
            ) &&
          molecular.state.atomLayer.quantity.record === null &&
          JSON.stringify(molecular.state.accepted.document) ===
            JSON.stringify(samples.interface.molecular.document)
        );
      }),
    );
    let missing;
    const directory = join(output, "missing-mass");
    mkdirSync(directory, { mode: 0o700 });
    if (nativeDownloads) {
      missing = await receiveNativeDownload(
        page,
        send,
        click,
        directory,
        exportControls[0],
      );
      await chooseFile(join(directory, "workspace.json"));
    } else {
      await click("#save");
      missing = await page.evaluate(() => workspaceDownloads.at(-1).text);
      await openFile("missing-mass-reopened.json", missing);
    }
    await status("Workspace opened.");
    check(
      "saved_missing_mass_example_reopens_with_exact_absence_and_original_source",
      await page.evaluate((saved) => {
        const { workspace, samples } = workspaceExample;
        return (
          JSON.stringify(workspace.exportSnapshot()) ===
            JSON.stringify(JSON.parse(saved)) &&
          JSON.stringify(JSON.parse(saved)) ===
            JSON.stringify(samples["missing-mass"]) &&
          document.querySelectorAll(
            '[data-workspace-panel=molecular] [data-status="missing"]',
          ).length ===
            workspace.views.molecular.state.accepted.scene.atoms.length
        );
      }, missing),
    );
    check(
      "historical_inspector_keeps_all_three_counts_after_workspace_reopen",
      await page.evaluate(() =>
        document
          .querySelector("[data-workspace-panel=interaction] fieldset")
          .textContent.includes(
            "2 visible of 2 retained observations · 16 in the original query.",
          ),
      ),
    );
    let figure;
    if (nativeDownloads) {
      figure = await receiveNativeDownload(
        page,
        send,
        click,
        directory,
        exportControls[1],
      );
    } else {
      await click("#molecular-svg");
      figure = await page.evaluate(() => workspaceDownloads.at(-1).text);
      writeFileSync(join(directory, "molecular.svg"), figure);
    }
    check(
      "missing_mass_figure_labels_all_values_unavailable_and_keeps_the_exact_layer",
      await page.evaluate((text) => {
        const { samples } = workspaceExample;
        const expected = samples["missing-mass"].molecular.atomLayer;
        const svg = new DOMParser().parseFromString(text, "image/svg+xml");
        const metadata = JSON.parse(svg.querySelector("metadata").textContent);
        const legend = svg.querySelector('[data-layer="figure-legend"]');
        const marks = [...svg.querySelectorAll("[data-layer-display-id]")];
        const dashed = '[fill="none"][stroke-dasharray="2 3"]';
        return (
          legend.textContent.includes(
            `${expected.label} (${expected.quantity.unit})`,
          ) &&
          legend.textContent.includes(
            "No values available for the depicted atoms",
          ) &&
          legend.querySelectorAll("circle").length === 1 &&
          legend.querySelector(`circle${dashed}`) !== null &&
          svg
            .querySelector("desc")
            .textContent.includes(
              "No values available for the depicted atoms",
            ) &&
          marks.every((mark) =>
            mark.matches(`[data-status="missing"]${dashed}`),
          ) &&
          marks
            .map((mark) => mark.getAttribute("data-layer-display-id"))
            .sort()
            .join() ===
            expected.atoms
              .map(({ displayId }) => displayId)
              .sort()
              .join() &&
          JSON.stringify(metadata.atomLayer) === JSON.stringify(expected)
        );
      }, figure),
    );
  }

  const scheduling = await page.evaluate(async () => {
    const { workspace, samples } = workspaceExample;
    const before = workspace.views;
    const canceled = workspace.replace(samples.historical);
    workspace.cancel();
    const cancellation =
      (await canceled).status === "superseded" && workspace.views === before;
    const first = workspace.replace(samples.interface);
    const middle = workspace.replace(samples.historical);
    const latest = workspace.replace(samples.ligand);
    const work = workspace.work;
    const statuses = (await Promise.all([first, middle, latest])).map(
      ({ status }) => status,
    );
    const adopted =
      workspace.views.interaction.state.accepted.document.id ===
      samples.ligand.interaction.document.id;
    const clean =
      document.querySelectorAll("[data-molsyssketcher-workspace]").length === 1;
    return {
      cancellation,
      bounded: work.running === 1 && work.queued === 1,
      latest:
        statuses.join() === "superseded,superseded,accepted" &&
        adopted &&
        clean,
    };
  });
  check(
    "cancel_retires_opening_and_preserves_the_current_pair",
    scheduling.cancellation,
  );
  check("one_running_and_one_newest_queued_workspace_open", scheduling.bounded);
  check(
    "superseded_pairs_never_publish_and_all_staged_dom_is_released",
    scheduling.latest,
  );

  const publication = await page.evaluate(async () => {
    const { samples } = workspaceExample;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const host = document.createElement("div");
    const outside = document.createElement("button");
    document.body.append(host, outside);
    const peer = api.createSketcherWorkspace(host, {
      instanceId: "workspace-publication",
      rememberPrevious: true,
    });
    const root = () => host.querySelector("[data-molsyssketcher-workspace]");
    customElements.define(
      "workspace-host-cleanup",
      class extends HTMLElement {
        disconnectedCallback() {
          this.cleanup();
        }
      },
    );
    function onDisconnect(cleanup) {
      const child = document.createElement("workspace-host-cleanup");
      child.cleanup = cleanup;
      root().append(child);
    }
    async function replaceFromStagedDisconnect(interrupt) {
      let interrupted;
      let newest;
      const observer = new MutationObserver(() => {
        const staged = host.querySelector(
          "[data-molsyssketcher-workspace][hidden]",
        );
        if (!staged?.querySelector("[data-workspace-panel=interaction] > svg"))
          return;
        observer.disconnect();
        const child = document.createElement("workspace-host-cleanup");
        child.cleanup = () => {
          newest = peer.replace(samples.ligand);
        };
        staged.append(child);
        // Run after the prepared pane resolves but before the pair publishes.
        queueMicrotask(() => {
          interrupted = interrupt();
        });
      });
      observer.observe(host, { subtree: true, childList: true });
      try {
        const first = await peer.replace(samples.historical);
        const interruptedResult = await interrupted;
        const newestResult = await newest;
        return {
          first: first.status,
          interrupted: interruptedResult?.status ?? null,
          newest: newestResult?.status ?? null,
          matchingPair:
            peer.views.molecular.state.accepted.document.id ===
              samples.ligand.molecular.document.id &&
            peer.views.interaction.state.accepted.document.id ===
              samples.ligand.interaction.document.id,
          mounts: host.childElementCount,
        };
      } finally {
        observer.disconnect();
      }
    }
    try {
      await peer.replace(samples.interface);
      const original = JSON.stringify(peer.exportSnapshot());
      root().focus();
      let published;
      let undo;
      onDisconnect(() => {
        published = {
          document: peer.views.interaction.state.accepted.document.id,
          visible: !root().hidden && !root().inert,
          hasHistory: peer.canUndo,
        };
        outside.focus();
        if (peer.canUndo) undo = peer.undo();
      });
      const next = await peer.replace(samples.historical);
      const preservesHostFocus = document.activeElement === outside;
      const undone = (await undo)?.status ?? null;
      const restored =
        JSON.stringify(peer.exportSnapshot()) === original && !peer.canUndo;

      const duringReplace = await replaceFromStagedDisconnect(() =>
        peer.replace(samples.interface),
      );
      const duringCancel = await replaceFromStagedDisconnect(() =>
        peer.cancel(),
      );
      const old = peer.views;
      let closing;
      onDisconnect(() => {
        closing = peer.views;
        peer.dispose();
      });
      const closed = await peer.replace(samples.ligand);
      return {
        published,
        expectedDocument: samples.historical.interaction.document.id,
        next: next.status,
        undone,
        restored,
        preservesHostFocus,
        duringReplace,
        duringCancel,
        closed: closed.status,
        currentRetired: closing !== old && peer.views === closing,
        bothPairsDisposed: [old, peer.views].every(
          ({ molecular, interaction }) =>
            molecular.state.lifecycle === "disposed" &&
            interaction.state.lifecycle === "disposed",
        ),
        mountsAfterClose: host.childElementCount,
        preservesHostControl: outside.isConnected,
      };
    } finally {
      peer.dispose();
      host.remove();
      outside.remove();
    }
  });
  receipt.workspacePublication = publication;
  check(
    "host_disconnect_reads_the_published_pair_and_can_undo_it",
    publication.published?.document === publication.expectedDocument &&
      publication.published.visible &&
      publication.published.hasHistory &&
      publication.next === "accepted" &&
      publication.undone === "accepted" &&
      publication.restored,
  );
  check(
    "workspace_publication_respects_focus_moved_by_host_disconnect",
    publication.preservesHostFocus,
  );
  for (const [operation, reading] of [
    ["replace", publication.duringReplace],
    ["cancel", publication.duringCancel],
  ])
    check(
      `staged_disconnect_during_${operation}_receives_the_newest_opening`,
      reading.first === "superseded" &&
        reading.interrupted ===
          (operation === "replace" ? "superseded" : null) &&
        reading.newest === "accepted" &&
        reading.matchingPair &&
        reading.mounts === 1,
    );
  check(
    "host_disconnect_disposes_both_pairs_and_leaves_no_workspace_mount",
    publication.closed === "disposed" &&
      publication.currentRetired &&
      publication.bothPairsDisposed &&
      publication.mountsAfterClose === 0 &&
      publication.preservesHostControl,
  );

  const ownership = await page.evaluate(async () => {
    const { workspace, samples } = workspaceExample;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const host = document.querySelector("#workspace");
    const old = workspace.views;
    host.querySelector("[data-workspace-panel=molecular] > svg").focus();
    const before = old.molecular.state.accepted;
    const foreign = old.interaction.state.accepted.scene;
    const historical = old.interaction.invalidate({
      kind: "parent",
      parentIndex: 0,
      instanceId: foreign.instanceId,
      sceneGeneration: foreign.generation,
    });
    let refusedArchive = false;
    try {
      workspace.exportSnapshot();
    } catch (error) {
      refusedArchive = error.code === "invalid-input";
    }
    const retired =
      old.molecular.state.accepted === before &&
      old.interaction.state.accepted === null &&
      historical.inspection.analysis.generation ===
        samples.ligand.interaction.document.page.analysis.generation &&
      refusedArchive;
    const recovered = await workspace.replace(samples.historical);
    const focus = document.activeElement.matches(
      "[data-molsyssketcher-workspace]",
    );
    const selected = workspace.views.interaction.state.accepted;
    const diagram = workspace.views.interaction;
    const native = selected.document.page.native.page;
    const shown = selected.scene.observations[0].occurrenceIndex;
    diagram.setFilter(
      { occurrenceIndices: [shown] },
      selected.scene.generation,
    );
    const past = diagram.state.accepted;
    const figure = new DOMParser().parseFromString(
      diagram.exportFigureSvg(),
      "image/svg+xml",
    );
    const { inspection } = JSON.parse(
      figure.querySelector("metadata").textContent,
    );
    const legend = figure.querySelector(
      '[data-layer="figure-legend"]',
    ).textContent;
    const partialFigure =
      inspection.partial &&
      inspection.pagination.total > inspection.display.retainedCount &&
      inspection.display.retainedCount > inspection.display.visibleCount &&
      inspection.pagination.total === native.total_count &&
      JSON.stringify(inspection.parameters) ===
        JSON.stringify(native.parameters) &&
      legend.includes("1 shown of") &&
      legend.includes(`${native.total_count} in native query`);
    const source = workspace.views.molecular;
    const independentlyChanged = await source.replace(
      samples.ligand.interaction.document.parents[0].molecule,
    );
    const independent =
      independentlyChanged.status === "accepted" &&
      past === workspace.views.interaction.state.accepted &&
      selected.scene.fragments.some(
        ({ summary, scene }) => summary && scene === null,
      );

    const peerHost = document.createElement("div");
    document.body.append(peerHost);
    const peer = api.createSketcherWorkspace(peerHost, { instanceId: "peer" });
    await peer.replace(samples.interface);
    const peerViews = peer.views;
    const sentinel = document.createElement("span");
    host.append(sentinel);
    const pending = workspace.replace(samples.ligand);
    workspace.dispose();
    const disposed =
      (await pending).status === "disposed" &&
      peer.views === peerViews &&
      peerViews.molecular.state.lifecycle === "ready" &&
      sentinel.isConnected &&
      !host.querySelector("[data-molsyssketcher-workspace]") &&
      !!peerHost.querySelector("[data-workspace-panel=interaction] > svg");
    peer.dispose();
    peerHost.remove();
    return {
      retired,
      focus,
      recovered: recovered.status === "accepted",
      independent,
      partialFigure,
      disposed,
      released: !document.querySelector("[data-molsyssketcher-measurement]"),
    };
  });
  check(
    "exact_parent_retirement_keeps_pinned_molecule_and_disables_stale_save",
    ownership.retired,
  );
  check(
    "joint_reopen_recovers_retired_pane_and_transfers_inner_focus",
    ownership.recovered && ownership.focus,
  );
  check(
    "standalone_molecule_replacement_preserves_live_historical_1brs_summary",
    ownership.independent,
  );
  check(
    "1brs_figure_reports_exact_native_query_window_and_display_truncation",
    ownership.partialFigure,
  );
  check(
    "disposal_during_opening_preserves_peer_and_host_dom_and_releases_measurers",
    ownership.disposed && ownership.released,
  );
}

if (mode === "qt")
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope: kind,
    desktop: values.desktop,
    offscreen: participantReview && !values.desktop,
    receive: (args) => receive(args, args.page.send.bind(args.page)),
  });
else
  await withLoopbackExample(resolve(site), (loopbackUrl) =>
    receiveBrowserExample({
      site: resolve(site),
      output: resolve(output),
      kind,
      loopbackUrl,
      desktop: values.desktop,
      receive: async (args) => {
        const channel = await args.page.context().newCDPSession(args.page);
        await receive(args, channel.send.bind(channel));
      },
    }),
  );
