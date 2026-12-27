import { intercept, openSystem } from "./receive-system-structures.mjs";
import { inspectRole } from "./receive-system-interface.mjs";

const frameSelector = "#system-model iframe:not([data-pending])";

async function clickGroup(page, name) {
  const expanded = await page.evaluate(() =>
    window.model3d.groupPanel.isExpanded(),
  );
  const selectors = expanded
    ? []
    : ['[data-molsysviewer-group-panel-toggle="true"]'];
  selectors.push(
    '[data-molsysviewer-group-item][data-group-name^="' + name + '"]',
  );
  for (const selector of selectors) {
    await page.waitForFunction(
      ({ frameSelector, selector }) => {
        const frame = document.querySelector(frameSelector);
        const doc = frame.contentDocument;
        const el = doc.querySelector(selector);
        if (!el) return false;
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        const box = el.getBoundingClientRect();
        return el.contains(
          doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
        );
      },
      { frameSelector, selector },
    );
    if (page.mouse) {
      await page.frameLocator(frameSelector).locator(selector).click();
      continue;
    }
    const point = await page.evaluate(
      ({ frameSelector, selector }) => {
        const frame = document.querySelector(frameSelector);
        frame.scrollIntoView({ block: "center" });
        const doc = frame.contentDocument;
        const el = doc.querySelector(selector);
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        const box = el.getBoundingClientRect();
        const parent = frame.getBoundingClientRect();
        return {
          x: parent.x + frame.clientLeft + box.x + box.width / 2,
          y: parent.y + frame.clientTop + box.y + box.height / 2,
        };
      },
      { frameSelector, selector },
    );
    for (const type of ["mousePressed", "mouseReleased"])
      await page.send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
    if (selector !== selectors.at(-1))
      await page.waitForFunction(() => window.model3d.groupPanel.isExpanded());
  }
}

export async function receiveViewer(ctx) {
  const { page, click, check, save } = ctx;
  await page.waitForFunction(() => !!window.workspaceExample);
  const act = async (selector) => {
    await click(selector);
    await page.waitForFunction(
      () =>
        document.querySelector("#system-cancel").disabled &&
        document.querySelector("#cancel").disabled,
    );
    const status = await page.evaluate(
      () => document.querySelector("#system-status").textContent,
    );
    if (status) throw Error(status);
  };
  const open = async (name) => {
    await openSystem(ctx, name);
    await act("#system-open");
  };
  const request = async () => {
    await click("#system-viewer");
    await page.waitForFunction(
      () => !document.querySelector("#system-viewer").disabled,
    );
  };
  const show = async () => {
    await request();
    return page.evaluate(async (selector) => {
      const frame = document.querySelector(selector);
      if (!frame)
        throw Error(document.querySelector("#model-status").textContent);
      const owner = frame.contentWindow.structureHost;
      const viewer = (window.model3d = await owner.ready);
      const receive = owner.receive;
      window.events3d = [];
      owner.receive = (e) => {
        if (e.event === "interaction_active_selection_changed")
          window.events3d.push(e.atom_indices);
        receive(e);
      };
      window.groupPicks = 0;
      frame.contentDocument.addEventListener(
        "click",
        (e) => {
          if (e.isTrusted && e.target.closest("[data-molsysviewer-group-item]"))
            window.groupPicks++;
        },
        true,
      );
      return !!viewer.plugin.canvas3d && viewer.getStructureData().elementCount;
    }, frameSelector);
  };
  const waitForSelection = () =>
    page.waitForFunction(() =>
      document
        .querySelector("#model-status")
        .textContent.startsWith("Selected "),
    );
  const state = () =>
    page.evaluate(() => ({
      role: workspaceExample.workspace.views.interaction.state.selection?.member
        ?.role,
      atoms: window.model3d.currentActiveSelection.atom_indices,
      events: window.events3d,
      picks: window.groupPicks,
      status: document.querySelector("#model-status").textContent,
      choices: Array.from(
        document.querySelectorAll("#model-choices button"),
        (b) => b.textContent,
      ),
    }));
  await open("1brs-ionic");
  await act("#system-browse");
  await page.evaluate(() => {
    const search = document.querySelector("#system-search");
    search.value = "ASP D39";
    search.dispatchEvent(new Event("input"));
  });
  await act("#system-draw");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Molecule opened.",
  );
  check("ionic_model", (await show()) === 19);
  await inspectRole(ctx, "OD1", "negative");
  await waitForSelection();
  await click('[data-role-atom="OD1"]');
  let s = await state();
  check(
    "whole_asp_role",
    s.atoms.join() === "16,17,18" &&
      s.role === "negative" &&
      !s.events.length &&
      (await page.evaluate(
        () =>
          workspaceExample.workspace.views.molecular.state.selection
            ?.semanticId === "OD1",
      )),
  );
  await click("#model-focus");
  await page.waitForFunction(() =>
    document.querySelector("#model-status").textContent.startsWith("Focused"),
  );
  await clickGroup(page, "ARG");
  await page.waitForFunction(() => window.events3d.length > 0);
  s = await state();
  check(
    "group_to_positive_no_echo",
    s.picks === 1 &&
      s.role === "positive" &&
      s.atoms.length === 11 &&
      s.events.length === 1,
  );
  await page.evaluate(intercept, "viewer-map");
  await request();
  s = await state();
  check(
    "missing_constituent_retains_both_views_and_model",
    s.role === "positive" &&
      s.atoms.length === 11 &&
      s.status.includes("Could not verify") &&
      (await page.evaluate(async (selector) => {
        const frame = document.querySelector(selector);
        const { molecular } = workspaceExample.workspace.views;
        return (
          (await frame.contentWindow.structureHost.ready) === window.model3d &&
          molecular.state.selection?.semanticId === "OD1"
        );
      }, frameSelector)),
  );
  await save("#save", "ionic.json");
  // A controlled partial event cannot select the whole negative role.
  await page.evaluate(
    (selector) =>
      document.querySelector(selector).contentWindow.structureHost.receive({
        event: "interaction_active_selection_changed",
        source_kind: "element",
        atom_indices: [17],
      }),
    frameSelector,
  );
  s = await state();
  check(
    "partial_role_not_promoted",
    !s.role && !s.choices.length && s.status.includes("part of a role"),
  );
  await open("4g0c-water-bridge");
  check(
    "catalogue_change_retires_model",
    await page.evaluate(() => !document.querySelector("#system-model iframe")),
  );
  check("bridge_model", (await show()) === 35);
  await inspectRole(ctx, "isotope 2", "leg 1 hydrogen");
  await waitForSelection();
  s = await state();
  check(
    "deuterium_source_4394_to_model_34",
    s.atoms.join() === "34" &&
      !s.events.length &&
      (await page.evaluate(
        () =>
          workspaceExample.workspace.views.interaction.state.selection.member
            .atoms[0].sourceIndex === 4394,
      )),
  );
  await clickGroup(page, "DOD");
  await page.waitForFunction(() => window.events3d.length > 0);
  s = await state();
  check(
    "water_group_choices",
    s.picks === 1 && s.choices.length === 3 && !s.role && s.atoms.length === 3,
  );
  await click("#model-choices button:first-of-type");
  s = await state();
  check(
    "choice_keeps_native_group",
    s.role === "leg_1_donor" && s.atoms.length === 3 && s.events.length === 1,
  );
  await page.evaluate((selector) => {
    const frame = document.querySelector(selector);
    const host = frame.contentWindow.structureHost;
    const receive = host.receive;
    const choice = document.querySelector("#model-choices button:last-of-type");
    const previous = window.model3d;
    window.checkRetired = () => {
      choice.click();
      receive({
        event: "interaction_active_selection_changed",
        source_kind: "empty",
        atom_indices: [],
      });
      return (
        !frame.isConnected &&
        host.ready === null &&
        host.receive === null &&
        previous !== window.model3d
      );
    };
  }, frameSelector);
  await page.evaluate(intercept, "viewer-capture");
  check("reopened_model", (await show()) === 35);
  await waitForSelection();
  check(
    "retired_host_and_choice_are_inert",
    await page.evaluate(() => {
      const result = window.checkRetired();
      delete window.checkRetired;
      return (
        result &&
        workspaceExample.workspace.views.interaction.state.selection?.member
          .role === "leg_1_donor" &&
        window.model3d.currentActiveSelection.atom_indices.join() === "32"
      );
    }),
  );
  // Replace the actual model with an equal-size copy behind the binding.
  await page.evaluate(async () => {
    const viewer = window.model3d;
    const send = (msg) => viewer.handleMessage(msg, { throwOnError: true });
    await send({ op: "clear_all", awaiting_structure: true });
    await send({
      op: "load_molsys_payload",
      payload: window.testViewerPayload,
    });
    delete window.testViewerPayload;
    if (viewer.getStructureData()?.elementCount !== 35)
      throw Error("Invalid replacement");
  });
  await inspectRole(ctx, "isotope 2", "leg 1 hydrogen");
  const stale = () =>
    page.evaluate(
      () =>
        !document.querySelector("#system-model iframe") &&
        document
          .querySelector("#model-status")
          .textContent.includes("changed") &&
        !!workspaceExample.workspace.views.interaction.state.accepted
          ?.pageVerifiedByHost,
    );
  check("same_size_model_is_stale", await stale());
  await open("temporal-presence");
  check("three_frame_model", (await show()) === 3);
  await page.evaluate(async () => {
    if (!(await window.model3d.setTrajectoryFrame(1)))
      throw Error("Cannot change frame");
  });
  await page.waitForFunction(
    () => !document.querySelector("#system-model iframe"),
  );
  check("trajectory_change_is_stale", await stale());
  await act("#system-next");
  check(
    "stored_frame_one",
    (await show()) === 3 &&
      (await page.evaluate(
        () =>
          window.model3d.trajectory.getTrajectoryState().currentFrame === 1 &&
          workspaceExample.workspace.views.interaction.state.accepted.document
            .page.structureIndex === 1,
      )),
  );
  await click("#model-close");
  await page.evaluate(intercept, "delay");
  await click("#system-viewer");
  await page.waitForFunction(() => !!window.releaseStructure);
  await click("#model-close");
  await page.evaluate(async () => {
    window.releaseStructure();
    delete window.releaseStructure;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  check(
    "close_discards_late_model",
    await page.evaluate(
      () =>
        document.querySelector("#system-model").hidden &&
        !document.querySelector("#system-model iframe") &&
        !document.querySelector("#system-viewer").disabled &&
        workspaceExample.workspace.views.interaction.state.accepted.document
          .page.structureIndex === 1,
    ),
  );
  await open("synthetic-linked");
  await request();
  check(
    "mixed_states_refused_with_both_exports_available",
    await page.evaluate(
      () =>
        !document.querySelector("#system-model iframe") &&
        document
          .querySelector("#model-status")
          .textContent.includes("one chemical state") &&
        !document.querySelector("#molecular-svg").disabled &&
        !document.querySelector("#interaction-svg").disabled,
    ),
  );
  await click("#model-close");
}
