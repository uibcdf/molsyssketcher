import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";

interface PeptideGroup {
  readonly sourceIndex: number;
  readonly name: string;
  readonly atoms: readonly {
    readonly sourceIndex: number;
    readonly atomId: string;
    readonly name: string;
  }[];
}

type PeptideBackbone =
  | {
      readonly kind: "linear";
      readonly n: { readonly groupIndex: number; readonly capped: boolean };
      readonly c: { readonly groupIndex: number; readonly capped: boolean };
    }
  | { readonly kind: "cyclic" }
  | { readonly kind: "unassessed"; readonly reason: string };

/** One stored-backbone report and its exact source group inventory. */
export interface InteractionPeptideDetail {
  readonly parentIndex: number;
  readonly chainIndex: number;
  readonly groups: readonly PeptideGroup[];
  readonly backboneGroups: readonly number[];
  readonly backbone: PeptideBackbone;
  readonly evidence: {
    readonly connectivityCompleteness: string;
    readonly untypedStoredBonds: number;
  };
}

export interface InteractionPeptideDetails {
  readonly schemaVersion: 1;
  readonly method: "molsysmt.chemical_states.get_peptide_termini";
  readonly sourceId: string;
  readonly sourceRevision: string;
  readonly sourceFrame: number;
  readonly chemicalStateIndex: number;
  readonly molsysmtVersion: string;
  readonly parents: readonly InteractionPeptideDetail[];
}

function fail(): never {
  throw new SketcherError(
    "invalid-input",
    "Peptide detail must bind the exact stored chain, parent atoms and native frame/state.",
  );
}

function fields(value: unknown, expected: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).length !== expected.length ||
    expected.some((key) => !Object.hasOwn(row, key))
  )
    fail();
  return row;
}

function index(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    fail();
  return value;
}

function name(value: unknown, max = 128): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) fail();
  return value;
}

function validateBackbone(
  value: unknown,
  groups: readonly number[],
  hasChemicalDrawing: boolean,
) {
  const kind = (value as Partial<PeptideBackbone> | null)?.kind;
  if (kind === "cyclic") {
    fields(value, ["kind"]);
  } else if (kind === "linear") {
    const row = fields(value, ["kind", "n", "c"]);
    for (const [end, group] of [
      [row.n, groups[0]],
      [row.c, groups.at(-1)],
    ] as const) {
      const endpoint = fields(end, ["groupIndex", "capped"]);
      if (endpoint.groupIndex !== group || typeof endpoint.capped !== "boolean")
        fail();
    }
  } else if (kind === "unassessed") {
    const row = fields(value, ["kind", "reason"]);
    name(row.reason, 1024);
    if (hasChemicalDrawing) fail();
  } else fail();
}

export function validateInteractionPeptideDetails(
  value: unknown,
  diagram: InteractionDiagram,
): void {
  const { page } = diagram;
  const native = page.native.page;
  const parameters = native.parameters;
  const root = fields(value, [
    "schemaVersion",
    "method",
    "sourceId",
    "sourceRevision",
    "sourceFrame",
    "chemicalStateIndex",
    "molsysmtVersion",
    "parents",
  ]);
  if (
    root.schemaVersion !== 1 ||
    root.method !== "molsysmt.chemical_states.get_peptide_termini" ||
    name(root.sourceId, 256) !== native.source_id ||
    name(root.sourceRevision, 256) !== page.analysis.generation ||
    index(root.sourceFrame) !==
      native.structure_source_indices[page.structureIndex] ||
    !parameters ||
    typeof parameters !== "object" ||
    !("source_revision" in parameters) ||
    parameters.source_revision !== root.sourceRevision ||
    !("chemical_state_index" in parameters) ||
    index(root.chemicalStateIndex) !== parameters.chemical_state_index ||
    name(root.molsysmtVersion) !== native.software?.molsysmt ||
    !Array.isArray(root.parents) ||
    !root.parents.length ||
    root.parents.length > diagram.parents.length
  )
    fail();
  const seen = new Set<number>();
  const chains = new Set<number>();
  const sourceGroups = new Set<number>();
  for (const detail of root.parents) {
    const row = fields(detail, [
      "parentIndex",
      "chainIndex",
      "groups",
      "backboneGroups",
      "backbone",
      "evidence",
    ]);
    const parentIndex = index(row.parentIndex),
      chainIndex = index(row.chainIndex);
    const parent = diagram.parents.find(
      (entry) => entry.parentIndex === parentIndex,
    );
    if (!parent || seen.has(parentIndex) || chains.has(chainIndex)) fail();
    seen.add(parentIndex);
    chains.add(chainIndex);

    const bindings = new Map(
      page.correspondence.atoms
        .filter((atom) => atom.parentIndex === parentIndex)
        .map((atom) => [atom.sourceIndex, atom.atomId]),
    );
    if (
      !Array.isArray(row.groups) ||
      !row.groups.length ||
      row.groups.length > bindings.size
    )
      fail();
    const groups = new Set<number>();
    for (const group of row.groups) {
      const entry = fields(group, ["sourceIndex", "name", "atoms"]);
      const groupIndex = index(entry.sourceIndex);
      if (sourceGroups.has(groupIndex)) fail();
      groups.add(groupIndex);
      sourceGroups.add(groupIndex);
      name(entry.name);
      if (
        !Array.isArray(entry.atoms) ||
        !entry.atoms.length ||
        entry.atoms.length > bindings.size
      )
        fail();
      for (const atom of entry.atoms) {
        const reference = fields(atom, ["sourceIndex", "atomId", "name"]);
        const sourceIndex = index(reference.sourceIndex);
        name(reference.name);
        if (bindings.get(sourceIndex) !== name(reference.atomId, 256)) fail();
        bindings.delete(sourceIndex);
      }
    }
    if (
      bindings.size ||
      !Array.isArray(row.backboneGroups) ||
      !row.backboneGroups.length ||
      new Set(row.backboneGroups).size !== row.backboneGroups.length ||
      row.backboneGroups.some((group) => !groups.has(group))
    )
      fail();
    const evidence = fields(row.evidence, [
      "connectivityCompleteness",
      "untypedStoredBonds",
    ]);
    name(evidence.connectivityCompleteness);
    index(evidence.untypedStoredBonds);
    validateBackbone(row.backbone, row.backboneGroups, "molecule" in parent);
  }
}

/** A textual readout of provider findings and the accepted depiction availability. */
export function describeInteractionPeptides(
  diagram: InteractionDiagram,
): readonly string[] {
  return (diagram.peptideDetails?.parents ?? []).map((detail) => {
    const parent = diagram.parents.find(
      (item) => item.parentIndex === detail.parentIndex,
    )!;
    const backbone = detail.backbone;
    const extent =
      backbone.kind === "linear"
        ? `N end ${backbone.n.capped ? "capped" : "free"} · C end ${backbone.c.capped ? "capped" : "free"}`
        : backbone.kind === "cyclic"
          ? "Cyclic backbone"
          : `Backbone unassessed · ${backbone.reason}`;
    const groups = detail.groups
      .map(({ name, sourceIndex }) => `${name} ${sourceIndex}`)
      .join(", ");
    const chemistry =
      "summary" in parent ? " · Chemical detail unavailable" : "";
    return `${parent.label} · ${extent} · ${groups}${chemistry}`;
  });
}

export function describePeptideAtom(
  diagram: InteractionDiagram,
  parentIndex: number,
  atomId: string,
): string | undefined {
  const detail = diagram.peptideDetails?.parents.find(
    (entry) => entry.parentIndex === parentIndex,
  );
  for (const group of detail?.groups ?? []) {
    const atom = group.atoms.find((entry) => entry.atomId === atomId);
    if (atom)
      return `${group.name} ${group.sourceIndex} ${atom.name}, source atom ${atom.sourceIndex}`;
  }
  return undefined;
}
