import { intercept, openSystem } from "./receive-system-structures.mjs";
import { inspectRole } from "./receive-system-interface.mjs";
import { saveFigure } from "./receive-workspace-locator.mjs";

const frameSelector = "#system-model iframe:not([data-pending])";

const groupToggle = '[data-molsysviewer-group-panel-toggle="true"]';
const addonsToggle = "[data-molsysviewer-addons-panel] > button";

async function clickInFrame(page, selector) {
  const target = { frameSelector, selector };
  await page.waitForFunction(({ frameSelector, selector }) => {
    const frame = document.querySelector(frameSelector);
    const doc = frame.contentDocument;
    const el = doc.querySelector(selector);
    if (!el) return false;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const box = el.getBoundingClientRect();
    return el.contains(
      doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
    );
  }, target);
  if (page.mouse) {
    await page.frameLocator(frameSelector).locator(selector).click();
    return;
  }
  const point = await page.evaluate(({ frameSelector, selector }) => {
    const frame = document.querySelector(frameSelector);
    frame.scrollIntoView({ block: "center" });
    const box = frame.contentDocument
      .querySelector(selector)
      .getBoundingClientRect();
    const parent = frame.getBoundingClientRect();
    return {
      x: parent.x + frame.clientLeft + box.x + box.width / 2,
      y: parent.y + frame.clientTop + box.y + box.height / 2,
    };
  }, target);
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {
      ...point,
      type,
      button: "left",
      buttons: type === "mousePressed" ? 1 : 0,
      clickCount: 1,
    });
}

async function togglePanel(page, button, panel, key) {
  if (key) {
    await page.evaluate(
      ({ frameSelector, button }) => {
        const doc = document.querySelector(frameSelector).contentDocument;
        doc.querySelector(button).focus();
      },
      { frameSelector, button },
    );
    if (page.mouse) await page.keyboard.press(key);
    else {
      // The standalone Qt driver exposes native key input through CDP.
      for (const type of ["keyDown", "keyUp"])
        await page.send("Input.dispatchKeyEvent", {
          type,
          key,
          code: "Key" + key.toUpperCase(),
          windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
        });
    }
  } else await clickInFrame(page, button);
  await page.evaluate(
    async ({ frameSelector, button, panel }) => {
      const doc = document.querySelector(frameSelector).contentDocument;
      const viewer = await doc.defaultView.structureHost.ready;
      const drawer = doc.querySelector(button).parentElement;
      // The controller changes first. Allow the child frame to lay out
      // the handles and finish their slide before measuring or clicking.
      await new Promise((done) => doc.defaultView.requestAnimationFrame(done));
      await Promise.all(drawer.getAnimations().map((a) => a.finished));
      if (viewer.getActivePanel() !== panel)
        throw Error("The viewer did not switch panels after " + button);
      const events = window.panelEvents.splice(0);
      if (
        events.length !== 1 ||
        events[0].panel !== panel ||
        events[0].expanded !== !!panel ||
        doc.querySelector("#viewer").hasAttribute("data-panel-open") !== !!panel
      )
        throw Error(
          "Unexpected panel event after " +
            (key ?? button) +
            " " +
            JSON.stringify(events),
        );
    },
    { frameSelector, button, panel },
  );
}

async function clickGroup(page, name) {
  if (!(await page.evaluate(() => window.model3d.groupPanel.isExpanded()))) {
    await togglePanel(page, groupToggle, "navigate");
  }
  await clickInFrame(
    page,
    '[data-molsysviewer-group-item][data-group-name^="' + name + '"]',
  );
}

// Test the document scroll range. A hidden scrollbar can still allow
// focus or scrolling to displace the entire model.
export async function checkViewerPanels({ page, check }) {
  const fits = (width) =>
    page.evaluate(
      ({ frameSelector, width }) => {
        const frame = document.querySelector(frameSelector);
        const root = frame.contentDocument.scrollingElement;
        return (
          (width === undefined || frame.clientWidth === width) &&
          root.clientWidth === frame.clientWidth &&
          root.clientHeight === frame.clientHeight &&
          root.scrollWidth === root.clientWidth &&
          root.scrollHeight === root.clientHeight &&
          root.scrollLeft === 0
        );
      },
      { frameSelector, width },
    );
  const resize = (width) =>
    page.evaluate(
      (args) => {
        const frame = document.querySelector(args.frameSelector);
        frame.style.width = args.width;
      },
      { frameSelector, width },
    );
  check("closed_panels_fit_viewer", await fits());
  await togglePanel(page, groupToggle, "navigate");
  check(
    "studio_scrolls_inside_viewer",
    (await page.evaluate((selector) => {
      const doc = document.querySelector(selector).contentDocument;
      const tabs = doc.querySelector(
        "[data-molsysviewer-group-panel-left]",
      ).firstElementChild;
      const top = tabs.scrollTop;
      tabs.scrollTop = tabs.scrollHeight;
      const scrolled = tabs.scrollTop > top;
      tabs.scrollTop = top;
      return scrolled && doc.scrollingElement.scrollTop === 0;
    }, frameSelector)) && (await fits()),
  );
  await resize("480px");
  await togglePanel(page, groupToggle, null);
  check("studio_closes_after_resize", await fits(480));
  await togglePanel(page, addonsToggle, "addons");
  await togglePanel(page, groupToggle, "navigate");
  await togglePanel(page, addonsToggle, "addons");
  await togglePanel(page, addonsToggle, null);
  check("narrow_addons_close_restores_model_width", await fits(480));
  await togglePanel(page, groupToggle, "navigate", "n");
  await togglePanel(page, addonsToggle, "addons", "w");
  await togglePanel(page, addonsToggle, null, "w");
  check("keyboard_switch_and_close_restore_model_width", await fits(480));
  await resize("");
  await togglePanel(page, addonsToggle, "addons");
  check("addons_fit_viewer", await fits());
  await togglePanel(page, addonsToggle, null);
  check("both_panels_retract", await fits());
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
      window.panelEvents = [];
      owner.receive = (e) => {
        if (e.event === "panel_mode_state")
          window.panelEvents.push({ panel: e.panel, expanded: e.expanded });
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
  const drawing = await saveFigure(ctx, "molecular", "before");
  const diagram = await saveFigure(ctx, "interaction", "before");
  await page.evaluate(intercept, "viewer-timeout");
  await request();
  check(
    "host_timeout_allows_first_open_retry",
    await page.evaluate(() => {
      const status = document.querySelector("#model-status").textContent;
      return (
        status.includes("Python host timed out") &&
        status.includes("Open in 3D") &&
        !document.querySelector("#system-model iframe") &&
        !document.querySelector("#molecular-svg").disabled &&
        !document.querySelector("#interaction-svg").disabled
      );
    }),
  );
  check("ionic_model", (await show()) === 19);
  check(
    "complete_ionic_atom_labels",
    await page.evaluate(() => document.querySelector("#model-identity").hidden),
  );
  const pickOxygen = async (query) => {
    const panel = '[data-workspace-panel="molecular"] > fieldset';
    await page.evaluate(
      ({ panel, query }) => {
        const search = document.querySelector(panel + ' input[type="search"]');
        search.value = query;
        search.dispatchEvent(new Event("input"));
      },
      { panel, query },
    );
    await click(panel + " > button:first-of-type");
    return page.evaluate(() => ({
      atom: workspaceExample.workspace.views.molecular.state.selection
        ?.semanticId,
      matches: Array.from(
        document.querySelectorAll("[data-match-role]"),
        (b) => b.dataset.matchRole,
      ),
      picked: !!workspaceExample.workspace.views.interaction.state.selection,
    }));
  };
  const oxygen = await pickOxygen("deposited ID 2896");
  check(
    "backbone_oxygen_has_no_ionic_role",
    oxygen.atom === "O" && !oxygen.matches.length && !oxygen.picked,
  );
  const od1 = await pickOxygen("deposited 2896");
  check(
    "only_od1_offers_the_negative_role",
    od1.atom === "OD1" && od1.matches.join() === "negative" && !od1.picked,
  );
  await click("[data-match-role=negative]");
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
  await checkViewerPanels(ctx);
  await page.evaluate(intercept, "viewer-oxygen-names");
  await request();
  check(
    "swapping_oxygen_labels_keeps_the_verified_model",
    (await state()).status.includes("Could not verify the 3D atoms") &&
      (await page.evaluate(
        async (selector) =>
          (await document.querySelector(selector).contentWindow.structureHost
            .ready) === window.model3d,
        frameSelector,
      )),
  );
  check(
    "panels_and_refused_reply_preserve_mapped_selection",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views.molecular.state.selection
          ?.semanticId === "OD1" &&
        workspaceExample.workspace.views.interaction.state.selection?.member
          ?.role === "negative" &&
        !window.events3d.length &&
        window.model3d.currentActiveSelection.atom_indices.join() ===
          "16,17,18",
    ),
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
  check(
    "unchanged_molecular_figure_after_3d",
    drawing === (await saveFigure(ctx, "molecular", "after")),
  );
  check(
    "unchanged_interaction_figure_after_3d",
    diagram === (await saveFigure(ctx, "interaction", "after")),
  );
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
  // The two oxygen buttons have different native roles and the same 3D
  // target. A model index by itself cannot identify the selected leg.
  for (const [role, source, index] of [
    ["leg_1_donor", 4392, 32],
    ["leg_2_acceptor", 4392, 32],
    ["leg_2_hydrogen", 4076, 31],
    ["leg_2_donor", 4066, 21],
    ["leg_1_acceptor", 3050, 3],
    ["leg_1_hydrogen", 4394, 34],
  ]) {
    await click('[data-compare-role="' + role + '"]');
    await page.waitForFunction(
      (index) =>
        window.model3d.currentActiveSelection?.atom_indices?.join() ===
        String(index),
      index,
    );
    s = await state();
    check(
      "comparison_to_model_" + role,
      s.role === role &&
        !s.events.length &&
        (await page.evaluate((source) => {
          const { accepted, selection } =
            workspaceExample.workspace.views.interaction.state;
          return (
            accepted.pageVerifiedByHost &&
            selection.member.atoms[0].sourceIndex === source &&
            document.querySelector('[data-compare-role][aria-pressed="true"]')
              .dataset.compareRole === selection.member.role
          );
        }, source)),
    );
  }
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
    s.role === "leg_1_donor" &&
      s.atoms.length === 3 &&
      s.events.length === 1 &&
      (await page.evaluate(
        () =>
          !!document.querySelector(
            '[data-compare-role="leg_1_donor"][aria-pressed="true"]',
          ),
      )),
  );
  await page.evaluate(intercept, "viewer-timeout");
  await request();
  s = await state();
  check(
    "host_timeout_preserves_water_and_role_for_reload",
    s.status.includes("Python host timed out") &&
      s.status.includes("Reload 3D") &&
      s.role === "leg_1_donor" &&
      s.atoms.length === 3 &&
      s.events.length === 1 &&
      (await page.evaluate(async (selector) => {
        const owner =
          document.querySelector(selector).contentWindow.structureHost;
        return (await owner.ready) === window.model3d;
      }, frameSelector)),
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
  check(
    "unknown_atom_labels_remain_unknown",
    await page.evaluate(() => {
      const notice = document.querySelector("#model-identity");
      const { document: diagram } =
        workspaceExample.workspace.views.interaction.state.accepted;
      const atoms = diagram.parents.flatMap(
        (p) => p.summary.provenance.h5msmAtoms,
      );
      return (
        !notice.hidden &&
        notice.innerText.includes("prepared indices") &&
        atoms.length === 3 &&
        atoms.every((atom) => atom.name === null && atom.element === null)
      );
    }),
  );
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
        document.querySelector("#model-identity").hidden &&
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
