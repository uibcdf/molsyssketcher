import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const [mode, site, output, sabueso] = process.argv.slice(2);
const kind = "ligand-contact-example";
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply chromium or qt, the staged site, a new evidence directory and a Qt checkout when applicable.",
  );
const fixture = JSON.parse(readFileSync(join(site, "inputs.json")));

async function receive({ page, output, check }, send) {
  const drawings = [];
  await page.waitForFunction(() => !!window.ligandContacts);
  async function capture(
    id,
    selector = "#diagram",
    reference = fixture.ligandSmiles,
  ) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(() => {
        const {scene, document: diagram} = ligandContacts.view.state.accepted;
        const fragment = scene.fragments.find(({parentIndex}) => parentIndex === 0);
        const root = document.querySelector(${JSON.stringify(selector)} + ' svg[data-parent-index="0"]');
        return (${captureMolecularDrawing.toString()})(fragment.scene, root, diagram.parents[0].molecule, ${JSON.stringify(reference)}, ${JSON.stringify(id)});
      })()`,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw Error("Could not receive the native ligand SVG.");
    drawings.push(result.value);
  }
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
        node.scrollIntoView({ block: "center" });
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector),
    );
  }
  const waitPage = (id) =>
    page.waitForFunction(
      (id) =>
        ligandContacts.view.state.accepted?.document.id === id &&
        !document.querySelector("#observed-features").disabled,
      id,
    );
  const chooseCriterion = (value) =>
    page.evaluate((value) => {
      const select = document.querySelector("#scope");
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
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
  const lastDownload = () =>
    page.evaluate(async () => {
      const { name, type, text } = window.ligandDownloads.at(-1);
      return { name, type, text: await text };
    });
  await page.evaluate(() => {
    window.ligandDownloads = [];
    const createUrl = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const url = createUrl.call(URL, blob);
      window.ligandDownloads.push({ url, text: blob.text(), type: blob.type });
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      window.ligandDownloads.find(({ url }) => url === this.href).name =
        this.download;
    };
  });

  const precise = await page.evaluate(async () => {
    const { view } = ligandContacts;
    const api = await import("./assets/share/molsyssketcher/dist/index.js");
    const mount = document.createElement("section");
    mount.style.height = "220px";
    document.body.append(mount);
    const molecule = api.createMolecularSvgView(mount, {
      instanceId: "1iep-molecular-peer",
    });
    const base = await molecule.replace(
      view.state.accepted.document.parents[0].molecule,
    );
    if (base.status !== "accepted") return false;
    const report = view.inspect();
    window.molecularPeer = { molecule, base: base.accepted };
    return (
      report.pagination.total === 10 &&
      report.observations.length === 3 &&
      report.quantities.measureUnits.distance === "nm" &&
      report.producer.molsysmt &&
      document.querySelectorAll("#diagram svg[data-parent-index]").length ===
        1 &&
      document.querySelectorAll(
        '#diagram [data-parent-detail="source-summary"]',
      ).length === 2 &&
      report.parameters.classification === "geometric-proximity" &&
      report.parameters.reference.id === "1IEP" &&
      document.querySelector("#previous").disabled
    );
  });
  check(
    "public_prepared_ligand_and_exact_receptor_summary_only",
    precise === true,
  );
  if (fixture.pharmacophore) {
    check(
      "native_observed_marks_preserve_explicit_hydrogen_and_do_not_intercept_picks",
      await page.evaluate(
        ({ native, text }) => {
          const { view } = ligandContacts;
          const marks = [
            ...document.querySelectorAll("#diagram [data-feature-ordinal]"),
          ];
          const partial = marks.filter(
            ({ dataset }) => dataset.anchorCoverage === "partial",
          );
          return (
            view.inspectPharmacophore().nativeText === text &&
            JSON.stringify(view.inspectPharmacophore().native) ===
              JSON.stringify(native) &&
            marks.length === 13 &&
            partial.length === 3 &&
            partial.every(
              (mark) =>
                mark.dataset.featureFamily === "hb donor" &&
                mark.getAttribute("stroke-dasharray") === "2 2",
            ) &&
            marks[0].parentElement.getAttribute("pointer-events") === "none" &&
            marks[0].parentElement.closest("svg[data-parent-index]").dataset
              .parentIndex === "0"
          );
        },
        { native: fixture.pharmacophore, text: fixture.pharmacophoreText },
      ),
    );
    await control("#feature-panel summary");
    check(
      "feature_panel_reads_physical_center_direction_and_native_family_coverage",
      await page.evaluate(() => {
        const panel = document.querySelector("#feature-panel");
        const content = document.querySelector("#feature-detail").textContent;
        return (
          panel.open &&
          !panel.hidden &&
          content.includes("43 (no drawing atom)") &&
          content.includes("nanometer") &&
          content.includes("dimensionless") &&
          document
            .querySelector("#feature-coverage")
            .textContent.includes("negative charge · evaluated empty") &&
          document.querySelector("#feature").options.length === 13
        );
      }),
    );
    await control("#feature-panel summary");
  }
  await capture("1iep-page-0");
  const target = await page.evaluate(() => {
    const { view } = ligandContacts;
    const root = document.querySelector("#diagram > svg");
    root.scrollIntoView({ block: "center" });
    const incidence = view.state.accepted.scene.incidences.find(
      ({ member }) => member.role === "receptor_atom",
    );
    const { x, y } = new DOMPoint(
      incidence.row.x + incidence.row.width / 2,
      incidence.row.y + incidence.row.height / 2,
    ).matrixTransform(root.getScreenCTM());
    const atom = incidence.member.atoms[0];
    return {
      x,
      y,
      occurrenceIndex: incidence.member.occurrenceIndex,
      sourceIndex: atom.sourceIndex,
      atomId: atom.atomId,
    };
  });
  await click({ x: target.x, y: target.y });
  check(
    "trusted_pick_reads_exact_receptor_endpoint_and_physical_distance",
    await page.evaluate((expected) => {
      const { view } = ligandContacts;
      const pick = view.state.selection;
      const text = document.querySelector("#selection").textContent;
      return (
        pick?.member?.role === "receptor_atom" &&
        pick.member.occurrenceIndex === expected.occurrenceIndex &&
        pick.member.atoms[0].sourceIndex === expected.sourceIndex &&
        text.includes(expected.atomId) &&
        text.includes(`source index ${expected.sourceIndex}`) &&
        text.includes(" nm") &&
        !document.querySelector("#keep-contact").disabled
      );
    }, target),
  );
  await control("#keep-contact");
  check(
    "selected_contact_filters_whole_occurrence_and_preserves_native_scope",
    await page.evaluate(() => {
      const report = ligandContacts.view.inspect();
      return (
        report.display.visibleCount === 1 &&
        report.display.retainedCount === 3 &&
        report.pagination.total === 10 &&
        document.querySelector("#status").textContent.includes("1 shown")
      );
    }),
  );
  await control("#figure");
  const figure = await lastDownload();
  writeFileSync(join(output, "1iep-contacts.svg"), figure.text);
  check(
    "complete_svg_prints_cutoff_units_geometric_scope_and_retained_count",
    figure.type === "image/svg+xml" &&
      (await page.evaluate((text) => {
        const figure = new DOMParser().parseFromString(
          text,
          "image/svg+xml",
        ).documentElement;
        const captions = figure.querySelector(
          "[data-layer=figure-legend]",
        ).textContent;
        const mount = document.createElement("section");
        mount.id = "figure-probe";
        document.body.append(mount);
        mount.append(document.importNode(figure, true));
        return (
          captions.includes("Cutoff 0.32 nm") &&
          captions.includes("geometric proximity") &&
          captions.includes("Geometric contact") &&
          captions.includes("1 shown of 3 retained") &&
          captions.includes("10 in native query") &&
          !figure.querySelector("[tabindex], [data-selection-target]")
        );
      }, figure.text)),
  );
  await capture("1iep-complete-figure", "#figure-probe");
  if (fixture.pharmacophore)
    check(
      "figure_prints_feature_legend_and_preserves_full_owner_payload",
      await page.evaluate(
        ({ native, text }) => {
          const figure = document.querySelector("#figure-probe svg");
          const metadata = JSON.parse(
            figure.querySelector("metadata").textContent,
          );
          const legend = figure.querySelector(
            '[data-layer="figure-legend"]',
          ).textContent;
          return (
            metadata.pharmacophore.nativeText === text &&
            JSON.stringify(metadata.pharmacophore.native) ===
              JSON.stringify(native) &&
            figure.querySelectorAll("[data-feature-ordinal]").length === 13 &&
            legend.includes("PharmacophoreMT observed features") &&
            legend.includes("negative charge · evaluated empty") &&
            legend.includes("Tolerance is unavailable")
          );
        },
        { native: fixture.pharmacophore, text: fixture.pharmacophoreText },
      ),
    );
  await page.evaluate(() => document.querySelector("#figure-probe").remove());
  await control("#save");
  const filtered = await lastDownload();
  const snapshot = JSON.parse(filtered.text);
  check(
    "snapshot_retains_source_pins_filter_and_quantity_records",
    filtered.name === "1iep.interactions.json" &&
      snapshot.schemaVersion === (fixture.pharmacophore ? 5 : 3) &&
      snapshot.filter.occurrenceIndices.join() ===
        String(target.occurrenceIndex) &&
      snapshot.document.page.native.quantityRecords.distance !== undefined,
  );

  const { pages } = fixture.cases[0];
  const originalGeneration = await page.evaluate(
    () => ligandContacts.view.state.accepted.documentGeneration,
  );
  check(
    "rapid_page_buttons_admit_one_adjacent_window",
    await page.evaluate(() => {
      const { view } = ligandContacts;
      const button = document.querySelector("#next");
      button.click();
      const locked =
        button.disabled && view.state.operation.status === "pending";
      button.click();
      return locked;
    }),
  );
  await waitPage(pages[1].id);
  await control("#previous");
  await waitPage(pages[0].id);
  for (const [index, next] of pages.slice(1).entries()) {
    await control("#next");
    await waitPage(next.id);
    await capture(`1iep-page-${3 * (index + 1)}`);
    check(
      `next_page_${3 * (index + 1)}_keeps_native_query`,
      await page.evaluate(
        ({ id, occurrences }) => {
          const { view } = ligandContacts;
          const report = view.inspect();
          return (
            report.pagination.total === 10 &&
            report.display.visibleCount === occurrences.length &&
            report.documentId === id &&
            report.observations
              .map(({ occurrenceIndex }) => occurrenceIndex)
              .join() === occurrences.join() &&
            molecularPeer.molecule.state.accepted === molecularPeer.base
          );
        },
        {
          id: next.id,
          occurrences: next.input.page.native.page.occurrence_indices,
        },
      ),
    );
  }
  check(
    "last_page_and_previous_follow_exact_offsets",
    await page.evaluate(() => {
      const { view } = ligandContacts;
      return (
        document.querySelector("#next").disabled &&
        !document.querySelector("#previous").disabled &&
        view.inspect().pagination.offset === 9 &&
        view.inspect().partial
      );
    }),
  );
  await control("#previous");
  await waitPage(pages[2].id);
  check(
    "previous_page_restores_original_native_occurrences",
    await page.evaluate(
      () =>
        ligandContacts.view
          .inspect()
          .observations.map(({ occurrenceIndex }) => occurrenceIndex)
          .join() === "6,7,8",
    ),
  );

  await page.evaluate(() => {
    const selector = document.querySelector("#scope");
    selector.value = "0.2";
    selector.dispatchEvent(new Event("change"));
  });
  await waitPage(fixture.cases[1].pages[0].id);
  check(
    "evaluated_empty_keeps_the_ligand_and_exposes_its_distinct_cutoff",
    await page.evaluate(() => {
      const { view } = ligandContacts;
      return (
        view.inspect().pagination.status === "evaluated-empty" &&
        view.inspect().pagination.total === 0 &&
        view.state.accepted.scene.fragments.length === 1 &&
        view.state.accepted.scene.fragments[0].scene.atoms.length === 37 &&
        document
          .querySelector("#status")
          .textContent.includes("Evaluated without contacts") &&
        document.querySelector("#previous").disabled &&
        document.querySelector("#next").disabled
      );
    }),
  );
  if (fixture.pharmacophore)
    check(
      "evaluated_empty_contacts_preserve_observed_features_with_new_exact_page_binding",
      await page.evaluate(() => {
        const { view } = ligandContacts;
        const layer = view.inspectPharmacophore();
        return (
          layer.target.documentId === view.state.accepted.document.id &&
          layer.target.occurrenceIndices.length === 0 &&
          document.querySelectorAll("#diagram [data-feature-ordinal]")
            .length === 13
        );
      }),
    );
  await capture("1iep-evaluated-empty");
  await chooseFile("filtered-1iep.interactions.json", filtered.text);
  await waitPage(pages[0].id);
  check(
    "real_file_picker_reopens_filter_exact_science_and_new_live_generation",
    await page.evaluate(
      ({ saved, originalGeneration }) => {
        const { view } = ligandContacts;
        window.acceptedInput = {
          accepted: view.state.accepted,
          root: document.querySelector("#diagram > svg"),
        };
        return (
          JSON.stringify(view.exportSnapshot()) === saved.trim() &&
          view.state.accepted.documentGeneration > originalGeneration &&
          view.state.selection === null &&
          view.state.viewport.zoom === 1 &&
          molecularPeer.molecule.state.accepted === molecularPeer.base
        );
      },
      { saved: filtered.text, originalGeneration },
    ),
  );
  await capture("1iep-reopened");
  const broken = JSON.parse(filtered.text);
  broken.document.parents[1].summary.atomIds[0] = "foreign-atom";
  await chooseFile("broken.interactions.json", JSON.stringify(broken));
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "This diagram could not be opened.",
  );
  check(
    "misbound_saved_panel_and_wrong_query_leave_accepted_science_alive",
    await page.evaluate(async () => {
      const { view, cases } = ligandContacts;
      let refused = false;
      try {
        await view.replacePage(
          "next",
          view.state.accepted.documentGeneration,
          cases[1].pages[0].input,
        );
      } catch (error) {
        refused = error.code === "invalid-input";
      }
      return (
        refused &&
        view.state.accepted === window.acceptedInput.accepted &&
        document.querySelector("#diagram > svg") ===
          window.acceptedInput.root &&
        molecularPeer.molecule.state.accepted === molecularPeer.base
      );
    }),
  );
  await control("#clear-filter");
  check(
    "show_all_restores_the_page_without_recalculating_contacts",
    await page.evaluate(
      () =>
        ligandContacts.view.inspect().display.visibleCount === 3 &&
        ligandContacts.view.inspect().pagination.total === 10,
    ),
  );
  if (fixture.pharmacophore) {
    const stale = JSON.parse(filtered.text);
    stale.pharmacophore.target.pageOffset = 3;
    await chooseFile(
      "misbound-observed.interactions.json",
      JSON.stringify(stale),
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent ===
        "This diagram could not be opened.",
    );
    check(
      "misbound_feature_file_keeps_current_inventory_and_marks",
      await page.evaluate(() => {
        const { view } = ligandContacts;
        return (
          view.inspectPharmacophore().target.pageOffset === 0 &&
          view.inspect().display.visibleCount === 3 &&
          document.querySelectorAll("#diagram [data-feature-ordinal]")
            .length === 13
        );
      }),
    );
    await control("#observed-features");
    check(
      "feature_toggle_clears_inventory_and_marks_without_replacing_the_diagram",
      await page.evaluate(() => {
        const { view } = ligandContacts;
        return (
          view.inspectPharmacophore() === null &&
          document.querySelector("#feature-panel").hidden &&
          !document.querySelector("#diagram [data-feature-ordinal]") &&
          view.exportSnapshot().schemaVersion === 3 &&
          view.inspect().display.visibleCount === 3
        );
      }),
    );
    await control("#observed-features");
  }
  if (fixture.pharmacophoreHypothesis) {
    async function option(selector, value) {
      await page.evaluate(
        ({ selector, value }) => {
          const input = document.querySelector(selector);
          if (input.disabled)
            throw Error("Expected an enabled select control.");
          input.value = value;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        },
        { selector, value },
      );
    }
    await page.evaluate(() => {
      window.beforeHypothesis = ligandContacts.view.state.accepted;
    });
    await option("#feature-mode", "hypothesis");
    check(
      "reference_hypothesis_display_keeps_the_diagram_and_switches_the_glyph_grammar",
      await page.evaluate((text) => {
        const { view } = ligandContacts;
        const group = document.querySelector(
          '[data-pharmacophore-display="hypothesis"]',
        );
        return (
          view.state.accepted === window.beforeHypothesis &&
          view.inspectPharmacophore().hypothesis.nativeText === text &&
          group.querySelectorAll("[data-feature-ordinal]").length === 13 &&
          group.querySelectorAll('[data-anchor-coverage="partial"]').length ===
            3 &&
          !document.querySelector('[data-pharmacophore-display="observed"]') &&
          document
            .querySelector("#feature-title")
            .textContent.includes("reference hypothesis")
        );
      }, fixture.pharmacophoreHypothesis.nativeText),
    );
    await control("#feature-panel summary");
    for (const [ordinal, name, expected] of [
      ["0", "donor", "25° · directed donor vector"],
      ["8", "ring", "25° · unoriented ring normal"],
      ["3", "acceptor", "No orientation constraint"],
    ]) {
      await option("#feature", ordinal);
      check(
        `hypothesis_${name}_exposes_the_applicable_positional_and_angular_criteria`,
        await page.evaluate((expected) => {
          const detail = document.querySelector("#feature-detail").textContent;
          return (
            detail.includes("0.12 nm") &&
            detail.includes(expected) &&
            detail.includes("Model orientation") ===
              (expected !== "No orientation constraint") &&
            detail.includes("EssentialYes") &&
            detail.includes("Weight1")
          );
        }, expected),
      );
    }
    await control("#feature-panel summary");
    await option("#scope", "0.2");
    await waitPage(fixture.cases[1].pages[0].id);
    check(
      "hypothesis_survives_evaluated_empty_contacts_with_exact_new_page_target",
      await page.evaluate((payload) => {
        const { view } = ligandContacts;
        const layer = view.inspectPharmacophore();
        return (
          layer.display === "hypothesis" &&
          layer.hypothesis.sourcePayloadSha256 === payload &&
          layer.target.occurrenceIndices.length === 0 &&
          view.inspect().pagination.status === "evaluated-empty"
        );
      }, fixture.pharmacophoreHypothesis.sourcePayloadSha256),
    );
    await option("#scope", "0.32");
    await waitPage(pages[0].id);
    await control("#figure");
    const hypothesizedFigure = await lastDownload();
    writeFileSync(join(output, "1iep-hypothesis.svg"), hypothesizedFigure.text);
    check(
      "hypothesis_figure_prints_distinct_constraints_and_keeps_original_owner_model",
      await page.evaluate(
        ({ figure, hypothesis }) => {
          const svg = new DOMParser().parseFromString(figure, "image/svg+xml");
          const metadata = JSON.parse(
            svg.querySelector("metadata").textContent,
          );
          const legend = svg.querySelector(
            '[data-layer="figure-legend"]',
          ).textContent;
          const mount = document.createElement("section");
          mount.id = "hypothesis-figure-probe";
          mount.append(document.importNode(svg.documentElement, true));
          document.body.append(mount);
          return (
            metadata.pharmacophore.display === "hypothesis" &&
            metadata.pharmacophore.hypothesis.nativeText ===
              hypothesis.nativeText &&
            metadata.pharmacophore.hypothesis.directionTolerance.record
              .digest === hypothesis.directionTolerance.record.digest &&
            svg.querySelectorAll('[data-layer="hypothesis-sites"] path')
              .length === 13 &&
            legend.includes("Positional radii · 0.12 nm") &&
            legend.includes(
              "25° for directed donor vectors and unoriented ring normals",
            )
          );
        },
        {
          figure: hypothesizedFigure.text,
          hypothesis: fixture.pharmacophoreHypothesis,
        },
      ),
    );
    await capture(
      "1iep-complete-hypothesis-figure",
      "#hypothesis-figure-probe",
    );
    await page.evaluate(() =>
      document.querySelector("#hypothesis-figure-probe").remove(),
    );
    await control("#save");
    const savedHypothesis = await lastDownload();
    await option("#feature-mode", "observed");
    await chooseFile("1iep-hypothesis.interactions.json", savedHypothesis.text);
    await page.waitForFunction(
      () =>
        ligandContacts.view.inspectPharmacophore()?.display === "hypothesis",
    );
    check(
      "hypothesis_save_and_open_preserve_mode_raw_model_and_separate_molecular_view",
      await page.evaluate((saved) => {
        const { view } = ligandContacts;
        window.reopenedHypothesis = document.querySelector("#diagram > svg");
        return (
          JSON.stringify(view.exportSnapshot()) === saved.trim() &&
          document.querySelector("#feature-mode").value === "hypothesis" &&
          molecularPeer.molecule.state.accepted === molecularPeer.base
        );
      }, savedHypothesis.text),
    );
    await capture("1iep-reopened-hypothesis");
    const mismatch = JSON.parse(savedHypothesis.text);
    mismatch.pharmacophore.hypothesis.sourcePayloadSha256 = "a".repeat(64);
    await chooseFile(
      "misbound-hypothesis.interactions.json",
      JSON.stringify(mismatch),
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent ===
        "This diagram could not be opened.",
    );
    check(
      "hypothesis_source_mismatch_refuses_without_retiring_the_accepted_figure",
      await page.evaluate(() => {
        const { view } = ligandContacts;
        return (
          document.querySelector("#diagram > svg") ===
            window.reopenedHypothesis &&
          view.inspectPharmacophore().display === "hypothesis" &&
          document.querySelectorAll('[data-layer="hypothesis-sites"] path')
            .length === 13
        );
      }),
    );
  }
  if (fixture.classifiedCases?.length) {
    const [classified, evaluatedEmpty] = fixture.classifiedCases;
    await chooseCriterion("baker-hubbard:0.25");
    await waitPage(classified.pages[0].id);
    check(
      "native_classified_page_retains_ligand_hydrogens_roles_and_the_connectivity_premise",
      await page.evaluate(() => {
        const { view } = ligandContacts;
        const result = view.inspect();
        return (
          result.pagination.total === 5 &&
          result.observations.length === 3 &&
          view.state.accepted.document.parents[0].molecule.atoms.length ===
            69 &&
          result.observations.every(
            ({ participants }) =>
              participants.map(({ role }) => role).join() ===
              "donor,hydrogen,acceptor",
          ) &&
          document
            .querySelector("#criterion")
            .textContent.includes("H–A < 0.25 nm") &&
          document
            .querySelector("#criterion")
            .textContent.includes("supplied connectivity assumed complete")
        );
      }),
    );
    const hydrogen = await page.evaluate(() => {
      const scene = ligandContacts.view.state.accepted.scene;
      const row = scene.incidences.find(
        ({ member }) => member.role === "hydrogen",
      ).row;
      const root = document.querySelector("#diagram > svg");
      root.scrollIntoView({ block: "center" });
      const point = new DOMPoint(
        row.x + row.width / 2,
        row.y + row.height / 2,
      ).matrixTransform(root.getScreenCTM());
      return { x: point.x, y: point.y };
    });
    await click(hydrogen);
    check(
      "trusted_hydrogen_role_pick_exposes_source_index_distance_and_angle",
      await page.evaluate(() => {
        const pick = ligandContacts.view.state.selection;
        const text = document.querySelector("#selection").textContent;
        return (
          pick.member?.role === "hydrogen" &&
          text.includes("source index 43") &&
          text.includes("hydrogen acceptor distance") &&
          text.includes("dha angle") &&
          text.includes("radians")
        );
      }),
    );
    await control("#next");
    await waitPage(classified.pages[1].id);
    check(
      "second_hydrogen_bond_page_retains_ligand_as_acceptor_and_exact_receptor_hydrogen",
      await page.evaluate(() => {
        const result = ligandContacts.view.inspect();
        return (
          result.pagination.offset === 3 &&
          result.observations.length === 2 &&
          result.observations.every(
            ({ participants }) =>
              participants.find(({ role }) => role === "hydrogen").atoms[0]
                .sourceIndex >= 69 &&
              participants.find(({ role }) => role === "acceptor").atoms[0]
                .parentIndex === 0,
          )
        );
      }),
    );
    await control("#figure");
    const figure = await lastDownload();
    writeFileSync(join(output, "1iep-hydrogen-bonds.svg"), figure.text);
    await page.evaluate((text) => {
      const node = new DOMParser().parseFromString(text, "image/svg+xml");
      const probe = document.createElement("section");
      probe.id = "classified-figure";
      probe.append(document.importNode(node.documentElement, true));
      document.body.append(probe);
    }, figure.text);
    await capture(
      "1iep-complete-classified-figure",
      "#classified-figure",
      fixture.classifiedLigandSmiles,
    );
    await page.evaluate(() =>
      document.querySelector("#classified-figure").remove(),
    );
    check(
      "classified_figure_prints_native_cutoffs_and_keeps_original_sealed_columns",
      await page.evaluate((text) => {
        const root = new DOMParser().parseFromString(text, "image/svg+xml");
        const metadata = JSON.parse(root.querySelector("metadata").textContent);
        const legend = root.querySelector(
          '[data-layer="figure-legend"]',
        ).textContent;
        return (
          legend.includes("Baker–Hubbard") &&
          legend.includes("D–H–A >") &&
          legend.includes("Hydrogen bond") &&
          metadata.inspection.quantities.recordsText ===
            ligandContacts.view.state.accepted.document.page.native
              .quantityRecordsText
        );
      }, figure.text),
    );
    await control("#save");
    const file = await lastDownload();
    await chooseCriterion("baker-hubbard:0.1");
    await waitPage(evaluatedEmpty.pages[0].id);
    check(
      "stricter_hydrogen_bond_query_is_evaluated_empty_with_the_same_prepared_ligand",
      await page.evaluate(
        () =>
          ligandContacts.view.inspect().pagination.status ===
            "evaluated-empty" &&
          document
            .querySelector("#status")
            .textContent.includes("Evaluated without hydrogen bonds") &&
          ligandContacts.view.state.accepted.document.parents[0].molecule.atoms
            .length === 69,
      ),
    );
    await chooseFile("1iep-hydrogen-bonds.interactions.json", file.text);
    await waitPage(classified.pages[1].id);
    check(
      "classified_file_reopens_exact_scope_without_replacing_the_molecular_peer",
      await page.evaluate(
        (text) =>
          JSON.stringify(ligandContacts.view.exportSnapshot()) ===
            text.trim() &&
          molecularPeer.molecule.state.accepted === molecularPeer.base,
        file.text,
      ),
    );
  }
  if (fixture.aromaticCase) {
    const [{ id, input }] = fixture.aromaticCase.pages;
    const fileStem = "1iep-aromatic-ring-contact";
    if (fixture.pharmacophore) {
      await chooseCriterion("0.32");
      await waitPage(fixture.cases[0].pages[0].id);
      await page.evaluate(() => {
        const input = document.querySelector("#observed-features");
        if (!input.checked) input.click();
      });
      check(
        "observed_features_are_live_on_the_original_ligand_before_aromatic_replacement",
        await page.evaluate(() => !!ligandContacts.view.inspectPharmacophore()),
      );
    }
    await chooseCriterion("aromatic-contact");
    await waitPage(id);
    check(
      "aromatic_profile_retains_the_full_native_source_axis_and_distinct_ring_roles",
      await page.evaluate(
        ({ native, reference }) => {
          const { view } = ligandContacts;
          const current = view.state.accepted;
          const { observations, pagination, analysis } = view.inspect();
          const [ringContact] = observations;
          const paths = document.querySelectorAll("#diagram [data-role]");
          const summary = document.querySelector(
            '#diagram [data-parent-detail="source-summary"]',
          );
          const criterion = document.querySelector("#criterion").textContent;
          return (
            JSON.stringify(current.document.page.native) ===
              JSON.stringify(native) &&
            JSON.stringify(analysis) === JSON.stringify(reference) &&
            current.document.parents[0].molecule.atoms.length === 69 &&
            native.page.atom_source_indices.length === 4481 &&
            pagination.total === 1 &&
            observations.length === 1 &&
            ringContact.evidence ===
              "declared_aromatic_edge_to_face_geometry" &&
            ringContact.participants.map(({ role }) => role).join() ===
              "ring_a,ring_b" &&
            ringContact.participants
              .flatMap(({ atoms }) =>
                atoms.map(({ sourceIndex }) => sourceIndex),
              )
              .join() === native.page.participant_atoms.join() &&
            paths.length === 2 &&
            [...paths].every(({ dataset }) => dataset.constituents === "6") &&
            summary?.textContent.includes("TYR 253") &&
            criterion.includes("centroid distance ≤ 0.55 nm") &&
            criterion.includes("parallel or edge-to-face") &&
            criterion.includes("supplied connectivity assumed complete") &&
            !view.inspectPharmacophore() &&
            document.querySelector("#feature-control").hidden &&
            molecularPeer.molecule.state.accepted === molecularPeer.base
          );
        },
        { native: input.page.native, reference: input.page.analysis },
      ),
    );
    for (const role of ["ring_a", "ring_b"]) {
      const point = await page.evaluate((role) => {
        const { scene } = ligandContacts.view.state.accepted;
        const { row } = scene.incidences.find(
          ({ member }) => member.role === role,
        );
        const root = document.querySelector("#diagram > svg");
        root.scrollIntoView({ block: "center" });
        const point = new DOMPoint(
          row.x + row.width / 2,
          row.y + row.height / 2,
        ).matrixTransform(root.getScreenCTM());
        return { x: point.x, y: point.y };
      }, role);
      await click(point);
      check(
        `trusted_${role}_selection_preserves_each_constituent_and_native_units`,
        await page.evaluate((role) => {
          const { member } = ligandContacts.view.state.selection;
          const selection = document.querySelector("#selection").textContent;
          return (
            member?.role === role &&
            member.atoms.length === 6 &&
            member.atoms.every(({ sourceIndex }) =>
              selection.includes(`source index ${sourceIndex}`),
            ) &&
            selection.includes("distance 0.5001547677136216 nm") &&
            selection.includes("plane angle") &&
            selection.includes("radians")
          );
        }, role),
      );
    }
    await control("#figure");
    const figure = await lastDownload();
    writeFileSync(join(output, figure.name), figure.text);
    check(
      "aromatic_figure_prints_the_native_criterion_and_retains_all_eight_columns",
      await page.evaluate(
        ({ text, native }) => {
          const root = new DOMParser().parseFromString(text, "image/svg+xml");
          const { inspection } = JSON.parse(
            root.querySelector("metadata").textContent,
          );
          const legend = root.querySelector(
            '[data-layer="figure-legend"]',
          ).textContent;
          const drawing = document.createElement("section");
          drawing.id = "aromatic-figure";
          drawing.append(document.importNode(root.documentElement, true));
          document.body.append(drawing);
          return (
            legend.includes("centroid distance ≤ 0.55 nm") &&
            legend.includes("offset limit 0.2 nm") &&
            legend.includes("planarity limit 0.02 nm") &&
            inspection.observations[0].measurements.length === 8 &&
            inspection.quantities.recordsText === native.quantityRecordsText
          );
        },
        { text: figure.text, native: input.page.native },
      ),
    );
    await capture(
      `${fileStem}-figure`,
      "#aromatic-figure",
      fixture.aromaticCase.ligandSmiles,
    );
    await page.evaluate(() =>
      document.querySelector("#aromatic-figure").remove(),
    );
    await control("#save");
    const file = await lastDownload();
    await chooseCriterion("0.2");
    await waitPage(fixture.cases[1].pages[0].id);
    await chooseFile(file.name, file.text);
    await waitPage(id);
    check(
      "aromatic_file_reopens_the_exact_analysis_after_independent_source_replacement",
      file.name === `${fileStem}.interactions.json` &&
        figure.name === `${fileStem}.svg` &&
        (await page.evaluate(
          (text) =>
            JSON.stringify(ligandContacts.view.exportSnapshot()) ===
              text.trim() &&
            document.querySelector("#scope").value === "aromatic-contact" &&
            molecularPeer.molecule.state.accepted === molecularPeer.base,
          file.text,
        )),
    );
  }
  await page.evaluate(() => document.querySelector("h1").scrollIntoView());
  await page.screenshot({ path: join(output, "ligand-contacts.png") });
  check(
    "diagram_disposal_keeps_the_independent_molecular_view",
    await page.evaluate(() => {
      ligandContacts.view.dispose();
      const independent =
        molecularPeer.molecule.state.accepted === molecularPeer.base &&
        ligandContacts.view.inspectPharmacophore() === null &&
        !document.querySelector("#diagram > svg");
      molecularPeer.molecule.dispose();
      return independent;
    }),
  );
  writeFileSync(join(output, "drawings.json"), JSON.stringify(drawings) + "\n");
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
  `Received ${Object.keys(receipt.checks).length} public ligand contact checks.`,
);
