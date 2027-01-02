import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { workspaceKeys } from "./workspace-journeys.mjs";

const picker = ".contact-scope select";
const follow = "[data-follow-role]";
const match = "[data-match-role=acceptor]";
const quick = "#quick-start button:nth-child(2)";

function position(selector) {
  const target = document.querySelector(selector);
  const bar = document.querySelector("#workspace-bar");
  const top =
    getComputedStyle(bar).position === "sticky"
      ? bar.getBoundingClientRect().bottom
      : 0;
  const visible = (node) => {
    if (!node?.getClientRects().length) return false;
    const rect = node.getBoundingClientRect();
    return (
      rect.top >= top - 1 &&
      rect.bottom <= innerHeight + 1 &&
      rect.left >= -1 &&
      rect.right <= document.documentElement.clientWidth + 1
    );
  };
  return {
    scroll: Math.round(scrollY),
    focused: document.activeElement === target,
    visible: visible(target),
    reading: visible(document.querySelector("[data-contact-reading]")),
    target: visible(document.querySelector("[data-role-target]")),
    scope: visible(document.querySelector("[data-quantity-scope]")),
    overflow:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
    selection:
      workspaceExample.workspace.views.interaction.state.selection?.member
        ?.occurrenceIndex ?? null,
    atom:
      workspaceExample.workspace.views.molecular.state.selection?.semanticId ??
      null,
  };
}

// The same native select is operated with keys in both hosts. The pointer
// route clicks the shortcut, follow and return controls, and focuses the
// picker before the three Down keys. Count only input issued by the driver.
export async function receiveRoundTrip({
  page,
  check,
  click,
  output,
  desktop,
  save,
  load,
}) {
  const channel = page.send ? page : await page.context().newCDPSession(page);
  const key = workspaceKeys(channel);
  const report = {};
  const settled = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
  const focus = (selector) =>
    page.evaluate(
      (selector) => document.activeElement.matches(selector),
      selector,
    );
  const resize = async (width, large) => {
    if (page.setViewportSize)
      await page.setViewportSize({ width, height: 768 });
    else
      await channel.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 768,
        deviceScaleFactor: 1,
        mobile: false,
      });
    await page.evaluate((large) => {
      document.documentElement.style.fontSize = large ? "150%" : "";
    }, large);
    await settled();
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  for (const [width, large] of [
    [390, false],
    [1366, false],
    [390, true],
  ]) {
    for (const method of ["pointer", "keyboard"]) {
      if (Object.keys(report).length) {
        if (desktop) await desktop("reload", "clean");
        else await page.reload();
        await page.waitForFunction(
          () =>
            !!window.workspaceExample &&
            !document.querySelector("#start-hint").hidden,
        );
      }
      await resize(width, large);
      const name = width + (large ? "-large" : "") + "-" + method;
      await page.evaluate(() => {
        document.querySelector("#status").textContent = "";
        scrollTo(0, 0);
        document
          .querySelector("#quick-start button:nth-child(2)")
          .focus({ preventScroll: true });
      });
      const run = (report[name] = { keys: 0, clicks: 0, scroll: 0, steps: {} });
      const press = async (name, code) => {
        run.keys++;
        await key(name, code);
      };
      const activate = async (selector) => {
        if (method === "pointer") {
          run.clicks++;
          await click(selector);
        } else {
          for (let i = 0; i < 80 && !(await focus(selector)); i++)
            await press("Tab", 9);
          if (!(await focus(selector)))
            throw Error("Focus did not reach " + selector);
          await press("Enter", 13);
        }
      };
      let last = 0;
      const capture = async (step, selector) => {
        await settled();
        const state = (run.steps[step] = await page.evaluate(
          position,
          selector,
        ));
        run.scroll += Math.abs(state.scroll - last);
        last = state.scroll;
        check(name + "_" + step + "_fits", !state.overflow);
        return state;
      };
      const start = performance.now();
      await activate(quick);
      await page.waitForFunction(
        () =>
          document.querySelector("#status").textContent === "Workspace opened.",
      );
      const first = await capture("opened", picker);
      check(name + "_empty", first.selection === null && first.atom === null);
      check(name + "_entry", first.visible && first.focused);
      for (let i = 0; i < 3; i++) await press("ArrowDown", 40);
      const role = await capture("role", follow);
      check(name + "_acceptor", role.selection === 3 && role.atom === null);
      const selections = await page.evaluate(() => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        window.roleBefore = interaction.state.selection;
        window.cameraBefore = [
          molecular.state.viewport,
          interaction.state.viewport,
        ];
        window.events = 0;
        window.stopCount = interaction.subscribeSelection(
          () => window.events++,
        );
        return interaction.state.selection.member.role;
      });
      check(
        name + "_correct_role",
        selections === "acceptor" && role.visible && role.reading,
      );
      await activate(follow);
      const atom = await capture("atom", match);
      check(name + "_atom", atom.atom === "atom:4" && atom.selection === 3);
      check(
        name + "_direct_action",
        atom.focused &&
          atom.visible &&
          (await page.evaluate(() =>
            document.activeElement.hasAttribute("data-current-role"),
          )),
      );
      await activate(match);
      const returned = await capture("returned", picker);
      run.ms = Math.round(performance.now() - start);
      check(
        name + "_pair",
        returned.atom === "atom:4" && returned.selection === 3,
      );
      check(
        name + "_reading",
        returned.visible &&
          returned.focused &&
          returned.reading &&
          returned.scope &&
          (await page.evaluate(() => {
            const { molecular, interaction } = workspaceExample.workspace.views;
            window.stopCount();
            const text = document.querySelector(
              "[data-contact-reading]",
            ).innerText;
            return (
              window.events === 0 &&
              window.roleBefore === interaction.state.selection &&
              window.cameraBefore[0] === molecular.state.viewport &&
              window.cameraBefore[1] === interaction.state.viewport &&
              text.includes("MET 318") &&
              text.includes("0.19556027203908244 nm") &&
              document.querySelector("[data-quantity-scope]").innerText ===
                "Unverified"
            );
          })),
      );
      writeFileSync(
        join(output, "round-trip.json"),
        JSON.stringify(report, null, 2),
      );
    }
  }
  const snapshot = () =>
    page.evaluate(() =>
      JSON.stringify(workspaceExample.workspace.exportSnapshot()),
    );
  const before = await snapshot();
  await save("#save", "workspace.json");
  await page.evaluate(
    () => (document.querySelector("#status").textContent = ""),
  );
  await load("#open-file", join(output, "workspace.json"));
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
  check("round_trip_reopens", before === (await snapshot()));
  const choose = async (role, occurrence) => {
    await page.evaluate(
      ({ role, occurrence }) => {
        const v = workspaceExample.workspace.views.interaction;
        const { scene } = v.state.accepted;
        const target = scene.incidences.find(
          ({ member }) =>
            member.role === role &&
            (occurrence === undefined || member.occurrenceIndex === occurrence),
        );
        v.setSelection(target.id, scene.generation);
      },
      { role, occurrence },
    );
    await settled();
  };
  const open = async (id) => {
    await page.evaluate((id) => {
      document.querySelector("#status").textContent = "";
      document.querySelector("#sample").value = id;
      document.querySelector("#example-scope").value = "workspace";
    }, id);
    await click("#open-example");
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Workspace opened.",
    );
    await settled();
  };
  await resize(390, false);
  await choose("acceptor", 3);
  await page.evaluate(() => {
    const view = workspaceExample.workspace.views.molecular;
    view.zoomBy(8);
    view.panBy(4000, 3000);
    window.zoomed = view.state.viewport;
  });
  await click(follow);
  await settled();
  check(
    "outside_reveals_atom_with_restore",
    await page.evaluate(() => {
      const { molecular } = workspaceExample.workspace.views;
      return (
        !document.querySelector(
          "[data-workspace-panel=molecular] .selection-location",
        ).hidden &&
        molecular.state.selection.semanticId === "atom:4" &&
        molecular.state.viewport !== window.zoomed
      );
    }),
  );
  await click(follow);
  await click("[data-workspace-panel=molecular] .selection-location button");
  check(
    "repeated_follow_restores_camera",
    await page.evaluate(
      () =>
        workspaceExample.workspace.views.molecular.state.viewport ===
        window.zoomed,
    ),
  );
  await page.evaluate(() => workspaceExample.workspace.views.molecular.fit());
  for (const mode of ["compact", "expanded"]) {
    await page.evaluate((mode) => {
      const compact = document.querySelector("#compact");
      compact.checked = mode === "compact";
      compact.dispatchEvent(new Event("input"));
      if (mode === "expanded")
        document
          .querySelector("[data-workspace-panel=interaction] [data-expand]")
          .click();
    }, mode);
    await click(follow);
    await settled();
    const current = await page.evaluate(position, match);
    check(mode + "_atom", current.focused && current.visible);
    await resize(1366, false);
    await pressReturn();
    const contact = await page.evaluate(position, picker);
    check(
      mode + "_contact",
      contact.focused &&
        contact.visible &&
        contact.reading &&
        (await page.evaluate(
          (mode) =>
            document.querySelector("#workspace").dataset.layout ===
              (mode === "expanded" ? "interaction" : "split") &&
            document.querySelector("#compact").checked === (mode === "compact"),
          mode,
        )),
    );
    await resize(390, false);
  }
  async function pressReturn() {
    await key("Enter", 13);
    await settled();
  }
  await page.evaluate(() => {
    const layout = document.querySelector("#layout");
    layout.value = "auto";
    layout.dispatchEvent(new Event("input"));
  });
  await click(follow);
  await page.evaluate(() => {
    window.stale = document.querySelector("[data-current-role]");
    const view = workspaceExample.workspace.views.molecular;
    view.setSelection(
      { kind: "atom", semanticId: "atom:35" },
      view.state.accepted.scene.generation,
    );
  });
  await settled();
  check(
    "changed_atom_retires_action",
    await page.evaluate(() => {
      window.stale.click();
      const { molecular, interaction } = workspaceExample.workspace.views;
      return (
        !window.stale.isConnected &&
        molecular.state.selection.semanticId === "atom:35" &&
        interaction.state.selection.member.occurrenceIndex === 3 &&
        !document.querySelector("[data-current-role]")
      );
    }),
  );
  await click(follow);
  await page.evaluate(() => {
    window.stale = document.querySelector("[data-current-role]");
    const view = workspaceExample.workspace.views.interaction;
    view.setSelection(null, view.state.accepted.scene.generation);
    window.stale.click();
  });
  await settled();
  check(
    "immediate_clear_retires_action",
    await page.evaluate(
      () =>
        !workspaceExample.workspace.views.interaction.state.selection &&
        !document.querySelector("[data-current-role]"),
    ),
  );
  await choose("acceptor", 3);
  await click(follow);
  await page.evaluate(() => {
    window.stale = document.querySelector("[data-current-role]");
    const view = workspaceExample.workspace.views.interaction;
    view.setFilter(
      { occurrenceIndices: [4] },
      view.state.accepted.scene.generation,
    );
  });
  await settled();
  check(
    "hidden_role_cannot_reopen",
    await page.evaluate(() => {
      window.stale.click();
      const view = workspaceExample.workspace.views.interaction;
      const button = document.querySelector("[data-match-role=acceptor]");
      return (
        !window.stale.isConnected &&
        !view.state.selection &&
        button.disabled &&
        view.state.accepted.scene.filter.occurrenceIndices.join() === "4"
      );
    }),
  );
  await open("1iep-sti");
  await choose("acceptor", 3);
  await click(follow);
  await page.evaluate(() => {
    window.stale = document.querySelector("[data-current-role]");
  });
  await open("1iep-sti");
  check(
    "same_ids_new_page",
    await page.evaluate(() => {
      window.stale.click();
      return (
        !window.stale.isConnected &&
        !workspaceExample.workspace.views.interaction.state.selection
      );
    }),
  );
  await open("1iep-bts");
  await click("[data-pin]");
  await choose("acceptor", 3);
  await page.evaluate(() => {
    const { molecular } = workspaceExample.workspace.views;
    molecular.zoomBy(2);
    molecular.setSelection(
      { kind: "atom", semanticId: "atom:4" },
      molecular.state.accepted.scene.generation,
    );
    window.reference = {
      snapshot: JSON.stringify(molecular.exportSnapshot()),
      camera: molecular.state.viewport,
    };
  });
  await settled();
  check(
    "independent_number_has_no_action",
    await page.evaluate(
      () =>
        !document.querySelector("[data-current-role]") &&
        !workspaceExample.workspace.matchingRoles.length,
    ),
  );
  await click(follow);
  await page.waitForFunction(
    () => !!document.querySelector("[data-current-role]"),
  );
  check(
    "two_distinct_returns",
    await page.evaluate(
      () =>
        document.querySelector("[data-return]").textContent ===
          "Return to BTS" &&
        document
          .querySelector("[data-current-role]")
          .textContent.includes("acceptor · occurrence 3"),
    ),
  );
  await click("[data-current-role]");
  await click("[data-return]");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Returned to BTS.",
  );
  check(
    "reference_restores_original",
    await page.evaluate(() => {
      const { molecular, interaction } = workspaceExample.workspace.views;
      return (
        JSON.stringify(molecular.exportSnapshot()) ===
          window.reference.snapshot &&
        JSON.stringify(molecular.state.viewport) ===
          JSON.stringify(window.reference.camera) &&
        molecular.state.selection.semanticId === "atom:4" &&
        interaction.state.selection.member.occurrenceIndex === 3 &&
        document.activeElement.matches("[data-pin]") &&
        !document.querySelector("[data-current-role]")
      );
    }),
  );
  await open("1brs-asp");
  for (const [role, atoms] of [
    ["negative", ["CG", "OD1", "OD2"]],
    ["positive", ["NE", "CZ", "NH1", "NH2"]],
  ]) {
    await choose(role);
    for (const id of atoms) {
      await click('[data-role-atom="' + id + '"]');
      await page.waitForFunction(
        (id) =>
          workspaceExample.workspace.views.molecular.state.selection
            ?.semanticId === id &&
          !!document.querySelector("[data-current-role]"),
        id,
      );
      await click("[data-current-role]");
      await settled();
      check(
        "group_return_" + id,
        await page.evaluate(
          ({ id, role, atoms }) => {
            const { molecular, interaction } = workspaceExample.workspace.views;
            const member = interaction.state.selection.member;
            return (
              member.role === role &&
              member.atoms.map((a) => a.atomId).join() === atoms.join() &&
              molecular.state.selection.semanticId === id &&
              document.querySelector("[data-role-atom][data-selected]").dataset
                .roleAtom === id &&
              document
                .querySelector("[data-contact-reading]")
                .innerText.includes("0.24972514891376116 nm") &&
              document.activeElement.matches(".contact-scope select")
            );
          },
          { id, role, atoms },
        ),
      );
    }
  }
  await open("interface");
  for (const role of ["leg_1_acceptor", "leg_2_donor"]) {
    await choose(role);
    await click(follow);
    await page.waitForFunction(
      () => !!document.querySelector("[data-current-role]"),
    );
    await click("[data-current-role]");
    await settled();
    check(
      "water_return_" + role,
      await page.evaluate((role) => {
        const { molecular, interaction } = workspaceExample.workspace.views;
        return (
          interaction.state.selection.member.role === role &&
          molecular.state.selection.semanticId === "atom:0" &&
          document.querySelector("[data-selected-leg]")?.dataset.selectedLeg ===
            role[4] &&
          document.querySelectorAll("[data-match-role]").length === 2
        );
      }, role),
    );
  }
}
