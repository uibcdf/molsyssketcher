import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const [mode, site, output, sabueso] = process.argv.slice(2);
const kind = "peptide-interface-example";
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply a host, staged site, evidence directory and Qt checkout when applicable.",
  );

async function receive({ page, output, check }, send) {
  await page.waitForFunction(() => !!window.peptideExample);
  const waitPage = (id, offset) =>
    page.waitForFunction(
      ([id, offset]) => {
        const { document } = peptideExample.view.state.accepted;
        return (
          document.id.endsWith("/" + id) &&
          document.page.native.page.offset === offset
        );
      },
      [id, offset],
    );

  async function click(point) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      buttons: 1,
      clickCount: 1,
      ...point,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
      ...point,
    });
  }

  async function control(selector) {
    await click(
      await page.evaluate((selector) => {
        const node = document.querySelector(selector);
        node.scrollIntoView({ block: "nearest" });
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector),
    );
  }

  async function chooseFile(path) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#open",
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }

  async function selectSource(value) {
    await page.evaluate((value) => {
      const chooser = document.querySelector("#source");
      chooser.value = value;
      chooser.dispatchEvent(new Event("change"));
    }, value);
    await waitPage(value, 0);
  }

  const drawings = [];
  async function capture(id, parentIndex, mount, molecular = false) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(() => {
        const { view, molecule } = peptideExample;
        const { document: diagram, scene } = view.state.accepted;
        const parent = ${parentIndex};
        const current = diagram.id.split("/").at(-1);
        const reference = peptideExample.cases.find(({ id }) => id === current).referenceSmiles[parent];
        const root = document.querySelector(${JSON.stringify(mount)});
        const owner = ${molecular} ? molecule.state.accepted : {
          document: diagram.parents[parent].molecule,
          scene: scene.fragments.find((entry) => entry.parentIndex === parent).scene,
        };
        return (${captureMolecularDrawing.toString()})(owner.scene, root, owner.document, reference, ${JSON.stringify(id)});
      })()`,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw Error(`Could not capture SVG geometry for ${id}.`);
    drawings.push(result.value);
  }

  await page.evaluate(() => {
    window.downloads = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const url = create.call(URL, blob);
      downloads.push({ url, type: blob.type, content: blob.text() });
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      downloads.find(({ url }) => url === this.href).name = this.download;
    };
    window.originalMolecule = peptideExample.molecule.state.accepted;
  });

  async function download(selector, name) {
    const before = await page.evaluate(() => downloads.length);
    await control(selector);
    await page.waitForFunction(
      (count) => downloads.length === count + 1,
      before,
    );
    const result = await page.evaluate(async () => {
      const { type, content } = downloads.at(-1);
      return { type, text: await content };
    });
    const path = resolve(output, name);
    writeFileSync(path, result.text);
    return { ...result, path };
  }

  check(
    "two_prepared_fragments_and_distinct_stored_backbone_findings",
    await page.evaluate(() => {
      const { view } = peptideExample;
      const report = view.inspect();
      return (
        document.querySelectorAll("#interface svg[data-parent-index]")
          .length === 2 &&
        report.composition.mode === "interface-centered" &&
        report.composition.left.join() === "0" &&
        report.composition.right.join() === "1" &&
        report.peptideDetails.parents
          .map(({ backbone }) => backbone.kind)
          .join() === "linear,cyclic" &&
        document
          .querySelector("#peptides")
          .textContent.includes("N end capped · C end capped") &&
        document
          .querySelector("#peptides")
          .textContent.includes("Cyclic backbone")
      );
    }),
  );
  await capture("modeled-left", 0, '#interface svg[data-parent-index="0"]');
  await capture("modeled-right", 1, '#interface svg[data-parent-index="1"]');
  await capture("pinned-left", 0, "#molecule > svg", true);

  const point = await page.evaluate(() => {
    const fragment = peptideExample.view.state.accepted.scene.fragments[0];
    const sceneAtom = fragment.scene.atoms.find(
      ({ semanticId }) => semanticId === "atom:2",
    );
    const node = document.querySelector(
      '#interface svg[data-parent-index="0"]',
    );
    const position = new DOMPoint(
      sceneAtom.position.x,
      sceneAtom.position.y,
    ).matrixTransform(node.getScreenCTM());
    return { x: position.x, y: position.y };
  });
  await click(point);
  check(
    "trusted_chemical_pick_preserves_source_group_and_atom",
    await page.evaluate(
      () =>
        peptideExample.view.state.selection?.kind === "molecular" &&
        document
          .querySelector("#interaction-pick")
          .textContent.includes("ACE 0 O, source atom 2"),
    ),
  );
  await control("#next");
  await waitPage("modeled", 4);
  check(
    "second_native_window_exact_and_peer_pinned",
    await page.evaluate(() => {
      const { view, molecule } = peptideExample;
      const report = view.inspect();
      return (
        report.pagination.total === 10 &&
        report.display.visibleOccurrenceIndices.join() === "4,5,6,7" &&
        report.observations.every(
          ({ participants, measurements }) =>
            participants.map(({ role }) => role).join() ===
              "left_atom,right_atom" && measurements[0].unit === "nm",
        ) &&
        molecule.state.accepted === window.originalMolecule
      );
    }),
  );
  const modeled = await download("#save", "modeled.interactions.json");
  const modelFigure = await download("#figure", "modeled.svg");
  check(
    "modeled_snapshot_and_figure_retain_scope_and_findings",
    modeled.type === "application/json" &&
      modelFigure.type === "image/svg+xml" &&
      (await page.evaluate(
        ({ text, snapshot }) => {
          const svg = new DOMParser().parseFromString(
            text,
            "image/svg+xml",
          ).documentElement;
          const scope = JSON.parse(svg.querySelector("metadata").textContent);
          const { inspection } = scope;
          const native = snapshot.document.page.native;
          const legend = svg.querySelector(
            '[data-layer="figure-legend"]',
          ).textContent;
          const mount = document.createElement("div");
          mount.id = "figure-probe";
          mount.append(document.importNode(svg, true));
          document.body.append(mount);
          return (
            inspection.peptideDetails.sourceRevision ===
              snapshot.document.peptideDetails.sourceRevision &&
            inspection.quantities.recordsText === native.quantityRecordsText &&
            legend.includes("geometric proximity") &&
            legend.includes("Cyclic backbone") &&
            legend.includes("N end capped") &&
            !svg.querySelector("[tabindex]")
          );
        },
        { text: modelFigure.text, snapshot: JSON.parse(modeled.text) },
      )),
  );
  await capture("figure-left", 0, '#figure-probe svg[data-parent-index="0"]');
  await capture("figure-right", 1, '#figure-probe svg[data-parent-index="1"]');
  await page.evaluate(() => document.querySelector("#figure-probe").remove());

  await control("#next");
  await waitPage("modeled", 8);
  check(
    "last_window_has_two_observations_and_no_next",
    await page.evaluate(
      () =>
        peptideExample.view
          .inspect()
          .display.visibleOccurrenceIndices.join() === "8,9" &&
        document.querySelector("#next").disabled,
    ),
  );
  await control("#previous");
  await waitPage("modeled", 4);
  await selectSource("legacy");
  check(
    "historical_source_keeps_mapped_caps_and_geometry_without_chemical_drawing",
    await page.evaluate(() => {
      const { view, molecule } = peptideExample;
      const report = view.inspect(),
        legacy = report.peptideDetails.parents[0];
      return (
        report.depictions[0].representation === "source-summary" &&
        report.depictions[0].reason.includes(
          "without complete stored bond orders",
        ) &&
        legacy.backbone.n.capped &&
        legacy.backbone.c.capped &&
        legacy.evidence.untypedStoredBonds === 26 &&
        report.evaluationScope.atom_indices.length === 12 &&
        report.depictions[0].atomIds.length === 26 &&
        report.pagination.total === 1 &&
        document.querySelector("#pin-left").disabled &&
        molecule.state.accepted === window.originalMolecule &&
        !document.querySelector('#interface svg[data-parent-index="0"]')
      );
    }),
  );
  await capture("legacy-right", 1, '#interface svg[data-parent-index="1"]');
  await control("#pin-right");
  await page.waitForFunction(
    () => peptideExample.molecule.state.accepted !== window.originalMolecule,
  );
  await capture("pinned-right", 1, "#molecule > svg", true);
  check(
    "explicit_pin_can_replace_the_independent_molecule",
    await page.evaluate(
      () =>
        document
          .querySelector("#molecule-title")
          .textContent.includes("Cyclo(Gly–Gly)") &&
        peptideExample.view.state.accepted.document.id.endsWith("/legacy"),
    ),
  );

  const historical = await download("#save", "legacy.interactions.json");
  const historicalFigure = await download("#figure", "legacy.svg");
  check(
    "historical_figure_labels_the_missing_detail",
    historicalFigure.text.includes("Chemical detail unavailable") &&
      historicalFigure.text.includes("without complete stored bond orders"),
  );

  await chooseFile(modeled.path);
  await waitPage("modeled", 4);
  await chooseFile(historical.path);
  await waitPage("legacy", 0);
  check(
    "both_browser_file_opens_restore_exact_source_and_leave_peer_independent",
    await page.evaluate(
      () =>
        peptideExample.view.inspect().peptideDetails.parents[0].evidence
          .untypedStoredBonds === 26 &&
        document.querySelector("#source").value === "legacy" &&
        document
          .querySelector("#molecule-title")
          .textContent.includes("Cyclo(Gly–Gly)"),
    ),
  );

  const refused = JSON.parse(modeled.text);
  refused.document.peptideDetails.parents[1].groups[0].atoms[0].sourceIndex += 1;
  const malformed = resolve(output, "wrong-source-atom.json");
  writeFileSync(malformed, JSON.stringify(refused));
  await page.evaluate(() => {
    window.beforeFailure = peptideExample.view.state.accepted;
  });
  await chooseFile(malformed);
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("could not be read"),
  );
  check(
    "failed_open_preserves_the_accepted_scene_and_pinned_peer",
    await page.evaluate(
      () =>
        peptideExample.view.state.accepted === window.beforeFailure &&
        document.querySelector("#source").value === "legacy" &&
        document
          .querySelector("#molecule-title")
          .textContent.includes("Cyclo(Gly–Gly)"),
    ),
  );
  writeFileSync(
    join(output, "painted-drawings.json"),
    JSON.stringify(drawings) + "\n",
  );
}

if (mode === "qt") {
  await receiveQtExample({
    site,
    sabueso,
    output,
    scope: kind,
    receive: (options) =>
      receive(options, (method, params) => options.page.send(method, params)),
  });
} else {
  await receiveBrowserExample({
    site,
    output,
    kind,
    receive: async (options) => {
      const session = await options.page.context().newCDPSession(options.page);
      await receive(options, session.send.bind(session));
    },
  });
}
