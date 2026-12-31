// Shared Chromium and Qt checks for the scientific workspace.
// Go through the visible button even when a journey already knows which
// example or figure it wants. Keep the host's native input and download path.
export function workspaceClick(page, activate) {
  return async (selector) => {
    if (
      ["#open-example", "#molecular-svg", "#interaction-svg"].includes(selector)
    ) {
      const trigger = await page.evaluate((selector) => {
        const panel = document.querySelector(selector).closest("[popover]");
        return panel && !panel.matches(":popover-open")
          ? `[popovertarget="${panel.id}"]`
          : null;
      }, selector);
      if (trigger) await activate(trigger);
    }
    await activate(selector);
    // A deliberate discard in an existing journey may now need confirmation.
    // The guard journey uses a keyboard activation to inspect it first.
    if (
      selector === "#draft-discard" &&
      (await page.evaluate(() => document.querySelector("#draft-guard").open))
    )
      await activate("#draft-guard-discard");
  };
}

export function workspaceKeys(channel) {
  return async (name, number) => {
    for (const type of ["keyDown", "keyUp"])
      await channel.send("Input.dispatchKeyEvent", {
        type,
        key: name,
        code: name,
        windowsVirtualKeyCode: number,
        nativeVirtualKeyCode: number,
        ...(type === "keyDown" && name === "Enter" && { text: "\r" }),
      });
  };
}

export async function openInterfaceExample(page) {
  await page.waitForFunction(() => !!window.workspaceExample);
  await page.evaluate(() => {
    document.querySelector("#sample").value = "interface";
    document.querySelector("#open-example").click();
  });
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Workspace opened.",
  );
}

export async function receiveWorkspaceLinks({ page, check, click }) {
  const pickRole = (role) =>
    page.evaluate((role) => {
      const view = workspaceExample.workspace.views.interaction;
      const { scene } = view.state.accepted;
      view.setSelection(
        scene.incidences.find((i) => i.member.role === role).id,
        scene.generation,
      );
    }, role);
  const open = async (key) => {
    await page.evaluate((key) => {
      document.querySelector("#sample").value = key;
      window.beforeOpen = workspaceExample.workspace.views;
    }, key);
    await click("#open-example");
    await page.waitForFunction(
      () =>
        workspaceExample.workspace.views !== window.beforeOpen &&
        document.querySelector("#status").textContent === "Workspace opened.",
    );
    await page.evaluate(() => delete window.beforeOpen);
  };
  await open("1brs-bts");
  await click("[data-pin]");
  for (const [role, ids] of [
    ["positive", ["NE", "CZ", "NH1", "NH2"]],
    ["negative", ["CG", "OD1", "OD2"]],
  ]) {
    await pickRole(role);
    check(
      "whole_" + role + "_group_in_binding_order",
      await page.evaluate((ids) => {
        const rows = [...document.querySelectorAll("[data-role-atom]")];
        return (
          rows.map((b) => b.dataset.roleAtom).join() === ids.join() &&
          rows.every(
            (row) =>
              row.innerText.includes("carrier") &&
              row.innerText.includes("deposited"),
          ) &&
          (!ids.includes("OD1") ||
            rows[1].innerText.includes(
              "OD1 · carrier 17 → deposited index 2896 · ID 2899",
            ))
        );
      }, ids),
    );
    for (const id of ids) {
      await click('[data-role-atom="' + id + '"]');
      await page.waitForFunction(
        (id) =>
          workspaceExample.workspace.views.molecular.state.selection
            ?.semanticId === id,
        id,
      );
      check(
        "inspect_" + role + "_" + id,
        await page.evaluate(
          ({ role, ids }) => {
            const { workspace, samples } = workspaceExample;
            const original = samples["1brs-bts"].interaction;
            const pick = workspace.selectedRole;
            return (
              pick.member.role === role &&
              pick.atoms.map((a) => a.id).join() === ids.join() &&
              workspace.matchingRoles.length === 1 &&
              workspace.matchingRoles[0].member.role === role &&
              document.querySelectorAll("[data-boundary-bond]").length === 4 &&
              JSON.stringify(workspace.views.interaction.exportSnapshot()) ===
                JSON.stringify(original)
            );
          },
          { role, ids },
        ),
      );
    }
  }
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    const { scene } = v.state.accepted;
    v.setSelection(scene.observations[0].id, scene.generation);
  });
  check(
    "ionic_distance_and_separate_legacy_preparation",
    await page.evaluate(() => {
      const { samples, workspace } = workspaceExample;
      const page = workspace.views.interaction.state.accepted.document.page;
      return (
        Math.abs(page.native.page.measurements.distance[0] - 0.24972515) <
          1e-8 &&
        document
          .querySelector(
            "[data-workspace-panel=interaction] [data-inspector-status]",
          )
          .innerText.includes("nm") &&
        JSON.stringify(samples.historical.interaction.document.page).includes(
          "barnase-barstar-legacy-covalent-control@1",
        ) &&
        JSON.stringify(page).includes("owner-prepared-state-0")
      );
    }),
  );
  await click("[data-match-role=negative]");
  check(
    "reverse_pick_keeps_full_group",
    await page.evaluate(
      () => workspaceExample.workspace.selectedRole?.atoms.length === 3,
    ),
  );
  await click("[data-return]");
  await page.waitForFunction(
    () =>
      workspaceExample.workspace.views.molecular.state.accepted.document.context
        .molecule.id === "BTS",
  );
  await open("interface");
  await page.evaluate(() => {
    const picker = document.querySelector("[data-participants]");
    picker.value = "1";
    picker.dispatchEvent(new Event("change"));
  });
  await click("[data-visit]");
  await page.waitForFunction(
    () =>
      document.querySelector("[data-workspace-relationship]").dataset
        .workspaceRelationship === "participant",
  );
  const molecularPick = (id) =>
    page.evaluate((id) => {
      const v = workspaceExample.workspace.views.molecular;
      v.setSelection(
        id ? { kind: "atom", semanticId: id } : null,
        v.state.accepted.scene.generation,
      );
    }, id);
  await molecularPick("atom:0");
  check(
    "reverse_water_preserves_both_legs",
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const { molecular, interaction } = workspace.views;
      const delivered = [0, 0];
      const stops = [molecular, interaction].map((view, i) =>
        view.subscribeSelection(() => delivered[i]++),
      );
      window.links = {
        delivered,
        stops,
        old: document.querySelector("[data-match-role=leg_1_acceptor]"),
      };
      return (
        workspace.matchingRoles.map((r) => r.member.role).join() ===
          "leg_1_acceptor,leg_2_donor" &&
        document.querySelectorAll("[data-match-role]").length === 2
      );
    }),
  );
  await click("[data-match-role=leg_2_donor]");
  check(
    "one_explicit_role_without_a_loop",
    await page.evaluate(() => {
      const { workspace } = workspaceExample;
      const ok =
        links.delivered.join() === "0,1" &&
        workspace.selectedRole?.member.role === "leg_2_donor";
      links.stops.forEach((stop) => stop());
      return ok;
    }),
  );
  await molecularPick("atom:2");
  check(
    "unmatched_atom_and_delayed_action",
    await page.evaluate(() => {
      links.old.click();
      const { workspace } = workspaceExample;
      return (
        workspace.matchingRoles.length === 0 &&
        workspace.selectedRole.member.role === "leg_2_donor" &&
        document
          .querySelector("[data-role-matches]")
          .innerText.includes("No matching roles")
      );
    }),
  );
  await molecularPick("atom:0");
  check(
    "filtered_memberships_remain_explicit",
    await page.evaluate(async () => {
      const { workspace } = workspaceExample;
      const v = workspace.views.interaction;
      const row = document.querySelector("[data-match-role]");
      v.setFilter({ occurrenceIndices: [] }, v.state.accepted.scene.generation);
      row.click();
      await Promise.resolve();
      return (
        !workspace.selectedRole &&
        workspace.matchingRoles.every((r) => r.visualId === null) &&
        document.querySelectorAll("[data-match-role]:disabled").length === 2
      );
    }),
  );
  await molecularPick(null);
  check(
    "clear_removes_role_choices",
    await page.evaluate(
      () => document.querySelector("[data-role-matches]").hidden,
    ),
  );
  await open("1iep-bts");
  check(
    "replacement_retires_previous_role_actions",
    await page.evaluate(() => {
      links.old.click();
      delete window.links;
      return !workspaceExample.workspace.views.interaction.state.selection;
    }),
  );
}
