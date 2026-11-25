export async function checkLinkedExample({ page, check, data }) {
  await page.waitForFunction(() => window.linkedExample?.target());
  const clickFirst = async () => {
    const position = await page.evaluate(() => {
      const root = document.querySelector("#diagram > svg");
      const row = linkedExample.diagram.state.accepted.scene.incidences[0].row;
      const point = new DOMPoint(
        row.x + 24,
        row.y + row.height / 2,
      ).matrixTransform(root.getScreenCTM());
      const rect = root.getBoundingClientRect();
      return { x: point.x - rect.left, y: point.y - rect.top };
    });
    await page.locator("#diagram > svg").click({ position, force: true });
  };
  const expected = await page.evaluate((data) => {
    const host = linkedExample;
    const member = host.diagram.state.accepted.scene.incidences[0].member;
    const source = member.atoms[0].sourceIndex;
    const viewerIndex = data.binding.atoms.find(
      (atom) => atom.sourceIndex === source,
    ).viewerIndex;
    const manager = host.viewer.plugin.managers.interactivity.lociSelects;
    const select = manager.select.bind(manager);
    window.molstarSelectionCalls = 0;
    manager.select = (...args) => {
      ++window.molstarSelectionCalls;
      return select(...args);
    };
    window.bindingBeforeReload = data.binding;
    return { viewerIndex, source, events: host.nativeSelectionEvents };
  }, data);
  check(
    "live_native_model_with_nonidentity_axis",
    await page.evaluate(
      ({ viewerIndex, source }) =>
        viewerIndex !== source &&
        !!linkedExample.viewer.plugin.canvas3d &&
        linkedExample.viewer.getStructureData().elementCount === 48,
      expected,
    ),
  );

  await clickFirst();
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.startsWith("Selected"),
  );
  check(
    "actual_pointer_selects_in_molstar_without_echo",
    await page.evaluate(
      ({ viewerIndex, events }) =>
        linkedExample.diagram.state.selection?.kind === "participant" &&
        linkedExample.applied[0] === viewerIndex &&
        linkedExample.viewer.currentActiveSelection.atom_indices[0] ===
          viewerIndex &&
        window.molstarSelectionCalls > 0 &&
        linkedExample.nativeSelectionEvents === events,
      expected,
    ),
  );

  await page.locator("#other-frame").click();
  await page.waitForFunction(
    () => linkedExample.target()?.structureIndex === 1,
  );
  await clickFirst();
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.startsWith("Selection stale"),
  );
  check(
    "different_actual_structure_refuses_and_clears_owned_selection",
    await page.evaluate(
      () =>
        linkedExample.viewer.trajectory.getTrajectoryState().currentFrame ===
          1 &&
        linkedExample.applied.length === 0 &&
        linkedExample.viewer.currentActiveSelection.atom_indices.length === 0,
    ),
  );

  await page.locator("#other-frame").click();
  await page.waitForFunction(
    () => linkedExample.target()?.structureIndex === 0,
  );
  await page.evaluate(() => {
    window.modelBeforeReload = linkedExample.viewer.getStructureData();
  });
  await page.locator("#reload-model").click();
  await page.waitForFunction(
    () => linkedExample.target()?.model.generation === "2",
  );
  await clickFirst();
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.startsWith("Selection stale"),
  );
  check(
    "replaced_live_model_refuses_the_retired_binding",
    await page.evaluate(
      () =>
        linkedExample.viewer.getStructureData() !== window.modelBeforeReload &&
        linkedExample.applied.length === 0,
    ),
  );

  await page.evaluate(() => {
    linkedExample.binding = null;
  });
  await clickFirst();
  await page.waitForFunction(() =>
    document
      .querySelector("#status")
      .textContent.startsWith("Selection unavailable"),
  );
  check(
    "missing_binding_preserves_the_2d_pick",
    await page.evaluate(
      () =>
        linkedExample.diagram.state.selection?.kind === "participant" &&
        linkedExample.applied.length === 0,
    ),
  );

  await page.evaluate(() => {
    linkedExample.binding = {
      ...window.bindingBeforeReload,
      target: linkedExample.target(),
      atoms: [],
    };
  });
  await clickFirst();
  await page.waitForFunction(() =>
    document
      .querySelector("#status")
      .textContent.startsWith("Selection partial"),
  );
  check(
    "partial_mapping_dispatches_no_viewer_subset",
    await page.evaluate(() => linkedExample.applied.length === 0),
  );

  await page.locator("#bind-model").click();
  await clickFirst();
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.startsWith("Selected"),
  );
  check(
    "explicit_rebinding_selects_in_the_new_model",
    await page.evaluate(
      (index) =>
        linkedExample.viewer.currentActiveSelection.atom_indices[0] === index,
      expected.viewerIndex,
    ),
  );
}
