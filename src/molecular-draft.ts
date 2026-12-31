import { SketcherError } from "./diagnostics.js";
import { INPUT_LIMITS, sameJson, snapshotJson } from "./json.js";
import type { JsonValue, PreparedMolecule } from "./types.js";

export interface MolecularDraftAtom {
  readonly id: string;
  readonly element: string;
  readonly isotope: number | null;
  readonly formalCharge: number;
}

export interface MolecularDraftBond {
  readonly id: string;
  readonly atoms: readonly [string, string];
  readonly order: 1 | 2 | 3;
}

export interface MolecularDraftGraph {
  readonly atoms: readonly MolecularDraftAtom[];
  readonly bonds: readonly MolecularDraftBond[];
}

export type MolecularDraftSelection = {
  readonly kind: "atom" | "bond";
  readonly semanticId: string;
} | null;

const halogens = Object.freeze(["F", "Cl", "Br", "I"]);
export const MOLECULAR_DRAFT_PROFILE = Object.freeze({
  elements: Object.freeze(["C", "N", "O", ...halogens]),
  halogens,
  maxAtoms: 32,
  maxBonds: 64,
});

/** The retained source also determines compatibility after a halogen is removed. */
export function molecularDraftVersion(
  source: PreparedMolecule,
  graph: MolecularDraftGraph | null,
): 1 | 2 {
  return source.atoms.some(({ element }) => halogens.includes(element)) ||
    graph?.atoms.some(({ element }) => halogens.includes(element))
    ? 2
    : 1;
}

/** Check the finite editing profile separately from the generic graph shape. */
export function checkDraftHalogens(graph: MolecularDraftGraph): void {
  const terminals = graph.atoms.filter(({ element }) =>
    halogens.includes(element),
  );
  for (const { id } of terminals) {
    const incident = graph.bonds.filter(({ atoms }) => atoms.includes(id));
    if (
      incident.length !== 1 ||
      incident[0]!.order !== 1 ||
      terminals.some(
        (atom) => atom.id !== id && incident[0]!.atoms.includes(atom.id),
      )
    )
      throw new SketcherError(
        "unsupported-feature",
        "A halogen requires one single bond to C, N or O.",
      );
  }
}

const draftBondStyle = ["", "single", "double", "triple"] as const;

/** Stereo declarations attributed to the owner, never inferred from layout. */
export function hasDeclaredMolecularStereo(source: PreparedMolecule): boolean {
  return (
    !!source.stereoGroups?.length ||
    source.atoms.some(
      ({ assignedTetrahedralStereo }) => !!assignedTetrahedralStereo,
    ) ||
    source.bonds.some(
      ({
        assignedDoubleStereo,
        unknownDoubleStereo,
        unknownTetrahedralAtoms,
      }) =>
        !!assignedDoubleStereo ||
        !!unknownDoubleStereo ||
        !!unknownTetrahedralAtoms?.length,
    )
  );
}

/** Explain a declared exclusion. Only RDKit can admit the complete source. */
export function molecularDraftSourceRestriction(
  source: PreparedMolecule,
): string | null {
  if (hasDeclaredMolecularStereo(source))
    return "Stereo-sensitive editing is unavailable for this source.";
  if (
    source.original.format !== "smiles" ||
    source.provider.route !== "python-rdkit-source" ||
    source.depiction.covalentContinuations
  )
    return "Editing requires a complete SMILES prepared by RDKit.";
  const { elements, maxAtoms, maxBonds } = MOLECULAR_DRAFT_PROFILE;
  if (source.atoms.length > maxAtoms || source.bonds.length > maxBonds)
    return `Drafts support up to ${maxAtoms} atoms and ${maxBonds} bonds.`;
  if (source.atoms.some((atom) => atom.atomMapNumber !== undefined))
    return "Editing cannot preserve atom maps.";
  if (source.atoms.some((atom) => atom.isotope !== null))
    return "Editing cannot preserve isotope labels.";
  if (source.atoms.some((atom) => atom.radicalElectrons !== undefined))
    return "Editing cannot preserve radical electrons.";
  if (source.atoms.some((atom) => atom.formalCharge !== 0))
    return "Editing requires atoms without formal charges.";
  if (source.bonds.some((bond) => bond.dativeFrom !== undefined))
    return "Editing cannot preserve dative bonds.";
  if (source.atoms.some((atom) => !elements.includes(atom.element)))
    return "Editing supports C, N, O and terminal F, Cl, Br or I with implicit hydrogens.";
  return null;
}

export function supportsMolecularDraftSource(
  source: PreparedMolecule,
): boolean {
  return molecularDraftSourceRestriction(source) === null;
}

/** Compare an owner-declared graph with the prepared identity and display axes. */
export function molecularDraftMatchesPreparation(
  graph: MolecularDraftGraph,
  molecule: PreparedMolecule,
): boolean {
  if (
    molecule.atoms.length !== graph.atoms.length ||
    molecule.bonds.length !== graph.bonds.length
  )
    return false;
  const atoms = new Map(molecule.atoms.map((atom) => [atom.id, atom]));
  const bonds = new Map(molecule.bonds.map((bond) => [bond.id, bond]));
  const styles = new Map(
    molecule.depiction.bonds.map(({ bondId, style }) => [bondId, style]),
  );
  return (
    graph.atoms.every(({ id, element, isotope, formalCharge }) => {
      const atom = atoms.get(id);
      return (
        atom?.element === element &&
        atom.isotope === isotope &&
        atom.formalCharge === formalCharge
      );
    }) &&
    graph.bonds.every(
      ({ id, atoms: endpoints, order }) =>
        bonds.get(id)?.atoms.every((atom) => endpoints.includes(atom)) &&
        styles.get(id) === draftBondStyle[order],
    )
  );
}

export function hasMolecularDraftSelection(
  graph: MolecularDraftGraph,
  selection: MolecularDraftSelection,
): boolean {
  if (selection === null) return true;
  const objects = selection.kind === "atom" ? graph.atoms : graph.bonds;
  return objects.some(({ id }) => id === selection.semanticId);
}

export function sameMolecularDraftGraph(
  left: MolecularDraftGraph,
  right: MolecularDraftGraph,
): boolean {
  return sameJson(left, right);
}

export type MolecularDraftEdit =
  | { readonly kind: "add-atom"; readonly atom: MolecularDraftAtom }
  | {
      readonly kind: "replace-terminal-atom";
      readonly atomId: string;
      readonly atom: MolecularDraftAtom;
      readonly bondId: string;
    }
  | { readonly kind: "remove-atom"; readonly atomId: string }
  | { readonly kind: "add-bond"; readonly bond: MolecularDraftBond }
  | { readonly kind: "remove-bond"; readonly bondId: string }
  | {
      readonly kind: "set-bond-order";
      readonly bondId: string;
      readonly order: MolecularDraftBond["order"];
    };

type RecordValue = { readonly [key: string]: JsonValue };

function invalid(path: string, message: string): never {
  throw new SketcherError("invalid-input", message, path);
}

function record(value: JsonValue | undefined, path: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid(path, "Expected a draft object.");
  return value as RecordValue;
}

function fields(item: RecordValue, expected: string[], path: string): void {
  if (
    Object.keys(item).length !== expected.length ||
    expected.some((name) => !Object.hasOwn(item, name))
  )
    invalid(path, "Unexpected draft fields.");
}

function id(value: JsonValue | undefined, path: string): string {
  if (typeof value !== "string" || !value.trim())
    invalid(path, "Expected a draft identifier.");
  return value;
}

function order(
  value: JsonValue | undefined,
  path: string,
): MolecularDraftBond["order"] {
  if (value !== 1 && value !== 2 && value !== 3)
    invalid(path, "Expected a declared single, double or triple bond.");
  return value;
}

/** Own a draft graph and verify its shape, identities and endpoint references. */
export function prepareMolecularDraftGraph(
  input: unknown,
): MolecularDraftGraph {
  const graph = record(snapshotJson(input), "$");
  fields(graph, ["atoms", "bonds"], "$");
  const { atoms, bonds } = graph;
  if (!Array.isArray(atoms) || !Array.isArray(bonds))
    invalid("$", "Expected ordered draft atom and bond arrays.");
  if (
    atoms.length > INPUT_LIMITS.maxAtoms ||
    bonds.length > INPUT_LIMITS.maxBonds
  )
    throw new SketcherError("input-limit", "Draft graph extent exceeded.");

  const atomIds = new Set<string>();
  for (const [index, value] of atoms.entries()) {
    const path = `$.atoms[${index}]`;
    const atom = record(value, path);
    fields(atom, ["id", "element", "isotope", "formalCharge"], path);
    const label = id(atom.id, `${path}.id`);
    if (atomIds.has(label)) invalid(`${path}.id`, "Duplicate draft atom.");
    if (
      typeof atom.element !== "string" ||
      !/^[A-Z][a-z]?$/u.test(atom.element)
    )
      invalid(`${path}.element`, "Expected a declared element symbol.");
    if (
      atom.isotope !== null &&
      (!Number.isSafeInteger(atom.isotope) || Number(atom.isotope) < 1)
    )
      invalid(`${path}.isotope`, "Expected a positive isotope number or null.");
    if (!Number.isSafeInteger(atom.formalCharge))
      invalid(`${path}.formalCharge`, "Expected an integer formal charge.");
    atomIds.add(label);
  }
  const bondIds = new Set<string>();
  const pairs = new Set<string>();
  for (const [index, value] of bonds.entries()) {
    const path = `$.bonds[${index}]`;
    const bond = record(value, path);
    fields(bond, ["id", "atoms", "order"], path);
    const label = id(bond.id, `${path}.id`);
    if (bondIds.has(label)) invalid(`${path}.id`, "Duplicate draft bond.");
    if (!Array.isArray(bond.atoms) || bond.atoms.length !== 2)
      invalid(`${path}.atoms`, "Expected two draft bond endpoints.");
    const first = id(bond.atoms[0], `${path}.atoms[0]`);
    const second = id(bond.atoms[1], `${path}.atoms[1]`);
    if (first === second || !atomIds.has(first) || !atomIds.has(second))
      invalid(
        `${path}.atoms`,
        "Draft bond endpoints must be distinct existing atoms.",
      );
    const pair = JSON.stringify([first, second].sort());
    if (pairs.has(pair))
      invalid(`${path}.atoms`, "Duplicate draft bond endpoints.");
    order(bond.order, `${path}.order`);
    bondIds.add(label);
    pairs.add(pair);
  }
  return graph as unknown as MolecularDraftGraph;
}

/** Apply one declared edit. Chemical interpretation belongs to the host provider. */
export function applyMolecularDraftEdit(
  input: MolecularDraftGraph,
  operation: MolecularDraftEdit,
): MolecularDraftGraph {
  const graph = prepareMolecularDraftGraph(input);
  const edit = record(snapshotJson(operation), "$.edit");
  const { atoms, bonds } = graph;
  switch (edit.kind) {
    case "replace-terminal-atom": {
      fields(edit, ["kind", "atomId", "atom", "bondId"], "$.edit");
      const target = id(edit.atomId, "$.edit.atomId");
      const replacement = record(edit.atom, "$.edit.atom");
      const newAtom = id(replacement.id, "$.edit.atom.id");
      const newBond = id(edit.bondId, "$.edit.bondId");
      const incident = bonds.filter((bond) => bond.atoms.includes(target));
      if (incident.length !== 1 || incident[0]!.order !== 1)
        invalid("$.edit.atomId", "Choose a terminal atom with a single bond.");
      if (
        atoms.some(({ id }) => id === newAtom) ||
        bonds.some(({ id }) => id === newBond)
      )
        invalid("$.edit", "A replacement requires fresh atom and bond IDs.");
      const other = incident[0]!.atoms.find((atom) => atom !== target)!;
      const next = prepareMolecularDraftGraph({
        atoms: [...atoms.filter(({ id }) => id !== target), replacement],
        bonds: [
          ...bonds.filter((bond) => bond !== incident[0]),
          { id: newBond, atoms: [other, newAtom], order: 1 },
        ],
      });
      checkDraftHalogens(next);
      return next;
    }
    case "add-atom":
      fields(edit, ["kind", "atom"], "$.edit");
      return prepareMolecularDraftGraph({
        atoms: [...atoms, edit.atom],
        bonds,
      });
    case "remove-atom": {
      fields(edit, ["kind", "atomId"], "$.edit");
      const target = id(edit.atomId, "$.edit.atomId");
      if (!atoms.some((atom) => atom.id === target))
        invalid("$.edit.atomId", "Unknown draft atom.");
      return prepareMolecularDraftGraph({
        atoms: atoms.filter((atom) => atom.id !== target),
        bonds: bonds.filter((bond) => !bond.atoms.includes(target)),
      });
    }
    case "add-bond":
      fields(edit, ["kind", "bond"], "$.edit");
      return prepareMolecularDraftGraph({
        atoms,
        bonds: [...bonds, edit.bond],
      });
    case "remove-bond":
    case "set-bond-order": {
      const remove = edit.kind === "remove-bond";
      fields(
        edit,
        remove ? ["kind", "bondId"] : ["kind", "bondId", "order"],
        "$.edit",
      );
      const target = id(edit.bondId, "$.edit.bondId");
      const bond = bonds.find((item) => item.id === target);
      if (!bond) invalid("$.edit.bondId", "Unknown draft bond.");
      if (remove)
        return prepareMolecularDraftGraph({
          atoms,
          bonds: bonds.filter((item) => item !== bond),
        });
      const declared = order(edit.order, "$.edit.order");
      if (bond.order === declared) return graph;
      return prepareMolecularDraftGraph({
        atoms,
        bonds: bonds.map((item) =>
          item === bond ? { ...item, order: declared } : item,
        ),
      });
    }
    default:
      throw new SketcherError(
        "unsupported-feature",
        "Unsupported draft edit.",
        "$.edit.kind",
      );
  }
}
