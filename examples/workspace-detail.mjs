import { placeMolecularLabels } from "./assets/share/molsyssketcher/dist/index.js";
import { selectionCaption } from "./workspace-contact.mjs";
import { mountFigureTools } from "./workspace-figure.mjs";

function svgNode(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs))
    node.setAttribute(key, value);
  return node;
}

// Reuse the live strokes and their masks at a second scale. Nothing in
// this read-only detail participates in picking or the saved drawing.
function atomCrop(svg, scene, pick) {
  // A role may be followed while the molecular panel is collapsed.
  // Use the outline in drawing units even if the element has no layout box.
  const outline = svg.querySelector(
    '[data-layer="selection"] [data-atom-outline]',
  );
  const target =
    outline.localName === "circle"
      ? {
          x: outline.cx.baseVal.value - outline.r.baseVal.value,
          y: outline.cy.baseVal.value - outline.r.baseVal.value,
          width: 2 * outline.r.baseVal.value,
          height: 2 * outline.r.baseVal.value,
        }
      : {
          x: outline.x.baseVal.value,
          y: outline.y.baseVal.value,
          width: outline.width.baseVal.value,
          height: outline.height.baseVal.value,
        };
  const unit = scene.font.size;
  const w = Math.max(
    5 * unit,
    target.width + unit,
    (target.height + unit) * 1.5,
  );
  const h = w / 1.5;
  const x = target.x + (target.width - w) / 2;
  const y = target.y + (target.height - h) / 2;
  const crop = svgNode("svg", {
    viewBox: [x, y, w, h].join(" "),
    "aria-hidden": "true",
    "data-atom-detail": pick.semanticId,
  });
  const prefix = svg.querySelector(":scope > title").id;
  for (const name of [
    "scientific-atoms",
    "chemical-bonds",
    "external-covalent-continuations",
    "chemical-labels",
    "selection",
  ]) {
    const layer = svg.querySelector(`:scope > [data-layer="${name}"]`);
    if (!layer) continue;
    layer.id ||= prefix + "-" + name;
    crop.append(svgNode("use", { href: "#" + layer.id }));
  }
  return crop;
}

function atomFacts(view, pick) {
  const { semantic: atom, measurement } = view.inspectSelection(pick);
  const facts = [];
  if (atom.isotope !== null) facts.push("Isotope " + atom.isotope);
  if (atom.formalCharge) facts.push("Formal charge " + atom.formalCharge);
  if (atom.assignedTetrahedralStereo)
    facts.push("CIP " + atom.assignedTetrahedralStereo);
  if (measurement) {
    const { row, unit, label } = measurement;
    facts.push(
      label +
        " · " +
        (row.status === "present"
          ? row.formattedValue + " " + unit
          : "Unavailable. " + row.reason),
    );
  }
  return facts.join(" · ");
}

// An occurrence number belongs to an observation. Give it an atom anchor
// only for a unique single-atom role on the exact displayed molecule.
function visibleAnchors(source, diagram, match, link) {
  if (!diagram || (!link && match?.kind !== "participant")) return [];
  const byOccurrence = new Map();
  for (const { member, id } of diagram.scene.incidences) {
    const atoms = link
      ? link.members(member)
      : member.atoms
          .filter((a) => a.parentIndex === match.parentIndex)
          .map((a) => ({ id: a.atomId }));
    if (!atoms?.length) continue;
    const index = member.occurrenceIndex;
    const atom =
      atoms.length === 1 &&
      member.atoms.length === 1 &&
      source.document.atoms.find((a) => a.id === atoms[0].id);
    byOccurrence.set(
      index,
      !atom || byOccurrence.has(index)
        ? null
        : { index, atom, id, role: member.role },
    );
  }
  return [...byOccurrence.values()].filter(Boolean);
}

function badge({ box, from, to }, index) {
  const g = svgNode("g", {
    "data-occurrence-mark": index,
    "pointer-events": "none",
    "aria-hidden": "true",
  });
  g.append(
    svgNode("line", {
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      stroke: "currentColor",
      "stroke-width": 2,
      "stroke-dasharray": "3 2",
    }),
    svgNode("rect", { ...box, rx: 6, fill: "currentColor" }),
  );
  const text = svgNode("text", {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2 + 7,
    "text-anchor": "middle",
    "font-size": 20,
    "font-weight": 650,
    fill: "white",
  });
  text.textContent = String(index);
  g.append(text);
  return g;
}

export function mountMolecularDetail(
  panel,
  { molecular, interaction },
  { ready, selectAtom, locate, download, saveMolecule },
) {
  const figure = mountFigureTools(molecular, {
    ready,
    selectAtom,
    download,
    saveMolecule,
  });
  const strip = document.createElement("div");
  strip.className = "molecular-detail";
  const key = document.createElement("div");
  key.className = "molecular-key";
  const info = document.createElement("div");
  info.className = "atom-detail";
  strip.append(info, key);
  let svg,
    entries = [];
  function select() {
    figure.select();
    info.replaceChildren();
    const { selection: pick, accepted } = molecular.state;
    if (!svg || pick?.kind !== "atom") return;
    const caption = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = selectionCaption(molecular);
    caption.append(name, atomFacts(molecular, pick));
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Locate atom";
    button.onclick = () => {
      if (button.isConnected && ready() && molecular.state.selection === pick)
        locate();
    };
    info.append(atomCrop(svg, accepted.scene, pick), caption, button);
  }
  function mark() {
    for (const { button, indicator, id } of entries) {
      const active = interaction.state.selection?.visualId === id;
      button.toggleAttribute("data-selected", active);
      indicator?.toggleAttribute("data-selected", active);
    }
  }
  function clear() {
    for (const { indicator } of entries) indicator?.remove();
    entries = [];
    key.replaceChildren();
  }
  function refresh({ match, link }) {
    clear();
    svg = panel.querySelector(":scope > svg");
    const { accepted: source, annotations } = molecular.state;
    const diagram = interaction.state.accepted;
    if (!source || !svg) {
      figure.dispose();
      strip.remove();
      return;
    }
    const location = panel.querySelector(".selection-location");
    (location && !location.hidden ? location : svg).after(strip);
    figure.refresh(strip);
    for (const node of svg.querySelectorAll("[data-annotation-key]")) {
      const atom = source.document.atoms.find(
        (a) => a.id === node.dataset.annotationAtom,
      );
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Locate " + node.textContent;
      if (node.dataset.annotationKind === "arrow") {
        button.dataset.arrowTip = "";
        button.textContent = "Locate tip of " + node.textContent;
      }
      button.onclick = () => {
        if (!button.isConnected || !ready()) return;
        selectAtom(atom);
        locate();
      };
      key.append(button);
    }
    const rows = visibleAnchors(source, diagram, match, link);
    // Keep authored overlays intact. Long lists remain in the role selector.
    if (rows.length && rows.length <= 8) {
      key.append("Occurrences");
      const placements = annotations
        ? []
        : placeMolecularLabels(
            source.scene,
            rows.map(({ atom, index }) => ({
              atomId: atom.id,
              width: Math.max(32, 14 * String(index).length + 12),
              height: 32,
            })),
          );
      for (const [i, { index, atom, id, role }] of rows.entries()) {
        const indicator = placements[i] && badge(placements[i], index);
        if (indicator) svg.append(indicator);
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.occurrenceAtom = atom.id;
        const n = document.createElement("span");
        n.textContent = String(index);
        button.append(n, atom.element + " " + atom.id);
        button.title =
          "Select " + role.replaceAll("_", " ") + " in occurrence " + index;
        button.onclick = () => {
          if (
            !button.isConnected ||
            !ready() ||
            interaction.state.accepted !== diagram
          )
            return;
          interaction.setSelection(id, diagram.scene.generation);
          if (ready() && molecular.state.accepted === source) selectAtom(atom);
        };
        entries.push({ id, button, indicator });
        key.append(button);
      }
    }
  }
  return {
    refresh,
    get notes() {
      return figure.notes;
    },
    layer: () => figure.refresh(strip),
    mark,
    select,
    dispose() {
      figure.dispose();
      clear();
      strip.remove();
      svg = undefined;
    },
  };
}
