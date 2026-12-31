// Compare a separate candidate with the complete fresh provider output.
// Only these two version fields may differ from the saved session. In
// particular, keep the native software record and the sealed text intact.
export function prepareSessionReplay(saved, replay, prepareSession) {
  const changes = [];
  function changed(provider, previous, current) {
    if (previous.version === current.version) return false;
    const safe = (value) =>
      typeof value === "string" && /^[0-9][A-Za-z0-9.+_-]{0,63}$/.test(value);
    if (
      previous.name !== provider ||
      current.name !== provider ||
      !safe(previous.version) ||
      !safe(current.version)
    )
      throw Error("unsupported-version");
    changes.push({
      provider,
      saved: previous.version,
      current: current.version,
    });
    return true;
  }
  const reader = replay.diagram.page.reader;
  const newReader = changed(
    "MolSysMT",
    saved.interaction.document.page.reader,
    reader,
  );
  const newDrawing =
    saved.systemDrawing &&
    changed(
      "RDKit",
      saved.molecular.document.provider,
      replay.drawing.provider,
    );
  const candidate = changes.length ? structuredClone(saved) : saved;
  if (newReader)
    candidate.interaction.document.page.reader.version = reader.version;
  if (newDrawing)
    candidate.molecular.document.provider.version =
      replay.drawing.provider.version;
  return { snapshot: prepareSession(candidate, replay), changes };
}

function showVersions(notice, changes) {
  const label = (value) =>
    value === "0+unknown" ? "0+unknown (build unidentified)" : value;
  notice.replaceChildren();
  for (const { provider, saved, current } of changes) {
    const name = document.createElement("strong");
    name.textContent = provider;
    if (notice.childNodes.length) notice.append("\n\n");
    notice.append(
      name,
      `\nSaved · ${label(saved)}\nCurrent · ${label(current)}`,
    );
  }
}

// Browser and Qt use the same explicit file picker. The session name is a
// display hint. Never fetch a location supplied by a JSON document.
export function chooseSessionSource(snapshot, signal, stage, explain, reuse) {
  signal.throwIfAborted();
  const field = (id) => document.getElementById("session-" + id);
  const dialog = field("picker"),
    input = field("source"),
    useOpen = field("reuse"),
    notice = field("message"),
    rebuild = field("rebuild");
  field("name").textContent = snapshot.source.name;
  field("digest").textContent = snapshot.source.sha256;
  const showOffer = (offer) => {
    field("request").hidden = field("choose").hidden = offer;
    useOpen.hidden = !reuse || offer;
    field("offer").hidden = rebuild.hidden = !offer;
    field("title").textContent = offer
      ? "Software versions differ"
      : "Locate the session's H5MSM file";
    rebuild.onclick = null;
  };
  showOffer(false);
  notice.textContent =
    "Your current work stays open until verification succeeds.";
  useOpen.disabled = input.disabled = false;
  dialog.showModal();
  return new Promise((resolve) => {
    const lifetime = new AbortController();
    const finish = (candidate) => {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      signal.removeEventListener("abort", cancel);
      useOpen.onclick =
        input.onchange =
        dialog.oncancel =
        field("cancel").onclick =
          null;
      showOffer(false);
      useOpen.hidden = true;
      dialog.close();
      resolve(candidate);
    };
    function cancel(event) {
      event.preventDefault();
      finish(null);
    }
    signal.addEventListener("abort", cancel, { once: true });
    dialog.oncancel = field("cancel").onclick = cancel;
    useOpen.onclick = () => {
      if (reuse && !useOpen.disabled && rebuild.hidden) void check(reuse());
    };
    input.onchange = () => {
      const file = input.files[0];
      input.value = "";
      if (file) void check(file);
    };
    async function check(file) {
      if (input.disabled || !rebuild.hidden) return;
      useOpen.disabled = input.disabled = true;
      notice.textContent = "Checking file, analysis and saved views…";
      const deadline = AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(60_000),
      ]);
      try {
        const candidate = await stage(snapshot, file, deadline);
        deadline.throwIfAborted();
        if (!candidate.changes.length) return finish(candidate);
        showOffer(true);
        showVersions(notice, candidate.changes);
        input.disabled = false;
        rebuild.onclick = () => finish(candidate);
        field("cancel").focus();
      } catch (error) {
        if (lifetime.signal.aborted) return;
        useOpen.disabled = input.disabled = false;
        if (deadline.aborted) {
          notice.textContent = "Verification timed out. Try again.";
        } else if (error.message === "wrong-file") {
          const digest = document.createElement("code");
          digest.textContent = error.cause;
          const name = document.createElement("strong");
          name.textContent = file.name;
          notice.replaceChildren(
            "Different file contents. Received SHA-256 for ",
            name,
            digest,
            "Choose a copy with the expected SHA-256.",
          );
        } else {
          notice.textContent =
            explain(error) ??
            "The saved session does not match the freshly prepared source. Cancel and use the original software versions, or open the H5MSM separately to start a new analysis.";
        }
      }
    }
  });
}
