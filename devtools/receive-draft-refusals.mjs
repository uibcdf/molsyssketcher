import { join } from "node:path";
import { readFileSync } from "node:fs";

// Alter one real native response inside the receiver. Both hosts still run
// the actual worker. No production endpoint or persistent file is changed.
async function intercept(page) {
  await page.evaluate(async () => {
    function change(result) {
      const fault = window.nextFault;
      window.nextFault = null;
      if (!fault) return result;
      if (fault.startsWith("provider-") || fault.startsWith("MSS-"))
        return { status: "failed", code: fault, message: "Private diagnostic" };
      switch (fault) {
        case "missing":
          delete result.exports;
          break;
        case "contradiction":
          result.status = "accepted";
          break;
        case "version":
          result.provider.version = " ";
          break;
        case "extra":
          result.provider.extra = true;
          break;
        case "revision":
          result.revision = "old";
          break;
        case "opening":
          result.exports = { smiles: "CCO", mol: "old" };
          break;
        case "graph":
          result.graph.atoms[0].element = "N";
          break;
        case "document":
          result.document.id = "foreign";
          break;
        case "state":
          result.document.context.chemicalState = "foreign";
          break;
        case "source":
          result.document.original.source.id = "foreign";
          break;
        case "preparation":
          result.document.context.preparation.owner = "foreign";
          break;
        case "coordinates":
          result.document.context.structure = "foreign";
          break;
        case "depiction":
          result.document.depiction.generation = "foreign";
          break;
        case "atoms":
          result.document.atoms[0].providerIndex = 9;
          break;
        case "bonds":
          result.document.bonds[0].providerIndex = 9;
          break;
        case "metadata":
          result.document.provider.name = "foreign";
          break;
        default:
          throw Error("Unknown test condition");
      }
      return result;
    }
    if (window.molsyssketcherDraftChannel) {
      const bridge = await window.molsyssketcherDraftChannel;
      const handlers = new Map();
      window.molsyssketcherDraftChannel = Promise.resolve({
        draftSaveFinished: bridge.draftSaveFinished,
        submit: bridge.submit.bind(bridge),
        cancel: bridge.cancel.bind(bridge),
        prepared: {
          connect(listener) {
            const read = (key, reply) =>
              listener(key, JSON.stringify(change(JSON.parse(reply))));
            handlers.set(listener, read);
            bridge.prepared.connect(read);
          },
          disconnect(listener) {
            bridge.prepared.disconnect(handlers.get(listener));
            handlers.delete(listener);
          },
        },
      });
    } else {
      const fetch = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        const response = await fetch(url, options);
        if (url !== "./prepare-draft") return response;
        const data = change(await response.json());
        return new Response(JSON.stringify(data), { status: response.status });
      };
    }
  });
}

export async function receiveDraftRefusals({
  page,
  click,
  check,
  save,
  load,
  output,
}) {
  const status = (text) =>
    page.waitForFunction(
      (text) =>
        document.querySelector("#draft-status")?.textContent.startsWith(text),
      text,
    );
  const fault = (name) =>
    page.evaluate((name) => {
      window.nextFault = name;
    }, name);
  const validate = async () => {
    await click("#draft-validate");
    await page.waitForFunction(
      () => !document.querySelector("#draft-export-owner").disabled,
    );
  };
  await page.waitForFunction(() => !!window.workspaceExample);
  await intercept(page);
  await fault("opening");
  await click("#quick-start button:nth-child(3)");
  const refused = "The RDKit reply does not match this draft.";
  await status(refused);
  check(
    "opening_rejects_unexpected_chemical_files",
    await page.evaluate(
      () =>
        document.querySelector("#draft-tools").hidden &&
        !document.querySelector("[data-draft-preview] svg") &&
        workspaceExample.workspace.views.molecular.state.accepted.document.original.data.trim() ===
          "CCO",
    ),
  );
  await click("#draft-start");
  await status("Select an atom or bond");
  await page.evaluate(() => {
    const field = document.querySelector("#draft-atom");
    field.value = "atom:2";
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click("#draft-remove-atom");
  await status("Draft validated by RDKit");
  await page.evaluate(() => {
    const field = document.querySelector("#draft-atom");
    field.value = "atom:1";
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await save("#draft-save", "draft.json");
  await page.evaluate(() => {
    window.original = JSON.stringify(
      workspaceExample.workspace.exportSnapshot(),
    );
    window.acknowledged = document.querySelector("[data-draft-preview] svg");
  });
  const conditions = [
    ...[
      "missing",
      "contradiction",
      "version",
      "extra",
      "revision",
      "graph",
      "document",
      "state",
      "source",
      "preparation",
      "coordinates",
      "depiction",
      "atoms",
      "bonds",
      "metadata",
    ].map((name) => [name, refused]),
    ["provider-busy", "RDKit is still finishing"],
    ["provider-timeout", "RDKit did not respond in time"],
    ["provider-unavailable", "The draft worker is unavailable"],
    ["MSS-RDKIT-MISSING", "The RDKit provider is unavailable"],
    ["MSS-RDKIT-ARGUMENT", "The draft request was refused"],
    ["MSS-RDKIT-MALFORMED", "RDKit could not validate this draft"],
    ["provider-failed", "Draft preparation failed"],
  ];
  for (const [name, message] of conditions) {
    await fault(name);
    await click("#draft-validate");
    await status(message);
    check(
      name,
      await page.evaluate(() => {
        const preview = document.querySelector("[data-draft-preview]");
        return (
          !window.nextFault &&
          preview.querySelector("svg") === window.acknowledged &&
          !preview.hidden &&
          document.querySelector("#draft-atom").value === "atom:1" &&
          !!preview.querySelector("[data-atom-outline]") &&
          !document.querySelector("#draft-undo").disabled &&
          !document.querySelector("#draft-validate").disabled &&
          document.querySelector("#draft-exports").hidden &&
          document.querySelector("#draft-export-owner").disabled &&
          !document
            .querySelector("#draft-status")
            .textContent.includes("Private diagnostic") &&
          JSON.stringify(workspaceExample.workspace.exportSnapshot()) ===
            window.original
        );
      }),
    );
  }
  await validate();
  check(
    "retry_restores_current_exports",
    await page.evaluate(
      () =>
        document.querySelector("#draft-atom").value === "atom:1" &&
        !document.querySelector("#draft-exports").hidden &&
        document.querySelector("[data-draft-preview] svg") !==
          window.acknowledged,
    ),
  );
  await save("#draft-export-owner", "recovered.json");
  const recovered = JSON.parse(
    readFileSync(join(output, "recovered.json"), "utf8"),
  );
  check(
    "recovered_graph",
    recovered.exports.smiles === "CC" && recovered.graph.atoms.length === 2,
  );
  await click("#draft-undo");
  await status("Edit undone. Previous drawing restored.");
  check(
    "undo_retires_recovered_exports",
    await page.evaluate(
      () =>
        document.querySelector("#draft-export-owner").disabled &&
        document.querySelector("#draft-atom").options.length === 4,
    ),
  );
  await click("#draft-discard");
  await page.evaluate(() => {
    document.querySelector("#status").textContent = "";
  });
  await load("#open-file", join(output, "draft.json"));
  await status("Draft restored.");
  check(
    "reopen_requires_native_confirmation",
    await page.evaluate(
      () =>
        document.querySelector("[data-draft-preview]").hidden &&
        document.querySelector("#draft-export-owner").disabled,
    ),
  );
  await validate();
}
