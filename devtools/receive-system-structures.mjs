import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

// Intercept one response. Simulate a worker timeout at the transport
// boundary. Other controls use the real worker and can delay its reply
// past cancellation in either transport.
export async function intercept(mode) {
  delete window.releaseStructure;
  const timeout = JSON.stringify({
    status: "failed",
    code: "provider-timeout",
  });
  const deliver = (text, send) => {
    const result = JSON.parse(text);
    if (mode === "delay") {
      window.releaseStructure = () => send(text);
      return;
    }
    if (mode === "summary") {
      window.receivedSummary = result.window;
      send(text);
      return;
    }
    if (mode === "other-source") {
      const w = result.window;
      w.structures[0].sourceIndex++;
      w.attachment.frames[0].sourceIndex++;
      w.presence.summary.report.structures[0].source_structure_index++;
      send(JSON.stringify(result));
      return;
    }
    if (mode === "other-axis") {
      result.window.attachment.atoms.chemicalAtomIndices.reverse();
      send(JSON.stringify(result));
      return;
    }
    if (mode === "replay-relation") {
      // Session replay reads the saved structure before the summary.
      void intercept("summary-relation").then(() => send(text));
      return;
    }
    if (mode === "replay-reader") {
      void intercept("summary-reader").then(() => send(text));
      return;
    }
    if (mode === "summary-reader") {
      result.reader.version = "0.0.0+other";
      send(JSON.stringify(result));
      return;
    }
    if (mode === "summary-occurrence") {
      const w = result.window;
      w.structures[0].occurrenceIndices[0] = 0;
      w.presence.summary.report.structures[0].occurrence_indices[0] = 0;
      send(JSON.stringify(result));
      return;
    }
    if (mode === "summary-relation") {
      const parts =
        result.window.presence.summary.report.relations[0].participants;
      for (const key of ["atom_indices", "source_atom_indices"])
        [parts[0][key], parts[2][key]] = [parts[2][key], parts[0][key]];
      send(JSON.stringify(result));
      return;
    }
    if (mode === "denominator") {
      result.window.presence.weightedDenominator += 50;
      send(JSON.stringify(result));
      return;
    }
    if (mode === "viewer-map") {
      result.window.attachment.atoms.topologyIndices.splice(17, 1);
      send(JSON.stringify(result));
      return;
    }
    if (mode === "viewer-oxygen-names") {
      const names = result.window.viewer.payload.atoms.atom_name;
      if (names[17] !== "OD1" || names[18] !== "OD2")
        throw Error("Expected the original ASP D39 oxygen labels");
      [names[17], names[18]] = [names[18], names[17]];
      send(JSON.stringify(result));
      return;
    }
    if (mode === "viewer-capture") {
      window.testViewerPayload = result.window.viewer.payload;
      send(text);
      return;
    }
    const native = result.window.diagram.page.native;
    if (mode === "geometry-role") {
      const roles = result.window.coordinateCheck.observations[0].roles;
      [roles.donor, roles.acceptor] = [roles.acceptor, roles.donor];
      send(JSON.stringify(result));
      return;
    }
    if (mode === "reused-occurrence") {
      native.page.occurrence_indices[0] = 0;
      send(JSON.stringify(result));
      return;
    }
    if (mode === "changed-relation") {
      native.page.participant_atoms.reverse();
      send(JSON.stringify(result));
      return;
    }
    if (mode === "renamed") {
      result.window.diagram.parents
        .flatMap((p) => p.summary.provenance.h5msmAtoms)
        .find((a) => a.index === 2361).name = "changed";
      send(JSON.stringify(result));
      return;
    }
    if (mode === "overlap") {
      native.page.occurrence_indices[0] = 7;
      send(JSON.stringify(result));
      return;
    }
    if (mode === "occurrence") {
      native.page.occurrence_indices[1] += 1;
      send(JSON.stringify(result));
      return;
    }
    const record = native.quantityRecords.hydrogen_acceptor_distance;
    const old = record.digest;
    record.digest = old.slice(0, -1) + (old.endsWith("0") ? "1" : "0");
    native.quantityRecordsText = native.quantityRecordsText.replace(
      old,
      record.digest,
    );
    send(JSON.stringify(result));
  };
  if (window.molsyssketcherProvider) {
    const channel = window.molsyssketcherProvider;
    const bridge = await channel;
    let receive;
    window.molsyssketcherProvider = Promise.resolve({
      prepared: {
        connect(fn) {
          receive = fn;
        },
        disconnect() {},
      },
      inspectStructure(key, body) {
        window.molsyssketcherProvider = channel;
        if (mode === "viewer-timeout")
          return queueMicrotask(() => receive(key, timeout));
        function capture(id, text) {
          if (id !== key) return;
          bridge.prepared.disconnect(capture);
          deliver(text, (value) => receive(id, value));
        }
        bridge.prepared.connect(capture);
        bridge.inspectStructure(key, body);
      },
      cancel() {},
    });
  } else {
    const original = window.fetch;
    window.fetch = async (...args) => {
      window.fetch = original;
      if (mode === "viewer-timeout")
        return new Response(timeout, { status: 504 });
      const response = await original(...args);
      if (!response.ok) return response;
      const text = await response.text();
      return new Promise((resolve) =>
        deliver(text, (value) => resolve(new Response(value))),
      );
    };
  }
}

export async function openSystem({ page, click, load, previous }, name) {
  if (!(await page.evaluate(() => document.querySelector("#systems").open)))
    await click("#systems > summary");
  await page.evaluate(() => {
    document.querySelector("#system-status").textContent = "";
  });
  await load("#system-file", join(previous, name + ".h5msm"));
  await page.waitForFunction(
    () =>
      document.querySelector("#system-status").textContent ===
      "Catalogue opened.",
  );
}

export async function receiveStructures({
  page,
  check,
  click,
  load,
  previous,
  save,
  output,
}) {
  await page.waitForFunction(() => !!window.workspaceExample);
  const pages = {};
  let step = 0;
  const catalogue = (name) => openSystem({ page, click, load, previous }, name);
  const show = async (id) => {
    await click("#system-" + id);
    await page.waitForFunction(
      () => document.querySelector("#system-cancel").disabled,
    );
    return page.evaluate(() => {
      const { accepted, selection } =
        workspaceExample.workspace.views.interaction.state;
      return {
        position: document.querySelector("#system-position").textContent,
        message: document.querySelector("#system-status").textContent,
        folded: !document.querySelector("#systems").open,
        verified: accepted?.pageVerifiedByHost,
        observations: accepted?.scene.topology.observations.length,
        selected: !!selection,
        page: accepted?.document.page,
      };
    });
  };
  const receive = async (name, button, i, source, coverage, n) => {
    const state = await show(button);
    if (state.message) throw Error(name + " " + i + " " + state.message);
    const page = state.page;
    const key = name + i;
    const repeated = key in pages;
    check(
      ++step + "_" + key + (repeated ? "_return" : "_verified"),
      state.verified === true &&
        state.folded &&
        !state.selected &&
        state.observations === n &&
        page.structureIndex === i &&
        page.native.page.structure_source_indices[i] === source &&
        page.document.parents.every(
          (p) => p.preparation.id === "chemical_states/0",
        ) &&
        state.position ===
          "Structure " +
            i +
            " · Source " +
            source +
            " · Stored structure " +
            i +
            " · Chemical state 0 · " +
            coverage &&
        (!repeated || isDeepStrictEqual(pages[key], page.native)),
    );
    pages[key] = page.native;
    return page.native.page;
  };
  const temporal = "temporal-presence";
  await catalogue(temporal);
  const first = await receive(
    temporal,
    "open",
    0,
    4,
    "Evaluated · 2 observations",
    2,
  );
  check(
    "parallel_observations_and_units",
    isDeepStrictEqual(first.occurrence_indices, [0, 1]) &&
      isDeepStrictEqual(
        first.measurements.hydrogen_acceptor_distance,
        [0.19, 0.19],
      ) &&
      first.measure_units.hydrogen_acceptor_distance === "nm",
  );
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    const { scene } = v.state.accepted;
    const pick = () => v.setSelection(scene.incidences[0].id, scene.generation);
    pick();
    window.rejectOldPick = () => {
      try {
        pick();
      } catch (error) {
        return error.code === "invalid-input" && !v.state.selection;
      }
      return false;
    };
  });
  await receive(temporal, "next", 1, 9, "Evaluated · no observations", 0);
  await receive(temporal, "next", 2, 18, "Not evaluated", 0);
  await page.evaluate(() => {
    const input = document.querySelector("#system-index");
    input.value = "0";
    input.dispatchEvent(new Event("input"));
  });
  await receive(temporal, "open", 0, 4, "Evaluated · 2 observations", 2);
  check(
    "stale_role_rejected_after_return",
    await page.evaluate(() => window.rejectOldPick()),
  );
  await save("#save", "interaction.json");
  await save("#interaction-svg", "interaction.svg");
  check(
    "verified_figure",
    !readFileSync(join(output, "interaction.svg"), "utf8").includes(
      "Unverified page measurements",
    ),
  );
  await page.evaluate(() => {
    document.querySelector("#status").textContent = "";
  });
  await load("#open-file", join(output, "interaction.json"));
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Diagram opened.",
  );
  check(
    "ordinary_json_reopens_without_inheriting_host_verification",
    await page.evaluate(() => {
      const v = workspaceExample.workspace.views.interaction;
      return (
        !v.state.accepted.pageVerifiedByHost &&
        !document.querySelector("#system-position").textContent &&
        v.state.accepted.scene.topology.observations.length === 2
      );
    }),
  );
  await page.evaluate(() => {
    document.querySelector("#sample").value = "ethanol-water";
    document.querySelector("#example-scope").value = "molecular";
  });
  await click("#open-example");
  await page.waitForFunction(
    () => document.querySelector("#status").textContent === "Molecule opened.",
  );
  await click("#draft-start");
  await page.waitForFunction(
    () => !!document.querySelector('#draft-atom option[value="atom:0"]'),
  );
  await page.evaluate(() => {
    const atom = document.querySelector("#draft-atom");
    atom.value = "atom:0";
    atom.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("#draft-remove-atom");
  await page.waitForFunction(
    () => !document.querySelector("#draft-undo").disabled,
  );
  await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const { molecular: v } = workspace.views;
    v.setSelection(
      { kind: "atom", semanticId: "atom:0" },
      v.state.accepted.scene.generation,
    );
    const before = v.state;
    window.keptMolecule = () =>
      workspace.views.molecular === v &&
      !!before.selection &&
      v.state.selection === before.selection &&
      v.state.accepted === before.accepted &&
      !document.querySelector("#draft-undo").disabled &&
      !document.querySelector('#draft-atom option[value="atom:0"]') &&
      !document.querySelector("#draft-guard").open;
  });
  await page.evaluate(intercept, "delay");
  await click("#system-next");
  await page.waitForFunction(() => !!window.releaseStructure);
  await receive(temporal, "next", 2, 18, "Not evaluated", 0);
  check(
    "late_structure_1_cannot_replace_2",
    await page.evaluate(async () => {
      const v = workspaceExample.workspace.views.interaction;
      const before = v.state.accepted;
      window.releaseStructure();
      await new Promise((r) => setTimeout(r, 100));
      return (
        v.state.accepted === before &&
        document.querySelector("#system-index").value === "2" &&
        window.keptMolecule()
      );
    }),
  );
  await receive(temporal, "previous", 1, 9, "Evaluated · no observations", 0);
  await receive(temporal, "previous", 0, 4, "Evaluated · 2 observations", 2);
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    const { scene } = v.state.accepted;
    v.setSelection(scene.incidences[0].id, scene.generation);
    const before = v.state;
    const position = document.querySelector("#system-position").textContent;
    window.unchanged = () =>
      v.state.accepted === before.accepted &&
      before.accepted.pageVerifiedByHost === true &&
      v.state.selection === before.selection &&
      !!before.selection &&
      document.querySelector("#system-index").value === "0" &&
      document.querySelector("#system-position").textContent === position &&
      window.keptMolecule();
  });
  await page.evaluate(intercept, "delay");
  await click("#system-next");
  await page.waitForFunction(() => !!window.releaseStructure);
  await click("#system-cancel");
  check(
    "cancel_preserves_both_selections_and_dirty_draft",
    await page.evaluate(async () => {
      window.releaseStructure();
      await new Promise((r) => setTimeout(r, 100));
      return window.unchanged();
    }),
  );
  await page.evaluate(intercept, "alter");
  const refused = await show("open");
  check(
    "altered_seal_refused_before_swap",
    refused.message.includes("measurements") &&
      (await page.evaluate(() => window.unchanged())),
  );
  await catalogue("independent");
  const missing = await show("open");
  check(
    "unattached_analysis_preserves_accepted_page",
    missing.message.includes("no complete link") &&
      missing.selected &&
      missing.verified === true &&
      isDeepStrictEqual(missing.page.native, pages[temporal + "0"]),
  );
  for (const [name, count] of [
    ["1iep-cation-pi", 0],
    ["1brs-ionic", 1],
    ["4g0c-water-bridge", 1],
  ]) {
    await catalogue(name);
    await receive(
      name,
      "open",
      0,
      0,
      count ? "Evaluated · 1 observation" : "Evaluated · no observations",
      count,
    );
  }
  const ionic = pages["1brs-ionic0"].page;
  const water = pages["4g0c-water-bridge0"].page;
  check(
    "ionic_distance_and_water_roles",
    ionic.measurements.distance[0] === 0.24972514891376116 &&
      ionic.measure_units.distance === "nm" &&
      water.participant_roles.length === 6 &&
      Object.keys(water.measurements).length === 10,
  );
  // The ninth observation carries a negative distance in the synthetic
  // H5MSM itself. Only the second page sees it. No reply is intercepted.
  await catalogue("negative-distance");
  const good = await show("open");
  await page.evaluate(() => {
    const v = workspaceExample.workspace.views.interaction;
    const { scene } = v.state.accepted;
    v.setSelection(scene.incidences[0].id, scene.generation);
    const { accepted, selection } = v.state;
    window.sameFirst = () =>
      v.state.accepted === accepted && v.state.selection === selection;
  });
  const invalid = await show("later");
  check(
    "negative_length_in_file_keeps_first_page_selection_and_draft",
    good.verified &&
      good.observations === 8 &&
      invalid.message.includes("A length is negative") &&
      invalid.message.includes("unchanged") &&
      invalid.selected &&
      invalid.position === good.position &&
      (await page.evaluate(() => window.sameFirst() && window.keptMolecule())),
  );
  await catalogue("synthetic-pages");
  const start = await show("open");
  check(
    "first_eight_of_nine",
    start.verified === true &&
      start.observations === 8 &&
      start.position.endsWith("Showing 1–8") &&
      isDeepStrictEqual(
        start.page.native.page.occurrence_indices,
        [0, 1, 2, 3, 4, 5, 6, 7],
      ),
  );
  await page.evaluate(intercept, "alter");
  const failed = await show("later");
  check(
    "failed_next_page_retains_first",
    failed.message.includes("measurements") &&
      failed.position === start.position &&
      isDeepStrictEqual(failed.page, start.page),
  );
  const last = await show("later");
  check(
    "ninth_observation",
    last.verified === true &&
      last.observations === 1 &&
      last.position.endsWith("Showing 9–9") &&
      isDeepStrictEqual(last.page.native.page.occurrence_indices, [8]),
  );
  const back = await show("earlier");
  check(
    "previous_observations",
    back.verified === true && isDeepStrictEqual(back.page, start.page),
  );
  const second = await show("next");
  check(
    "stored_axis_and_chemical_state_change",
    start.position.includes(
      "Structure 0 · Source 4 · Stored structure 2 · Chemical state 0",
    ) &&
      second.position.includes(
        "Structure 1 · Source 9 · Stored structure 0 · Chemical state 1",
      ) &&
      second.verified === true &&
      second.page.document.parents.every(
        (p) => p.preparation.id === "chemical_states/1",
      ),
  );
  check(
    "unrelated_molecule_pick_and_dirty_draft_survive_all_structures",
    await page.evaluate(() => window.keptMolecule()),
  );
  await click("#draft-discard");
  writeFileSync(join(output, "pages.json"), JSON.stringify(pages));
}
