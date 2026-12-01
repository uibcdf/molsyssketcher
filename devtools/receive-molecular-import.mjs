import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const kind = "molecular-import-example";
const section = "#drawing > svg";

async function receiveFormSource(page, { format, data, fileName }, status) {
  await page.evaluate(
    ({ format, data, fileName }) => {
      const file = document.querySelector("#file");
      document.querySelector("#format").value = format;
      file.value = "";
      document.querySelector("#input").value = fileName ? "" : data;
      if (fileName) {
        const transfer = new DataTransfer();
        transfer.items.add(new File([data], fileName));
        file.files = transfer.files;
      }
      document.querySelector("#import").requestSubmit();
      if (
        document.querySelector("#status").textContent !== "Preparing molecule…"
      )
        throw Error("The form did not start the preparation request.");
    },
    { format, data, fileName },
  );
  await page.waitForFunction(
    (status) => document.querySelector("#status").textContent === status,
    status,
  );
}

async function receiveReviewRefusals({ page, check, output }, send) {
  await page.waitForFunction(() => !!window.molecularImport);
  const { source, bondStereoRefusals } = await page.evaluate(async () => {
    const { controls, bondStereoRefusals = [] } = await fetch(
      "./controls.json",
    ).then((r) => r.json());
    return {
      source: controls.find(({ id }) => id === "sdf-isotopic-tetrahedral")
        .request.original,
      bondStereoRefusals,
    };
  });
  for (const { id, input } of bondStereoRefusals) {
    assert.match(id, /^[a-z0-9][a-z0-9-]{0,63}$/);
    assert.ok(["mol", "sdf"].includes(input.format));
    assert.equal(input.fileName, `${id}.${input.format}`);
  }
  await receiveFormSource(
    page,
    { ...source, fileName: "isotopic-R.sdf" },
    "Molecule prepared.",
  );
  await pickAtomGlyph(page, send, section, "atom:1", "C");
  check(
    "the_source_form_receives_the_exact_isotopic_R_atom",
    await page.evaluate((data) => {
      const { view } = molecularImport;
      const pick = view.state.selection;
      if (
        pick?.semanticId !== "atom:1" ||
        view.inspectSelection(pick).semantic.assignedTetrahedralStereo !==
          "R" ||
        view.exportChemical("original") !== data ||
        document.querySelector("#source").textContent !== data
      )
        return false;
      view.panBy(12, 9);
      window.refusalBaseline = {
        drawing: document.querySelector("#drawing > svg"),
        accepted: view.state.accepted,
        pick,
        description: document.querySelector("#selection").textContent,
        viewport: JSON.stringify(view.state.viewport),
        snapshot: JSON.stringify(view.exportSnapshot()),
        mol: view.exportChemical("mol"),
      };
      return true;
    }, source.data),
  );

  check(
    "the_selection_outline_leaves_the_isotope_and_element_glyphs_clear",
    await page.evaluate(() => {
      const root = document.querySelector("#drawing > svg");
      const outline = root.querySelector('[data-layer="selection"] > rect');
      const glyphs = [...root.querySelectorAll('text[data-atom-id="atom:1"]')];
      if (!outline || glyphs.length < 2) return false;
      const bounds = outline.getBBox();
      const stroke = Number(outline.getAttribute("stroke-width")) / 2;
      return glyphs.every((glyph) => {
        const box = glyph.getBBox();
        return (
          box.x > bounds.x + stroke &&
          box.y > bounds.y + stroke &&
          box.x + box.width < bounds.x + bounds.width - stroke &&
          box.y + box.height < bounds.y + bounds.height - stroke
        );
      });
    }),
  );

  const cases = [
    {
      id: "malformed-smiles",
      input: { format: "smiles", data: "C(" },
      status: "This source could not be prepared.",
    },
    {
      id: "dummy-atom",
      input: { format: "smiles", data: "C*" },
      status: "This chemical feature is outside the preparation profile.",
    },
    {
      id: "unsupported-allene-declaration",
      input: { format: "smiles", data: "FC(Cl)=[C@AL1]=C(Br)I" },
      status: "This chemical feature is outside the preparation profile.",
    },
    {
      id: "unassigned-tetrahedral-marker",
      input: { format: "smiles", data: "F[C@](F)(Cl)Br" },
      status: "This chemical feature is outside the preparation profile.",
    },
    {
      id: "direction-outside-the-assigned-double-bond",
      input: { format: "smiles", data: "F/C=C/Cl.C/C" },
      status: "This chemical feature is outside the preparation profile.",
    },
    ...bondStereoRefusals.map((item) => ({
      ...item,
      status: "This chemical feature is outside the preparation profile.",
    })),
    {
      id: "multiple-sdf-records",
      input: {
        format: "sdf",
        data: source.data.repeat(2),
        fileName: "multiple.sdf",
      },
      status: "This chemical feature is outside the preparation profile.",
    },
  ];
  for (const { id, input, status } of cases) {
    await receiveFormSource(page, input, status);
    check(
      `${id}_visible_refusal_retains_the_accepted_view`,
      await page.evaluate(() => {
        const { view } = molecularImport;
        const {
          drawing,
          accepted,
          pick,
          description,
          viewport,
          snapshot,
          mol,
        } = refusalBaseline;
        return (
          document.querySelector("#drawing > svg") === drawing &&
          view.state.accepted === accepted &&
          view.state.selection === pick &&
          document.querySelector("#selection").textContent === description &&
          JSON.stringify(view.state.viewport) === viewport &&
          JSON.stringify(view.exportSnapshot()) === snapshot &&
          view.exportChemical("mol") === mol
        );
      }),
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(output, `${id}.png`) });
  }

  const [download] = await captureImportDownloads(page, ["#save-view"]);
  check(
    "save_control_downloads_the_accepted_snapshot_after_refusal",
    download?.name === "molecule.view.json" &&
      (await page.evaluate(
        (text) => text === `${refusalBaseline.snapshot}\n`,
        download.text,
      )),
  );
  await page.evaluate((download) => {
    const input = document.querySelector("#open-view");
    const transfer = new DataTransfer();
    transfer.items.add(new File([download.text], download.name));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
  }, download);
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Saved view opened.",
  );
  await pickAtomGlyph(page, send, section, "atom:1", "C");
  check(
    "the_download_reopens_in_a_fresh_view_with_the_exact_native_assignment",
    await page.evaluate(() => {
      const { view } = molecularImport;
      const pick = view.state.selection;
      return (
        document.querySelector("#drawing > svg") !== refusalBaseline.drawing &&
        view.state.accepted.scene.generation >
          refusalBaseline.accepted.scene.generation &&
        JSON.stringify(view.exportSnapshot()) === refusalBaseline.snapshot &&
        pick?.semanticId === "atom:1" &&
        view.inspectSelection(pick).semantic.assignedTetrahedralStereo === "R"
      );
    }),
  );
  const [figure] = await captureImportDownloads(page, ["#figure"]);
  check(
    "the_complete_downloaded_figure_keeps_the_native_assignment",
    figure?.name === "molecule.svg" &&
      (await page.evaluate((text) => {
        const svg = new DOMParser().parseFromString(text, "image/svg+xml");
        return (
          JSON.stringify(
            JSON.parse(svg.querySelector("metadata").textContent)
              .assignedTetrahedralAtoms,
          ) === '[{"atomId":"atom:1","assignment":"R"}]'
        );
      }, figure.text)),
  );
  for (const file of [download, figure])
    writeFileSync(join(output, file.name), file.text, { flag: "wx" });
  writeFileSync(join(output, "isotopic-R.sdf"), source.data, { flag: "wx" });
  for (const { input } of cases)
    if (input.fileName)
      writeFileSync(join(output, input.fileName), input.data, { flag: "wx" });
}

async function captureImportDownloads(page, selectors) {
  return page.evaluate(async (selectors) => {
    const files = [];
    const createUrl = URL.createObjectURL;
    const clickLink = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => {
      files.push({ blob });
      return createUrl.call(URL, blob);
    };
    HTMLAnchorElement.prototype.click = function () {
      files.at(-1).name = this.download;
    };
    try {
      for (const selector of selectors)
        document.querySelector(selector).click();
      return await Promise.all(
        files.map(async ({ name, blob }) => ({
          name,
          text: await blob.text(),
        })),
      );
    } finally {
      URL.createObjectURL = createUrl;
      HTMLAnchorElement.prototype.click = clickLink;
    }
  }, selectors);
}

async function receive({ page, check, output, receipt }, send) {
  await page.waitForFunction(() => !!window.molecularImport);
  const inputs = await page.evaluate(() =>
    fetch("./controls.json").then((response) => response.json()),
  );
  const {
    controls,
    diagram,
    stereoInterface,
    tetrahedralInterface,
    radicalInterface,
    atomMapInterface,
    enhancedStereoInterface,
    assignedStereoInterface,
    pseudoasymmetricStereoInterface,
    assignedTetrahedralInterface,
  } = inputs;
  await page.evaluate((data) => {
    const form = document.querySelector("#import");
    document.querySelector("#input").value = data;
    form.requestSubmit();
  }, controls[0].request.original.data);
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Molecule prepared.",
  );
  check(
    "form_imports_retained_smiles",
    await page.evaluate(
      (data) =>
        molecularImport.view.exportChemical("original") === data &&
        document.querySelector("#source").textContent === data &&
        !document.querySelector("#exports").hidden,
      controls[0].request.original.data,
    ),
  );

  const drawings = [];
  for (const item of controls) {
    check(
      `native_exact_${item.id}`,
      await page.evaluate(
        async ({
          request,
          referenceSmiles,
          unknownDoubleEndpoints,
          unknownTetrahedral,
          stereoGroups,
          assignedDoubleStereo,
          assignedTetrahedralStereo,
        }) => {
          const { view } = molecularImport;
          const result = await view.replace(request);
          if (result.status !== "accepted")
            throw Error(result.error?.message ?? result.status);
          const { document: prepared, scene } = result.accepted;
          const root = document.querySelector("#drawing > svg");
          const atoms = new Map(
            prepared.depiction.atoms.map((atom) => [atom.id, atom.atomId]),
          );
          const semantic = new Map(
            prepared.bonds.map((bond) => [bond.id, new Set(bond.atoms)]),
          );
          const needsMol = !!(
            unknownDoubleEndpoints ||
            unknownTetrahedral ||
            stereoGroups
          );
          let smilesReceived;
          try {
            const smiles = view.exportChemical("smiles");
            smilesReceived = !needsMol && smiles === referenceSmiles;
          } catch (error) {
            smilesReceived =
              needsMol &&
              error.code === "unsupported-feature" &&
              result.accepted.chemicalExports.smiles === null;
          }
          return (
            JSON.stringify(
              Object.fromEntries(
                prepared.bonds
                  .filter((bond) => bond.assignedDoubleStereo)
                  .map((bond) => [
                    bond.providerIndex,
                    bond.assignedDoubleStereo,
                  ]),
              ),
            ) === JSON.stringify(assignedDoubleStereo ?? {}) &&
            JSON.stringify(
              Object.fromEntries(
                prepared.atoms
                  .filter((atom) => atom.assignedTetrahedralStereo)
                  .map((atom) => [
                    atom.providerIndex,
                    atom.assignedTetrahedralStereo,
                  ]),
              ),
            ) === JSON.stringify(assignedTetrahedralStereo ?? {}) &&
            prepared.context.preparation.generation ===
              request.context.preparation.generation &&
            prepared.provider.name === "RDKit" &&
            prepared.provider.options.drawingCoordinates === "nonphysical" &&
            view.exportChemical("original") === request.original.data &&
            smilesReceived &&
            document.querySelector('[data-export="smiles"]').hidden ===
              needsMol &&
            document.querySelector("#smiles-unavailable").hidden !== needsMol &&
            view.exportChemical("mol").includes("M  END") &&
            document.querySelector("#source").textContent ===
              request.original.data &&
            atoms.size === prepared.atoms.length &&
            prepared.depiction.bonds.every((bond) =>
              bond.atoms.every((id) =>
                semantic.get(bond.bondId).has(atoms.get(id)),
              ),
            ) &&
            scene.glyphs.length > 0 &&
            Array.from(
              root.querySelectorAll("[data-layer=chemical-labels] > text"),
            ).every((node) => node.getBBox().width > 0) &&
            root.querySelectorAll("mask [data-label-mask]").length > 0
          );
        },
        item,
      ),
    );
    const geometry = await send("Runtime.evaluate", {
      expression: `(() => {
        const { scene, document: prepared } = molecularImport.view.state.accepted;
        return (${captureMolecularDrawing.toString()})(scene, document.querySelector(${JSON.stringify(section)}), prepared, ${JSON.stringify(item.referenceSmiles)}, ${JSON.stringify(item.id)});
      })()`,
      returnByValue: true,
    });
    if (geometry.exceptionDetails)
      throw Error("Could not read live molecular SVG.");
    drawings.push(geometry.result.value);
    if (item.stereoGroups) {
      const result = await page.evaluate((groups) => {
        const { view } = molecularImport;
        const { scene } = view.state.accepted;
        const marks = [
          ...document.querySelectorAll("#drawing [data-stereo-group]"),
        ];
        const marked =
          groups.every((group) => {
            const tag =
              group.kind === "absolute"
                ? "ABS"
                : `${group.kind.toUpperCase()}${group.number}`;
            return group.atomIds.every((atomId) => {
              view.setSelection(
                { kind: "atom", semanticId: atomId },
                scene.generation,
              );
              const node = marks.find((mark) => mark.dataset.atomId === atomId);
              return (
                node?.dataset.stereoGroup === tag &&
                node.textContent === tag &&
                node.getBBox().width > 0 &&
                view.state.selection?.semanticId === atomId &&
                view
                  .describeSelection(view.state.selection)
                  .includes(`${tag} enhanced stereo`) &&
                JSON.stringify(
                  view.inspectSelection(view.state.selection).stereoGroup,
                ) === JSON.stringify(group)
              );
            });
          }) &&
          marks.length ===
            groups.reduce((sum, group) => sum + group.atomIds.length, 0);
        const saved = view.exportSnapshot();
        const mol = view.exportChemical("mol");
        const picker = document.querySelector("#open-view");
        const files = new DataTransfer();
        files.items.add(
          new File([JSON.stringify(saved)], "enhanced-stereo.json", {
            type: "application/json",
          }),
        );
        picker.files = files.files;
        picker.dispatchEvent(new Event("change"));
        return { marked, saved, mol, generation: scene.generation };
      }, item.stereoGroups);
      check(`${item.id}/exact_group_marks_and_inspection`, result.marked);
      await page.waitForFunction(
        () =>
          document.querySelector("#status").textContent ===
          "Saved view opened.",
      );
      const reopened = await page.evaluate(() => {
        const { view } = molecularImport;
        return {
          figure: view.exportFigureSvg(),
          snapshot: view.exportSnapshot(),
          generation: view.state.accepted.scene.generation,
        };
      });
      check(
        `${item.id}/round_trips_saved_stereo_groups`,
        result.generation !== reopened.generation &&
          JSON.stringify(result.saved) === JSON.stringify(reopened.snapshot),
      );
      writeFileSync(
        join(output, `${item.id}.json`),
        JSON.stringify({
          mol: result.mol,
          snapshot: reopened.snapshot,
          figure: reopened.figure,
        }) + "\n",
      );
    }
    if (item.atomMapNumbers) {
      const expected = Object.entries(item.atomMapNumbers).map(
        ([index, atomMapNumber]) => ({
          atomId: `atom:${index}`,
          atomMapNumber,
        }),
      );
      const result = await page.evaluate((numbers) => {
        const { view } = molecularImport;
        const { scene } = view.state.accepted;
        const inspected = numbers.every(({ atomId, atomMapNumber }) => {
          view.setSelection(
            { kind: "atom", semanticId: atomId },
            scene.generation,
          );
          return (
            view.state.selection?.semanticId === atomId &&
            view.inspectSelection(view.state.selection)?.semantic
              .atomMapNumber === atomMapNumber &&
            view
              .describeSelection(view.state.selection)
              .includes(`atom map ${atomMapNumber}`)
          );
        });
        const exports = Object.fromEntries(
          ["original", "smiles", "mol"].map((format) => [
            format,
            view.exportChemical(format),
          ]),
        );
        const snapshot = view.exportSnapshot();
        const picker = document.querySelector("#open-view");
        const data = new DataTransfer();
        data.items.add(
          new File([JSON.stringify(snapshot)], "mapped-molecule.json", {
            type: "application/json",
          }),
        );
        picker.files = data.files;
        picker.dispatchEvent(new Event("change"));
        return { inspected, exports, snapshot, generation: scene.generation };
      }, expected);
      check(`${item.id}/inspects_exact_semantic_atoms`, result.inspected);
      await page.waitForFunction(
        () =>
          document.querySelector("#status").textContent ===
          "Saved view opened.",
      );
      const reopened = await page.evaluate(() => {
        const { view } = molecularImport;
        const figure = view.exportFigureSvg();
        const document = new DOMParser().parseFromString(
          figure,
          "image/svg+xml",
        );
        const metadata = [...document.querySelectorAll("metadata")].map(
          (node) => JSON.parse(node.textContent),
        );
        return {
          figure,
          snapshot: view.exportSnapshot(),
          generation: view.state.accepted.scene.generation,
          figureNumbers: metadata.find((entry) => entry.atomMapNumbers)
            ?.atomMapNumbers,
        };
      });
      check(
        `${item.id}/snapshot_and_figure`,
        result.generation !== reopened.generation &&
          JSON.stringify(result.snapshot) ===
            JSON.stringify(reopened.snapshot) &&
          JSON.stringify(reopened.figureNumbers) === JSON.stringify(expected),
      );
      writeFileSync(
        join(output, `${item.id}.json`),
        JSON.stringify({
          exports: result.exports,
          snapshot: result.snapshot,
          figure: reopened.figure,
        }) + "\n",
      );
    }
    if (item.radicals) {
      const expected = Object.entries(item.radicals).map(([index, count]) => ({
        atomId: `atom:${index}`,
        count,
      }));
      check(
        `${item.id}/rendered_marks`,
        JSON.stringify(
          geometry.result.value.radicalMarks.map(({ atomId, count }) => ({
            atomId,
            count,
          })),
        ) === JSON.stringify(expected) &&
          geometry.result.value.radicalMarks.every(({ width }) => width > 0),
      );
      check(
        `${item.id}/figure_and_reopen`,
        await page.evaluate(async (marks) => {
          const { view } = molecularImport;
          const { scene } = view.state.accepted;
          const exposed = marks.every(({ atomId, count }) => {
            view.setSelection(
              { kind: "atom", semanticId: atomId },
              scene.generation,
            );
            return view
              .describeSelection(view.state.selection)
              .includes(`${count} unpaired`);
          });
          const saved = view.exportSnapshot();
          if ((await view.replace(saved)).status !== "accepted") return false;
          const figure = new DOMParser().parseFromString(
            view.exportFigureSvg(),
            "image/svg+xml",
          );
          return (
            exposed &&
            JSON.stringify(saved) === JSON.stringify(view.exportSnapshot()) &&
            figure
              .querySelector('[data-layer="figure-legend"]')
              .textContent.includes("Radical dots") &&
            marks.every(({ atomId, count }) => {
              const atoms = view.state.accepted.document.atoms;
              const nodes = figure.querySelectorAll(
                `[data-layer="chemical-labels"] > text[data-atom-id="${atomId}"]`,
              );
              return (
                atoms.find(({ id }) => id === atomId)?.radicalElectrons ===
                  count &&
                [...nodes].reduce(
                  (sum, node) => sum + node.textContent.split("•").length - 1,
                  0,
                ) === count
              );
            })
          );
        }, expected),
      );
    }
    if (item.id === "smiles-dative-copper")
      check(
        "charged_coordination_labels_fit_without_moving_atoms",
        await page.evaluate(() => {
          const { scene, document: prepared } =
            molecularImport.view.state.accepted;
          const arrows = scene.bonds.filter(({ dative }) => dative);
          return (
            scene.font.size < scene.labelLayout.requestedSize &&
            arrows.length === 2 &&
            arrows.every(({ primitives }) => primitives.length === 2) &&
            prepared.depiction.atoms.every((atom) =>
              scene.atoms.some(
                ({ displayId, position }) =>
                  displayId === atom.id &&
                  Math.abs(position.x - atom.x * 32) < 1e-6 &&
                  Math.abs(position.y + atom.y * 32) < 1e-6,
              ),
            )
          );
        }),
      );
  }
  writeFileSync(join(output, "drawings.json"), JSON.stringify(drawings) + "\n");

  const sdf = controls.find((item) => item.id === "sdf-crlf-alkene");
  await page.evaluate((original) => {
    const files = new DataTransfer();
    files.items.add(
      new File([original.data], "control.sdf", {
        type: "chemical/x-mdl-sdfile",
      }),
    );
    document.querySelector("#file").files = files.files;
    document.querySelector("#format").value = "sdf";
    document.querySelector("#import").requestSubmit();
  }, sdf.request.original);
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Molecule prepared.",
  );
  check(
    "utf8_file_preserves_crlf_and_sdf_properties",
    await page.evaluate(
      ({ original, generation }) =>
        molecularImport.view.exportChemical("original") === original.data &&
        document.querySelector("#source").textContent === original.data &&
        molecularImport.view.state.accepted.document.original.source
          .generation === generation,
      {
        original: sdf.request.original,
        generation: String(
          2 +
            controls.filter(({ atomMapNumbers }) => atomMapNumbers).length +
            controls.filter(({ stereoGroups }) => stereoGroups).length,
        ),
      },
    ),
  );
  const formats = ["original", "smiles", "mol"];
  const downloads = await captureImportDownloads(
    page,
    formats.map((format) => `[data-export="${format}"]`),
  );
  check(
    "download_controls_offer_exact_source_and_owner_formats",
    downloads.map(({ name }) => name).join("|") ===
      "molecule.sdf|molecule.smi|molecule.mol" &&
      (await page.evaluate(
        ({ downloads, formats }) =>
          downloads.every(
            ({ text }, i) =>
              text === molecularImport.view.exportChemical(formats[i]),
          ),
        { downloads, formats },
      )),
  );
  await page.evaluate(() => document.querySelector("#drawing > svg").focus());
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
  for (const [key, code] of [
    ["ArrowRight", 39],
    ["Enter", 13],
  ]) {
    const value = {
      key,
      code: key,
      windowsVirtualKeyCode: code,
      nativeVirtualKeyCode: code,
    };
    await send("Input.dispatchKeyEvent", { ...value, type: "keyDown" });
    await send("Input.dispatchKeyEvent", { ...value, type: "keyUp" });
  }
  check(
    "keyboard_atom_inspection_keeps_file_source",
    await page.evaluate(() => {
      const { view } = molecularImport;
      const pick = view.state.selection;
      if (!pick || pick.kind !== "atom") return false;
      const inspection = view.inspectSelection(pick);
      return (
        inspection.semantic.id === inspection.depiction.atomId &&
        inspection.original.data.includes("\r\n>  <control_id>\r\n") &&
        document
          .querySelector("#selection")
          .textContent.includes(inspection.semantic.id)
      );
    }),
  );

  const chemistry = await page.evaluate(async (data) => {
    const { view, makeRequest } = molecularImport;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const mount = document.createElement("div");
    mount.style.height = "360px";
    document.body.append(mount);
    const interactions = api.createInteractionSvgView(mount, {
      instanceId: "import-composition",
    });
    const received = await interactions.replace(data);
    if (received.status !== "accepted") return { initial: false };
    const atomSelection = view.state.selection;
    view.panBy(12, 9);
    const saved = {
      camera: JSON.stringify(view.state.viewport),
      drawing: document.querySelector("#drawing > svg"),
      generation: view.state.accepted.scene.generation,
      mol: view.exportChemical("mol"),
      original: view.exportChemical("original"),
    };
    const malformed = await view.replace(
      makeRequest("smiles", "C(", "malformed"),
    );
    const failed = await view.replace(
      makeRequest("sdf", saved.original + saved.original, "multi"),
    );
    const preserved =
      malformed.status === "failed" &&
      malformed.error.code === "invalid-input" &&
      failed.status === "failed" &&
      failed.error.code === "unsupported-feature" &&
      document.querySelector("#drawing > svg") === saved.drawing &&
      view.state.accepted.scene.generation === saved.generation &&
      view.state.selection === atomSelection &&
      JSON.stringify(view.state.viewport) === saved.camera &&
      view.exportChemical("original") === saved.original &&
      view.exportChemical("mol") === saved.mol &&
      interactions.state.accepted === received.accepted;
    const retained = data.parents[0].molecule;
    const imported = await view.replace({
      schemaVersion: 1,
      kind: "molecular-preparation-request",
      documentId: retained.id,
      original: retained.original,
      context: retained.context,
    });
    if (imported.status !== "accepted")
      return { initial: true, preserved, composed: false };
    data.parents[0].molecule = imported.accepted.document;
    const next = await interactions.replace(data);
    const composed =
      next.status === "accepted" &&
      JSON.stringify(next.accepted.document.page) ===
        JSON.stringify(received.accepted.document.page) &&
      mount.querySelector("svg") !== saved.drawing &&
      view.state.accepted === imported.accepted;
    data.parents[0].molecule = structuredClone(imported.accepted.document);
    data.parents[0].molecule.context.preparation.generation += "-wrong";
    const rejected = await interactions.replace(data);
    const stale =
      rejected.status === "failed" &&
      interactions.state.accepted === next.accepted &&
      view.state.accepted === imported.accepted;
    const synthetic = structuredClone(next.accepted.document);
    const parent = synthetic.parents[0].molecule;
    const directed = parent.depiction.bonds.find(
      ({ style }) => style === "single",
    );
    directed.style = "dative";
    directed.from = directed.atoms[1];
    parent.bonds.find(({ id }) => id === directed.bondId).dativeFrom =
      parent.depiction.atoms.find(({ id }) => id === directed.from).atomId;
    const syntheticResult = await interactions.replace(synthetic);
    const sharedDrawing =
      syntheticResult.status === "accepted" &&
      !!mount.querySelector('[data-bond-style="dative"] > line + polyline') &&
      interactions
        .exportFigureSvg()
        .includes("Dative bond arrows point from donor to acceptor.") &&
      view.state.accepted === imported.accepted;
    interactions.dispose();
    mount.remove();
    return { initial: true, preserved, composed, stale, sharedDrawing };
  }, diagram);
  check(
    "native_interaction_page_has_independent_destination",
    chemistry.initial,
  );
  check(
    "failed_replacement_retains_svg_camera_selection_exports_and_diagram",
    chemistry.preserved,
  );
  check(
    "imported_rdkit_parent_composes_with_exact_molsysmt_page",
    chemistry.composed,
  );
  check(
    "wrong_preparation_identity_preserves_both_primary_views",
    chemistry.stale,
  );
  check(
    "synthetic_dative_fragment_uses_the_shared_nested_svg_and_figure",
    chemistry.sharedDrawing,
  );

  const queue = await page.evaluate(async ({ request }) => {
    const { view, makeRequest, prepareSource } = molecularImport;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const mount = document.createElement("div");
    document.body.append(mount);
    mount.style.height = "300px";
    const published = [];
    const seen = [];
    let release;
    let started;
    let releaseDisposed;
    let startedDisposed;
    const running = new Promise((done) => {
      started = done;
    });
    const gate = new Promise((done) => {
      release = done;
    });
    const disposedRunning = new Promise((done) => {
      startedDisposed = done;
    });
    const disposedGate = new Promise((done) => {
      releaseDisposed = done;
    });
    const destination = api.createMolecularSvgView(
      mount,
      { instanceId: "import-queue" },
      async (input) => {
        const result = await prepareSource(input);
        const generation = input.context.preparation.generation;
        seen.push(generation);
        if (generation === "first") {
          started();
          await gate;
        }
        if (generation === "disposal") {
          startedDisposed();
          await disposedGate;
        }
        return result;
      },
    );
    destination.subscribeInteraction((event) => {
      if (event.kind === "scene")
        published.push(event.accepted.document.context.preparation.generation);
    });
    const other = view.state.accepted;
    const first = destination.replace(makeRequest("smiles", "CCO", "first"));
    await running;
    const middle = destination.replace(makeRequest("smiles", "CCC", "middle"));
    const newest = destination.replace(
      makeRequest(request.original.format, request.original.data, "newest"),
    );
    const occupancy =
      destination.state.work.running === 1 &&
      destination.state.work.queued === 1;
    const mid = await middle;
    release();
    const [early, last] = await Promise.all([first, newest]);
    const latest =
      mid.status === "superseded" &&
      early.status === "superseded" &&
      last.status === "accepted" &&
      seen.join("|") === "first|newest" &&
      published.join("|") === "newest";
    const disposal = destination.replace(
      makeRequest("smiles", "CC", "disposal"),
    );
    await disposedRunning;
    destination.dispose();
    releaseDisposed();
    const retired =
      (await disposal).status === "disposed" &&
      !mount.querySelector("svg") &&
      published.join("|") === "newest";
    mount.remove();
    return {
      occupancy,
      latest,
      retired,
      independent: view.state.accepted === other,
    };
  }, controls[2]);
  check("one_owner_operation_and_only_newest_queued", queue.occupancy);
  check(
    "late_native_result_cannot_publish_and_middle_call_never_runs",
    queue.latest,
  );
  check("disposal_retires_pending_native_result", queue.retired);
  check(
    "parallel_molecular_destination_keeps_accepted_data",
    queue.independent,
  );

  const transport = await page.evaluate(async ({ request }) => {
    const post = (body, type = "application/json", url = "./prepare") =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": type },
        body,
      });
    const unauthenticated = await post("{}", "application/json", "/prepare");
    const wrongMethod = await fetch("./prepare");
    const type = await post("{}", "text/plain");
    const size = await post("X".repeat(1_000_001));
    const bad = await post("{private-input-marker");
    const text = await bad.text();
    const valid = JSON.stringify(request);
    const duplicate = await post(
      valid.replace('"data":', '"d\\u0061ta":"CC","data":'),
    );
    const encoded = new Uint8Array(2 + valid.length * 2);
    encoded.set([255, 254]);
    const utf16 = new DataView(encoded.buffer);
    for (let i = 0; i < valid.length; i++)
      utf16.setUint16(2 + 2 * i, valid.charCodeAt(i), true);
    const wrongEncoding = await post(encoded);
    const invalidReference = await post(
      JSON.stringify({
        ...request,
        context: { ...request.context, structure: "\ud800" },
      }),
    );
    const malformedEnvelopes = [duplicate, wrongEncoding, invalidReference];
    const envelopeResults = await Promise.all(
      malformedEnvelopes.map(async (response) => {
        const body = await response.json();
        return {
          status: response.status,
          code: body.code ?? null,
          typedFailure:
            JSON.stringify(body) ===
            '{"status":"failed","code":"MSS-RDKIT-ARGUMENT"}',
        };
      }),
    );
    const concurrent = await Promise.all([post(valid), post(valid)]);
    return {
      access: unauthenticated.status === 404 && wrongMethod.status === 405,
      intake: type.status === 415 && size.status === 413,
      redacted:
        bad.status === 400 &&
        JSON.parse(text).code === "MSS-RDKIT-ARGUMENT" &&
        !text.includes("private-input-marker"),
      envelopes: envelopeResults.every(
        ({ status, typedFailure }) => status === 400 && typedFailure,
      ),
      envelopeResults,
      busy:
        concurrent
          .map((item) => item.status)
          .sort()
          .join("|") === "200|429",
    };
  }, controls[0]);
  check("local_route_requires_token_and_post", transport.access);
  check("local_route_bounds_http_input", transport.intake);
  check("local_route_failure_reports_metadata_only", transport.redacted);
  receipt.workerEnvelopeResults = transport.envelopeResults;
  check(
    "local_route_refuses_ambiguous_or_invalid_json_envelopes",
    transport.envelopes,
  );
  check("local_route_admits_one_native_process", transport.busy);
  await page.screenshot({ path: join(output, "prepared.png") });
  check(
    "supplied_replacement_keeps_original_and_retires_owner_exports",
    await page.evaluate(async () => {
      const { view } = molecularImport;
      const supplied = view.state.accepted.document;
      if ((await view.replace(supplied)).status !== "accepted") return false;
      try {
        view.exportChemical("mol");
      } catch (error) {
        return (
          error.code === "unsupported-feature" &&
          view.exportChemical("original") === supplied.original.data
        );
      }
      return false;
    }),
  );

  const dative = controls.find(
    ({ id }) => id === "smiles-dative-zinc-reversed",
  );
  if (dative) {
    const point = await page.evaluate(async ({ request }) => {
      const { view } = molecularImport;
      if ((await view.replace(request)).status !== "accepted")
        throw Error("The declared dative sample was refused.");
      const line = document.querySelector(
        '#drawing [data-bond-style="dative"] > line',
      );
      line.closest("svg").scrollIntoView({ block: "center" });
      const center = new DOMPoint(
        (line.x1.baseVal.value + line.x2.baseVal.value) / 2,
        (line.y1.baseVal.value + line.y2.baseVal.value) / 2,
      ).matrixTransform(line.getScreenCTM());
      return { x: center.x, y: center.y };
    }, dative);
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
    check(
      "trusted_dative_shaft_pick_reports_exact_donor_and_acceptor",
      await page.evaluate(() => {
        const { view } = molecularImport;
        const pick = view.state.selection;
        if (pick?.kind !== "bond") return false;
        const bond = view.inspectSelection(pick).semantic;
        const donor = bond.dativeFrom;
        const acceptor = bond.atoms.find((atom) => atom !== donor);
        const description = document.querySelector("#selection").textContent;
        return (
          donor === "atom:1" &&
          acceptor === "atom:0" &&
          description.includes(`donor ${donor} to acceptor ${acceptor}`)
        );
      }),
    );
    check(
      "complete_dative_figure_keeps_arrow_legend_and_declared_direction",
      await page.evaluate(() => {
        const { view } = molecularImport;
        const svg = new DOMParser().parseFromString(
          view.exportFigureSvg(),
          "image/svg+xml",
        );
        const bond = svg.querySelector('[data-bond-style="dative"]');
        const { dativeBonds } = JSON.parse(
          svg.querySelector("metadata").textContent,
        );
        return (
          bond.children.length === 2 &&
          !!bond.querySelector("line + polyline") &&
          svg
            .querySelector('[data-layer="figure-legend"]')
            .textContent.includes("from donor to acceptor") &&
          dativeBonds.length === 1 &&
          dativeBonds[0].donor === "atom:1" &&
          dativeBonds[0].acceptor === "atom:0"
        );
      }),
    );
    await page.evaluate(() => {
      const { view } = molecularImport;
      window.dativeBeforeOpen = view.state.accepted;
      const snapshot = JSON.stringify(view.exportSnapshot());
      const picker = document.querySelector("#open-view");
      const data = new DataTransfer();
      data.items.add(
        new File([snapshot], "coordination.json", { type: "application/json" }),
      );
      picker.files = data.files;
      picker.dispatchEvent(new Event("change"));
    });
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Saved view opened.",
    );
    check(
      "dative_file_reopens_exact_source_and_direction_in_fresh_scene",
      await page.evaluate(() => {
        const { view } = molecularImport;
        const { document: saved, scene } = view.state.accepted;
        return (
          saved.original.data === dativeBeforeOpen.document.original.data &&
          scene.generation > dativeBeforeOpen.scene.generation &&
          !view.state.selection &&
          scene.bonds.some(
            ({ dative }) =>
              dative?.donor === "atom:1" && dative.acceptor === "atom:0",
          )
        );
      }),
    );
    check(
      "reversed_display_origin_refuses_and_preserves_dative_scene",
      await page.evaluate(async () => {
        const { view } = molecularImport;
        const current = view.state.accepted;
        const saved = structuredClone(view.exportSnapshot());
        const bond = saved.document.depiction.bonds.find(
          ({ style }) => style === "dative",
        );
        bond.from = bond.atoms.find((atom) => atom !== bond.from);
        const result = await view.replace(saved);
        return result.status === "failed" && view.state.accepted === current;
      }),
    );
  }
  const deadline = await page.evaluate(async ({ request }) => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const { view, prepareSource } = molecularImport;
    const prepared = await prepareSource(request);
    const peer = view.state.accepted;
    const root = document.createElement("div");
    root.style.height = "300px";
    document.body.append(root);
    let release;
    let ownerContext;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const destination = api.createMolecularSvgView(
      root,
      {
        instanceId: "import-deadline",
        preparationDeadlineMs: 250,
      },
      (_input, context) => {
        ownerContext = context;
        return gate;
      },
    );
    try {
      const first = await destination.replace(prepared.document);
      if (first.status !== "accepted")
        throw Error("Could not mount the deadline control.");
      const oldSvg = root.querySelector("svg");
      const failure = await destination.replace(request);
      const expired =
        failure.status === "failed" &&
        failure.error.code === "preparation-timeout" &&
        ownerContext.signal.reason.code === "preparation-timeout" &&
        destination.state.accepted === first.accepted &&
        root.querySelector("svg") === oldSvg &&
        destination.state.work.running === 1;
      const rerun = destination.replace(prepared.document);
      const queued =
        destination.state.work.running === 1 &&
        destination.state.work.queued === 1;
      release(prepared);
      const recovered = await rerun;
      return {
        expired,
        recovery:
          queued &&
          recovered.status === "accepted" &&
          recovered.accepted.documentGeneration ===
            first.accepted.documentGeneration + 1 &&
          !oldSvg.isConnected &&
          !destination.state.work.running &&
          view.state.accepted === peer,
      };
    } finally {
      release(prepared);
      destination.dispose();
      root.remove();
    }
  }, controls[0]);
  check(
    "preparation_deadline_preserves_visible_svg_and_keeps_owner_slot",
    deadline.expired,
  );
  check(
    "late_native_result_retires_and_the_waiting_replacement_recovers_independently",
    deadline.recovery,
  );
  const { smiles, source, documentId, context } = JSON.parse(
    readFileSync(new URL("../examples/data/bts-request.json", import.meta.url)),
  );
  const cancellation = await page.evaluate(
    async (request) => {
      const api = await import("./assets/share/molsyssketcher/dist/index.js");
      const { view, prepareSource } = molecularImport;
      const mount = document.createElement("div");
      mount.style.height = "300px";
      document.body.append(mount);
      const peer = view.state.accepted;
      let release, enter, signal;
      let hold = false;
      const gate = new Promise((done) => {
        release = done;
      });
      const entered = new Promise((done) => {
        enter = done;
      });
      const destination = api.createMolecularSvgView(
        mount,
        { instanceId: "bts-host-cancel" },
        (input, owner) => {
          if (!hold) return prepareSource(input);
          signal = owner.signal;
          enter();
          return gate;
        },
      );
      try {
        const first = await destination.replace(request);
        if (first.status !== "accepted")
          throw Error("Could not prepare the retained BTS source.");
        const { scene, document: prepared } = first.accepted;
        destination.setSelection(
          { kind: "atom", semanticId: scene.atoms[0].semanticId },
          scene.generation,
        );
        destination.zoomBy(1.25);
        const selection = destination.state.selection;
        const camera = JSON.stringify(destination.state.viewport);
        const svg = mount.querySelector("svg");
        const retained = () =>
          destination.state.accepted === first.accepted &&
          destination.state.selection === selection &&
          JSON.stringify(destination.state.viewport) === camera &&
          mount.querySelector("svg") === svg;
        const invalid = await destination.replace({
          ...request,
          original: { ...request.original, data: "C(" },
        });
        const malformed =
          invalid.status === "failed" &&
          invalid.error.code === "invalid-input" &&
          retained();
        hold = true;
        const pending = destination.replace(request);
        await entered;
        const cancelled =
          destination.cancelPending() &&
          !destination.cancelPending() &&
          (await pending).status === "superseded" &&
          signal.aborted &&
          retained() &&
          destination.state.operation.status === "accepted" &&
          destination.state.work.running === 1;
        const retry = destination.replace(prepared);
        const queued = destination.state.work.queued === 1;
        release({
          schemaVersion: 1,
          kind: "molecular-preparation-result",
          document: prepared,
          exports: first.accepted.chemicalExports,
        });
        const recovered = await retry;
        return {
          source:
            prepared.original.data === request.original.data &&
            prepared.atoms.length === 17 &&
            prepared.bonds.length === 18,
          malformed,
          cancelled,
          recovered:
            queued &&
            recovered.status === "accepted" &&
            recovered.accepted.documentGeneration ===
              first.accepted.documentGeneration + 1 &&
            destination.state.work.running === 0 &&
            view.state.accepted === peer,
        };
      } finally {
        release(null);
        destination.dispose();
        mount.remove();
      }
    },
    {
      schemaVersion: 1,
      kind: "molecular-preparation-request",
      documentId,
      context,
      original: { format: "smiles", data: smiles, source },
    },
  );
  check(
    "retained_bts_crosses_actual_http_and_rdkit_stdio",
    cancellation.source,
  );
  check(
    "malformed_bts_request_preserves_selection_and_camera",
    cancellation.malformed,
  );
  check(
    "explicit_bts_cancellation_retires_the_request_and_preserves_the_accepted_view",
    cancellation.cancelled,
  );
  check(
    "cancelled_bts_response_cannot_publish_and_the_waiting_replacement_recovers",
    cancellation.recovered,
  );
  if (stereoInterface)
    await receiveStereoInterface(page, send, check, output, stereoInterface, {
      name: "unknown-stereo",
      style: "crossed-double",
      bondId: "bond:1",
      centers: null,
      description: "explicitly unknown E/Z stereochemistry",
      referenceSmiles: "FC=CCl",
    });
  for (const { input, caseId, name, bondId, assignment, description } of [
    {
      input: assignedStereoInterface,
      caseId: "mol-v3000-fumaric-acid",
      name: "assigned-double-stereo",
      bondId: "bond:3",
      assignment: "E",
      description: "assigned E stereochemistry",
    },
    {
      input: pseudoasymmetricStereoInterface,
      caseId: "sdf-v3000-pseudoasymmetric-z",
      name: "pseudoasymmetric-double-stereo",
      bondId: "bond:2",
      assignment: "z",
      description: "assigned lowercase z stereochemistry",
    },
  ]) {
    if (!input) continue;
    await receiveStereoInterface(page, send, check, output, input, {
      name,
      style: "double",
      bondId,
      assignment,
      description,
      legend: "chemical provider's bond assignments",
      referenceSmiles: controls.find(({ id }) => id === caseId).referenceSmiles,
    });
  }
  if (tetrahedralInterface)
    await receiveStereoInterface(
      page,
      send,
      check,
      output,
      tetrahedralInterface,
      {
        name: "unknown-tetrahedral-stereo",
        style: "wavy",
        bondId: "bond:2",
        centers: ["atom:1", "atom:3"],
        description: "explicitly unknown tetrahedral stereochemistry",
        referenceSmiles: controls.find(
          ({ id }) => id === "mol-v3000-shared-wavy-centers",
        ).referenceSmiles,
      },
    );
  if (radicalInterface)
    await receiveAnnotatedInterface(
      page,
      send,
      check,
      output,
      radicalInterface,
      {
        name: "radical-interface",
        glyph: "•",
        description: "1 unpaired electron",
      },
    );
  if (atomMapInterface) {
    const control = controls.find(({ id }) => id === "smiles-atom-maps");
    await receiveAnnotatedInterface(
      page,
      send,
      check,
      output,
      atomMapInterface,
      {
        name: "atom-map-interface",
        glyph: "O",
        description: `atom map ${control.atomMapNumbers[0]}`,
        metadata: [
          "atomMapNumbers",
          Object.entries(control.atomMapNumbers).map(
            ([index, atomMapNumber]) => ({
              atomId: `atom:${index}`,
              atomMapNumber,
            }),
          ),
        ],
      },
    );
  }
  if (enhancedStereoInterface) {
    const control = controls.find(
      ({ id }) => id === "mol-v3000-relative-stereo",
    );
    await receiveAnnotatedInterface(
      page,
      send,
      check,
      output,
      enhancedStereoInterface,
      {
        name: "enhanced-stereo-interface",
        glyph: "OR7",
        description: "OR7 enhanced stereo",
        metadata: ["stereoGroups", control.stereoGroups],
      },
    );
  }
  if (assignedTetrahedralInterface) {
    const control = controls.find(
      ({ id }) => id === "sdf-isotopic-tetrahedral",
    );
    const annotation = {
      name: "assigned-tetrahedral-interface",
      atomId: "atom:1",
      glyph: "C",
      description: "assigned tetrahedral CIP R",
      referenceSmiles: control.referenceSmiles,
      metadata: [
        "assignedTetrahedralAtoms",
        [{ atomId: "atom:1", assignment: "R" }],
      ],
    };
    await receiveAssignedTetrahedralMolecule(
      page,
      send,
      check,
      output,
      {
        ...control.request,
        context: assignedTetrahedralInterface.parents[0].molecule.context,
      },
      annotation,
    );
    await receiveAnnotatedInterface(
      page,
      send,
      check,
      output,
      assignedTetrahedralInterface,
      annotation,
    );
  }
}

async function pickAtomGlyph(page, send, selector, atomId, glyph) {
  const point = await page.evaluate(
    ({ selector, atomId, glyph }) => {
      const container = document.querySelector(selector);
      container.scrollIntoView({ block: "center" });
      const label = [
        ...container.querySelectorAll(`text[data-atom-id="${atomId}"]`),
      ].find((node) => node.textContent === glyph);
      const { x, y, width, height } = label.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    },
    { selector, atomId, glyph },
  );
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", {
      ...point,
      type,
      button: "left",
      buttons: type === "mousePressed" ? 1 : 0,
      clickCount: 1,
    });
}

async function receiveAssignedTetrahedralMolecule(
  page,
  send,
  check,
  output,
  request,
  annotation,
) {
  const saved = await page.evaluate(async (request) => {
    const { view } = molecularImport;
    if ((await view.replace(request)).status !== "accepted")
      throw Error("Isotopic stereocenter preparation failed.");
    const snapshot = view.exportSnapshot();
    const mol = view.exportChemical("mol");
    const picker = document.querySelector("#open-view");
    const file = new DataTransfer();
    file.items.add(new File([JSON.stringify(snapshot)], "cip-view.json"));
    picker.files = file.files;
    picker.dispatchEvent(new Event("change"));
    return { snapshot, mol };
  }, request);
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Saved view opened.",
  );
  await pickAtomGlyph(page, send, section, annotation.atomId, annotation.glyph);
  const received = await page.evaluate(
    ({ snapshot, atomId, description }) => {
      const { view } = molecularImport;
      const pick = view.state.selection;
      return {
        exact:
          JSON.stringify(view.exportSnapshot()) === JSON.stringify(snapshot) &&
          pick?.kind === "atom" &&
          pick.semanticId === atomId &&
          view.inspectSelection(pick).semantic.assignedTetrahedralStereo ===
            "R" &&
          view.describeSelection(pick).includes(description),
        figure: view.exportFigureSvg(),
      };
    },
    {
      snapshot: saved.snapshot,
      atomId: annotation.atomId,
      description: annotation.description,
    },
  );
  check(
    "reopened_molecule_trusted_pick_reports_exact_tetrahedral_cip",
    received.exact,
  );
  writeFileSync(
    join(output, "assigned-tetrahedral-molecule.json"),
    JSON.stringify({ ...saved, figure: received.figure }) + "\n",
  );
}

async function receiveAnnotatedInterface(
  page,
  send,
  check,
  output,
  input,
  profile,
) {
  const atomId = profile.atomId ?? "atom:0";
  await page.evaluate(
    async ({ data, name }) => {
      const { createInteractionSvgView } = await import(
        "./assets/share/molsyssketcher/dist/index.js"
      );
      const mount = document.createElement("div");
      mount.id = name;
      mount.style.height = "360px";
      document.body.append(mount);
      const view = createInteractionSvgView(mount, {
        instanceId: name,
      });
      window.annotatedReceiving = { view, mount };
      if ((await view.replace(data)).status !== "accepted")
        throw Error(`${name} preparation failed.`);
    },
    { data: input, name: profile.name },
  );
  const pick = () =>
    pickAtomGlyph(
      page,
      send,
      `#${profile.name} svg[data-parent-index="0"]`,
      atomId,
      profile.glyph,
    );
  await pick();
  const result = await page.evaluate(
    async ({ expected, atomId }) => {
      const { view, mount } = annotatedReceiving;
      const pick = view.state.selection;
      const description = mount.querySelector(
        "desc[data-selection-target]",
      )?.textContent;
      const snapshot = view.exportSnapshot();
      const accepted = await view.replace(snapshot);
      const figure = view.exportFigureSvg();
      return {
        selected:
          pick?.kind === "molecular" &&
          pick.parentIndex === 0 &&
          pick.molecular.kind === "atom" &&
          pick.molecular.semanticId === atomId &&
          description?.includes(expected),
        reopened:
          accepted.status === "accepted" &&
          JSON.stringify(snapshot) === JSON.stringify(view.exportSnapshot()),
        snapshot,
        figure,
      };
    },
    { expected: profile.description, atomId },
  );
  const name = profile.name.replaceAll("-", "_");
  check(`${name}_trusted_pick_reports_exact_atom`, result.selected);
  check(`${name}_restores_source_and_routes`, result.reopened);
  if (profile.atomId) {
    await pick();
    check(
      `${name}_reopened_pick_reports_exact_atom`,
      await page.evaluate(
        ({ expected, atomId }) => {
          const { view, mount } = annotatedReceiving;
          const pick = view.state.selection;
          return (
            pick?.kind === "molecular" &&
            pick.parentIndex === 0 &&
            pick.molecular.semanticId === atomId &&
            mount
              .querySelector("desc[data-selection-target]")
              ?.textContent.includes(expected)
          );
        },
        { expected: profile.description, atomId },
      ),
    );
  }
  if (profile.metadata)
    check(
      `${name}_figure_preserves_${profile.metadata[0]}`,
      await page.evaluate(
        ({ figure, field, expected }) => {
          const document = new DOMParser().parseFromString(
            figure,
            "image/svg+xml",
          );
          const fragment = document.querySelector(
            'svg[data-parent-index="0"] > metadata',
          );
          return (
            JSON.stringify(JSON.parse(fragment.textContent)[field]) ===
            JSON.stringify(expected)
          );
        },
        {
          figure: result.figure,
          field: profile.metadata[0],
          expected: profile.metadata[1],
        },
      ),
    );
  const exported = { snapshot: result.snapshot, figure: result.figure };
  if (profile.referenceSmiles) {
    const nested = await send("Runtime.evaluate", {
      expression: `(() => {
        const { view, mount } = annotatedReceiving;
        const { scene, document: prepared } = view.state.accepted;
        return (${captureMolecularDrawing.toString()})(scene.fragments[0].scene,
          mount.querySelector('svg[data-parent-index="0"]'), prepared.parents[0].molecule,
          ${JSON.stringify(profile.referenceSmiles)}, ${JSON.stringify(profile.name)});
      })()`,
      returnByValue: true,
    });
    check(
      `${name}_live_svg_is_captured`,
      !nested.exceptionDetails && !!nested.result?.value,
    );
    exported.nested = nested.result.value;
  }
  writeFileSync(
    join(output, `${profile.name}.json`),
    JSON.stringify(exported) + "\n",
  );
  await page.evaluate(() => {
    annotatedReceiving.view.dispose();
    annotatedReceiving.mount.remove();
    delete window.annotatedReceiving;
  });
}

async function receiveStereoInterface(
  page,
  send,
  check,
  output,
  interfaceInput,
  marker,
) {
  await page.evaluate(async (input) => {
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const { view } = molecularImport;
    const { molecule } = input.parents[0];
    const loaded = await view.replace({
      schemaVersion: 1,
      kind: "molecular-preparation-request",
      documentId: molecule.id,
      context: molecule.context,
      original: molecule.original,
    });
    const mount = document.createElement("div");
    mount.id = "stereo-interface";
    mount.style.height = "360px";
    document.body.append(mount);
    const diagram = api.createInteractionSvgView(mount, {
      instanceId: "stereo-interface",
    });
    if (
      loaded.status !== "accepted" ||
      (await diagram.replace(input)).status !== "accepted"
    )
      throw Error("The exact stereo controls were refused.");
    window.stereoReceiving = { diagram, mount, loaded };
  }, interfaceInput);
  async function pickMarker(selector) {
    const point = await page.evaluate(
      ({ selector, style, bondId }) => {
        const root = document.querySelector(selector);
        root.scrollIntoView({ block: "center" });
        const shape = root.querySelector(
          `[data-bond-id="${bondId}"][data-bond-style="${style}"] > ${style === "wavy" ? "polyline" : "line"}`,
        );
        const local =
          style === "wavy"
            ? shape.points.getItem(Math.floor(shape.points.length / 2))
            : {
                x: (shape.x1.baseVal.value + shape.x2.baseVal.value) / 2,
                y: (shape.y1.baseVal.value + shape.y2.baseVal.value) / 2,
              };
        const center = new DOMPoint(local.x, local.y).matrixTransform(
          shape.getScreenCTM(),
        );
        return { x: center.x, y: center.y };
      },
      { selector, style: marker.style, bondId: marker.bondId },
    );
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
  }
  await pickMarker("#drawing > svg");
  check(
    `${marker.name}_trusted_bond_pick_reports_exact_declaration`,
    await page.evaluate(({ bondId, centers, description, assignment }) => {
      const { view } = molecularImport;
      const pick = view.state.selection;
      if (pick?.kind !== "bond" || pick.semanticId !== bondId) return false;
      const { semantic } = view.inspectSelection(pick);
      const text = document.querySelector("#selection").textContent;
      return (
        text.includes(description) &&
        (assignment
          ? semantic.assignedDoubleStereo === assignment
          : centers
            ? JSON.stringify(semantic.unknownTetrahedralAtoms) ===
                JSON.stringify(centers) &&
              centers.every((id) => text.includes(id))
            : semantic.unknownDoubleStereo === true)
      );
    }, marker),
  );
  await pickMarker("#stereo-interface > svg");
  check(
    `${marker.name}_trusted_nested_bond_reports_the_same_declaration`,
    await page.evaluate(({ bondId, centers, description }) => {
      const { diagram, mount } = stereoReceiving;
      const pick = diagram.state.selection;
      const text = mount.querySelector(
        "svg > desc[data-selection-target]",
      )?.textContent;
      return (
        pick?.kind === "molecular" &&
        pick.parentIndex === 0 &&
        pick.molecular.kind === "bond" &&
        pick.molecular.semanticId === bondId &&
        text?.includes(description) &&
        (!centers || centers.every((id) => text.includes(id)))
      );
    }, marker),
  );
  const data = await page.evaluate(
    async ({ name, style, bondId, description, legend = description }) => {
      const { view } = molecularImport;
      const { diagram, loaded, mount } = stereoReceiving;
      const snapshot = view.exportSnapshot();
      const interfaceSnapshot = diagram.exportSnapshot();
      const molecularSvg = view.exportFigureSvg();
      const interfaceSvg = diagram.exportFigureSvg();
      const mol = view.exportChemical("mol");
      const exported = new DOMParser().parseFromString(
        molecularSvg,
        "image/svg+xml",
      );
      const interfaced = new DOMParser().parseFromString(
        interfaceSvg,
        "image/svg+xml",
      );
      const bondGeometry = `[data-bond-id="${bondId}"][data-bond-style="${style}"] > ${style === "wavy" ? "polyline" : "line + line"}`;
      const retainsLegend = (svg) =>
        svg.querySelector(bondGeometry) &&
        svg
          .querySelector('[data-layer="figure-legend"]')
          .textContent.includes(legend);
      const file = new DataTransfer();
      file.items.add(
        new File([JSON.stringify(snapshot)], `${name}.json`, {
          type: "application/json",
        }),
      );
      const picker = document.querySelector("#open-view");
      picker.files = file.files;
      picker.dispatchEvent(new Event("change"));
      const reopened = await diagram.replace(interfaceSnapshot);
      return {
        snapshot,
        interfaceSnapshot,
        molecularSvg,
        interfaceSvg,
        mol,
        figureLegend: !!retainsLegend(exported) && !!retainsLegend(interfaced),
        reopenedDiagram:
          reopened.status === "accepted" &&
          JSON.stringify(diagram.exportSnapshot()) ===
            JSON.stringify(interfaceSnapshot) &&
          !!mount.querySelector(bondGeometry),
        previousGeneration: loaded.accepted.scene.generation,
      };
    },
    marker,
  );
  check(
    `${marker.name}_figures_keep_visible_mark_and_explain_stereo`,
    data.figureLegend,
  );
  check(
    `${marker.name}_native_interface_reopens_exact_contact_and_fragment`,
    data.reopenedDiagram,
  );
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent === "Saved view opened.",
  );
  check(
    `${marker.name}_saved_view_opens_without_reusing_selection_or_owner_exports`,
    await page.evaluate(({ snapshot, previousGeneration }) => {
      const { view } = molecularImport;
      const { accepted, selection } = view.state;
      return (
        accepted.scene.generation > previousGeneration &&
        !selection &&
        !accepted.chemicalExports &&
        JSON.stringify(view.exportSnapshot()) === JSON.stringify(snapshot)
      );
    }, data),
  );
  if (marker.assignment) {
    await pickMarker("#drawing > svg");
    await pickMarker("#stereo-interface > svg");
    check(
      `${marker.name}_reopened_views_expose_the_same_assigned_bond`,
      await page.evaluate(({ bondId, assignment, description }) => {
        const { view } = molecularImport;
        const { diagram, mount } = stereoReceiving;
        const molecular = view.state.selection;
        const interaction = diagram.state.selection;
        return (
          molecular?.kind === "bond" &&
          molecular.semanticId === bondId &&
          view.inspectSelection(molecular).semantic.assignedDoubleStereo ===
            assignment &&
          interaction?.kind === "molecular" &&
          interaction.parentIndex === 0 &&
          interaction.molecular.kind === "bond" &&
          interaction.molecular.semanticId === bondId &&
          !!mount
            .querySelector("svg > desc[data-selection-target]")
            ?.textContent.includes(description)
        );
      }, marker),
    );
  }
  const nested = await send("Runtime.evaluate", {
    expression: `(() => {
      const { diagram, mount } = stereoReceiving;
      const { scene, document: prepared } = diagram.state.accepted;
      return (${captureMolecularDrawing.toString()})(scene.fragments[0].scene, mount.querySelector('svg[data-parent-index="0"]'), prepared.parents[0].molecule, ${JSON.stringify(marker.referenceSmiles)}, ${JSON.stringify(marker.name)});
    })()`,
    returnByValue: true,
  });
  check(
    `${marker.name}_nested_geometry_is_received_from_live_dom`,
    !nested.exceptionDetails && !!nested.result.value,
  );
  writeFileSync(
    join(output, `${marker.name}.json`),
    JSON.stringify({ ...data, nested: nested.result.value }) + "\n",
  );
  await page.evaluate(() => {
    const { diagram, mount } = stereoReceiving;
    diagram.dispose();
    mount.remove();
    delete window.stereoReceiving;
  });
}

const inputs = process.argv.slice(2);
const refusals = inputs.at(-1) === "--review-refusals";
if (refusals) inputs.pop();
const run = refusals ? receiveReviewRefusals : receive;
const [mode, site, output, sabueso] = inputs;
let receipt;
if (mode === "qt") {
  receipt = await receiveQtExample({
    site,
    sabueso,
    output,
    scope: kind,
    receive: (context) =>
      run(context, (method, params) => context.page.send(method, params)),
  });
} else if (mode === "chromium" && site && output) {
  receipt = await withLoopbackExample(site, (url) =>
    receiveBrowserExample({
      site,
      output,
      kind,
      loopbackUrl: url,
      receive: async (context) => {
        context.check(
          "foreign_origin_refuses",
          (
            await fetch(new URL("./prepare", url), {
              method: "POST",
              headers: { Origin: "https://invalid.example" },
            })
          ).status === 403,
        );
        const cdp = await context.page.context().newCDPSession(context.page);
        await run(context, (method, params) => cdp.send(method, params));
      },
    }),
  );
} else {
  throw Error(
    "Supply chromium or qt, staged site, new evidence directory and Qt checkout if applicable.",
  );
}
console.log(
  `Received ${Object.keys(receipt.checks).length} live source import checks.`,
);
