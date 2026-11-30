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

  const priorCamera = await page.evaluate(() =>
    Array.from(linkedExample.viewer.getCameraSnapshot().target),
  );
  await page.locator("#focus-participant").click();
  await page.waitForFunction(() =>
    document.querySelector("#status").textContent.startsWith("Focused"),
  );
  await page.waitForFunction(
    (priorCamera) =>
      Array.from(linkedExample.viewer.getCameraSnapshot().target).some(
        (value, i) => Math.abs(value - priorCamera[i]) > 1e-3,
      ),
    priorCamera,
  );
  check(
    "explicit_focus_moves_the_owner_camera_without_echo_or_selection_change",
    await page.evaluate(
      ({ priorCamera, events, viewerIndex }) => {
        const { viewer } = linkedExample;
        return (
          Array.from(viewer.getCameraSnapshot().target).some(
            (value, i) => Math.abs(value - priorCamera[i]) > 1e-3,
          ) &&
          viewer.currentActiveSelection.atom_indices.join(",") ===
            String(viewerIndex) &&
          linkedExample.nativeSelectionEvents === events
        );
      },
      { ...expected, priorCamera },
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

  async function clickViewerControl(selector) {
    const position = await page.evaluate((selector) => {
      const frame = document.querySelector("#structure");
      const button = frame.contentDocument.querySelector(selector);
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = button.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0)
        throw new Error(`Unavailable viewer control: ${selector}`);
      return {
        x: frame.clientLeft + box.x + box.width / 2,
        y: frame.clientTop + box.y + box.height / 2,
      };
    }, selector);
    await page.locator("#structure").click({ position, force: true });
  }

  const groupToggle = '[data-molsysviewer-group-panel-toggle="true"]';
  const group = (name) =>
    `[data-molsysviewer-group-item][data-group-name="${name}"]`;
  await page.waitForFunction(
    (selector) =>
      !!document
        .querySelector("#structure")
        .contentDocument.querySelector(selector),
    groupToggle,
  );
  const threonine = group("THR 42"),
    lysine = group("LYS 27");
  const isVisible = (selector) => {
    const doc = document.querySelector("#structure").contentDocument;
    const node = doc.querySelector(selector);
    if (!node) return false;
    const box = node.getBoundingClientRect();
    return node.contains(
      doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
    );
  };
  if (
    !(await page.evaluate(() => linkedExample.viewer.groupPanel.isExpanded()))
  )
    await clickViewerControl(groupToggle);
  await page.waitForFunction(isVisible, threonine);
  await page.evaluate(() => {
    window.trustedGroupClicks = 0;
    document.querySelector("#structure").contentDocument.addEventListener(
      "click",
      (event) => {
        if (
          event.isTrusted &&
          event.target.closest("[data-molsysviewer-group-item]")
        )
          ++window.trustedGroupClicks;
      },
      true,
    );
  });
  await clickViewerControl(threonine);
  await page.waitForFunction(
    () => linkedExample.reverseResult?.status === "mapped",
  );
  check(
    "trusted_owner_group_pick_selects_the_unique_exact_native_role",
    await page.evaluate(() => {
      const { diagram, viewer, reverseResult, applied, nativeSelectionEvents } =
        linkedExample;
      const selection = diagram.state.selection;
      return (
        window.trustedGroupClicks === 1 &&
        nativeSelectionEvents > 0 &&
        selection?.visualId === reverseResult.roles[0].visualId &&
        selection.member.role === "acceptor" &&
        selection.member.atoms[0].sourceIndex === 2400 &&
        viewer.currentActiveSelection.atom_indices.length > 1 &&
        applied.length === 0
      );
    }),
  );
  await clickViewerControl(lysine);
  await page.waitForFunction(
    () => linkedExample.reverseResult?.status === "ambiguous",
  );
  const ambiguity = await page.evaluate(() => {
    const host = linkedExample;
    return {
      empty: host.diagram.state.selection === null,
      rows: host.reverseResult.roles.map(({ occurrenceIndex, role }) => [
        occurrenceIndex,
        role,
      ]),
      events: host.nativeSelectionEvents,
      indices: host.viewer.currentActiveSelection.atom_indices.join(","),
    };
  });
  check(
    "repeated_native_roles_remain_distinct_without_an_automatic_choice",
    ambiguity.empty &&
      JSON.stringify(ambiguity.rows) ===
        JSON.stringify([
          [0, "donor"],
          [0, "hydrogen"],
          [1, "donor"],
          [1, "hydrogen"],
        ]),
  );
  await page.locator("#role-candidates button").first().click();
  check(
    "explicit_candidate_choice_does_not_replace_or_echo_the_viewer_selection",
    await page.evaluate(
      ({ events, indices }) =>
        linkedExample.diagram.state.selection?.member?.role === "donor" &&
        linkedExample.nativeSelectionEvents === events &&
        linkedExample.viewer.currentActiveSelection.atom_indices.join(",") ===
          indices &&
        linkedExample.applied.length === 0,
      ambiguity,
    ),
  );

  await page.evaluate(() => linkedExample.viewer.setTrajectoryFrame(1));
  await page.waitForFunction(
    () => linkedExample.target()?.structureIndex === 1,
  );
  check(
    "owner_frame_change_retires_reverse_choices_and_focus",
    await page.evaluate(
      () =>
        linkedExample.reverseResult === null &&
        linkedExample.diagram.state.selection === null &&
        document.querySelector("#focus-participant").disabled &&
        !document.querySelector("#role-candidates button"),
    ),
  );
  await page.evaluate(() => linkedExample.viewer.setTrajectoryFrame(0));
  await page.waitForFunction(
    () => linkedExample.target()?.structureIndex === 0,
  );

  await page.evaluate(() => {
    const { diagram } = linkedExample;
    diagram.setFilter(
      { occurrenceIndices: [] },
      diagram.state.accepted.scene.generation,
    );
  });
  await page.waitForFunction(() => linkedExample.target());
  await clickViewerControl(threonine);
  await page.waitForFunction(
    () => linkedExample.reverseResult?.status === "hidden",
  );
  check(
    "display_hidden_roles_are_reported_without_changing_the_native_viewer_selection",
    await page.evaluate(
      () =>
        linkedExample.reverseResult.hiddenCount === 1 &&
        linkedExample.diagram.state.selection === null &&
        linkedExample.viewer.currentActiveSelection.atom_indices.length > 1,
    ),
  );
  await page.evaluate(() => {
    const { diagram } = linkedExample;
    diagram.setFilter(
      { occurrenceIndices: null },
      diagram.state.accepted.scene.generation,
    );
  });
  await clickFirst();
  await page.waitForFunction(
    () =>
      document.querySelector("#status").textContent.startsWith("Selected") &&
      !!linkedExample.target(),
  );
}

export async function checkLinkedTeardown({ page, check, receipt }) {
  const result = await page.evaluate(async () => {
    const example = window.linkedExample;
    const { viewer, diagram } = example;
    const iframe = document.querySelector("#structure");
    const structureHost = iframe.contentWindow.structureHost;
    const operations = [];
    const handle = viewer.handleMessage.bind(viewer);
    const dispose = viewer.dispose.bind(viewer);
    let disposed = 0;
    viewer.dispose = () => {
      disposed++;
      dispose();
    };
    const reached = Promise.withResolvers();
    const resume = Promise.withResolvers();
    viewer.handleMessage = async (message, options) => {
      operations.push(message.op);
      const result = await handle(message, options);
      if (message.op === "clear_all" && iframe.isConnected) {
        reached.resolve();
        await resume.promise;
      }
      return result;
    };
    document.querySelector("#reload-model").click();
    await reached.promise;
    const before = operations.length;
    example.dispose();
    example.dispose();
    const status = document.querySelector("#status").textContent;
    resume.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    viewer.handleMessage = handle;
    viewer.dispose = dispose;
    return {
      disposed,
      retiredDiagram: diagram.state.lifecycle === "disposed",
      retiredFrame: !iframe.isConnected,
      retiredTarget: example.target() === null,
      parentReleasedViewer: example.viewer === null,
      frameReleasedReady: structureHost.ready === null,
      statusUnchanged: document.querySelector("#status").textContent === status,
      operationsAfterDispose: operations.slice(before),
    };
  });
  receipt.closedWhileReloading = result;
  check(
    "both_views_disposed",
    result.retiredDiagram && result.retiredFrame && result.disposed === 1,
  );
  check(
    "closing_during_reload_retires_remaining_messages_and_status",
    result.operationsAfterDispose.length === 0 &&
      result.retiredTarget &&
      result.statusUnchanged,
  );
  check(
    "both_frames_release_their_controller_references",
    result.parentReleasedViewer && result.frameReleasedReady,
  );
}
