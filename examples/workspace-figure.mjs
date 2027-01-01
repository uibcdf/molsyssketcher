import { propertyCsv } from "./workspace-exports.mjs";
import { mountAnnotations } from "./workspace-annotations.mjs";

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function action(text, run) {
  const item = node("button", text);
  item.type = "button";
  item.onclick = () => {
    if (item.isConnected) run();
  };
  return item;
}

export function propertyRows(layer, atoms, query, status) {
  const term = query.trim();
  const rows = [];
  for (const row of layer.atoms) {
    if (status && row.status !== status) continue;
    const atom = atoms.get(row.atomId);
    if (
      term &&
      term !== row.atomId &&
      term !== row.displayId &&
      term !== String(row.providerIndex) &&
      term.toLowerCase() !== atom.element.toLowerCase()
    )
      continue;
    rows.push({ row, atom });
  }
  return rows;
}

function properties(root, layer, { atoms, ready, selectAtom, download }) {
  const get = (selector) => root.querySelector(selector);
  const search = get("input");
  const filter = get("select");
  const find = get("[data-selected-row]");
  const reset = get("[data-all-rows]");
  const save = get("[data-property-csv]");
  const body = get("tbody");
  const { quantity, result } = layer;
  const count = layer.atoms.length;
  const missing = layer.atoms.filter((row) => row.status === "missing").length;
  get("summary").textContent =
    layer.label +
    " · " +
    quantity.unit +
    " · " +
    (count - missing) +
    " of " +
    count +
    " available";
  get("[data-property-source] summary").textContent = [
    "Source",
    result.owner,
    missing < count &&
      layer.scale &&
      "Linear scale " + layer.scale.domain.join(" to ") + " " + quantity.unit,
  ]
    .filter(Boolean)
    .join(" · ");
  get("[data-property-source] p").textContent = [
    quantity.field,
    result.id,
    result.generation,
  ].join(" · ");
  for (const { color, label } of missing < count ? layer.legend : []) {
    const entry = node("span", label);
    const chip = node("i", "");
    chip.style.backgroundColor = color;
    entry.prepend(chip);
    get(".property-key").append(entry);
  }
  if (missing)
    get(".property-key").append(
      node("span", missing + " missing · dashed outline"),
    );
  let listed, selected, tabStop;
  const buttons = new Map();
  function tabTo(button) {
    if (tabStop) tabStop.tabIndex = -1;
    tabStop = button;
    if (button) button.tabIndex = 0;
  }
  body.onkeydown = (event) => {
    const order = [...buttons.values()];
    const index = order.indexOf(event.target);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    let next;
    if (event.key === "ArrowUp") next = order[index - 1];
    else if (event.key === "ArrowDown") next = order[index + 1];
    else if (event.key === "Home") next = order[0];
    else if (event.key === "End") next = order.at(-1);
    else return;
    event.preventDefault();
    next?.focus();
  };
  function mark(id) {
    buttons.get(selected)?.removeAttribute("aria-current");
    selected = id;
    buttons.get(selected)?.setAttribute("aria-current", "true");
    if (!body.contains(document.activeElement))
      tabTo(buttons.get(selected) ?? buttons.values().next().value);
    find.disabled = selected == null;
    get("[data-listed]").textContent =
      (listed.length
        ? listed.length + " of " + count + " atoms listed."
        : "No atoms match.") +
      (selected && !buttons.has(selected)
        ? " Selected atom outside this list."
        : "");
  }
  function show() {
    listed = propertyRows(layer, atoms, search.value, filter.value);
    buttons.clear();
    body.replaceChildren();
    for (const { row, atom } of listed) {
      const button = action(
        (atom.isotope ?? "") + atom.element + " " + atom.id,
        () => {
          if (ready()) selectAtom(atom);
        },
      );
      button.tabIndex = -1;
      button.onfocus = () => tabTo(button);
      button.title = row.displayId;
      buttons.set(atom.id, button);
      const tr = document.createElement("tr");
      const cell = document.createElement("td");
      cell.append(button);
      const category = layer.legend.find((item) => item.id === row.category);
      const value =
        row.status === "present"
          ? row.formattedValue +
            " " +
            quantity.unit +
            (category ? " · " + category.label : "")
          : "Missing · " + row.reason;
      tr.append(cell, node("td", row.providerIndex), node("td", value));
      body.append(tr);
    }
    get(".property-rows").scrollTop = 0;
    reset.disabled = !search.value && !filter.value;
    save.disabled = !listed.length;
    mark(selected);
  }
  reset.onclick = () => {
    filter.value = search.value = "";
    show();
  };
  find.onclick = () => {
    if (!ready()) return;
    if (!buttons.has(selected)) reset.click();
    buttons.get(selected)?.focus();
  };
  search.oninput = filter.onchange = show;
  search.onkeydown = (event) => {
    if (event.isComposing || !listed.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      buttons.values().next().value.focus();
    } else if (event.key === "Enter" && listed.length === 1) {
      event.preventDefault();
      buttons.values().next().value.click();
    }
  };
  save.onclick = () => {
    if (!ready() || !listed.length) return;
    try {
      download(
        propertyCsv(layer, listed),
        "atom-properties.csv",
        "text/csv;charset=utf-8",
      );
    } catch (error) {
      get("[data-listed]").textContent =
        error instanceof RangeError
          ? "Table too large. Filter the list or save the workspace."
          : "Could not start the download. The drawing is still open.";
    }
  };
  show();
  return mark;
}

// One set of controls per accepted drawing. Selection and the independent
// diagram can change without rebuilding the table or losing keyboard focus.
export function mountFigureTools(molecular, options) {
  const template = document.getElementById("molecular-figure-tools").content
    .firstElementChild;
  let root, source, layer, mark, notes, atoms;
  function select() {
    const pick = molecular.state.selection;
    const id = pick?.kind === "atom" ? pick.semanticId : undefined;
    mark?.(id);
    notes?.select(id);
  }
  function refresh(strip) {
    const { accepted, atomLayer } = molecular.state;
    if (!accepted) {
      root?.remove();
      source = undefined;
      return;
    }
    const changed = source !== accepted;
    if (changed) {
      root?.remove();
      source = accepted;
      root = template.cloneNode(true);
      atoms = new Map(source.document.atoms.map((atom) => [atom.id, atom]));
      notes = mountAnnotations(
        root.querySelector("[data-annotations]"),
        molecular,
        source,
        { ...options, atoms, action },
      );
    }
    if (changed || layer !== atomLayer) {
      layer = atomLayer;
      const group = template.querySelector("[data-properties]").cloneNode(true);
      root.querySelector("[data-properties]").replaceWith(group);
      group.hidden = !layer;
      mark =
        layer &&
        properties(group, layer, {
          ...options,
          atoms,
          ready: () =>
            group.isConnected &&
            options.ready() &&
            molecular.state.accepted === accepted &&
            molecular.state.atomLayer === atomLayer,
        });
    }
    if (strip.nextElementSibling !== root) strip.after(root);
    select();
  }
  return {
    refresh,
    select,
    get notes() {
      return notes;
    },
    dispose() {
      root?.remove();
      source = notes = mark = root = atoms = layer = undefined;
    },
  };
}
