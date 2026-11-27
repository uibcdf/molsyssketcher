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

async function receive({ page, check }, send) {
  const casesReceived = [];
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
