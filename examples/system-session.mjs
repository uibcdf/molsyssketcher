// Browser and Qt use the same explicit file picker. The session name is a
// display hint. Never fetch a location supplied by a JSON document.
export function chooseSessionSource(snapshot, signal, stage, failures) {
  signal.throwIfAborted();
  const field = (id) => document.getElementById("session-" + id);
  const dialog = field("picker"),
    input = field("source"),
    notice = field("message");
  field("name").textContent = snapshot.source.name;
  field("digest").textContent = snapshot.source.sha256;
  notice.textContent =
    "Your current work stays open until verification succeeds.";
  input.disabled = false;
  dialog.showModal();
  return new Promise((resolve) => {
    const lifetime = new AbortController();
    const finish = (commit) => {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      signal.removeEventListener("abort", cancel);
      input.onchange = dialog.oncancel = field("cancel").onclick = null;
      dialog.close();
      resolve(commit);
    };
    function cancel(event) {
      event.preventDefault();
      finish(null);
    }
    signal.addEventListener("abort", cancel, { once: true });
    dialog.oncancel = field("cancel").onclick = cancel;
    input.onchange = async () => {
      const file = input.files[0];
      input.value = "";
      if (!file || input.disabled) return;
      input.disabled = true;
      notice.textContent = "Checking file, analysis and saved views…";
      const deadline = AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(60_000),
      ]);
      try {
        const commit = await stage(snapshot, file, deadline);
        deadline.throwIfAborted();
        finish(commit);
      } catch (error) {
        if (lifetime.signal.aborted) return;
        input.disabled = false;
        notice.textContent = deadline.aborted
          ? "Verification timed out. Try again."
          : error.message === "wrong-file"
            ? "Different file contents. Choose a copy with the expected SHA-256."
            : (failures.get(error.message) ??
              "The saved session does not match the freshly prepared source. Check the file and provider versions.");
      }
    };
  });
}
