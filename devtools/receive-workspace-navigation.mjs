import { join } from "node:path";
import { openInterfaceExample } from "./workspace-journeys.mjs";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";

const [site, output] = process.argv.slice(2);
if (!site || !output)
  throw Error("Supply the staged workspace and a new evidence directory.");

async function receive({ page, check }) {
  await page.waitForFunction(() => !!window.workspaceExample);
  if (await page.locator("#sample option[value='1brs-asp']").count()) {
    const viewport = page.viewportSize();
    await page
      .locator("#quick-start button")
      .filter({ hasText: "1BRS" })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Workspace opened.",
    );
    for (const width of [1366, 1140, 1139, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 768 });
      await page.waitForFunction(
        (width) =>
          document.querySelector("#workspace").dataset.layout ===
          (width >= 1024 ? "split" : "stacked"),
        width,
      );
      check(
        "legible_ionic_contact_and_automatic_layout_" + width,
        await page.evaluate(() => {
          const panel = document.querySelector(
            "[data-workspace-panel=interaction]",
          );
          const key = panel.querySelector(".diagram-key");
          const legend = panel.querySelector(".diagram-legend");
          const size = (tag) => parseFloat(getComputedStyle(tag).fontSize);
          const drawing = panel
            .querySelector(":scope > svg")
            .getBoundingClientRect();
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            key.clientWidth > 0 &&
            legend.textContent.includes("Barnase · ARG A:83") &&
            legend.textContent.includes("Barstar · ASP D:39") &&
            key.textContent.includes("1 visible · 1 retained · 1 in query") &&
            key.querySelector("[data-quantity-scope]").innerText ===
              "Unverified" &&
            document
              .querySelector("#verification")
              .innerText.includes("page quantities unverified") &&
            size(key) >= 14 &&
            size(legend.querySelector("strong")) >= 15 &&
            (innerWidth !== 1366 || drawing.top + scrollY <= 340)
          );
        }),
      );
    }
    await page.setViewportSize(viewport);
    await page.reload();
  }
  await openInterfaceExample(page);
  const panels = ["molecular", "interaction"];
  const drawings = panels.map((panel) =>
    page.locator(`[data-workspace-panel=${panel}] > svg`),
  );
  const buttons = panels.map((panel) =>
    page.locator(`[data-workspace-panel=${panel}] [data-drawing-navigation]`),
  );
  const pressed = (index) => buttons[index].getAttribute("aria-pressed");
  const camera = (index) => drawings[index].getAttribute("viewBox");
  const selection = (index) =>
    page.evaluate(
      (panel) => workspaceExample.workspace.views[panel].state.selection,
      panels[index],
    );
  const scroll = () => page.evaluate(() => scrollY);

  async function moveToDrawing(index) {
    await drawings[index].scrollIntoViewIfNeeded();
    const { x, y, width, height } = await drawings[index].boundingBox();
    const point = { x: x + width / 2, y: y + height / 2 };
    await page.mouse.move(point.x, point.y);
    return point;
  }
  async function drag(index, button) {
    const { x, y } = await moveToDrawing(index);
    await page.mouse.down({ button });
    await page.mouse.move(x + 60, y + 25, { steps: 5 });
    await page.mouse.up({ button });
  }
  async function selectDrawingTarget(index) {
    const point = await drawings[index].evaluate((svg, panel) => {
      const { scene } = workspaceExample.workspace.views[panel].state.accepted;
      const target =
        panel === "molecular"
          ? scene.atoms.find((atom) => atom.semanticId === "atom:0").position
          : scene.incidences[2].row;
      const point = new DOMPoint(
        target.x + (panel === "interaction" ? 30 : 0),
        target.y + (panel === "interaction" ? 12 : 0),
      ).matrixTransform(svg.getScreenCTM());
      return { x: point.x, y: point.y };
    }, panels[index]);
    await page.mouse.click(point.x, point.y);
  }

  check(
    "both_figures_start_locked",
    (await pressed(0)) === "false" && (await pressed(1)) === "false",
  );
  for (const [index, panel] of panels.entries()) {
    await page.evaluate(() => scrollTo(0, 0));
    await moveToDrawing(index);
    const initialCamera = await camera(index);
    const initialScroll = await scroll();
    await page.mouse.wheel(0, 120);
    await page.waitForFunction((initial) => scrollY > initial, initialScroll);
    check(
      `${panel}_locked_wheel_scrolls_page_without_zoom`,
      (await camera(index)) === initialCamera,
    );

    await drag(index, "right");
    await page.keyboard.press("Escape");
    await drag(index, "left");
    check(
      `${panel}_locked_drags_do_not_move_or_select`,
      (await camera(index)) === initialCamera &&
        (await selection(index)) === null,
    );
    await selectDrawingTarget(index);
    const picked = await selection(index);
    check(
      `${panel}_locked_primary_click_selects_the_exact_target`,
      panel === "molecular"
        ? picked?.semanticId === "atom:0"
        : picked?.member?.role === "leg_1_acceptor",
    );
    await drawings[index].press("=");
    check(
      `${panel}_keyboard_zoom_is_available_while_locked`,
      (await camera(index)) !== initialCamera,
    );
    await drawings[index].press("Home");

    await buttons[index].press("Enter");
    check(
      `${panel}_explore_toggle_is_independent_and_keyboard_operable`,
      (await pressed(index)) === "true" &&
        (await pressed(1 - index)) === "false",
    );
    await moveToDrawing(index);
    const activeScroll = await scroll();
    await page.mouse.wheel(0, -120);
    await page.waitForFunction(
      ({ panel, before }) =>
        document
          .querySelector(`[data-workspace-panel=${panel}] > svg`)
          .getAttribute("viewBox") !== before,
      { panel, before: initialCamera },
    );
    const zoomed = await camera(index);
    check(
      `${panel}_exploring_wheel_zooms_without_page_scroll`,
      (await scroll()) === activeScroll,
    );

    await drag(index, "right");
    const panned = await camera(index);
    check(
      `${panel}_exploring_right_drag_pans_and_retains_selection`,
      panned !== zoomed &&
        JSON.stringify(await selection(index)) === JSON.stringify(picked),
    );
    await page.screenshot({ path: join(output, `${panel}-exploring.png`) });

    await buttons[index].press("Space");
    check(
      `${panel}_relocking_preserves_the_camera_and_selection`,
      (await pressed(index)) === "false" &&
        (await camera(index)) === panned &&
        JSON.stringify(await selection(index)) === JSON.stringify(picked),
    );
  }

  await buttons[0].click();
  const beforeRefusal = await camera(0);
  await page.locator("#open-file").setInputFiles({
    name: "refused.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"schemaVersion":999}'),
  });
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "The workspace could not be opened.",
  );
  check(
    "refusal_preserves_lock_state_camera_and_selection",
    (await pressed(0)) === "true" &&
      (await pressed(1)) === "false" &&
      (await camera(0)) === beforeRefusal &&
      (await selection(0))?.semanticId === "atom:0",
  );
  await page.locator("#show-examples").click();
  await page.locator("#sample").selectOption("missing-mass");
  await page.locator("#open-example").click();
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.molecular.state.atomLayer?.id ===
      "review-missing-mass",
  );
  check(
    "accepted_replacement_opens_both_figures_locked",
    (await pressed(0)) === "false" && (await pressed(1)) === "false",
  );
  await buttons[1].click();
  await page.locator("#undo").click();
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent ===
      "Previous workspace restored.",
  );
  check(
    "undo_restores_the_workspace_with_both_figures_locked",
    (await pressed(0)) === "false" &&
      (await pressed(1)) === "false" &&
      (await page.evaluate(
        () =>
          workspaceExample.workspace.views.molecular.state.atomLayer?.id ===
          workspaceExample.samples.interface.molecular.atomLayer?.id,
      )),
  );
}

await withLoopbackExample(site, (loopbackUrl) =>
  receiveBrowserExample({
    site,
    output,
    kind: "workspace-example",
    loopbackUrl,
    receive,
  }),
);
