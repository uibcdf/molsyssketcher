import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";

async function receiveFrameChoices(page, check, receipt) {
  const result = await page.evaluate(async () => {
    const { views, input } = investigationExample;
    const { left, right } = views;
    const control = (side) => document.querySelector(`#${side}-frame`);
    async function chooseFrame(side, value) {
      const select = control(side);
      select.value = value;
      await select.onchange({ target: select });
    }
    const { accepted: currentLeft } = left.state;
    const role = currentLeft.scene.incidences[0];
    left.setSelection(role.id, currentLeft.scene.generation);
    const selection = left.state.selection;
    const currentRight = right.state.accepted;
    const comparison = investigationExample.comparison;
    const rightSvg = document.querySelector("#right-view > svg");
    const hostFetch = window.fetch;
    let hostRefusal;
    window.fetch = async (url, options) => {
      if (!new URL(url, location.href).pathname.endsWith("/verify-quantities"))
        return hostFetch(url, options);
      const request = JSON.parse(options.body);
      const records = JSON.parse(request.quantityRecordsText);
      const distance = records.distance;
      distance.digest =
        distance.digest.slice(0, -1) +
        (distance.digest.endsWith("0") ? "1" : "0");
      request.quantityRecordsText = JSON.stringify(records);
      const response = await hostFetch(url, {
        ...options,
        body: JSON.stringify(request),
      });
      hostRefusal = {
        httpStatus: response.status,
        code: (await response.clone().json()).code,
      };
      return response;
    };
    let refused;
    try {
      await chooseFrame("right", "0");
      refused = {
        hostRefusal,
        rightChoice: control("right").value,
        enabled: !control("right").disabled,
        preserved:
          right.state.accepted === currentRight &&
          document.querySelector("#right-view > svg") === rightSvg &&
          investigationExample.comparison === comparison &&
          left.state.accepted === currentLeft &&
          left.state.selection === selection,
      };
    } finally {
      window.fetch = hostFetch;
    }
    await chooseFrame("right", "0");
    const siblingAdmitted =
      right.state.accepted.document.id === input.frames[0].id &&
      JSON.stringify(right.state.historical.snapshot.document) ===
        JSON.stringify(currentRight.document) &&
      right.state.accepted.pageVerifiedByHost === true;
    await chooseFrame("right", "1");

    const original = input.references["1iep-cation-pi"];
    const file = document.querySelector("#open-left");
    const files = new DataTransfer();
    files.items.add(
      new File([JSON.stringify(original)], "1iep.json", {
        type: "application/json",
      }),
    );
    file.files = files.files;
    await file.onchange({ target: file });
    const external = {
      documentId: left.state.accepted.document.id,
      structureIndex: left.state.accepted.document.page.structureIndex,
      verified: left.state.accepted.pageVerifiedByHost === true,
      leftChoice: control("left").value,
      label: control("left").selectedOptions[0]?.textContent,
    };
    const acceptedRight = right.state.accepted;
    await chooseFrame("left", "0");
    const returned = {
      documentId: left.state.accepted.document.id,
      leftChoice: control("left").value,
      verified: left.state.accepted.pageVerifiedByHost === true,
      otherPaneUnchanged: right.state.accepted === acceptedRight,
    };
    return {
      refused,
      siblingAdmitted,
      external,
      returned,
      expected: { external: original.id, prepared: input.frames[0].id },
    };
  });
  receipt.comparisonFrameChoices = result;
  check(
    "refused_frame_change_preserves_the_accepted_choice_and_both_panes",
    result.refused.hostRefusal?.httpStatus === 422 &&
      result.refused.hostRefusal.code === "quantity-verification-failed" &&
      result.refused.rightChoice === "1" &&
      result.refused.enabled &&
      result.refused.preserved &&
      result.siblingAdmitted,
  );
  check(
    "opened_reference_with_the_same_index_allows_a_return_to_the_prepared_frame",
    result.external.documentId === result.expected.external &&
      result.external.structureIndex === 0 &&
      result.external.verified &&
      result.external.leftChoice === "" &&
      result.external.label === "Opened diagram" &&
      result.returned.documentId === result.expected.prepared &&
      result.returned.leftChoice === "0" &&
      result.returned.verified &&
      result.returned.otherPaneUnchanged,
  );
}

async function receive({ page, check, output, receipt }, send) {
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
    "1brs_both_chemical_parents_and_four_boundaries_are_visible",
    await page.evaluate(() => {
      const list = document.querySelector("#owner-boundaries");
      const rows = [...list.children].map((element) => element.textContent);
      const drawing = document.querySelector("#owner-drawing");
      const { view } = investigationExample.ownerReferences;
      const fragments = view.state.accepted.scene.fragments;
      return (
        !list.hidden &&
        rows.length === 4 &&
        rows.every((line) => line.includes("order 1")) &&
        rows.filter((line) => line.includes("ARG A:83")).length === 2 &&
        rows.filter((line) => line.includes("ASP D:39")).length === 2 &&
        fragments.length === 2 &&
        fragments.every(({ scene }) => scene?.covalentContinuations) &&
        fragments.map(({ scene }) => scene.atoms.length).join() === "11,8" &&
        drawing.querySelectorAll("[data-bond-id]").length === 17 &&
        drawing.querySelectorAll("[data-source-bond-index]").length === 4
      );
    }),
  );
  check(
    "deposited_peptide_boundaries_have_their_own_visible_source_context",
    await page.evaluate(() => {
      const section = document.querySelector("#owner-boundary-context");
      const rows = [...section.querySelectorAll("li")].map(
        (row) => row.textContent,
      );
      return (
        !section.hidden &&
        section.querySelector("h3").textContent ===
          "Deposited peptide boundaries" &&
        rows.length === 4 &&
        [
          ["PHE A:82 C", 621],
          ["ASN A:84 N", 633],
          ["TRP D:38 C", 2947],
          ["ALA D:40 N", 2963],
        ].every(
          ([atom, bond], index) =>
            rows[index].includes(atom) &&
            rows[index].includes(`source bond ${bond}`),
        )
      );
    }),
  );
  async function click(point) {
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        ...point,
        type,
        button: "left",
        buttons: type === "mousePressed" ? 1 : 0,
        clickCount: 1,
      });
  }
  await click(
    await page.evaluate(() => {
      const { view } = investigationExample.ownerReferences;
      const { scene } = view.state.accepted.scene.fragments[0];
      const { position } = scene.atoms.find(
        ({ semanticId }) => semanticId === "N",
      );
      const svg = document.querySelector(
        '#owner-drawing svg[data-parent-index="0"]',
      );
      svg.scrollIntoView({ block: "nearest" });
      const point = new DOMPoint(position.x, position.y).matrixTransform(
        svg.getScreenCTM(),
      );
      return { x: point.x, y: point.y };
    }),
  );
  check(
    "trusted_ionic_fragment_atom_pick_resolves_its_deposited_boundary",
    await page.evaluate(async () => {
      const { describeInteractionTarget } = await import(
        "./assets/share/molsyssketcher/dist/index.js"
      );
      const { view } = investigationExample.ownerReferences;
      const accepted = view.state.accepted;
      const pick = view.state.selection;
      return (
        pick?.kind === "molecular" &&
        pick.molecular.kind === "atom" &&
        pick.molecular.semanticId === "N" &&
        pick.parentIndex === 0 &&
        describeInteractionTarget(accepted.scene, pick).includes(
          "PHE A:82 C",
        ) &&
        describeInteractionTarget(accepted.scene, pick).includes(
          "carrier atom 0 → deposited atom 614, ID 615",
        )
      );
    }),
  );
  check(
    "foreign_deposited_identity_frame_and_state_preserve_the_accepted_view",
    await page.evaluate(async () => {
      const { view } = investigationExample.ownerReferences;
      const accepted = view.state.accepted;
      const selected = view.state.selection;
      const element = document.querySelector("#owner-drawing > svg");
      for (const change of [
        (map) => {
          map.atoms[0].sourceAtomId = "changed";
        },
        (map) => {
          map.nativeStructureIndex += 1;
        },
        (map) => {
          map.sourceChemicalStateIndex += 1;
        },
      ]) {
        const candidate = structuredClone(view.exportSnapshot());
        change(candidate.document.covalentSourceMap);
        const result = await view.replace(candidate);
        if (
          result.status !== "failed" ||
          view.state.accepted !== accepted ||
          view.state.selection !== selected ||
          document.querySelector("#owner-drawing > svg") !== element
        )
          return false;
      }
      return true;
    }),
  );
  async function clickRole(index) {
    await click(
      await page.evaluate((index) => {
        const root = document.querySelector("#owner-drawing > svg");
        root.scrollIntoView({ block: "center" });
        const { view } = investigationExample.ownerReferences;
        const { row } = view.state.accepted.scene.incidences[index];
        const position = new DOMPoint(
          row.x + row.width / 2,
          row.y + row.height / 2,
        ).matrixTransform(root.getScreenCTM());
        return { x: position.x, y: position.y };
      }, index),
    );
  }
  await clickRole(0);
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
  check(
    "positive_role_distinguishes_carrier_atoms_from_deposited_atoms",
    await page.evaluate(async () => {
      const { describeInteractionTarget } = await import(
        "./assets/share/molsyssketcher/dist/index.js"
      );
      const { view } = investigationExample.ownerReferences;
      const description = describeInteractionTarget(
        view.state.accepted.scene,
        view.state.selection,
      );
      return [
        "NE (carrier atom 7 → deposited atom 621, ID 622)",
        "CZ (carrier atom 8 → deposited atom 622, ID 623)",
        "NH1 (carrier atom 9 → deposited atom 623, ID 624)",
        "NH2 (carrier atom 10 → deposited atom 624, ID 625)",
      ].every((label) => description.includes(label));
    }),
  );
  await clickRole(1);
  check(
    "negative_role_lists_only_its_three_mapped_atoms_in_the_visible_inspector",
    await page.evaluate(() => {
      const { view } = investigationExample.ownerReferences;
      const section = document.querySelector("#owner-inspector");
      const message = section.querySelector('[role="status"]').textContent;
      const measurements = document.querySelector("#owner-measurements");
      const selection = view.state.selection;
      return (
        !section.hidden &&
        !measurements.hidden &&
        measurements.textContent.includes("distance 0.24972514891376116 nm") &&
        selection?.kind === "participant" &&
        selection.member.role === "negative" &&
        [
          "CG (carrier atom 16 → deposited atom 2895, ID 2898)",
          "OD1 (carrier atom 17 → deposited atom 2896, ID 2899)",
          "OD2 (carrier atom 18 → deposited atom 2897, ID 2900)",
        ].every((label) => message.includes(label)) &&
        (message.match(/carrier atom /g) ?? []).length === 3
      );
    }),
  );
  check(
    "deposited_atom_search_finds_its_native_participant_role",
    await page.evaluate(() => {
      const section = document.querySelector("#owner-inspector");
      const search = section.querySelector('input[type="search"]');
      search.value = "deposited atom 2896";
      search.dispatchEvent(new Event("input"));
      const options = [...section.querySelectorAll("select option")];
      const exact =
        options.length === 1 && options[0].textContent.startsWith("negative,");
      search.value = "";
      search.dispatchEvent(new Event("input"));
      return exact;
    }),
  );
  await page.evaluate(() =>
    document
      .querySelector("#owner-inspector")
      .scrollIntoView({ block: "center" }),
  );
  await page.screenshot({
    path: join(output, "ionic-inspector-and-boundaries.png"),
  });
  const boundaries = [
    {
      bond: "621",
      parent: 0,
      atom: "N",
      deposited: 614,
      external: "PHE A:82 C",
    },
    {
      bond: "633",
      parent: 0,
      atom: "C",
      deposited: 616,
      external: "ASN A:84 N",
    },
    {
      bond: "2947",
      parent: 1,
      atom: "N",
      deposited: 2890,
      external: "TRP D:38 C",
    },
    {
      bond: "2963",
      parent: 1,
      atom: "C",
      deposited: 2892,
      external: "ALA D:40 N",
    },
  ];
  check(
    "each_deposited_boundary_has_a_keyboard_control",
    await page.evaluate(
      (expected) =>
        [...document.querySelectorAll("#owner-boundaries button")]
          .map((button) => button.dataset.boundaryBond)
          .join() === expected.join(),
      boundaries.map(({ bond }) => bond),
    ),
  );
  async function key(key, code, vk) {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key,
        code,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      });
  }
  await page.evaluate(() =>
    document.querySelector("#owner-boundaries button").focus(),
  );
  for (const [index, expected] of boundaries.entries()) {
    if (index) await key("Tab", "Tab", 9);
    await key(" ", "Space", 32);
    check(
      `keyboard_boundary_${expected.bond}_selects_the_mapped_atom`,
      await page.evaluate(({ bond, parent, atom, deposited, external }) => {
        const { view } = investigationExample.ownerReferences;
        const pick = view.state.selection;
        const detail = document.querySelector("#owner-inspector [role=status]");
        const outline = document.querySelector(
          "#owner-drawing [data-layer=diagram-selection] > [data-parent-index]",
        );
        const bounds = outline?.getBoundingClientRect();
        return (
          document.activeElement.dataset.boundaryBond === bond &&
          pick?.kind === "molecular" &&
          pick.molecular.kind === "atom" &&
          pick.parentIndex === parent &&
          pick.molecular.semanticId === atom &&
          outline?.dataset.parentIndex === String(parent) &&
          bounds?.width > 0 &&
          bounds.height > 0 &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight &&
          detail.textContent.includes(`deposited atom ${deposited}`) &&
          detail.textContent.includes(external) &&
          detail.textContent.includes(`source bond ${bond}`) &&
          document
            .querySelector("#owner-measurements")
            .textContent.includes("distance 0.24972514891376116 nm")
        );
      }, expected),
    );
  }
  await page.screenshot({ path: join(output, "ionic-boundary-keyboard.png") });
  check(
    "reopen_rebinds_boundary_controls_and_refuses_retired_atom_targets",
    await page.evaluate(async () => {
      const { view } = investigationExample.ownerReferences;
      const target = { parentIndex: 0, atomId: "N" };
      const oldGeneration = view.state.accepted.scene.generation;
      const button = document.querySelector("#owner-boundaries button");
      if ((await view.replace(view.exportSnapshot())).status !== "accepted")
        return false;
      const currentButton = document.querySelector("#owner-boundaries button");
      if (currentButton === button || button.isConnected) return false;
      button.click();
      if (view.state.selection) return false;
      const generation = view.state.accepted.scene.generation;
      for (const [candidate, suppliedGeneration] of [
        [target, oldGeneration],
        [{ parentIndex: 2, atomId: "N" }, generation],
      ]) {
        try {
          view.setSelection(candidate, suppliedGeneration);
          return false;
        } catch (error) {
          if (error.code !== "invalid-input" || view.state.selection)
            return false;
        }
      }
      currentButton.click();
      return view.state.selection?.molecular.semanticId === "N";
    }),
  );
  check(
    "summary_disables_only_its_boundary_controls_and_refuses_hidden_atoms",
    await page.evaluate(async () => {
      const { view } = investigationExample.ownerReferences;
      view.setPresentation(
        { collapsedParents: [0] },
        view.state.accepted.scene.generation,
      );
      await Promise.resolve();
      const disabled = [
        ...document.querySelectorAll("#owner-boundaries button:disabled"),
      ]
        .map((button) => button.dataset.boundaryBond)
        .join();
      const selected = view.state.selection;
      try {
        view.setSelection(
          { parentIndex: 0, atomId: "N" },
          view.state.accepted.scene.generation,
        );
        return false;
      } catch (error) {
        if (
          error.code !== "invalid-input" ||
          view.state.selection !== selected ||
          disabled !== "621,633"
        )
          return false;
      }
      view.setPresentation(
        { collapsedParents: [] },
        view.state.accepted.scene.generation,
      );
      await Promise.resolve();
      return (
        document.querySelectorAll("#owner-boundaries button:enabled").length ===
        4
      );
    }),
  );
  const refusal = await page.evaluate(async () => {
    const { view, pages } = investigationExample.ownerReferences;
    const selector = document.querySelector("#owner-page");
    const drawing = document.querySelector("#owner-drawing > svg");
    const measurements = document.querySelector("#owner-measurements");
    const boundaries = document.querySelector("#owner-boundaries");
    const button = boundaries.querySelector("button");
    button.click();
    await Promise.resolve();
    const { accepted, selection } = view.state;
    const boundaryText = boundaries.textContent;
    const measurementText = measurements.textContent;
    const hostFetch = window.fetch;
    const candidate = pages.get("1iep-cation-pi").page.native.page;
    let hostRefusal;
    window.fetch = async (url, options) => {
      if (!new URL(url, location.href).pathname.endsWith("/verify-quantities"))
        return hostFetch(url, options);
      const request = JSON.parse(options.body);
      if (request.page.method !== candidate.method)
        return hostFetch(url, options);
      const records = JSON.parse(request.quantityRecordsText);
      records.distance.digest = records.distance.digest.replace(
        /.$/u,
        (last) => (last === "0" ? "1" : "0"),
      );
      request.quantityRecordsText = JSON.stringify(records);
      const response = await hostFetch(url, {
        ...options,
        body: JSON.stringify(request),
      });
      hostRefusal = {
        httpStatus: response.status,
        ...(await response.clone().json()),
      };
      return response;
    };
    try {
      selector.value = "1iep-cation-pi";
      await selector.onchange();
      return {
        hostRefusal,
        chosenPage: selector.value,
        enabled: !selector.disabled,
        status: document.querySelector("#owner-status").textContent,
        sameView:
          view.state.accepted === accepted &&
          view.state.selection === selection &&
          selection?.kind === "molecular" &&
          document.querySelector("#owner-drawing > svg") === drawing,
        sameSourceDetails:
          !measurements.hidden &&
          measurements.textContent === measurementText &&
          measurementText.includes("distance 0.24972514891376116 nm") &&
          button.isConnected &&
          boundaries.textContent === boundaryText &&
          boundaries.children.length === 4,
      };
    } finally {
      window.fetch = hostFetch;
    }
  });
  receipt.refusedOwnerPage = refusal;
  check(
    "a_refused_owner_page_keeps_the_exact_accepted_choice_and_source_details",
    refusal.hostRefusal?.httpStatus === 422 &&
      refusal.hostRefusal.code === "quantity-verification-failed" &&
      refusal.chosenPage === "1brs-ionic" &&
      refusal.enabled &&
      refusal.status.includes("Still showing 1BRS ionic contact.") &&
      refusal.sameView &&
      refusal.sameSourceDetails,
  );
  await page.evaluate(() => {
    const selector = document.querySelector("#owner-page");
    selector.value = "1iep-cation-pi";
    selector.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(
    () => !document.querySelector("#owner-page").disabled,
  );
  check(
    "switching_to_an_unmapped_case_retires_ionic_map_and_boundary_details",
    await page.evaluate(() => {
      const { view, pages } = investigationExample.ownerReferences;
      return (
        view.state.accepted.document.id === pages.get("1iep-cation-pi").id &&
        view.state.accepted.pageVerifiedByHost === true &&
        document.querySelector("#owner-page").value === "1iep-cation-pi" &&
        document.querySelector("#owner-inspector").hidden &&
        document.querySelector("#owner-boundary-context").hidden &&
        document.querySelector("#owner-measurements").hidden &&
        document.querySelector("#owner-measurements").textContent === "" &&
        document.querySelector("#owner-boundaries").childElementCount === 0
      );
    }),
  );
  const summary = await page.evaluate(
    () => investigationExample.input.references["temporal-presence"].summary,
  );
  writeFileSync(
    join(output, "owner-references.json"),
    JSON.stringify({ summary, pages }) + "\n",
  );
  await receiveFrameChoices(page, check, receipt);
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
