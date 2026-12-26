import { requestQt } from "./workspace-provider.mjs";

const limit = 8 * 1024 ** 2;
const failures = new Map([
  ["MSS-MSM-MISSING", "MolSysMT is unavailable in the Python host."],
  [
    "MSS-MSM-UNSUPPORTED",
    "This file is outside the supported H5MSM profile. Check the file version and the limit of 64 analysis names of up to 256 Unicode characters each.",
  ],
  ["provider-timeout", "Reading timed out."],
  ["provider-busy", "The Python host is busy. Try again."],
  ["provider-unavailable", "The Python host is unavailable."],
  ["input-limit", "Choose a nonempty H5MSM file of at most 8 MiB."],
]);

function asBase64(buffer) {
  // Encode only for the Qt string transport. Each interior chunk is a multiple of three.
  const bytes = new Uint8Array(buffer);
  let text = "";
  const size = 3 * 8192;
  for (let i = 0; i < bytes.length; i += size)
    text += btoa(String.fromCharCode(...bytes.subarray(i, i + size)));
  return text;
}

async function readCatalogue(buffer, signal) {
  if (window.molsyssketcherProvider)
    return requestQt(
      window.molsyssketcherProvider,
      "inspectSystem",
      "inventory-" + crypto.randomUUID(),
      asBase64(buffer),
      signal,
    );
  if (location.protocol !== "http:" && location.protocol !== "https:")
    throw Error("provider-unavailable");
  const response = await fetch("./system-inventory", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: buffer,
    signal,
    redirect: "error",
  });
  if ([404, 405].includes(response.status)) throw Error("provider-unavailable");
  const result = await response.json();
  if (!response.ok) throw Error(result?.code);
  return result;
}

const count = (n) => Number.isSafeInteger(n) && n >= 0;
// The Python inventory counts Unicode code points. Keep the literal name
// as the value even when a native picker collapses spaces in its label.
const label = (s) =>
  typeof s === "string" && s.trim() && Array.from(s).length <= 256;

export function checkCatalogue(result, digest) {
  if (result?.status === "failed") throw Error(result.code);
  const rows = result?.analyses;
  if (
    result?.kind !== "h5msm-analysis-inventory" ||
    result.schemaVersion !== 1 ||
    result.fileSha256 !== digest ||
    result.reader?.name !== "MolSysMT" ||
    !label(result.reader.version) ||
    !Array.isArray(rows) ||
    rows.length > 64 ||
    (rows.length
      ? result.interactionLayer !== "named"
      : !["empty", "absent"].includes(result.interactionLayer))
  )
    throw Error("invalid-catalogue");
  const names = new Set();
  for (const row of rows) {
    const ref = row?.analysis;
    if (
      ref?.owner !== "MolSysMT" ||
      ref.generation !== digest ||
      !label(ref.id) ||
      names.has(ref.id) ||
      !count(row.nAtoms) ||
      !count(row.nStructures)
    )
      throw Error("invalid-catalogue");
    names.add(ref.id);
  }
}

export function mountCatalogue() {
  const field = (name) => document.getElementById("system-" + name);
  const input = field("file");
  const stop = field("cancel");
  const status = field("status");
  const select = field("analysis");
  const panel = field("catalogue");
  let active;
  let accepted;
  field("hint").textContent =
    "Read saved analyses with MolSysMT (up to 8 MiB). This separate catalogue leaves drawings and drafts unchanged.";
  field("controls").hidden = false;

  function showCounts() {
    const row = accepted.analyses[select.selectedIndex];
    field("identifier").textContent = row?.analysis.id ?? "";
    field("exact").hidden = !row;
    field("counts").textContent = row
      ? row.nAtoms +
        (row.nAtoms === 1 ? " atom" : " atoms") +
        " · " +
        row.nStructures +
        (row.nStructures === 1 ? " structure" : " structures")
      : accepted.interactionLayer === "empty"
        ? "The interactions layer contains no analyses."
        : "No interactions layer in this file.";
  }
  select.onchange = showCounts;

  function cancel(message = "Reading canceled.") {
    if (!active) return;
    const previous = active;
    active = null;
    previous.abort();
    stop.disabled = true;
    status.textContent = message;
  }
  stop.onclick = () => cancel();
  field("close").onclick = () => {
    cancel();
    panel.hidden = true;
    accepted = null;
    select.replaceChildren();
    for (const item of [
      "name",
      "counts",
      "reader",
      "sha",
      "status",
      "identifier",
    ])
      field(item).textContent = "";
  };

  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    cancel();
    const job = new AbortController();
    active = job;
    stop.disabled = false;
    status.textContent = "Reading " + file.name + "…";
    const timeout = setTimeout(() => {
      if (active === job) cancel(failures.get("provider-timeout"));
    }, 15_000);
    try {
      if (!file.size || file.size > limit) throw Error("input-limit");
      const buffer = await file.arrayBuffer();
      job.signal.throwIfAborted();
      const hash = await crypto.subtle.digest("SHA-256", buffer);
      const digest = Array.from(new Uint8Array(hash), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      job.signal.throwIfAborted();
      const result = await readCatalogue(buffer, job.signal);
      if (active !== job) return;
      checkCatalogue(result, digest);
      const options = result.analyses.map(
        ({ analysis }, index) =>
          new Option(
            result.analyses.length > 1
              ? `${index + 1} · ${analysis.id}`
              : analysis.id,
            analysis.id,
          ),
      );
      accepted = result;
      field("name").textContent = file.name;
      field("reader").textContent = "MolSysMT " + result.reader.version;
      field("sha").textContent = "SHA-256 " + digest;
      select.replaceChildren(...options);
      field("choice").hidden = !options.length;
      showCounts();
      panel.hidden = false;
      status.textContent = "Catalogue opened.";
    } catch (error) {
      if (active === job)
        status.textContent =
          failures.get(error.message) ?? "Could not read the H5MSM catalogue.";
    } finally {
      clearTimeout(timeout);
      if (active === job) {
        active = null;
        stop.disabled = true;
      }
    }
  };
  return { cancel };
}
