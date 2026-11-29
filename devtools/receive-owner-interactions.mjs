import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receive({ page, check, output }, send) {
  await page.waitForFunction(
    () => !!window.investigationExample?.ownerReferences,
  );
  check(
    "independent_temporal_summary_retains_weights_coverages_and_roles",
    await page.evaluate(() => {
      const summary = document.querySelector("#temporal-summary");
      const tables = summary.querySelectorAll("table");
      const structures = [...tables[0].querySelectorAll("tbody tr")].map(
        (row) => [...row.cells].map((cell) => cell.textContent),
      );
      const relation = [...tables[1].querySelector("tbody tr").cells].map(
        (cell) => cell.textContent,
      );
      return (
        summary.textContent.includes("Aggregated across structures") &&
        JSON.stringify(structures) ===
          JSON.stringify([
            ["2", "18", "unevaluated", "50", "None"],
            ["0", "4", "with occurrences", "2", "0, 1"],
            ["1", "9", "evaluated empty", "1", "None"],
          ]) &&
        relation[1] === "donor [7] · hydrogen [8] · acceptor [12]" &&
        relation[3] === "1 / 2" &&
        relation[4] === "2 / 3"
      );
    }),
  );
  const pages = {};
  for (const [key, state, total] of [
    ["temporal-0", "evaluated", 2],
    ["temporal-1", "evaluated-empty", 0],
    ["temporal-2", "unevaluated", 0],
    ["1iep-cation-pi", "evaluated-empty", 0],
    ["1brs-ionic", "evaluated", 1],
  ]) {
    await page.evaluate((id) => {
      const selector = document.querySelector("#owner-page");
      selector.value = id;
      selector.dispatchEvent(new Event("change"));
    }, key);
    await page.waitForFunction((id) => {
      const { view, pages } = investigationExample.ownerReferences;
      return (
        !document.querySelector("#owner-page").disabled &&
        view.state.accepted.document.id === pages.get(id).id
      );
    }, key);
    const result = await page.evaluate(
      async ({ id, state, total }) => {
        const { view, pages } = investigationExample.ownerReferences;
        const original = pages.get(id);
        const accepted = view.state.accepted;
        const info = view.inspect();
        const snapshot = view.exportSnapshot();
        const exact =
          info.coverage === state &&
          info.pagination.total === total &&
          accepted.pageVerifiedByHost === true &&
          JSON.stringify(accepted.document) === JSON.stringify(original) &&
          JSON.stringify(snapshot.document) === JSON.stringify(original);
        const reopened =
          (await view.replace(snapshot)).status === "accepted" &&
          view.state.accepted.pageVerifiedByHost === true &&
          view.state.accepted.documentGeneration >
            accepted.documentGeneration &&
          JSON.stringify(view.exportSnapshot()) === JSON.stringify(snapshot);
        return { exact, reopened, snapshot, svg: view.exportFigureSvg() };
      },
      { id: key, state, total },
    );
    check(
      `${key}/actual_native_scope_and_verified_reopen`,
      result.exact && result.reopened,
    );
    pages[key] = { snapshot: result.snapshot, svg: result.svg };
  }
  check(
    "1brs_four_mapped_boundary_records_are_visible",
    await page.evaluate(() => {
      const list = document.querySelector("#owner-boundaries");
      const rows = [...list.children].map((element) => element.textContent);
      return (
        !list.hidden &&
        rows.length === 4 &&
        rows.every((line) => line.includes("order 1")) &&
        rows.filter((line) => line.includes("ARG A:83")).length === 2 &&
        rows.filter((line) => line.includes("ASP D:39")).length === 2
      );
    }),
  );
  const point = await page.evaluate(() => {
    const root = document.querySelector("#owner-drawing > svg");
    root.scrollIntoView({ block: "center" });
    const { view } = investigationExample.ownerReferences;
    const role = view.state.accepted.scene.incidences[0];
    const position = new DOMPoint(
      role.row.x + role.row.width / 2,
      role.row.y + role.row.height / 2,
    ).matrixTransform(root.getScreenCTM());
    return { x: position.x, y: position.y };
  });
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", {
      ...point,
      type,
      button: "left",
      buttons: type === "mousePressed" ? 1 : 0,
      clickCount: 1,
    });
  const exactRole = await page.evaluate(() => {
    const { view } = investigationExample.ownerReferences;
    const pick = view.state.selection;
    const observation = view.inspect().observations[0];
    return (
      pick?.kind === "participant" &&
      pick.member.role === "positive" &&
      pick.member.atoms.length === 4 &&
      observation.participants[1].atoms.length === 3 &&
      observation.measurements.some(
        ({ field, unit, value }) =>
          field === "distance" &&
          unit === "nm" &&
          value === 0.24972514891376116,
      )
    );
  });
  check(
    "trusted_ionic_role_pick_preserves_complete_constituents_and_distance",
    exactRole,
  );
  const summary = await page.evaluate(
    () => investigationExample.input.references["temporal-presence"].summary,
  );
  writeFileSync(
    join(output, "owner-references.json"),
    JSON.stringify({ summary, pages }) + "\n",
  );
}

const [mode, site, output, sabueso] = process.argv.slice(2);
const scope = "interaction-investigation-example";
if (mode === "chromium") {
  await withLoopbackExample(site, (loopbackUrl) =>
    receiveBrowserExample({
      site,
      output,
      kind: scope,
      loopbackUrl,
      receive: async (context) => {
        const cdp = await context.page.context().newCDPSession(context.page);
        await receive(context, (method, params) => cdp.send(method, params));
      },
    }),
  );
} else if (mode === "qt") {
  await receiveQtExample({
    site,
    output,
    sabueso,
    scope,
    receive: (context) =>
      receive(context, (method, params) => context.page.send(method, params)),
  });
} else
  throw Error(
    "Supply chromium or qt, staged site, new evidence directory and Qt checkout if applicable.",
  );
