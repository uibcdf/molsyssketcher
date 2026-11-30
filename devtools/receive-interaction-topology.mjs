import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { captureMolecularDrawing } from "./svg-drawing.mjs";

const [mode, site, output, sabueso] = process.argv.slice(2);
if (!["chromium", "qt"].includes(mode) || !site || !output)
  throw Error(
    "Supply the host, staged gallery, evidence path and Qt checkout when applicable.",
  );
const { cases } = JSON.parse(readFileSync(join(site, "diagrams.json"), "utf8"));

async function receive({ page, check, output, receipt }, send) {
  const casesReceived = [];
  const deuteriumRoles = [];
  async function press(key, code, vk) {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key,
        code,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      });
  }
  async function click({ x, y }) {
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
  }
  await page.waitForFunction(
    () => !!window.interactionExample?.view?.state.accepted,
  );
  for (const { id, input, references } of cases) {
    await page.evaluate((id) => {
      const picker = document.querySelector("#case");
      picker.value = id;
      picker.dispatchEvent(new Event("change"));
    }, id);
    await page.waitForFunction(
      (id) => interactionExample.view.state.accepted?.document.id === id,
      id,
    );
    await page.evaluate(() => {
      const root = document.querySelector("#diagram > svg");
      root.scrollIntoView({ block: "center" });
      root.focus({ preventScroll: true });
    });
    await press("ArrowRight", "ArrowRight", 39);
    await press("Enter", "Enter", 13);
    const expected = input.page.native.page.occurrence_indices;
    check(
      `trusted_observation_${id}`,
      await page.evaluate((expected) => {
        const { view } = interactionExample;
        if (!expected.length)
          return (
            !view.state.selection &&
            view.inspect().pagination.status === "evaluated-empty"
          );
        const pick = view.state.selection;
        return (
          pick?.kind === "observation" &&
          pick.native.memberships.length > 0 &&
          pick.native.memberships.every(
            ({ occurrenceIndex }) => occurrenceIndex === expected[0],
          ) &&
          document
            .querySelector("#inspection")
            .textContent.includes(
              `Native occurrence ${expected[0]} measurements`,
            )
        );
      }, expected),
    );
    if (expected.length) {
      for (const _ of expected) await press("ArrowRight", "ArrowRight", 39);
      await press("Enter", "Enter", 13);
      check(
        `trusted_first_role_${id}`,
        await page.evaluate(() => {
          const { view } = interactionExample;
          const pick = view.state.selection;
          const expected = view.inspect().observations[0].participants[0];
          return (
            pick?.kind === "participant" &&
            pick.member.occurrenceIndex === expected.occurrenceIndex &&
            pick.member.role === expected.role &&
            JSON.stringify(pick.member.atoms) === JSON.stringify(expected.atoms)
          );
        }),
      );
    }
    if (id.startsWith("cation-pi-contact-")) {
      await press("ArrowRight", "ArrowRight", 39);
      await press("Enter", "Enter", 13);
      check(
        `trusted_aromatic_ring_and_cation_pi_symbol_${id}`,
        await page.evaluate(() => {
          const { view } = interactionExample;
          const selected = view.state.selection;
          const [observation] = view.inspect().observations;
          const charge = observation.measurements.find(
            ({ field }) => field === "cation_charge",
          );
          return (
            selected?.member?.role === "ring" &&
            selected.member.atoms
              .map(({ sourceIndex }) => sourceIndex)
              .join() === "4,5,6,7,8,9" &&
            observation.participants[0].atoms
              .map(({ sourceIndex }) => sourceIndex)
              .join() === "0,1,2,3" &&
            charge?.value === 1 &&
            charge.unit === "e" &&
            !!document.querySelector(
              '#diagram [data-interaction-symbol="cation_pi"]',
            ) &&
            view.exportFigureSvg().includes("Cation–π contact")
          );
        }),
      );
    }
    const deposited = id.startsWith("4g0c-water-bridge-");
    const isotopes = deposited
      ? [
          ["leg_1_hydrogen", 4394],
          ["leg_2_hydrogen", 4076],
        ]
      : [["leg_2_hydrogen", 2]];
    if (deposited || id.startsWith("one-water-deuterated-")) {
      const reopened = await page.evaluate(() => {
        const { view } = interactionExample;
        const before = view.exportSnapshot();
        const file = new DataTransfer();
        file.items.add(
          new File([JSON.stringify(before)], "water-isotope.json"),
        );
        const picker = document.querySelector("#open-snapshot");
        picker.files = file.files;
        picker.dispatchEvent(new Event("change"));
        return before;
      });
      await page.waitForFunction(() =>
        document
          .querySelector("#status")
          .textContent.startsWith("Saved diagram reopened"),
      );
      check(
        `exact_file_reopen_${id}`,
        await page.evaluate(
          (before) =>
            JSON.stringify(interactionExample.view.exportSnapshot()) ===
            JSON.stringify(before),
          reopened,
        ),
      );
      if (deposited) {
        check(
          `native_water_bridge_scope_${id}`,
          await page.evaluate(() => {
            const { view } = interactionExample;
            const scene = view.state.accepted.scene;
            view.setSelection(scene.groups[0].id, scene.generation);
            const pick = view.state.selection;
            const result = view.inspect();
            const [observation] = result.observations;
            const boundary =
              scene.document.parents[2].summary.provenance.boundary;
            return (
              result.observations.length === 1 &&
              observation.participants
                .flatMap(({ atoms }) =>
                  atoms.map(({ sourceIndex }) => sourceIndex),
                )
                .join() === "4392,4394,3050,4066,4076,4392" &&
              observation.measurements.length === 10 &&
              result.parameters.pbc === false &&
              boundary.peptide_continuations.length === 2 &&
              pick.kind === "group" &&
              pick.visibleMemberships
                .map(({ participantIndex }) => participantIndex)
                .join() === "0,1,5"
            );
          }),
        );
        const roles = await page.evaluate(() => {
          const { view } = interactionExample;
          document
            .querySelector("#diagram > svg")
            .focus({ preventScroll: true });
          return view.state.accepted.scene.incidences.map(({ id, member }) => ({
            id,
            role: member.role,
          }));
        });
        await press("ArrowRight", "ArrowRight", 39);
        const isotopeSources = new Map(isotopes);
        for (const { id: incidenceId, role } of roles) {
          await press("ArrowRight", "ArrowRight", 39);
          await press("Enter", "Enter", 13);
          check(
            `exact_keyboard_role_${id}_${role}`,
            await page.evaluate((id) => {
              const { selection } = interactionExample.view.state;
              const focus = document.querySelector(
                `[data-layer="diagram-focus"] > polyline[data-incidence-id="${CSS.escape(id)}"]`,
              );
              return selection?.visualId === id && !!focus;
            }, incidenceId),
          );
          check(
            `exact_clear_role_outlines_${id}_${role}`,
            await page.evaluate((incidenceId) => {
              const { view } = interactionExample;
              const { scene } = view.state.accepted;
              const incidence = scene.incidences.find(
                ({ id }) => id === incidenceId,
              );
              const root = document.querySelector("#diagram > svg");
              const staticMarks = root.querySelector(
                `[data-layer="participant-anchors"] > [data-incidence-id="${CSS.escape(incidenceId)}"]`,
              );
              const selected = root.querySelector(
                '[data-layer="diagram-selection"]',
              );
              const focused = root.querySelector(
                '[data-layer="diagram-focus"]',
              );
              return incidence.member.atoms.every(({ parentIndex, atomId }) => {
                const fragment = scene.fragments.find(
                  (f) => f.parentIndex === parentIndex,
                );
                const marker = `[data-atom-outline="${CSS.escape(atomId)}"][data-parent-index="${parentIndex}"]`;
                const marks = [staticMarks, selected, focused].map((layer) =>
                  layer.querySelector(marker),
                );
                if (fragment.summary)
                  return (
                    marks.every((mark) => !mark) &&
                    !!selected.querySelector(
                      `[data-summary-parent-index="${parentIndex}"]`,
                    )
                  );
                const glyphs = [
                  ...root.querySelectorAll(
                    `svg[data-parent-index="${parentIndex}"] text[data-atom-id="${CSS.escape(atomId)}"]`,
                  ),
                ];
                return marks.every((mark) => {
                  if (!mark) return false;
                  if (!glyphs.length) return mark.localName === "circle";
                  const outline = mark.getBoundingClientRect();
                  const scale = mark.getScreenCTM().a;
                  const stroke =
                    (Number(mark.getAttribute("stroke-width")) * scale) / 2;
                  return (
                    mark.localName === "rect" &&
                    glyphs.every((glyph) => {
                      const box = glyph.getBoundingClientRect();
                      return (
                        box.x > outline.x + stroke &&
                        box.y > outline.y + stroke &&
                        box.right < outline.right - stroke &&
                        box.bottom < outline.bottom - stroke
                      );
                    })
                  );
                });
              });
            }, incidenceId),
          );
          if (isotopeSources.has(role)) {
            const isotope = await page.evaluate(() => {
              const { selection } = interactionExample.view.state;
              const root = document.querySelector("#diagram > svg");
              const focused = root.querySelector("desc[data-keyboard-target]");
              const selected = root.querySelector(
                "desc[data-selection-target]",
              );
              const descriptions = root
                .getAttribute("aria-describedby")
                .split(" ");
              return {
                source: selection.member.atoms[0].sourceIndex,
                focus: focused.textContent,
                selection: selected.textContent,
                described:
                  descriptions.includes(focused.id) &&
                  descriptions.includes(selected.id),
              };
            });
            deuteriumRoles.push({ caseId: id, role, ...isotope });
            receipt.deuteriumRoles = deuteriumRoles;
            check(
              `keyboard_role_keeps_the_declared_isotope_${id}_${role}`,
              isotope.source === isotopeSources.get(role) &&
                isotope.described &&
                isotope.focus.includes("element H, isotope 2") &&
                isotope.selection.includes("element H, isotope 2"),
            );
          }
          if (role === "leg_1_hydrogen")
            await page.screenshot({
              path: join(output, `${id}-deuterium-role.png`),
            });
        }
        check(
          `complete_figure_paints_both_declared_isotopes_${id}`,
          await page.evaluate((expected) => {
            const { view } = interactionExample;
            const figure = new DOMParser().parseFromString(
              view.exportFigureSvg(),
              "image/svg+xml",
            );
            const metadata = JSON.parse(
              figure.querySelector("metadata").textContent,
            );
            const [observation] = metadata.inspection.observations;
            return expected.every(([role, source]) => {
              const [atom] = observation.participants.find(
                (member) => member.role === role,
              ).atoms;
              const glyphs = [
                ...figure.querySelectorAll(
                  `svg[data-parent-index="${atom.parentIndex}"] text[data-atom-id="${CSS.escape(atom.atomId)}"]`,
                ),
              ].map(({ textContent }) => textContent);
              return (
                atom.sourceIndex === source &&
                glyphs.includes("H") &&
                glyphs.includes("2")
              );
            });
          }, isotopes),
        );
      }
      const isotopePicks = isotopes.map(([role, expectedSource]) => ({
        role,
        expectedSource,
        transformed: false,
      }));
      if (deposited)
        isotopePicks.push({ ...isotopePicks[0], transformed: true });
      for (const { role, expectedSource, transformed } of isotopePicks) {
        const target = await page.evaluate(
          ({ role, transformed }) => {
            const { view } = interactionExample;
            const { participants } = view.inspect().observations[0];
            const { parentIndex, atomId, sourceIndex } = participants.find(
              (participant) => participant.role === role,
            ).atoms[0];
            const root = document.querySelector("#diagram > svg");
            root.scrollIntoView({ block: "center" });
            if (transformed)
              root.parentElement.style.transform =
                "rotate(19deg) skewX(7deg) scale(0.85)";
            const fragment = root.querySelector(
              `svg[data-parent-index="${parentIndex}"]`,
            );
            const glyphs = [
              ...fragment.querySelectorAll(`text[data-atom-id="${atomId}"]`),
            ];
            const box = glyphs[0].getBoundingClientRect();
            const matrix = root.getScreenCTM();
            return {
              atomId,
              parentIndex,
              sourceIndex,
              transformed: matrix.b !== 0 && matrix.c !== 0,
              paintedMass: glyphs.some(
                (glyph) =>
                  glyph.textContent === "2" && glyph.getBBox().width > 0,
              ),
              x: box.x + box.width / 2,
              y: box.y + box.height / 2,
            };
          },
          { role, transformed },
        );
        await click(target);
        check(
          `trusted_deuterium_${transformed ? "transformed_" : ""}pick_${id}_${role}`,
          await page.evaluate(
            ({
              atomId,
              parentIndex,
              sourceIndex,
              paintedMass,
              expectedSource,
              deposited,
            }) => {
              const pick = interactionExample.view.state.selection;
              const desc = document.querySelector(
                "#diagram > svg > desc[data-selection-target]",
              );
              const outline = document.querySelector(
                `[data-layer="diagram-selection"] > rect[data-atom-outline="${atomId}"][data-parent-index="${parentIndex}"]`,
              );
              return (
                sourceIndex === expectedSource &&
                paintedMass &&
                pick?.kind === "molecular" &&
                pick.parentIndex === parentIndex &&
                pick.molecular.kind === "atom" &&
                pick.molecular.semanticId === atomId &&
                desc?.textContent.includes("isotope 2") &&
                (!deposited || outline?.getBBox().width > 0)
              );
            },
            { ...target, expectedSource, deposited },
          ),
        );
        if (transformed) {
          check(`off_axis_viewport_${id}`, target.transformed);
          await page.evaluate(() =>
            document
              .querySelector("#diagram")
              .style.removeProperty("transform"),
          );
        }
      }
    }
    if (id === "4g0c-water-bridge-ligand-centered") {
      for (const [parentIndex, sourceIndex] of [
        [0, 4076],
        [1, 4394],
      ]) {
        const target = await page.evaluate(
          async ({ parentIndex, sourceIndex }) => {
            const { createMolecularSvgView } = await import(
              "./assets/share/molsyssketcher/dist/index.js"
            );
            const molecule =
              interactionExample.view.state.accepted.document.parents[
                parentIndex
              ].molecule;
            const atom = molecule.atoms.find(
              ({ atomMapNumber }) => atomMapNumber === sourceIndex + 1,
            );
            const host = document.createElement("div");
            host.id = "standalone-isotope-test";
            host.style.height = "360px";
            document.body.append(host);
            const view = createMolecularSvgView(host, {
              instanceId: "standalone-4g0c",
            });
            window.standaloneIsotopeView = view;
            await view.replace(molecule);
            const saved = JSON.stringify(view.exportSnapshot());
            const reopened = await view.replace(JSON.parse(saved));
            host.scrollIntoView({ block: "center" });
            const glyphs = [
              ...host.querySelectorAll(`text[data-atom-id="${atom.id}"]`),
            ];
            const glyph = glyphs.find(({ textContent }) => textContent === "2");
            const box = glyphs[0].getBoundingClientRect();
            return {
              exact:
                reopened.status === "accepted" &&
                JSON.stringify(view.exportSnapshot()) === saved,
              mass: atom.isotope === 2 && glyph?.getBBox().width > 0,
              atomId: atom.id,
              x: box.x + box.width / 2,
              y: box.y + box.height / 2,
            };
          },
          { parentIndex, sourceIndex },
        );
        await click(target);
        check(
          `standalone_molecular_view_4g0c_${sourceIndex}`,
          await page.evaluate(({ exact, mass, atomId }) => {
            const view = window.standaloneIsotopeView;
            const pick = view.state.selection;
            const received =
              exact &&
              mass &&
              pick?.kind === "atom" &&
              pick.semanticId === atomId;
            view.dispose();
            document.querySelector("#standalone-isotope-test").remove();
            delete window.standaloneIsotopeView;
            return received;
          }, target),
        );
      }
    }
    const result = await send("Runtime.evaluate", {
      expression: `(() => {
        const { view } = interactionExample;
        const { document: prepared, scene } = view.state.accepted;
        const root = document.querySelector("#diagram > svg");
        return {
          id: prepared.id,
          snapshot: view.exportSnapshot(),
          figure: view.exportFigureSvg(),
          observationCards: root.querySelectorAll('[data-observation-id]').length,
          paintedRoles: [...root.querySelectorAll('[data-layer="native-connections"] > [data-role]')].map(
            (path) => [path.dataset.role, Number(path.dataset.constituents)]),
          drawings: ${JSON.stringify(references)}.map(({ parentIndex, referenceSmiles }) =>
            (${captureMolecularDrawing.toString()})(scene.fragments.find((p) => p.parentIndex === parentIndex).scene,
              root.querySelector('svg[data-parent-index="' + parentIndex + '"]'),
              prepared.parents[parentIndex].molecule, referenceSmiles, prepared.id + '/parent-' + parentIndex)),
        };
      })()`,
      returnByValue: true,
    });
    const captured = result.result?.value;
    check(
      `complete_topology_${id}`,
      !result.exceptionDetails &&
        captured?.observationCards === expected.length &&
        captured.drawings.length === references.length &&
        !!captured.figure,
    );
    casesReceived.push(captured);
  }
  writeFileSync(
    join(output, "topology.json"),
    JSON.stringify(casesReceived) + "\n",
  );
}

if (mode === "qt")
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope: "Native participant inventory in the gallery",
    receive: (context) =>
      receive(context, context.page.send.bind(context.page)),
  });
else
  await receiveBrowserExample({
    site,
    output,
    kind: "interaction-navigation-example",
    receive: async (context) => {
      const session = await context.page.context().newCDPSession(context.page);
      try {
        await receive(context, session.send.bind(session));
      } finally {
        await session.detach();
      }
    },
  });
