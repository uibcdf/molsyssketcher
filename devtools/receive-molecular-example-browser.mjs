import { join } from "node:path";
import { receiveBrowserExample } from "./browser-example.mjs";
import { receiveMolecularAtomLayer } from "./receive-molecular-atom-layer.mjs";

const [site, output] = process.argv.slice(2);
const receipt = await receiveBrowserExample({
  site,
  output,
  kind: "molecular-source-example",
  receive: async ({ page, check }) => {
    await page.waitForFunction(() => !!window.molecularExample);
    const input = await page.evaluate(() => {
      const { view, binding } = molecularExample;
      const state = view.state.accepted;
      const svg = document.querySelector("#drawing svg");
      const atom = state.scene.atoms[0];
      const point = new DOMPoint(
        atom.position.x,
        atom.position.y,
      ).matrixTransform(svg.getScreenCTM());
      window.browserReceiving = { state };
      return {
        x: point.x,
        y: point.y,
        atom: atom.semanticId,
        bonds: svg.querySelectorAll("g[data-bond-id]").length,
        atoms: state.scene.atoms.length,
        source: binding.sourceSha256,
      };
    });
    check("retained_bts_counts", input.atoms === 17 && input.bonds === 18);
    await page.mouse.click(input.x, input.y);
    check(
      "actual_pointer_selects_exact_atom",
      await page.evaluate((id) => {
        const { view } = molecularExample;
        const pick = view.state.selection;
        if (pick?.kind !== "atom" || pick.semanticId !== id) return false;
        const inspection = view.inspectSelection(pick);
        return (
          inspection.semantic.id === id &&
          inspection.depiction.id === pick.displayId
        );
      }, input.atom),
    );
    await page.evaluate(() => {
      const { view } = molecularExample;
      browserReceiving.selection = JSON.stringify(view.state.selection);
      browserReceiving.camera = JSON.stringify(view.state.viewport);
    });
    await page.getByRole("button", { name: "Original declaration" }).click();
    check(
      "source_navigation_preserves_capture",
      await page.evaluate(
        (sha) =>
          !document.querySelector("#original").hidden &&
          document.querySelector("#capture").textContent.includes(sha),
        input.source,
      ),
    );
    await page
      .getByRole("button", { name: "Back to the same drawing" })
      .click();
    check(
      "back_preserves_drawing_selection_and_camera",
      await page.evaluate(() => {
        const { view } = molecularExample;
        return (
          !document.querySelector("#reading").hidden &&
          view.state.accepted === browserReceiving.state &&
          JSON.stringify(view.state.selection) === browserReceiving.selection &&
          JSON.stringify(view.state.viewport) === browserReceiving.camera
        );
      }),
    );
    await receiveMolecularAtomLayer(page, check, output);
    await page.screenshot({ path: join(output, "bts.png") });
    await page.evaluate(() => molecularExample.view.dispose());
    check(
      "view_disposed",
      await page.evaluate(
        () =>
          molecularExample.view.state.lifecycle === "disposed" &&
          !document.querySelector("#drawing svg"),
      ),
    );
  },
});
console.log(
  `Received ${Object.keys(receipt.checks).length} live molecular browser checks.`,
);
