import { SketcherError } from "./diagnostics.js";
import {
  prepareMolecularViewSnapshot,
  sameMolecularContext,
} from "./documents.js";
import type { InteractionPage } from "./interaction-page.js";
import { snapshotJson } from "./json.js";
import type {
  JsonValue,
  MolecularContext,
  MolecularViewSnapshot,
  PreparedMolecule,
} from "./types.js";
import {
  checkDraftHalogens,
  molecularDraftVersion,
  hasMolecularDraftSelection,
  MOLECULAR_DRAFT_PROFILE,
  molecularDraftMatchesPreparation,
  prepareMolecularDraftGraph,
  supportsMolecularDraftSource,
} from "./molecular-draft.js";
import type {
  MolecularDraftGraph,
  MolecularDraftSelection,
} from "./molecular-draft.js";
import { prepareSketcherWorkspaceSnapshot } from "./workspace.js";
import type { SketcherWorkspaceSnapshot } from "./workspace.js";

export const WORKSPACE_DRAFT_FILE_LIMIT = 6_600_000;

export interface WorkspaceMolecularDraft {
  readonly graph: MolecularDraftGraph;
  readonly selection: MolecularDraftSelection;
  readonly sourceEdited: boolean;
  readonly nextAtom: number;
  readonly nextBond: number;
}

export interface SketcherWorkspaceDraftSnapshot {
  readonly schemaVersion: 1 | 2;
  readonly kind: "sketcher-workspace-draft";
  readonly workspace: SketcherWorkspaceSnapshot;
  readonly draft: WorkspaceMolecularDraft;
}

export interface MolecularViewDraftSnapshot {
  readonly schemaVersion: 1 | 2;
  readonly kind: "molecular-view-draft";
  readonly molecular: MolecularViewSnapshot;
  readonly draft: WorkspaceMolecularDraft;
}

function invalid(message: string): never {
  throw new SketcherError("invalid-input", message);
}

function fields(value: JsonValue | undefined, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  ) {
    return invalid("Unexpected workspace draft fields.");
  }
  return value as Readonly<Record<string, JsonValue>>;
}

function nextId(value: JsonValue | undefined): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
    return invalid("Expected a positive draft identity counter.");
  return value;
}

function allocated(id: string, kind: "atom" | "bond", next: number): boolean {
  const prefix = `draft-${kind}:`;
  if (!id.startsWith(prefix)) return false;
  const ordinal = Number(id.slice(prefix.length));
  return (
    Number.isSafeInteger(ordinal) &&
    ordinal > 0 &&
    ordinal < next &&
    id === prefix + ordinal
  );
}

function requireSourceLineage(
  graph: MolecularDraftGraph,
  source: PreparedMolecule,
  nextAtom: number,
  nextBond: number,
): void {
  const { elements, maxAtoms, maxBonds } = MOLECULAR_DRAFT_PROFILE;
  if (
    !supportsMolecularDraftSource(source) ||
    source.atoms.length > maxAtoms ||
    source.bonds.length > maxBonds ||
    graph.atoms.length > maxAtoms ||
    graph.bonds.length > maxBonds
  )
    throw new SketcherError(
      "unsupported-feature",
      "The file exceeds the molecular draft profile.",
    );

  const sourceAtoms = new Map(source.atoms.map((atom) => [atom.id, atom]));
  const sourceBonds = new Map(source.bonds.map((bond) => [bond.id, bond]));
  for (const atom of graph.atoms) {
    const original = sourceAtoms.get(atom.id);
    if (
      !elements.includes(atom.element) ||
      atom.formalCharge !== 0 ||
      atom.isotope !== null ||
      (original
        ? atom.element !== original.element ||
          atom.isotope !== original.isotope ||
          atom.formalCharge !== original.formalCharge
        : !allocated(atom.id, "atom", nextAtom))
    )
      invalid(
        "A draft atom is outside the source or allocated identity scope.",
      );
  }
  for (const bond of graph.bonds) {
    const original = sourceBonds.get(bond.id);
    if (
      original
        ? !original.atoms.every((atom) => bond.atoms.includes(atom))
        : !allocated(bond.id, "bond", nextBond)
    )
      invalid(
        "A draft bond is outside the source or allocated identity scope.",
      );
  }
}

/** Admit a portable draft and its exact source workspace before either is published. */
export function prepareSketcherWorkspaceDraftSnapshot(
  input: unknown,
): SketcherWorkspaceDraftSnapshot {
  const root = fields(snapshotJson(input), [
    "schemaVersion",
    "kind",
    "workspace",
    "draft",
  ]);
  if (
    (root.schemaVersion !== 1 && root.schemaVersion !== 2) ||
    root.kind !== "sketcher-workspace-draft"
  )
    throw new SketcherError(
      "unsupported-schema",
      "The workspace draft file kind or version is unsupported.",
    );
  const workspace = prepareSketcherWorkspaceSnapshot(root.workspace);
  return Object.freeze({
    schemaVersion: root.schemaVersion,
    kind: "sketcher-workspace-draft",
    workspace,
    draft: prepareDraft(
      root.draft,
      workspace.molecular.document,
      root.schemaVersion,
    ),
  });
}

/** A draft made before any analysis was opened has just one source view. */
export function prepareMolecularViewDraftSnapshot(
  input: unknown,
): MolecularViewDraftSnapshot {
  const root = fields(snapshotJson(input), [
    "schemaVersion",
    "kind",
    "molecular",
    "draft",
  ]);
  if (
    (root.schemaVersion !== 1 && root.schemaVersion !== 2) ||
    root.kind !== "molecular-view-draft"
  )
    throw new SketcherError(
      "unsupported-schema",
      "The molecular draft file kind or version is unsupported.",
    );
  const molecular = prepareMolecularViewSnapshot(root.molecular);
  return Object.freeze({
    schemaVersion: root.schemaVersion,
    kind: "molecular-view-draft",
    molecular,
    draft: prepareDraft(root.draft, molecular.document, root.schemaVersion),
  });
}

function prepareDraft(
  value: JsonValue | undefined,
  source: PreparedMolecule,
  version: 1 | 2,
): WorkspaceMolecularDraft {
  const record = fields(value, [
    "graph",
    "selection",
    "sourceEdited",
    "nextAtom",
    "nextBond",
  ]);
  const graph = prepareMolecularDraftGraph(record.graph);
  if (version !== molecularDraftVersion(source, graph))
    throw new SketcherError(
      "unsupported-schema",
      "The draft version is unsupported for its chemical profile.",
    );
  checkDraftHalogens(graph);
  const nextAtom = nextId(record.nextAtom);
  const nextBond = nextId(record.nextBond);
  const sourceEdited = record.sourceEdited;
  requireSourceLineage(graph, source, nextAtom, nextBond);
  if (
    typeof sourceEdited !== "boolean" ||
    (!sourceEdited && !molecularDraftMatchesPreparation(graph, source))
  )
    return invalid(
      "A changed draft requires an explicit retired source context.",
    );

  let selection: MolecularDraftSelection = null;
  if (record.selection !== null) {
    const target = fields(record.selection, ["kind", "semanticId"]);
    if (
      (target.kind !== "atom" && target.kind !== "bond") ||
      typeof target.semanticId !== "string"
    )
      return invalid("Expected an exact draft selection.");
    selection = Object.freeze({
      kind: target.kind,
      semanticId: target.semanticId,
    });
    if (!hasMolecularDraftSelection(graph, selection))
      return invalid("The draft selection is unavailable.");
  }
  return Object.freeze({
    graph,
    selection,
    sourceEdited,
    nextAtom,
    nextBond,
  });
}

/** Compare the exact owner parent context. Historical pages keep their native data. */
export function isDraftInteractionHistorical(
  source: MolecularContext,
  page: InteractionPage,
  sourceEdited: boolean,
): boolean {
  return (
    sourceEdited &&
    page.document.parents.some((parent) => sameMolecularContext(parent, source))
  );
}
