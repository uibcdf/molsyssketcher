import {
  createMolecularSvgView,
  parseSketcherJson,
  SketcherError,
} from "./assets/share/molsyssketcher/dist/index.js";

const element = (id) => document.getElementById(id);
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
async function prepareSource(request) {
  // Keep the queue occupied until the bounded owner call has actually finished.
  const response = await fetch("./prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const result = await response.json();
  if (!response.ok) {
    const code =
      response.status === 422 && result.code === "MSS-RDKIT-UNSUPPORTED"
        ? "unsupported-feature"
        : response.status < 500 && response.status !== 429
          ? "invalid-input"
          : "preparation-failed";
    throw new SketcherError(
      code,
      "The preparation service rejected this source.",
    );
  }
  return result;
}

const view = createMolecularSvgView(
  element("drawing"),
  {
    instanceId: "molecular-import",
    fontFamily: "sans-serif",
    fontSize: 24,
    labelLayout: "fit",
  },
  prepareSource,
);
let intent = 0;
function makeRequest(format, data, generation) {
  const id = "local-import";
  const source = { owner: "molecular-import-example", id, generation };
  return {
    schemaVersion: 1,
    kind: "molecular-preparation-request",
    documentId: id,
    original: { format, data, source },
    context: {
      molecule: { ...source },
      chemicalState: `declared-${format}`,
      structure: "no-physical-structure",
      preparation: { owner: "molecular-import-preparation", id, generation },
    },
  };
}

view.subscribeInteraction((event) => {
  if (event.kind === "selection")
    element("selection").textContent = event.pick
      ? view.describeSelection(event.pick)
      : "Choose an atom or bond.";
  else if (event.kind === "scene") {
    element("source").textContent = event.accepted.document.original.data;
    element("exports").hidden = false;
    for (const format of ["smiles", "mol"])
      document.querySelector(`[data-export="${format}"]`).hidden =
        !event.accepted.chemicalExports?.[format];
    element("smiles-unavailable").hidden =
      event.accepted.chemicalExports?.smiles !== null;
    element("selection").textContent = "Choose an atom or bond.";
  }
});

element("import").addEventListener("submit", async (event) => {
  event.preventDefault();
  const current = ++intent;
  const file = element("file").files[0];
  const format = element("format").value;
  const submittedText = element("input").value;
  element("status").textContent = "Preparing molecule…";
  let data;
  try {
    if (file && file.size > 1_000_000) throw Error("file-limit");
    data = file ? utf8.decode(await file.arrayBuffer()) : submittedText;
  } catch {
    if (current === intent)
      element("status").textContent = "Choose a bounded UTF-8 source.";
    return;
  }
  if (current !== intent) return;
  const result = await view.replace(makeRequest(format, data, String(current)));
  if (current !== intent) return;
  element("status").textContent =
    result.status === "accepted"
      ? "Molecule prepared."
      : result.status === "failed"
        ? result.error.code === "unsupported-feature"
          ? "This chemical feature is outside the preparation profile."
          : result.error.code === "preparation-failed"
            ? "The preparation service is unavailable."
            : "This source could not be prepared."
        : "Preparation interrupted.";
});

element("open-view").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const current = ++intent;
  const status = element("status");
  status.textContent = "Opening saved view…";
  let input;
  try {
    if (file.size > 6_500_000) throw Error("file-limit");
    input = parseSketcherJson(await file.arrayBuffer());
    if (input?.kind !== "molecular-view-snapshot") throw Error("snapshot-kind");
  } catch {
    if (current === intent)
      status.textContent = "This saved view could not be read.";
    return;
  }
  if (current !== intent) return;
  const result = await view.replace(input);
  if (current === intent)
    status.textContent =
      result.status === "accepted"
        ? "Saved view opened."
        : "This saved view could not be opened.";
});

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
element("save-view").addEventListener("click", () => {
  try {
    download(
      JSON.stringify(view.exportSnapshot()) + "\n",
      "molecule.view.json",
      "application/json",
    );
  } catch {
    element("status").textContent =
      "This view could not be saved as a bounded file.";
  }
});
element("figure").addEventListener("click", () =>
  download(view.exportFigureSvg(), "molecule.svg", "image/svg+xml"),
);
for (const button of document.querySelectorAll("[data-export]")) {
  button.addEventListener("click", () => {
    const format = button.dataset.export;
    const extension =
      format === "original"
        ? view.state.accepted.document.original.format
        : format;
    download(
      view.exportChemical(format),
      `molecule.${extension === "smiles" ? "smi" : extension}`,
      "text/plain;charset=utf-8",
    );
  });
}

window.molecularImport = { view, makeRequest, prepareSource };
window.addEventListener("pagehide", () => view.dispose(), { once: true });
