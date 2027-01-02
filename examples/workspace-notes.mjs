import {
  createInteractionNote,
  interactionNotesTarget,
} from "./assets/share/molsyssketcher/dist/index.js";
import { selectedOccurrence } from "./workspace-contact.mjs";

// Notes belong to the native page. Selection may change while the author
// edits a note, so only explicit cancellation or a commit releases its anchor.
export function mountContactNotes(root, view, accepted, ready, inspect) {
  const get = (name) => root.querySelector("[data-" + name + "]");
  const input = get("note-text");
  const submit = get("note-submit");
  const cancel = get("note-cancel");
  const undo = get("note-undo");
  const redo = get("note-redo");
  const list = get("note-list");
  const status = get("note-status");
  const page = accepted.document;
  const rows = accepted.scene.topology.observations;
  const baseline = JSON.stringify(view.notes);
  const past = [],
    future = [];
  let current = view.notes;
  let editing, target, visible;
  const notes = () => current?.notes ?? [];
  const live = () =>
    root.isConnected &&
    ready() &&
    view.state.accepted?.documentGeneration === accepted.documentGeneration &&
    view.notes === current;
  const same = (a, b) =>
    a?.occurrenceIndex === b?.occurrenceIndex &&
    a?.participantIndex === b?.participantIndex;
  function caption(note) {
    const row = rows.find((r) => r.occurrenceIndex === note.occurrenceIndex);
    const role = row.participants[note.participantIndex]?.role;
    return (
      "Occurrence " +
      note.occurrenceIndex +
      " · " +
      (role
        ? note.participantIndex + " · " + role.replaceAll("_", " ")
        : "Whole contact")
    );
  }
  function controls() {
    const anchor = editing ?? target;
    const existing = anchor && notes().find((n) => same(anchor, n));
    const full = !existing && notes().length >= 32;
    get("note-target").textContent = full
      ? "Remove a note to add another."
      : anchor
        ? caption(anchor)
        : "Select a contact or role to write a note.";
    input.disabled = !anchor || full;
    submit.disabled =
      input.disabled ||
      !input.value.trim() ||
      input.value.trim() === existing?.text;
    submit.textContent = existing ? "Update note" : "Add note";
    cancel.hidden = !editing;
    get("save-noted-diagram").disabled = !!editing;
    undo.disabled = !!editing || !past.length;
    redo.disabled = !!editing || !future.length;
    for (const button of list.querySelectorAll(
      "[data-note-edit], [data-note-remove]",
    ))
      button.disabled = !!editing;
  }
  function reset() {
    editing = undefined;
    input.value = "";
    status.textContent = "";
    controls();
  }
  function action(text, run) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.onclick = () => {
      if (button.isConnected && live()) run();
    };
    return button;
  }
  function inventory() {
    list.replaceChildren();
    for (const note of notes()) {
      const row = document.createElement("li");
      const visit = action(caption(note), () =>
        inspect(note.occurrenceIndex, note.participantIndex ?? undefined),
      );
      visit.dataset.noteVisit = "";
      const text = document.createElement("span");
      text.textContent = note.text;
      const edit = action("Edit", () => {
        editing = note;
        input.value = note.text;
        status.textContent = "";
        controls();
        input.focus();
        input.select();
      });
      edit.dataset.noteEdit = "";
      const remove = action("Remove", () =>
        change(
          notes().filter((n) => n !== note),
          "Note removed.",
        ),
      );
      remove.dataset.noteRemove = "";
      row.append(visit, text, edit, remove);
      list.append(row);
    }
    mark();
  }
  function mark() {
    let count = 0;
    for (const [i, row] of [...list.children].entries()) {
      const note = notes()[i];
      const shown = visible.has(note.occurrenceIndex);
      if (shown) count++;
      const button = row.querySelector("[data-note-visit]");
      button.textContent = (shown ? "" : "Show · ") + caption(note);
      row.toggleAttribute("data-current", same(note, target));
    }
    const total = notes().length;
    root.querySelector("summary").textContent =
      "Author notes" + (total ? " · " + count + " visible of " + total : "");
  }
  function apply(next, message, from, to) {
    if (!live()) return;
    try {
      view.setNotes(next, view.state.accepted.scene.generation);
    } catch {
      status.textContent =
        "Use a single line of plain text, up to 240 characters.";
      return;
    }
    if (from) from.pop();
    else future.length = 0;
    to.push(current);
    if (to.length > 32) to.shift();
    current = view.notes;
    reset();
    inventory();
    status.textContent = message;
  }
  function change(items, message) {
    apply(
      items.length
        ? { target: interactionNotesTarget(page), notes: items }
        : null,
      message,
      null,
      past,
    );
  }
  input.oninput = () => {
    if (!editing && input.value) editing = target;
    controls();
  };
  input.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      submit.click();
    } else if (event.key === "Escape" && editing) {
      event.preventDefault();
      reset();
    }
  };
  cancel.onclick = reset;
  submit.onclick = () => {
    if (!live() || submit.disabled) return;
    const anchor = editing ?? target;
    const text = input.value.trim();
    const old = notes().find((n) => same(n, anchor));
    let next;
    try {
      next = old ? { ...old, text } : createInteractionNote(page, anchor, text);
    } catch {
      status.textContent =
        "Use a single line of plain text, up to 240 characters.";
      return;
    }
    change(
      old ? notes().map((n) => (n === old ? next : n)) : [...notes(), next],
      old ? "Note updated." : "Note added.",
    );
  };
  undo.onclick = () => {
    if (!editing && past.length)
      apply(past.at(-1), "Note change undone.", past, future);
  };
  redo.onclick = () => {
    if (!editing && future.length)
      apply(future.at(-1), "Note change redone.", future, past);
  };
  visible = new Set();
  reset();
  inventory();
  return {
    refresh(pick, shown) {
      visible = new Set(shown);
      const id = selectedOccurrence(view.state.accepted, pick);
      const row = rows.find((r) => r.occurrenceIndex === id);
      target = row && {
        occurrenceIndex: id,
        relationIndex: row.relationIndex,
        participantIndex: pick.member?.participantIndex ?? null,
      };
      if (view.notes !== current) {
        current = view.notes;
        past.length = future.length = 0;
        reset();
        inventory();
      }
      controls();
      mark();
    },
    get pendingText() {
      return !!editing;
    },
    get changed() {
      return !!editing || JSON.stringify(current) !== baseline;
    },
  };
}
