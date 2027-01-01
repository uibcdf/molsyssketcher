import { propertyCsv } from "./workspace-exports.mjs";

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
  get("[data-property-source]").textContent = [
    quantity.field,
    result.owner,
    result.id,
    result.generation,
    layer.scale &&
      "Linear scale " + layer.scale.domain.join(" to ") + " " + quantity.unit,
  ]
    .filter(Boolean)
    .join(" · ");
  for (const { color, label } of layer.legend) {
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
  let listed, selected;
  const buttons = new Map();
  function mark(id) {
    buttons.get(selected)?.removeAttribute("aria-current");
    selected = id;
    buttons.get(selected)?.setAttribute("aria-current", "true");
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
      const button = action(atom.element + " " + atom.id, () => {
        if (ready()) selectAtom(atom);
      });
      buttons.set(atom.id, button);
      const tr = document.createElement("tr");
      const cell = document.createElement("td");
      cell.append(button);
      const value =
        row.status === "present"
          ? row.formattedValue + " " + quantity.unit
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
  save.onclick = () => {
    if (ready() && listed.length)
      download(
        propertyCsv(layer, listed),
        "atom-properties.csv",
        "text/csv;charset=utf-8",
      );
  };
  show();
  return mark;
}

// One set of controls per accepted drawing. Selection and the independent
// diagram can change without rebuilding the table or losing keyboard focus.
export function mountFigureTools(molecular, options) {
  const template =
    document.getElementById("molecular-figure-tools").content.firstElementChild;
  let root, source, layer, mark;
  function select() {
    const pick = molecular.state.selection;
    const id = pick?.kind === "atom" ? pick.semanticId : undefined;
    mark?.(id);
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
          atoms: new Map(source.document.atoms.map((atom) => [atom.id, atom])),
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
  return { refresh, select, dispose: () => root?.remove() };
}
