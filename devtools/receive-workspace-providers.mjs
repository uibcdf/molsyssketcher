import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  browserDisplayArgs,
  receiveBrowserExample,
  withLoopbackExample,
} from "./browser-example.mjs";
import { receiveQtExample } from "./qt-example.mjs";
import { openInterfaceExample } from "./workspace-journeys.mjs";

export async function receiveImports({ page, check }) {
  if (
    !(await page.evaluate(
      () => !!workspaceExample.workspace.views.interaction.state.accepted,
    ))
  )
    await openInterfaceExample(page);
  await page.evaluate(() => {
    const { interaction } = workspaceExample.workspace.views;
    const { scene } = interaction.state.accepted;
    interaction.setSelection(scene.incidences[0].id, scene.generation);
    const before = interaction.state;
    window.sameDiagram = () =>
      interaction === workspaceExample.workspace.views.interaction &&
      before.accepted === interaction.state.accepted &&
      before.selection === interaction.state.selection;
    document.querySelector("#import-tools").open = true;
  });
  const submit = async (format, data) => {
    await page.evaluate(
      ({ format, data }) => {
        const q = (id) => document.getElementById(id);
        q("source-format").value = format;
        q("source-file").value = "";
        q("source-text").value = data;
        if (format !== "smiles") {
          const transfer = new DataTransfer();
          transfer.items.add(new File([data], "test." + format));
          q("source-file").files = transfer.files;
          q("source-text").value = "ignored";
        }
        q("import-form").requestSubmit();
      },
      { format, data },
    );
  };
  async function prepare(format, data, ok = true) {
    await submit(format, data);
    await page.waitForFunction(
      () => !document.querySelector("#import-submit").disabled,
    );
    const result = await page.evaluate(
      ({ format, data }) => {
        const { molecular } = workspaceExample.workspace.views;
        const source = molecular.state.accepted.document.original;
        return {
          same: sameDiagram(),
          matches: source.data === data && source.format === format,
          message: document.querySelector("#status").textContent,
        };
      },
      { format, data },
    );
    if (
      !result.same ||
      result.matches !== ok ||
      (result.message === "Molecule prepared.") !== ok
    )
      throw Error(format + " " + JSON.stringify(result));
    return result.message;
  }
  await prepare("smiles", "CCO");
  const mol = await page.evaluate(() =>
    workspaceExample.workspace.views.molecular.exportChemical("mol"),
  );
  await prepare("mol", mol);
  const sdf = mol.trimEnd() + "\n$$$$\n";
  await prepare("sdf", sdf);
  check("smiles_mol_sdf_keep_declared_format_source_and_live_diagram", true);
  await page.evaluate(() => {
    const { molecular } = workspaceExample.workspace.views;
    const { scene } = molecular.state.accepted;
    molecular.setSelection(
      { kind: "atom", semanticId: scene.atoms[0].semanticId },
      scene.generation,
    );
    const before = molecular.state;
    window.samePair = () =>
      sameDiagram() &&
      before.accepted === molecular.state.accepted &&
      before.selection === molecular.state.selection;
  });
  await prepare("smiles", "C(", false);
  await prepare("sdf", sdf.repeat(2), false);
  check(
    "malformed_and_multi_record_keep_both_selections",
    await page.evaluate(() => samePair()),
  );
  if (!(await page.evaluate(() => !!window.molsyssketcherDraftChannel))) {
    await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        window.fetch = original;
        return new Response(JSON.stringify({ code: "MSS-RDKIT-MISSING" }), {
          status: 503,
        });
      };
    });
    check(
      "unavailable_provider_preserves_pair",
      (await prepare("smiles", "CO", false)).includes("unavailable") &&
        (await page.evaluate(() => samePair())),
    );
    await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        window.fetch = original;
        const response = await original(...args);
        if (!response.ok) throw Error("Expected successful preparation");
        return new Promise((resolve) => {
          window.releaseSource = () => resolve(response);
        });
      };
    });
    await submit("smiles", "CO");
    await page.waitForFunction(() => !!window.releaseSource);
    await page.evaluate(() => document.querySelector("#import-cancel").click());
    await page.waitForFunction(
      () => !document.querySelector("#import-submit").disabled,
    );
    await page.evaluate(async () => {
      releaseSource();
      await new Promise((done) => setTimeout(done, 80));
    });
    check(
      "canceled_late_rdkit_response_cannot_publish",
      await page.evaluate(
        () =>
          samePair() &&
          document.querySelector("#status").textContent === "Import canceled.",
      ),
    );
  }
  check(
    "canceled_file_read_cannot_replace_either_view",
    await page.evaluate(async () => {
      const get = (key) => document.getElementById(key);
      get("source-format").value = "smiles";
      const transfer = new DataTransfer();
      transfer.items.add(new File(["CO"], "late.smi"));
      const file = get("source-file");
      file.files = transfer.files;
      file.dispatchEvent(new Event("change"));
      const original = file.files[0].arrayBuffer.bind(file.files[0]);
      let release;
      file.files[0].arrayBuffer = () =>
        new Promise((resolve) => {
          release = () => resolve(original());
        });
      get("import-form").requestSubmit();
      const locked =
        file.disabled &&
        get("source-text").disabled &&
        !get("import-cancel").disabled;
      get("import-cancel").click();
      if (file.disabled || get("import-submit").disabled) return false;
      const first = release;
      get("import-form").requestSubmit();
      first();
      await new Promise((done) => setTimeout(done, 80));
      const stillReading =
        file.disabled && get("status").textContent === "Reading molecule file…";
      get("import-cancel").click();
      release();
      await new Promise((done) => setTimeout(done, 80));
      return (
        locked &&
        stillReading &&
        !file.disabled &&
        samePair() &&
        get("status").textContent === "Import canceled."
      );
    }),
  );
  check(
    "file_activates_format_and_typing_restores_text_format",
    await page.evaluate(() => {
      const get = (key) => document.getElementById(key);
      get("import-use-text").click();
      const transfer = new DataTransfer();
      transfer.items.add(new File(["not a molfile"], "old.MOL"));
      const file = get("source-file");
      file.files = transfer.files;
      file.dispatchEvent(new Event("change"));
      const activated =
        get("source-format").value === "mol" &&
        get("import-active").textContent.includes("old.MOL");
      const text = get("source-text");
      text.value = "[CH3:1]CO";
      text.dispatchEvent(new Event("input", { bubbles: true }));
      return (
        activated &&
        !file.files.length &&
        get("source-format").value === "smiles" &&
        get("import-active").textContent.includes("Using text") &&
        get("import-use-text").hidden
      );
    }),
  );
  await page.evaluate(() =>
    document.getElementById("import-form").requestSubmit(),
  );
  await page.waitForFunction(
    () => !document.getElementById("import-submit").disabled,
  );
  check(
    "pasted_atom_maps_remain_read_only_and_exportable",
    await page.evaluate(
      () =>
        sameDiagram() &&
        workspaceExample.workspace.views.molecular.state.accepted.document
          .original.data === "[CH3:1]CO" &&
        !document.querySelector("#draft-start") &&
        !!document.querySelector("#draft-source-declaration") &&
        document
          .querySelector("[data-draft-stereo-scope]")
          .textContent.includes("atom maps"),
    ),
  );
  await prepare("smiles", "C[C@H](O)F");
  check(
    "stereo_import_stays_read_only",
    await page.evaluate(
      () =>
        !!document.querySelector("[data-draft-stereo-scope]") &&
        !document.querySelector("#draft-start"),
    ),
  );
  await page.evaluate(() => {
    delete window.sameDiagram;
    delete window.samePair;
    delete window.releaseSource;
    document.querySelector("#import-tools").open = false;
  });
}

export async function verify({ page, check, output }, records) {
  await openInterfaceExample(page);
  const current = () =>
    page.evaluate(
      () =>
        workspaceExample.workspace.views.interaction.state.accepted
          ?.pageVerifiedByHost === true &&
        document
          .querySelector("#verification")
          .innerText.includes("PyUnitWizard"),
    );
  check("verified_initial_page", await current());
  const serialized = await page.evaluate(() =>
    JSON.stringify(workspaceExample.samples["1brs-bts"]),
  );
  const saved = JSON.parse(serialized);
  async function reopen(data) {
    await page.evaluate(
      (data) => {
        const picker = document.querySelector("#open-file");
        const files = new DataTransfer();
        files.items.add(new File([data], "workspace.json"));
        picker.files = files.files;
        picker.dispatchEvent(new Event("change"));
      },
      typeof data === "string" ? data : JSON.stringify(data),
    );
    await page.waitForFunction(
      () => document.querySelector("#cancel").disabled,
    );
    return page.evaluate(() => document.querySelector("#status").textContent);
  }
  check(
    "verified_ionic_open",
    (await reopen(saved)) === "Workspace opened." && (await current()),
  );
  const accepted = await page.evaluate(() => {
    const { workspace } = workspaceExample;
    const { molecular, interaction } = workspace.views;
    molecular.setSelection(
      { kind: "atom", semanticId: "atom:0" },
      molecular.state.accepted.scene.generation,
    );
    const { scene } = interaction.state.accepted;
    interaction.setSelection(scene.incidences[0].id, scene.generation);
    const before = [molecular.state, interaction.state];
    window.replacedOnlyDiagram = () =>
      workspace.views.molecular === molecular &&
      workspace.views.interaction === interaction &&
      molecular.state.accepted === before[0].accepted &&
      molecular.state.selection === before[0].selection &&
      interaction.state.accepted !== before[1].accepted &&
      interaction.state.selection === null;
    window.replacedBothViews = () =>
      workspace.views.molecular !== molecular &&
      workspace.views.interaction !== interaction;
    window.preserved = () =>
      [workspace.views.molecular, workspace.views.interaction].every(
        (v, i) =>
          v.state.accepted === before[i].accepted &&
          v.state.selection === before[i].selection,
      );
    return workspace.exportSnapshot();
  });
  check(
    "no_exported_verification",
    !JSON.stringify(accepted).includes("pageVerifiedByHost"),
  );
  check(
    "verified_figure_has_no_warning",
    await page.evaluate(
      () =>
        !workspaceExample.workspace.views.interaction
          .exportFigureSvg()
          .includes("Unverified page measurements"),
    ),
  );
  writeFileSync(
    join(output, "verified.workspace.json"),
    JSON.stringify(accepted),
  );
  const kept = (...reasons) =>
    page.evaluate((parts) => {
      const note = document.querySelector("#open-problem");
      // Inline alerts have zero clientHeight even when their lines are visible.
      const rect = note.getBoundingClientRect();
      return (
        preserved() &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.top < innerHeight &&
        rect.bottom > 0 &&
        getComputedStyle(note).visibility === "visible" &&
        note.innerText.includes("Your current work is still open.") &&
        parts.every((text) => note.innerText.includes(text))
      );
    }, reasons);
  // These declarations probe capability routing before any graph is read.
  if (
    await page.evaluate(
      () => !document.querySelector('meta[name="molecular-draft-provider"]'),
    )
  ) {
    for (const kind of ["molecular-view-draft", "sketcher-workspace-draft"]) {
      check(
        "needs_editor_" + kind,
        (await reopen({ schemaVersion: 1, kind })) ===
          "The draft could not be opened." &&
          (await current()) &&
          (await kept("editor enabled")),
      );
    }
  }
  // Use raw file text. A round trip through an object would drop the first limit.
  const repeatedRecord = structuredClone(saved);
  const record = repeatedRecord.interaction.document.page.native;
  record.quantityRecordsText = record.quantityRecordsText.replace(
    /^\s*\{/,
    '{"distance":null,',
  );
  for (const [name, raw, reason] of [
    [
      "repeated_cutoff",
      serialized.replace(
        '"distance_threshold":',
        '"distance_threshold":{"value":0.2,"unit":"nm"},\n"distance_threshold":',
      ),
      "“distance_threshold” in the file at line 2, column 1",
    ],
    [
      "escaped_cutoff",
      JSON.stringify(saved.interaction).replace(
        '"distance_threshold":',
        '"distance\\u005fthreshold":{"value":0.2,"unit":"nm"},\n"distance_threshold":',
      ),
      "“distance_threshold” in the file at line 2, column 1",
    ],
    [
      "repeated_schema",
      '{"schemaVersion":99,\n' + serialized.slice(1),
      "“schemaVersion” in the file",
    ],
    ["repeated_quantity", repeatedRecord, "“distance” in the embedded record"],
    [
      "diagram_quantity",
      repeatedRecord.interaction,
      "“distance” in the embedded record",
    ],
  ]) {
    check(
      "reject_" + name + "_and_keep_verified_pair",
      (await reopen(raw)) === "The workspace could not be opened." &&
        (await current()) &&
        (await kept(reason, "First occurrence at line")),
    );
    if (name === "repeated_cutoff")
      await page
        .locator("#workspace-notice")
        .screenshot?.({ path: join(output, "repeated-field.png") });
  }
  for (const variant of [
    "seal",
    "unit",
    "angle",
    "ionic_limit",
    "angle_limit",
    "limit_unit",
    "missing",
    "distance",
    "unsafe_integer",
    "scope",
    "source_map",
  ]) {
    const candidate =
      variant === "angle" || variant === "angle_limit"
        ? await page.evaluate(() =>
            JSON.parse(JSON.stringify(workspaceExample.samples["1iep-bts"])),
          )
        : structuredClone(saved);
    const n = candidate.interaction.document.page.native;
    if (variant === "scope") {
      for (const key of ["atom_indices_b", "universe_indices"])
        n.evaluationScope[key] = n.evaluationScope[key].filter((i) => i !== 17);
    }
    if (variant === "source_map") {
      n.page.atom_source_indices[17] = n.page.atom_source_indices[16];
      candidate.interaction.document.page.correspondence.atoms.find(
        (a) => a.index === 17,
      ).sourceIndex = n.page.atom_source_indices[16];
    }
    if (variant === "distance") n.page.measurements.distance[0] = 0.88;
    if (variant === "unsafe_integer")
      n.page.measurements.distance[0] = Number.MAX_SAFE_INTEGER + 1;
    // The original qrec is intact. Pint can convert a ratio to radians
    // without changing the number, but this column no longer names an angle.
    if (variant === "angle") n.page.measure_units.dha_angle = "dimensionless";
    // These alterations leave all measured values and sealed records intact.
    if (variant === "ionic_limit")
      n.page.parameters.distance_threshold.value = 0.2;
    if (variant === "angle_limit")
      n.page.parameters.angle_threshold.value = Math.PI;
    if (variant === "limit_unit")
      n.page.parameters.distance_threshold.unit = "ps";
    if (variant === "unit")
      n.quantityRecordsText = readFileSync(records, "utf8");
    if (variant === "seal") {
      const digest = n.quantityRecords.distance.digest;
      n.quantityRecordsText = n.quantityRecordsText.replace(
        digest,
        digest.slice(0, -1) + (digest.endsWith("0") ? "1" : "0"),
      );
    }
    if (variant === "missing") delete n.quantityRecordsText;
    else n.quantityRecords = JSON.parse(n.quantityRecordsText);
    const reason =
      {
        scope: "evaluated atom sets",
        unsafe_integer: "safe integer range",
        source_map: "same source index",
        angle: "radians or degrees",
        ionic_limit: "ionic distance exceeds",
        angle_limit: "D–H–A angle must be above",
        limit_unit: "declared limits, units and comparison rules",
      }[variant] ?? "page measurements";
    check(
      "reject_" + variant + "_and_keep_verified_pair",
      (await reopen(candidate)) === "The workspace could not be opened." &&
        (await current()) &&
        (await kept(reason)),
    );
    check(
      "reject_single_diagram_" + variant + "_and_keep_verified_pair",
      (await reopen(candidate.interaction)) ===
        "The workspace could not be opened." &&
        (await current()) &&
        (await kept(reason)),
    );
  }
  check(
    "single_diagram_gets_fresh_verification",
    (await reopen(accepted.interaction)) === "Diagram opened." &&
      (await current()) &&
      (await page.evaluate(
        () =>
          replacedOnlyDiagram() &&
          !document.querySelector("#open-problem").textContent,
      )),
  );
  check(
    "fresh_verification_on_reopen",
    (await reopen(accepted)) === "Workspace opened." &&
      (await current()) &&
      (await page.evaluate(() => replacedBothViews())),
  );
}
if (import.meta.main) {
  const { positionals, display } = browserDisplayArgs();
  const [mode, site, output, sabueso, records] = positionals;
  if (mode === "qt" && display.desktop)
    throw Error("For Qt on a display use receive-desktop-draft.mjs.");
  async function receive(ctx) {
    if (records) return verify(ctx, records);
    await ctx.page.waitForFunction(() => !!window.workspaceExample);
    await receiveImports(ctx);
  }
  if (mode === "chromium")
    await withLoopbackExample(site, (loopbackUrl) =>
      receiveBrowserExample({
        ...display,
        site,
        output,
        kind: "workspace-example",
        loopbackUrl,
        receive,
      }),
    );
  else if (mode === "qt")
    await receiveQtExample({
      site,
      output,
      sabueso,
      scope: "workspace-providers",
      offscreen: true,
      receive,
    });
  else
    throw Error(
      "Supply chromium or qt, site, output, Sabueso checkout and optional incompatible records.",
    );
}
