import {
  describeInteractionMeasurementField,
  interactionAtomSource,
  supportsSummaryLaneLayout,
} from "./assets/share/molsyssketcher/dist/index.js";

// Resolve the ordered native roles on the same visible occurrence. An
// atom alone cannot distinguish the two appearances of a water oxygen.
const roles = ["donor", "hydrogen", "acceptor"];
function triple(byOccurrence, row, leg) {
  const prefix = leg ? "leg_" + leg + "_" : "";
  const incidence = byOccurrence.get(row.occurrenceIndex);
  const members = roles.map((role) => incidence?.get(prefix + role));
  if (!members.every((m) => m?.member.atoms.length === 1)) return;
  const distance = row.measurements.find(
    (m) => m.field === prefix + "hydrogen_acceptor_distance",
  );
  if (!distance) return;
  return { members, distance, index: row.occurrenceIndex, leg, prefix };
}
const atom = (incidence) => incidence.member.atoms[0];

function comparison(scene, rows) {
  if (!rows.length) return;
  const { parents, composition } = scene.document;
  const byOccurrence = new Map();
  for (const target of scene.incidences) {
    const { occurrenceIndex, role } = target.member;
    const members = byOccurrence.get(occurrenceIndex) ?? new Map();
    if (members.has(role)) return;
    members.set(role, target);
    byOccurrence.set(occurrenceIndex, members);
  }
  const [row] = rows;
  if (
    rows.length === 1 &&
    row.interactionType === "water_bridge" &&
    row.participants.length === 6
  ) {
    const legs = [triple(byOccurrence, row, 1), triple(byOccurrence, row, 2)];
    if (!legs.every(Boolean)) return;
    // Only claim a shared atom when the indexed endpoints agree. The
    // full diagram remains available for other mediator paths.
    const shared = legs[0].members.filter((a) =>
      legs[1].members.some(
        (b) =>
          atom(a).index === atom(b).index &&
          atom(a).parentIndex === atom(b).parentIndex &&
          atom(a).atomId === atom(b).atomId,
      ),
    );
    if (
      shared.length !== 1 ||
      legs.some((line) => atom(line.members[1]).index === atom(shared[0]).index)
    )
      return;
    return {
      lines: legs,
      shared: atom(shared[0]),
      measurements: row.measurements,
    };
  }
  if (
    !rows.every(
      (r) => r.interactionType === "hbond" && r.participants.length === 3,
    ) ||
    !supportsSummaryLaneLayout(scene.document)
  )
    return;
  const columns = [composition.left[0], composition.right[0]];
  const lines = [];
  for (const item of rows) {
    const line = triple(byOccurrence, item);
    if (!line) return;
    const [d, h, a] = line.members.map(atom);
    if (d.parentIndex !== h.parentIndex || d.parentIndex === a.parentIndex)
      return;
    lines.push({ ...line, reversed: d.parentIndex === columns[1] });
  }
  return {
    lines,
    headings: columns.map(
      (i) => parents.find((p) => p.parentIndex === i).label,
    ),
  };
}

function element(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mountComparison(contact, view, visible, { ready, locate }) {
  const { scene } = view.state.accepted;
  const summaries = scene.document.parents.every((p) => "summary" in p);
  if (
    !scene.topology.observations.some(
      (o) =>
        o.interactionType === "water_bridge" ||
        (summaries && o.interactionType === "hbond"),
    )
  )
    return;
  const data = comparison(scene, visible());
  if (!data) return;
  const bridge = !!data.shared;
  const root = element("section");
  root.dataset.comparison = bridge ? "bridge" : "bonds";
  const toolbar = element("div");
  const body = element("div");
  const table = element("table");
  const detail = element("div");
  const targets = new Map();
  const activeRows = [];
  let indexed = false;
  function action(text, run) {
    const button = element("button", text);
    button.type = "button";
    button.onclick = () => {
      if (
        root.isConnected &&
        button.isConnected &&
        ready() &&
        view.state.accepted?.scene === scene
      )
        run();
    };
    return button;
  }
  function target(text, id) {
    const button = action(text, () => view.setSelection(id, scene.generation));
    targets.set(id, button);
    return button;
  }
  const toggle = action(
    bridge
      ? "Water bridge · Occurrence " + data.lines[0].index
      : "Compare hydrogen bonds",
    () => {
      body.hidden = !body.hidden;
      toggle.setAttribute("aria-expanded", String(!body.hidden));
    },
  );
  toggle.setAttribute("aria-expanded", "true");
  const diagram = action("Go to diagram", () => {
    const svg = contact.parentElement.querySelector(":scope > svg");
    svg.focus({ preventScroll: true });
    svg.scrollIntoView({ block: "center" });
  });
  diagram.dataset.fullDiagram = "";
  const focus = action("Locate selection", locate);
  focus.dataset.compareLocate = "";
  toolbar.append(toggle, focus, diagram);
  root.append(toolbar, body);
  contact.querySelector(".contact-scope").after(root);
  const columns = bridge
    ? ["Leg", "Donor", "Hydrogen", "Acceptor", "H ··· A"]
    : ["#", data.headings[0], "", data.headings[1], "H ··· A"];
  const head = table.createTHead().insertRow();
  for (const text of columns) {
    const th = element("th", text);
    th.scope = "col";
    head.append(th);
  }
  const list = table.createTBody();
  function memberButton(incidence, roleIndex) {
    const item = atom(incidence);
    const source = interactionAtomSource(scene, item.index);
    const parent = scene.document.parents.find(
      (p) => p.parentIndex === item.parentIndex,
    );
    const role = incidence.member.role.replaceAll("_", " ");
    const b = target(source?.name ?? item.atomId, incidence.id);
    b.dataset.compareRole = incidence.member.role;
    if (bridge) b.dataset.label = columns[roleIndex + 1];
    b.title = [role, parent.label, item.atomId, source?.description]
      .filter(Boolean)
      .join(" · ");
    b.setAttribute("aria-label", b.title);
    if (source?.topology !== undefined) {
      indexed = true;
      b.append(" ", element("span", source.topology));
    }
    if (bridge) b.append(element("small", parent.label));
    if (source?.isotope != null)
      b.append(
        element(
          "small",
          [source.element, "isotope " + source.isotope]
            .filter(Boolean)
            .join(" · "),
        ),
      );
    return b;
  }
  for (const line of data.lines) {
    const tr = list.insertRow();
    tr.dataset.compareRow = line.index;
    activeRows.push({ tr, line });
    const first = element("th");
    first.scope = "row";
    tr.append(first);

    const members = line.members.map(memberButton);
    if (bridge) {
      const button = action("Leg " + line.leg, () => {
        const role = view.state.selection?.member?.role;
        const selected = roles.findIndex((name) => role?.endsWith("_" + name));
        // Keep the role through a leg switch. Start with the hydrogen.
        view.setSelection(
          line.members[selected < 0 ? 1 : selected].id,
          scene.generation,
        );
      });
      button.dataset.compareLeg = line.leg;
      first.append(button);
      for (const b of members) tr.insertCell().append(b);
    } else {
      const obs = scene.observations.find(
        (o) => o.occurrenceIndex === line.index,
      );
      const button = target(line.index, obs.id);
      button.dataset.compareOccurrence = line.index;
      button.title = "Select occurrence " + line.index;
      first.append(button);
      const left = tr.insertCell(),
        arrow = tr.insertCell(),
        right = tr.insertCell();
      (line.reversed ? right : left).append(
        members[0],
        element("span", "–"),
        members[1],
      );
      (line.reversed ? left : right).append(members[2]);
      arrow.textContent = line.reversed ? "←" : "→";
      arrow.title = "Donor to acceptor";
      arrow.dataset.direction = line.reversed ? "left" : "right";
    }
    const value = tr.insertCell();
    value.dataset.ha = "";
    value.textContent = line.distance.value + " " + line.distance.unit;
  }
  body.append(table);
  if (bridge) {
    const source = interactionAtomSource(scene, data.shared.index);
    const name = source?.element === "O" ? "Shared oxygen" : "Shared atom";
    const positions = data.lines.map((line) => {
      const index = line.members.findIndex(
        (m) => atom(m).index === data.shared.index,
      );
      return roles[index] + " on leg " + line.leg;
    });
    body.append(
      element(
        "p",
        [
          name,
          data.shared.atomId,
          source?.topology !== undefined && "prepared atom " + source.topology,
          positions.join(", "),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      detail,
    );
  } else {
    body.append(
      element(
        "p",
        "# = native occurrence · Donor–hydrogen → acceptor · H ··· A distance" +
          (indexed ? " · Numbers beside names are prepared indices." : ""),
      ),
    );
  }
  let lastLeg;
  function mark(pick, occurrence) {
    focus.disabled = !pick;
    for (const [id, button] of targets)
      button.setAttribute("aria-pressed", String(pick?.visualId === id));
    let active;
    for (const { tr, line } of activeRows) {
      const match = bridge
        ? line.members.some((m) => m.id === pick?.visualId)
        : line.index === occurrence;
      tr.toggleAttribute("data-selected", match);
      if (bridge)
        tr.querySelector("[data-compare-leg]").setAttribute(
          "aria-pressed",
          String(match),
        );
      if (match) active = line;
    }
    if (!bridge || active === lastLeg) return;
    lastLeg = active;
    detail.replaceChildren();
    if (!active) return;
    const values = element("dl");
    for (const m of data.measurements) {
      if (!m.field.startsWith(active.prefix)) continue;
      const field = m.field.slice(active.prefix.length);
      const value = element("dd", m.value + " " + m.unit);
      value.dataset.compareField = m.field;
      values.append(
        element("dt", describeInteractionMeasurementField(field)),
        value,
      );
    }
    detail.append(
      element("strong", "Leg " + active.leg + " · Measurements"),
      values,
    );
  }
  return { mark, bridge, dispose: () => root.remove() };
}
