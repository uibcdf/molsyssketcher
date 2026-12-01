/** Serializable provider/host data. Instances, accessors and cycles are refused. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** Identity is scoped by owner and generation, never inferred from a label. */
export interface ResourceReference {
  readonly owner: string;
  readonly id: string;
  readonly generation: string;
}

export interface MolecularContext {
  readonly molecule: ResourceReference;
  readonly chemicalState: string;
  readonly structure: string;
  readonly preparation: ResourceReference;
}

export interface SemanticAtom {
  readonly id: string;
  readonly providerIndex: number;
  readonly element: string;
  readonly isotope: number | null;
  readonly formalCharge: number;
  readonly hydrogenCount: number | null;
  /** Positive atom-map number declared by the preparation owner. It can repeat. */
  readonly atomMapNumber?: number;
  /** Explicit owner-supplied count of unpaired electrons for a radical atom. */
  readonly radicalElectrons?: 1 | 2;
  /** CIP assignment for a tetrahedral atom with specified absolute configuration. */
  readonly assignedTetrahedralStereo?: "R" | "S" | "r" | "s";
}

export interface SemanticBond {
  readonly id: string;
  readonly providerIndex: number;
  readonly atoms: readonly [string, string];
  /** Explicit semantic donor of an owner-supplied dative bond. */
  readonly dativeFrom?: string;
  /** CIP descriptor reported by the chemical preparation owner for a double bond. */
  readonly assignedDoubleStereo?: "E" | "Z" | "e" | "z";
  /** The owner explicitly declares an unknown double-bond stereochemistry. */
  readonly unknownDoubleStereo?: true;
  /** Exact endpoint atoms associated with an explicit unknown tetrahedral marker. */
  readonly unknownTetrahedralAtoms?: readonly string[];
}

/** Owner-declared enhanced stereochemistry over specified tetrahedral centers. */
export type EnhancedStereoGroup = {
  readonly atomIds: readonly string[];
} & (
  | { readonly kind: "absolute" }
  | { readonly kind: "and" | "or"; readonly number: number }
);

export interface DepictionAtom {
  readonly id: string;
  readonly atomId: string;
  readonly origin: "mapped";
  readonly x: number;
  readonly y: number;
  /** Provider-prepared text; the core neither parses nor infers this label. */
  readonly label: string;
}

export interface DepictionBond {
  readonly id: string;
  readonly bondId: string;
  readonly atoms: readonly [string, string];
  readonly style:
    | "single"
    | "double"
    | "crossed-double"
    | "triple"
    | "solid-wedge"
    | "hashed-wedge"
    | "dative"
    | "wavy";
  /** Required originating depiction endpoint for a wedge or a dative bond. */
  readonly from?: string;
}

/** A single covalent edge cut by extraction, with a supplied 2D direction. */
export interface CovalentContinuation {
  readonly sourceBondIndex: number;
  readonly atomId: string;
  readonly external: {
    readonly sourceIndex: number;
    readonly sourceAtomId: string;
    readonly label: string;
  };
  readonly order: 1;
  readonly evidence: "explicit" | "inferred";
  readonly direction: { readonly x: number; readonly y: number };
}

/** Links one prepared molecular drawing to an exact parent-source atom axis. */
export interface MolecularCovalentContinuations {
  readonly schemaVersion: 1;
  readonly target: MolecularDepictionTarget;
  readonly source: ResourceReference;
  readonly sourceStructureIndex: number;
  readonly sourceChemicalStateIndex: number;
  readonly retainedAtoms: readonly {
    readonly atomId: string;
    readonly sourceIndex: number;
    readonly sourceAtomId: string;
  }[];
  readonly cuts: readonly CovalentContinuation[];
}

/** Experimental supplied-input profile; not a chemical interchange codec. */
export interface PreparedMolecule {
  readonly schemaVersion: 1;
  readonly kind: "prepared-molecule";
  readonly id: string;
  readonly original: {
    readonly format: string;
    readonly data: string;
    readonly source: ResourceReference;
  };
  readonly context: MolecularContext;
  readonly provider: {
    readonly name: string;
    readonly version: string;
    readonly build?: string;
    readonly route: string;
    readonly options: { readonly [key: string]: JsonValue };
  };
  readonly atoms: readonly SemanticAtom[];
  readonly bonds: readonly SemanticBond[];
  readonly stereoGroups?: readonly EnhancedStereoGroup[];
  readonly depiction: {
    readonly generation: string;
    readonly profile: "supplied-bijective@1";
    readonly coordinates: "drawing";
    readonly axes: "x-right-y-up" | "x-right-y-down";
    readonly atoms: readonly DepictionAtom[];
    readonly bonds: readonly DepictionBond[];
    readonly covalentContinuations?: MolecularCovalentContinuations;
    readonly coverage: {
      readonly status: "complete" | "partial";
      readonly missing: readonly string[];
    };
  };
}

export type MolecularSourceFormat = "smiles" | "mol" | "sdf";

/** Closed source envelope with caller-owned document and generation identities. */
export interface MolecularPreparationRequest {
  readonly schemaVersion: 1;
  readonly kind: "molecular-preparation-request";
  readonly documentId: string;
  readonly original: PreparedMolecule["original"] & {
    readonly format: MolecularSourceFormat;
  };
  readonly context: MolecularContext;
}

/** Serialized owner outputs for the exact prepared source. */
export interface MolecularChemicalExports {
  readonly smiles: string;
  readonly mol: string;
}

/** Null marks a SMILES export that would lose an explicit stereo declaration. */
export type MolecularOwnerExports =
  | MolecularChemicalExports
  | { readonly smiles: null; readonly mol: string };

export interface MolecularPreparationResult {
  readonly schemaVersion: 1;
  readonly kind: "molecular-preparation-result";
  readonly document: PreparedMolecule;
  readonly exports: MolecularOwnerExports;
}

/** Portable scientific inputs and presentation, independent of a live mount. */
export interface MolecularViewSnapshot {
  readonly schemaVersion: 1;
  readonly kind: "molecular-view-snapshot";
  readonly coordinateSystem: "nonphysical-drawing-units";
  readonly document: PreparedMolecule;
  readonly atomLayer: MolecularAtomLayer | null;
  readonly annotations: MolecularAnnotations | null;
}

export interface MolecularDepictionTarget {
  readonly documentId: string;
  readonly context: MolecularContext;
  readonly depictionGeneration: string;
}

export interface MolecularLinearScale {
  readonly kind: "linear";
  /** Bounds in the layer's declared unit. Positions are supplied by the owner. */
  readonly domain: readonly [number, number];
}

export type MolecularAtomLayerRow = {
  readonly atomId: string;
  readonly displayId: string;
  readonly providerIndex: number;
} & (
  | ({
      readonly status: "present";
      readonly recordIndex: number;
      readonly formattedValue: string;
    } & (
      | { readonly category: string; readonly fraction?: never }
      | { readonly fraction: number; readonly category?: never }
    ))
  | { readonly status: "missing"; readonly reason: string }
);

/** Owner-prepared presentation of a quantity on one exact molecular depiction. */
export interface MolecularAtomLayer {
  readonly schemaVersion: 1;
  readonly kind: "molecular-atom-layer";
  readonly id: string;
  readonly label: string;
  readonly target: MolecularDepictionTarget;
  readonly result: ResourceReference;
  readonly quantity: {
    readonly field: string;
    readonly unit: string;
    /** Opaque owner record. Null only when every depicted atom is missing. */
    readonly record: { readonly [key: string]: JsonValue } | null;
    /** Exact provider JSON for native reopening, when supplied by the producer. */
    readonly recordText?: string;
  };
  readonly legend: readonly {
    readonly id: string;
    readonly label: string;
    readonly color: string;
  }[];
  /** When present, the two legend entries are the lower and upper endpoints. */
  readonly scale?: MolecularLinearScale;
  readonly atoms: readonly MolecularAtomLayerRow[];
}

/** Read-only host marks, anchored to semantic atoms in one exact depiction. */
export type MolecularAnnotation = { readonly id: string } & (
  | { readonly kind: "label"; readonly atomId: string; readonly text: string }
  | { readonly kind: "arrow"; readonly from: string; readonly to: string }
  | { readonly kind: "region"; readonly atomIds: readonly string[] }
);

export interface MolecularAnnotations {
  readonly schemaVersion: 1;
  readonly kind: "molecular-annotations";
  readonly id: string;
  readonly target: MolecularDepictionTarget;
  readonly marks: readonly MolecularAnnotation[];
}

/** References an owner-native result; no observation/result codec is defined here. */
export interface AnalysisReference {
  readonly result: ResourceReference;
  readonly parents: readonly MolecularContext[];
}

export interface InteractionDocument {
  readonly schemaVersion: 1;
  readonly kind: "interaction-document";
  readonly id: string;
  readonly mode: "ligand-centered" | "interface-centered";
  readonly parents: readonly MolecularContext[];
  readonly analyses: readonly AnalysisReference[];
}
