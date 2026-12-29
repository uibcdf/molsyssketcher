import {
  describeInteractionLimits,
  describeInteractionMeasurementField,
  getInteractionObservationMeasurements,
  interactionAtomSource,
  sameMolecularContext,
} from "./assets/share/molsyssketcher/dist/index.js";

import { mountComparison } from "./workspace-comparison.mjs";

export function selectionCaption(view) {
  const { accepted, selection } = view.state;
  if (!selection) return "Selection cleared";
  const { scene } = accepted;
  switch (selection.kind) {
    case "atom": {
      const atom = view.inspectSelection(selection).semantic;
      return [
        atom.element,
        atom.id,
        ...(atom.atomMapNumber ? ["Atom map " + atom.atomMapNumber] : []),
      ].join(" · ");
    }
    case "bond":
      return [
        selection.semanticId,
        ...view.inspectSelection(selection).semantic.atoms,
      ].join(" · ");
    case "participant": {
      const { occurrenceIndex, participantIndex, atoms } = selection.member;
      const row = scene.incidences.find(
        (item) => item.id === selection.visualId,
      );
      const label = `${row.label.text} · Occurrence ${occurrenceIndex} · Participant ${participantIndex}`;
      const [atom] = atoms;
      if (!atom || !atoms.every((a) => a.parentIndex === atom.parentIndex))
        return label;
      const parent = scene.document.parents.find(
        (p) => p.parentIndex === atom.parentIndex,
      );
      const details = [parent.label];
      if (atoms.length === 1) {
        const source = parent.summary?.provenance.h5msmAtoms?.find(
          (a) => a.index === atom.index,
        );
        if (source?.name) details.push(source.name);
        details.push(atom.atomId);
      }
      return label + "\n" + details.join(" · ");
    }
    case "observation":
      return scene.observations.find((item) => item.id === selection.visualId)
        .title.text;
    case "group":
      return scene.groups.find((item) => item.id === selection.visualId).title
        .text;
    case "parent-summary":
    case "molecular": {
      const parent = scene.fragments.find(
        (item) => item.parentIndex === selection.parentIndex,
      );
      return selection.kind === "molecular"
        ? parent.title.text + " · " + selection.molecular.semanticId
        : parent.title.text;
    }
  }
}

// Resolve the native row by occurrence ID on its own page, including
// repeated contacts and later pages whose first occurrence is not zero.
export function renderMeasurements(
  page,
  occurrence,
  { compact, verified, role, coordinates, measurements },
) {
  const values =
    measurements ?? getInteractionObservationMeasurements(page, occurrence);
  if (!values?.length) return null;
  const label = describeInteractionMeasurementField;
  const reading = ({ value, unit }) => value + " " + unit;
  if (compact && values.length === 1) {
    const text = document.createElement("span");
    text.dataset.measurements = "";
    text.textContent = label(values[0].field) + " " + reading(values[0]);
    return text;
  }
  const details = document.createElement("details");
  details.dataset.measurements = "";
  const summary = document.createElement("summary");
  summary.textContent = compact
    ? values.length + " measurements"
    : "Measurements · Structure " +
      page.structureIndex +
      " · Occurrence " +
      occurrence;
  const table = document.createElement("table");
  const leg = role?.match(/^leg_([1-3])_/u)?.[1];
  const caption = table.createCaption();
  caption.textContent = verified
    ? "Host verified · " +
      (coordinates ?? "Records only · Coordinates not checked")
    : "Unverified page measurements";
  if (leg) caption.textContent += " · Selected role on leg " + leg;
  if (values.some(({ field }) => /(^|_)(dha|hda)_angle$/.test(field)))
    caption.textContent += " · D = donor, H = hydrogen, A = acceptor";
  const limits = describeInteractionLimits(page);
  if (limits) {
    const note = document.createElement("span");
    note.dataset.limits = "";
    note.textContent = "Declared limits · " + limits;
    caption.append(note);
  }
  for (const item of values) {
    const row = table.insertRow();
    row.dataset.field = item.field;
    if (leg && item.field.startsWith("leg_" + leg + "_"))
      row.dataset.selectedLeg = leg;
    const field = document.createElement("th");
    field.scope = "row";
    field.textContent = label(item.field);
    row.append(field);
    row.insertCell().textContent = reading(item);
  }
  details.append(summary, table);
  return details;
}

export function selectedOccurrence(accepted, pick) {
  return pick?.kind === "observation"
    ? accepted?.scene.observations.find((row) => row.id === pick.visualId)
        ?.occurrenceIndex
    : pick?.member?.occurrenceIndex;
}

function showSelectedMeasurements(panel, accepted, row, role, coordinates) {
  const inspector = panel.querySelector(":scope > fieldset");
  if (!inspector) return;
  const previous = inspector.querySelector("[data-measurements]");
  const next = row
    ? renderMeasurements(accepted.document.page, row.occurrenceIndex, {
        verified: accepted.pageVerifiedByHost,
        measurements: row.measurements,
        coordinates,
        role,
      })
    : null;
  if (!next) {
    previous?.remove();
    return;
  }
  next.open = previous?.open ?? false;
  if (previous) previous.replaceWith(next);
  else inspector.append(next);
}

// Use the provider's field and unit, even when a different member of a
// charged group is in focus. Never substitute a distance from another leg.
function primaryReading(row, role, page) {
  const leg = role?.match(/^leg_(\d+)_/u);
  const values = leg
    ? row.measurements.filter((item) => item.field.startsWith(leg[0]))
    : row.measurements;
  const ha = (leg?.[0] ?? "") + "hydrogen_acceptor_distance";
  const item =
    values.find((m) => m.field === ha) ??
    values.find((m) => m.field === "distance") ??
    values[0];
  if (!item) return "No measurement supplied";
  const label =
    item.field === ha
      ? "H ··· A distance"
      : row.interactionType === "ionic_contact" &&
          item.field === "distance" &&
          page.native.page.parameters?.method === "minimum_distance" &&
          describeInteractionLimits(page)
        ? "Group minimum distance"
        : describeInteractionMeasurementField(item.field);
  return label + " · " + item.value + " " + item.unit;
}

function donorLabel(row, parents) {
  if (row.interactionType !== "hbond") return;
  const donors = row.participants.filter((item) => item.role === "donor");
  if (donors.length !== 1 || donors[0].atoms.length !== 1) return;
  const { parentIndex } = donors[0].atoms[0];
  return parents.find((parent) => parent.parentIndex === parentIndex)?.label;
}

// This is a projection of the active view. The host session owns its
// subscriptions and makes the only decision to replace a molecule.
export function mountContact(
  contact,
  panel,
  workspace,
  { ready, follow, coordinates, locate },
) {
  const { interaction, molecular } = workspace.views;
  const roleTools = contact.querySelector("[data-role-target]");
  const primary = contact.querySelector("[data-contact-reading]");
  const integrity = contact.querySelector("[data-quantity-scope]");
  let picker, scene, observations, comparison;
  const visible = () =>
    (observations ??= interaction
      .inspect()
      .observations.filter((r) => r.visible));

  function bind(next) {
    comparison?.dispose();
    comparison = undefined;
    if (picker) {
      picker.onchange = null;
      picker.remove();
    }
    scene = next;
    observations = undefined;
    picker = undefined;
    if (!scene?.incidences.length) return;
    comparison = mountComparison(contact, interaction, visible, {
      ready,
      locate,
    });
    picker = document.createElement("select");
    picker.setAttribute("aria-label", "Inspect a role by occurrence");
    picker.append(new Option("Choose a role", ""));
    for (const { id, member } of scene.incidences) {
      const name = member.role.replaceAll("_", " ");
      picker.append(
        new Option(
          "Occurrence " +
            member.occurrenceIndex +
            " · " +
            name[0].toUpperCase() +
            name.slice(1),
          id,
        ),
      );
    }
    picker.onchange = (event) => {
      if (event.currentTarget !== picker || !picker.isConnected) return;
      if (!ready() || interaction.state.accepted?.scene !== next) {
        syncPicker(interaction.state.selection);
        return;
      }
      interaction.setSelection(picker.value || null, next.generation);
    };
    contact.querySelector(".contact-scope").prepend(picker);
  }

  function syncPicker(pick) {
    if (picker)
      picker.value = pick?.kind === "participant" ? pick.visualId : "";
  }

  function refresh({ link, match, pinned, original, source }) {
    const { accepted, selection: pick } = interaction.state;
    if (scene !== accepted?.scene) bind(accepted?.scene);
    syncPicker(pick);
    const occurrence = selectedOccurrence(accepted, pick);
    comparison?.mark(pick, occurrence);
    const row =
      occurrence === undefined
        ? undefined
        : visible().find((item) => item.occurrenceIndex === occurrence);
    const role = pick && workspace.selectedRole;
    const checked = row && coordinates(accepted.document.page, occurrence);
    const verified = accepted?.pageVerifiedByHost === true;
    integrity.toggleAttribute("data-verified", verified);
    integrity.textContent = verified
      ? row && !checked
        ? "Records only"
        : "Verified"
      : "Unverified";
    integrity.title = document.getElementById("verification").textContent;
    showSelectedMeasurements(panel, accepted, row, role?.member.role, checked);
    primary.replaceChildren();
    primary.hidden = !picker && !row;
    if (picker && !row)
      primary.textContent =
        "Choose a role or select a contact in the drawing to see its measurements.";
    if (row) {
      const value = document.createElement("strong");
      value.textContent =
        comparison?.bridge && !role
          ? "Choose a leg to inspect its measurements."
          : primaryReading(row, role?.member.role, accepted.document.page);
      if (!role) primary.append("Occurrence " + occurrence);
      primary.append(value);
      const donor =
        (comparison || role?.member.role === "acceptor") &&
        donorLabel(row, scene.document.parents);
      const notes = [donor && "Donor · " + donor, verified && checked].filter(
        Boolean,
      );
      if (notes.length) primary.append(notes.join(" · "));
    }
    roleTools.replaceChildren();
    roleTools.removeAttribute("data-current");
    roleTools.removeAttribute("data-group");
    roleTools.hidden = !role;
    if (!role) return;
    const label = document.createElement("span");
    roleTools.append(label);
    if (role.kind === "multiple-parents") {
      label.textContent = "This role spans multiple molecular sources.";
      return;
    }
    const { parent, member } = role;
    const linkedAtoms = role.kind === "summary" && link?.members(member);
    if (role.kind === "summary" && !linkedAtoms) {
      const [atom] = member.atoms;
      const name = interactionAtomSource(scene, atom.index)?.name;
      const detail =
        member.atoms.length === 1
          ? [name, atom.atomId].filter(Boolean).join(" · ")
          : member.atoms.length + " atoms";
      label.textContent = `${parent.label} · ${detail} · Source summary only. ${parent.summary.reason}`;
      return;
    }
    if (match?.kind === "conflict") {
      label.textContent =
        "The prepared documents disagree. Check the molecular source.";
      return;
    }
    if (
      !linkedAtoms &&
      original &&
      sameMolecularContext(parent.molecule.context, original.context)
    ) {
      label.textContent = `Return to ${original.context.molecule.id} before selecting this atom.`;
      return;
    }
    label.textContent = parent.label;
    const current = !!linkedAtoms || match?.parentIndex === parent.parentIndex;
    const atoms = linkedAtoms || role.atoms;
    const group = atoms.length > 1;
    roleTools.toggleAttribute("data-group", group);
    if (group) label.textContent += ` · Inspect one of ${atoms.length} members`;
    if (current) roleTools.dataset.current = "";
    atoms.forEach((atom, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.followRole = "";
      button.dataset.roleAtom = atom.id;
      if (group) {
        const binding = member.atoms[index];
        const origin = interactionAtomSource(scene, binding.index);
        const retained = linkedAtoms
          ? source.document.depiction.covalentContinuations?.retainedAtoms.find(
              (row) => row.atomId === atom.id,
            )
          : undefined;
        const deposited = retained?.sourceIndex ?? origin?.deposited;
        const id = retained?.sourceAtomId ?? origin?.depositedId;
        button.textContent =
          `${origin?.name ?? atom.element} · ${atom.id} · ${linkedAtoms ? "analysis" : "carrier"} ${binding.index}` +
          (origin?.topology !== undefined
            ? ` · prepared ${origin.topology}`
            : "") +
          (deposited !== undefined ? ` → deposited index ${deposited}` : "") +
          (id !== undefined ? ` · ID ${id}` : "");
      } else {
        const identity = document.createElement("strong");
        identity.textContent = atom.element + " " + atom.id;
        label.prepend(identity, " · ");
        button.textContent = current
          ? "Select atom in Molecular View"
          : pinned
            ? "Inspect temporarily"
            : "Show in Molecular View";
      }
      button.onclick = () => {
        if (
          !button.isConnected ||
          !roleTools.contains(button) ||
          !ready() ||
          interaction.state.accepted !== accepted ||
          interaction.state.selection !== pick
        )
          return;
        follow(parent, atom, current);
      };
      roleTools.append(button);
    });
    markAtom(molecular.state.selection);
  }

  function markAtom(pick) {
    for (const button of roleTools.querySelectorAll("[data-role-atom]"))
      button.toggleAttribute(
        "data-selected",
        roleTools.hasAttribute("data-current") &&
          pick?.kind === "atom" &&
          pick.semanticId === button.dataset.roleAtom,
      );
  }

  return {
    refresh,
    markAtom,
    dispose() {
      bind(undefined);
      roleTools.replaceChildren();
      contact.remove();
    },
  };
}
