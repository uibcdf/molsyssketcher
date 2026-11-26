import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

const [mode, site, output, sabueso] = process.argv.slice(2);
const kind = "open-fragments-example";
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply a host, staged site, evidence directory and Qt checkout when applicable.",
  );

async function receive({ page, output, check }, send) {
  await page.waitForFunction(() => !!window.openFragments);
  async function click(x, y) {
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
  }
  async function selectAtom(panel, atomId) {
    const { x, y } = await page.evaluate(
      ({ panel, atomId }) => {
        const { molecular, interaction } = openFragments;
        const scope =
          panel === "molecular"
            ? molecular.state.accepted.scene
            : interaction.state.accepted.scene.fragments[0].scene;
        const svg = document.querySelector(
          panel === "molecular"
            ? "#drawing > svg"
            : '#diagram svg[data-parent-index="0"]',
        );
        svg.scrollIntoView({ block: "nearest" });
        const { position } = scope.atoms.find(
          ({ semanticId }) => semanticId === atomId,
        );
        const point = new DOMPoint(position.x, position.y).matrixTransform(
          svg.getScreenCTM(),
        );
        return { x: point.x, y: point.y };
      },
      { panel, atomId },
    );
    await click(x, y);
  }

  check(
    "both_molecules_share_source_axes_and_have_an_evaluated_empty_native_page",
    await page.evaluate(() => {
      const { interaction, molecular } = openFragments;
      const { depictions, pagination } = interaction.inspect();
      const ids = depictions.flatMap((d) =>
        d.covalentContinuations.cuts.map((b) => b.sourceBondIndex),
      );
      const count = (target) =>
        document.querySelectorAll(`${target} [data-source-bond-index]`).length;
      return (
        pagination.status === "evaluated-empty" &&
        !interaction.inspect().observations.length &&
        ids.join() === "297,305,2984,2990" &&
        count("#diagram") === 4 &&
        count("#drawing") === 2 &&
        molecular.state.accepted.scene.atoms.length === 4 &&
        molecular.state.accepted.scene.bonds.length === 3 &&
        document.querySelectorAll("#diagram [data-bond-id]").length === 6
      );
    }),
  );
  check(
    "chemical_export_retains_the_owner_h5msm_source",
    await page.evaluate(() => {
      const { molecular } = openFragments;
      const original = molecular.state.accepted.document.original;
      if (
        original.format !== "h5msm-base64" ||
        molecular.exportChemical("original") !== original.data
      )
        return false;
      try {
        molecular.exportChemical("mol");
      } catch (error) {
        return error.code === "unsupported-feature";
      }
      return false;
    }),
  );
  await selectAtom("molecular", "295");
  check(
    "trusted_molecular_pick_exposes_exact_boundary_identity",
    await page.evaluate(() => {
      const { molecular } = openFragments;
      const info = molecular.inspectSelection(molecular.state.selection);
      return (
        info.covalentContinuations.atom.sourceIndex === 294 &&
        info.covalentContinuations.cuts[0].external.sourceIndex === 287 &&
        document
          .querySelector("#molecular-inspector [role=status]")
          .textContent.includes("LYS A39 C")
      );
    }),
  );
  await selectAtom("interaction", "297");
  check(
    "trusted_nested_molecular_pick_describes_link_without_an_observation",
    await page.evaluate(
      () =>
        openFragments.interaction.state.selection?.kind === "molecular" &&
        document
          .querySelector("#interaction-inspector [role=status]")
          .textContent.includes("ASN A41 N") &&
        document
          .querySelector("#contacts")
          .textContent.includes("without geometric contacts"),
    ),
  );
  await page.screenshot({ path: join(output, "open-fragments.png") });
  await page.evaluate(() => {
    window.fragmentExports = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const url = create.call(URL, blob);
      fragmentExports.push({ url, type: blob.type, content: blob.text() });
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      fragmentExports.find(({ url }) => url === this.href).name = this.download;
    };
    window.pinnedDiagram = openFragments.interaction.state.accepted;
    window.retiredAtom = openFragments.molecular.state.selection;
  });
  async function save(id) {
    const { x, y, count } = await page.evaluate((id) => {
      const control = document.getElementById(id);
      control.scrollIntoView({ block: "nearest" });
      const { x, y, width, height } = control.getBoundingClientRect();
      return {
        x: x + width / 2,
        y: y + height / 2,
        count: fragmentExports.length,
      };
    }, id);
    await click(x, y);
    await page.waitForFunction((n) => fragmentExports.length === n + 1, count);
    const { name, content } = await page.evaluate(async () => {
      const item = fragmentExports.at(-1);
      return { name: item.name, content: await item.content };
    });
    const path = resolve(output, name);
    writeFileSync(path, content);
    return { path, content };
  }
  const molecule = await save("save-molecule");
  const moleculeSvg = await save("svg-molecule");
  const diagram = await save("save-interface");
  const diagramSvg = await save("svg-interface");
  check(
    "complete_figures_keep_native_cuts_and_visible_source_labels",
    await page.evaluate(
      ({ molecule, diagram, moleculeSvg, diagramSvg }) => {
        const read = (file) =>
          new DOMParser().parseFromString(file.content, "image/svg+xml");
        const first = read(moleculeSvg),
          second = read(diagramSvg);
        const m = JSON.parse(first.querySelector("metadata").textContent);
        const d = JSON.parse(second.querySelector("metadata").textContent);
        const ms = JSON.parse(molecule.content),
          ds = JSON.parse(diagram.content);
        const equal = (left, right) =>
          JSON.stringify(left) === JSON.stringify(right);
        return (
          equal(
            m.covalentContinuations,
            ms.document.depiction.covalentContinuations,
          ) &&
          equal(
            d.inspection.depictions.map((p) => p.covalentContinuations),
            ds.document.parents.map(
              (p) => p.molecule.depiction.covalentContinuations,
            ),
          ) &&
          first.querySelectorAll("[data-source-bond-index]").length === 2 &&
          second.querySelectorAll("[data-source-bond-index]").length === 4 &&
          first
            .querySelector("[data-layer=figure-legend]")
            .textContent.includes("source bond 297") &&
          second
            .querySelector("[data-layer=figure-legend]")
            .textContent.includes("source bond 2990")
        );
      },
      { molecule, diagram, moleculeSvg, diagramSvg },
    ),
  );
  async function open(path) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#open",
    });
    await send("DOM.setFileInputFiles", { nodeId, files: [path] });
  }
  await page.evaluate(() => {
    const select = document.querySelector("#fragment");
    select.value = "1";
    select.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(() =>
    openFragments.molecular.state.accepted.document.id.endsWith("barstar"),
  );
  check(
    "pinned_fragment_changes_independently_and_stale_pick_refuses",
    await page.evaluate(() => {
      const { molecular, interaction } = openFragments;
      try {
        molecular.inspectSelection(retiredAtom);
      } catch (error) {
        return (
          error.code === "invalid-input" &&
          interaction.state.accepted === pinnedDiagram
        );
      }
      return false;
    }),
  );
  await open(molecule.path);
  await page.waitForFunction(() =>
    openFragments.molecular.state.accepted.document.id.endsWith("barnase"),
  );
  await open(diagram.path);
  await page.waitForFunction(
    () => openFragments.interaction.state.accepted !== pinnedDiagram,
  );
  check(
    "file_reopen_restores_exact_marks_in_fresh_scenes",
    await page.evaluate(
      () =>
        openFragments.molecular.state.accepted.scene.covalentContinuations
          .declaration.cuts[0].sourceBondIndex === 297 &&
        openFragments.interaction.inspect().depictions[1].covalentContinuations
          .cuts[1].sourceBondIndex === 2990 &&
        document.querySelector("#status").textContent === "Saved view opened.",
    ),
  );
  const foreign = JSON.parse(diagram.content);
  foreign.document.parents[1].molecule.depiction.covalentContinuations.source.id =
    "historical";
  const bad = join(output, "foreign.json");
  writeFileSync(bad, JSON.stringify(foreign));
  await page.evaluate(() => {
    window.beforeRefusal = openFragments.interaction.state.accepted;
  });
  await open(bad);
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("could not"),
  );
  check(
    "foreign_source_refusal_preserves_the_accepted_interface",
    await page.evaluate(
      () =>
        openFragments.interaction.state.accepted === beforeRefusal &&
        document.querySelectorAll("#diagram [data-source-bond-index]")
          .length === 4,
    ),
  );
}
if (mode === "qt") {
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope: kind,
    receive: (options) =>
      receive(options, options.page.send.bind(options.page)),
  });
} else {
  await receiveBrowserExample({
    site,
    output,
    kind,
    receive: async (options) => {
      const session = await options.page.context().newCDPSession(options.page);
      try {
        await receive(options, session.send.bind(session));
      } finally {
        await session.detach();
      }
    },
  });
}
