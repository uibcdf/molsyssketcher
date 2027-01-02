// The view validates and renders the entire set before a change enters history.
// A local edit never prepares a molecule or changes a provider measurement.
export function mountAnnotations(
  root,
  view,
  source,
  { ready, selectAtom, saveMolecule, action, atoms },
) {
  const get = (name) => root.querySelector("[data-" + name + "]");
  const kind = get("mark-kind");
  const label = get("label-text");
  const anchor = get("anchor");
  const add = get("add-mark");
  const cancel = get("cancel-mark");
  const status = get("mark-status");
  const undo = get("undo-mark");
  const redo = get("redo-mark");
  const list = get("mark-list");
  const past = [],
    future = [];
  let current = view.state.annotations;
  let baseline = JSON.stringify(current);
  let writing = false;
  let selected, editing, labelTarget;
  let anchors = [];
  const marks = () => current?.marks ?? [];
  const pendingText = () => !!label.value || !!editing;
  const live = () =>
    root.isConnected &&
    ready() &&
    source === view.state.accepted &&
    current === view.state.annotations &&
    !writing;
  const name = (id) => atoms.get(id).element + " " + id;
  function message(text, error = false) {
    status.textContent = text;
    status.toggleAttribute("data-error", error);
  }
  function controls() {
    const text = kind.value === "label";
    const arrow = kind.value === "arrow";
    label.parentElement.hidden = !text;
    const target = editing?.atomId ?? labelTarget ?? selected;
    label.disabled = !target;
    const direction = arrow
      ? anchors.length
        ? " Choose a different atom for the tip."
        : " Set the starting atom first."
      : text
        ? ""
        : " Include at least two different atoms.";
    get("mark-target").textContent = editing
      ? "Editing the label on " + name(target) + "."
      : marks().length >= 32
        ? "Limit of 32 marks reached. Remove a mark to add another."
        : target
          ? "Selected " + name(target) + "." + direction
          : "Select an atom to begin.";
    anchor.hidden = text;
    anchor.textContent = arrow ? "Set start" : "Include atom";
    anchor.disabled =
      !selected ||
      anchors.includes(selected) ||
      (!arrow && anchors.length >= 32);
    cancel.hidden = !editing && !anchors.length && !label.value;
    add.textContent = editing
      ? "Update label"
      : text
        ? "Add label"
        : arrow
          ? "Draw arrow"
          : "Draw region";
    add.disabled =
      (!editing && marks().length >= 32) ||
      (text
        ? !target || !label.value.trim() || label.value === editing?.text
        : arrow
          ? !anchors.length || !selected || selected === anchors[0]
          : anchors.length < 2);
    const locked = pendingText();
    kind.disabled = locked;
    undo.disabled = locked || !past.length;
    redo.disabled = locked || !future.length;
    for (const button of list.querySelectorAll(
      "[data-edit-mark], [data-remove-mark]",
    ))
      button.disabled = locked;
  }
  function pending() {
    const group = get("anchors");
    group.hidden = !anchors.length;
    group.replaceChildren();
    if (anchors.length) {
      group.append(kind.value === "arrow" ? "Start" : "Region atoms");
      for (const id of anchors) {
        const remove = action(name(id) + " ×", () => {
          if (!live()) return;
          anchors = anchors.filter((item) => item !== id);
          pending();
        });
        remove.title = "Remove this anchor";
        group.append(remove);
      }
    }
    controls();
  }
  function reset() {
    editing = labelTarget = undefined;
    anchors = [];
    label.value = "";
    message("");
    pending();
  }
  function inventory() {
    const count = marks().length;
    root.querySelector("summary").textContent =
      "Annotate figure" +
      (count ? " · " + count + (count === 1 ? " mark" : " marks") : "");
    list.replaceChildren();
    for (const mark of marks()) {
      const row = document.createElement("li");
      row.className = "figure-actions";
      row.dataset.markId = mark.id;
      const title = document.createElement("strong");
      title.textContent =
        mark.kind === "label"
          ? mark.text
          : mark.kind === "arrow"
            ? "Arrow"
            : "Region";
      row.append(title);
      const ids =
        mark.kind === "label"
          ? [mark.atomId]
          : mark.kind === "arrow"
            ? [mark.from, mark.to]
            : mark.atomIds;
      for (const [i, id] of ids.entries()) {
        if (i && mark.kind === "arrow") row.append("→");
        const visit = action(name(id), () => {
          if (live()) selectAtom(atoms.get(id));
        });
        visit.dataset.visitAnchor = id;
        row.append(visit);
      }
      if (mark.kind === "label") {
        const edit = action("Edit text", () => {
          if (!live()) return;
          kind.value = "label";
          reset();
          editing = mark;
          label.value = mark.text;
          controls();
          label.focus();
          label.select();
        });
        edit.dataset.editMark = "";
        row.append(edit);
      }
      const remove = action("Remove", () => {
        if (live())
          change(
            marks().filter((item) => item !== mark),
            "Mark removed.",
          );
      });
      remove.dataset.removeMark = "";
      row.append(remove);
      list.append(row);
    }
  }
  function apply(next, messageText, from, to) {
    if (!live()) return;
    writing = true;
    try {
      view.setAnnotations(next, source.scene.generation);
    } catch (error) {
      message(
        error.code === "input-limit"
          ? "This label does not fit. Try a shorter label."
          : "Could not draw this mark. Check the text and atom anchors.",
        true,
      );
      return;
    } finally {
      writing = false;
    }
    if (from) from.pop();
    else future.length = 0;
    to.push(current);
    if (to.length > 32) to.shift();
    current = view.state.annotations;
    reset();
    inventory();
    const keyed = root
      .closest("[data-workspace-panel]")
      .querySelector(
        ':scope > svg [data-annotation-kind="arrow"][data-annotation-key]',
      );
    message(
      keyed
        ? messageText +
            " An arrow would cover the drawing. Use its key below the molecule."
        : messageText,
    );
  }
  function change(items, text) {
    const { id, context, depiction } = source.document;
    const group = current ?? {
      schemaVersion: 1,
      kind: "molecular-annotations",
      id: "workspace-annotations",
      target: {
        documentId: id,
        context,
        depictionGeneration: depiction.generation,
      },
    };
    apply(items.length ? { ...group, marks: items } : null, text, null, past);
  }
  kind.onchange = cancel.onclick = reset;
  label.oninput = () => {
    if (!label.value) labelTarget = undefined;
    else if (!editing && !labelTarget) labelTarget = selected;
    controls();
  };
  label.onkeydown = (event) => {
    if (event.key === "Escape" && !event.isComposing && pendingText()) {
      event.preventDefault();
      reset();
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      add.click();
    }
  };
  anchor.onclick = () => {
    if (!live() || anchor.disabled) return;
    anchors = kind.value === "arrow" ? [selected] : [...anchors, selected];
    pending();
  };
  add.onclick = () => {
    if (!live() || add.disabled) return;
    const items = marks();
    if (editing) {
      change(
        items.map((mark) =>
          mark === editing ? { ...mark, text: label.value } : mark,
        ),
        "Label updated.",
      );
      return;
    }
    let index = 1;
    while (items.some((mark) => mark.id === "mark-" + index)) index++;
    const id = "mark-" + index;
    const mark =
      kind.value === "label"
        ? {
            id,
            kind: "label",
            atomId: labelTarget ?? selected,
            text: label.value,
          }
        : kind.value === "arrow"
          ? { id, kind: "arrow", from: anchors[0], to: selected }
          : { id, kind: "region", atomIds: anchors };
    change([...items, mark], "Mark added.");
  };
  undo.onclick = () => {
    if (!pendingText() && past.length)
      apply(past.at(-1), "Mark change undone.", past, future);
  };
  redo.onclick = () => {
    if (!pendingText() && future.length)
      apply(future.at(-1), "Mark change redone.", future, past);
  };
  get("save-figure").onclick = () => {
    if (live()) saveMolecule();
  };
  reset();
  inventory();
  return {
    select(id) {
      if (!writing && current !== view.state.annotations) {
        // An external overlay replacement begins a new history.
        current = view.state.annotations;
        baseline = JSON.stringify(current);
        past.length = future.length = 0;
        reset();
        inventory();
      }
      selected = id;
      controls();
    },
    get baseline() {
      return baseline;
    },
    set baseline(value) {
      baseline = value;
    },
    get pendingText() {
      return pendingText();
    },
    get changed() {
      return pendingText() || JSON.stringify(current) !== baseline;
    },
  };
}
