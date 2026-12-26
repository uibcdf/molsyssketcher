import { SketcherError } from "./diagnostics.js";
import {
  INPUT_LIMITS,
  matchesOwnerJsonText,
  sameJson,
  snapshotJson,
} from "./json.js";
import type {
  InteractionDocument,
  JsonValue,
  MolecularAnnotations,
  MolecularAtomLayer,
  MolecularContext,
  MolecularOwnerExports,
  MolecularPreparationRequest,
  MolecularPreparationResult,
  MolecularViewSnapshot,
  PreparedMolecule,
  ResourceReference,
  SemanticBond,
} from "./types.js";

type RecordValue = { readonly [key: string]: JsonValue };

function fail(path: string, message: string): never {
  throw new SketcherError("invalid-input", message, path);
}

function record(value: JsonValue | undefined, path: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(path, "Expected an object.");
  }
  return value as RecordValue;
}

function fields(
  value: RecordValue,
  required: string[],
  optional: string[],
  path: string,
): void {
  for (const key of required) {
    if (!Object.hasOwn(value, key))
      fail(`${path}.${key}`, "Required field is missing.");
  }
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) {
      throw new SketcherError(
        "unsupported-feature",
        "Unknown field in this profile.",
        `${path}.${key}`,
      );
    }
  }
}

function string(
  value: JsonValue | undefined,
  path: string,
  allowEmpty = false,
): string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    fail(path, "Expected a nonempty string.");
  }
  return value;
}

function integer(
  value: JsonValue | undefined,
  path: string,
  minimum = Number.MIN_SAFE_INTEGER,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum
  ) {
    fail(path, "Expected an integer in the admitted range.");
  }
  return value;
}

function choice(
  value: JsonValue | undefined,
  options: readonly string[],
  path: string,
): string {
  const selected = string(value, path);
  if (!options.includes(selected)) {
    throw new SketcherError(
      "unsupported-feature",
      "Unsupported value in this profile.",
      path,
    );
  }
  return selected;
}

function array(
  value: JsonValue | undefined,
  path: string,
  max: number,
  min = 0,
): readonly JsonValue[] {
  if (!Array.isArray(value) || value.length < min)
    fail(path, "Expected an array with admitted size.");
  if (value.length > max)
    throw new SketcherError(
      "input-limit",
      "Collection size limit exceeded.",
      path,
    );
  return value as readonly JsonValue[];
}

function reference(
  value: JsonValue | undefined,
  path: string,
): ResourceReference {
  const item = record(value, path);
  fields(item, ["owner", "id", "generation"], [], path);
  for (const key of ["owner", "id", "generation"])
    string(item[key], `${path}.${key}`);
  return item as unknown as ResourceReference;
}

function context(value: JsonValue | undefined, path: string): MolecularContext {
  const item = record(value, path);
  fields(
    item,
    ["molecule", "chemicalState", "structure", "preparation"],
    [],
    path,
  );
  reference(item.molecule, `${path}.molecule`);
  reference(item.preparation, `${path}.preparation`);
  string(item.chemicalState, `${path}.chemicalState`);
  string(item.structure, `${path}.structure`);
  return item as unknown as MolecularContext;
}

function referenceKey(value: ResourceReference): readonly string[] {
  return [value.owner, value.id, value.generation];
}

function contextKey(value: MolecularContext): string {
  return JSON.stringify([
    referenceKey(value.molecule),
    value.chemicalState,
    value.structure,
    referenceKey(value.preparation),
  ]);
}

export function sameMolecularContext(
  left: MolecularContext,
  right: MolecularContext,
): boolean {
  return contextKey(left) === contextKey(right);
}

/** Admit an exact provider request without interpreting its chemistry. */
export function prepareMolecularSourceRequest(
  input: unknown,
): MolecularPreparationRequest {
  const value = record(snapshotJson(input), "$");
  fields(
    value,
    ["schemaVersion", "kind", "documentId", "original", "context"],
    [],
    "$",
  );
  if (value.schemaVersion !== 1)
    throw new SketcherError(
      "unsupported-schema",
      "Only molecular source request schema 1 is supported.",
      "$.schemaVersion",
    );
  if (value.kind !== "molecular-preparation-request")
    fail("$.kind", "Expected a molecular source request.");
  const id = string(value.documentId, "$.documentId");
  const original = record(value.original, "$.original");
  fields(original, ["format", "data", "source"], [], "$.original");
  const format = choice(
    original.format,
    ["smiles", "mol", "sdf"],
    "$.original.format",
  );
  const data = string(original.data, "$.original.data");
  const source = reference(original.source, "$.original.source");
  const scope = context(value.context, "$.context");
  if (
    [
      id,
      ...referenceKey(source),
      ...referenceKey(scope.molecule),
      ...referenceKey(scope.preparation),
      scope.chemicalState,
      scope.structure,
    ].some((value) => value.length > 256)
  )
    throw new SketcherError(
      "input-limit",
      "Molecular source identities exceed the size limit.",
    );
  if (data.length > (format === "smiles" ? 4096 : 131072))
    throw new SketcherError(
      "input-limit",
      "Molecular source text exceeds the declared format size limit.",
      "$.original.data",
    );
  if (data.includes("\0"))
    fail("$.original.data", "Molecular source text cannot contain NUL.");
  if (/[\uD800-\uDFFF]/u.test(data))
    fail("$.original.data", "Expected well-formed Unicode source text.");
  return value as unknown as MolecularPreparationRequest;
}

/** Bind the provider response to its request before exposing a new drawing or export. */
export function receiveMolecularPreparation(
  input: unknown,
  requested: MolecularPreparationRequest,
): MolecularPreparationResult {
  const request = prepareMolecularSourceRequest(requested);
  const value = record(snapshotJson(input), "$");
  fields(value, ["schemaVersion", "kind", "document", "exports"], [], "$");
  if (value.schemaVersion !== 1)
    throw new SketcherError(
      "unsupported-schema",
      "Only molecular preparation result schema 1 is supported.",
      "$.schemaVersion",
    );
  if (value.kind !== "molecular-preparation-result")
    fail("$.kind", "Expected a molecular preparation result.");
  const document = prepareSuppliedMolecule(value.document);
  if (document.depiction.covalentContinuations)
    fail(
      "$.document.depiction.covalentContinuations",
      "Use the retained source and schematic SVG for an open fragment.",
    );
  if (
    request.documentId !== document.id ||
    !sameJson(request.original, document.original) ||
    !sameMolecularContext(request.context, document.context) ||
    document.depiction.generation !== request.context.preparation.generation
  )
    fail(
      "$.document",
      "The preparation result does not match the exact source request.",
    );
  const exports = prepareMolecularOwnerExports(value.exports, document);
  return Object.freeze({
    ...value,
    document,
    exports,
  }) as unknown as MolecularPreparationResult;
}

/** Admit owner-supplied chemical files for a received preparation. */
export function prepareMolecularOwnerExports(
  input: unknown,
  document: PreparedMolecule,
): MolecularOwnerExports {
  const exports = record(snapshotJson(input), "$.exports");
  fields(exports, ["smiles", "mol"], [], "$.exports");
  const needsMol =
    !!document.stereoGroups ||
    document.bonds.some(
      (bond) => bond.unknownDoubleStereo || bond.unknownTetrahedralAtoms,
    );
  if ((exports.smiles === null) !== needsMol)
    fail(
      "$.exports.smiles",
      "Explicit unknown or enhanced stereochemistry requires a null SMILES export.",
    );
  for (const [format, limit] of [
    ["smiles", 65536],
    ["mol", 131072],
  ] as const) {
    if (format === "smiles" && needsMol) continue;
    const data = string(exports[format], `$.exports.${format}`);
    if (data.length > limit)
      throw new SketcherError(
        "input-limit",
        "Chemical export text exceeds the size limit.",
        `$.exports.${format}`,
      );
    if (data.includes("\0"))
      fail(`$.exports.${format}`, "Chemical export text cannot contain NUL.");
  }
  return exports as unknown as MolecularOwnerExports;
}

/** Receive a saved molecular view with exact document, layer and annotation scope. */
export function prepareMolecularViewSnapshot(
  input: unknown,
): MolecularViewSnapshot {
  const value = record(snapshotJson(input), "$");
  if (
    value.schemaVersion !== 1 ||
    value.coordinateSystem !== "nonphysical-drawing-units"
  )
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported molecular view schema or coordinates.",
    );
  fields(
    value,
    [
      "schemaVersion",
      "kind",
      "coordinateSystem",
      "document",
      "atomLayer",
      "annotations",
    ],
    [],
    "$",
  );
  if (value.kind !== "molecular-view-snapshot")
    fail("$.kind", "Expected a saved molecular view.");
  const document = prepareSuppliedMolecule(value.document);
  return Object.freeze({
    schemaVersion: 1,
    kind: "molecular-view-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    document,
    atomLayer:
      value.atomLayer === null
        ? null
        : prepareMolecularAtomLayer(value.atomLayer, document),
    annotations:
      value.annotations === null
        ? null
        : prepareMolecularAnnotations(value.annotations, document),
  });
}

function header(input: unknown, kind: string): RecordValue {
  const value = record(snapshotJson(input), "$");
  if (value.schemaVersion !== 1) {
    throw new SketcherError(
      "unsupported-schema",
      "Only schemaVersion 1 is supported.",
      "$.schemaVersion",
    );
  }
  if (value.kind !== kind) fail("$.kind", "Unexpected document kind.");
  string(value.id, "$.id");
  return value;
}

function unique(
  set: Set<string | number>,
  value: string | number,
  path: string,
): void {
  if (set.has(value)) fail(path, "Duplicate local identity or provider index.");
  set.add(value);
}

function endpoints(
  value: JsonValue | undefined,
  valid: ReadonlySet<string | number>,
  path: string,
): readonly [string, string] {
  const pair = array(value, path, 2, 2);
  const first = string(pair[0], `${path}[0]`);
  const second = string(pair[1], `${path}[1]`);
  if (first === second || !valid.has(first) || !valid.has(second))
    fail(path, "Invalid bond endpoints.");
  return [first, second];
}

/** Validate structure and correspondence, not chemical perception or correctness. */
export function prepareSuppliedMolecule(input: unknown): PreparedMolecule {
  const value = header(input, "prepared-molecule");
  fields(
    value,
    [
      "schemaVersion",
      "kind",
      "id",
      "original",
      "context",
      "provider",
      "atoms",
      "bonds",
      "depiction",
    ],
    ["stereoGroups"],
    "$",
  );
  const original = record(value.original, "$.original");
  fields(original, ["format", "data", "source"], [], "$.original");
  string(original.format, "$.original.format");
  string(original.data, "$.original.data");
  reference(original.source, "$.original.source");
  context(value.context, "$.context");
  const provider = record(value.provider, "$.provider");
  fields(
    provider,
    ["name", "version", "route", "options"],
    ["build"],
    "$.provider",
  );
  if (Object.hasOwn(provider, "build"))
    string(provider.build, "$.provider.build");
  for (const key of ["name", "version", "route"])
    string(provider[key], `$.provider.${key}`);
  record(provider.options, "$.provider.options");

  const atomIds = new Set<string | number>();
  const atomIndices = new Set<string | number>();
  const radicalAtoms = new Map<string, number>();
  const assignedTetrahedralAtoms = new Set<string>();
  array(value.atoms, "$.atoms", INPUT_LIMITS.maxAtoms, 1).forEach(
    (entry, i) => {
      const path = `$.atoms[${i}]`;
      const atom = record(entry, path);
      fields(
        atom,
        [
          "id",
          "providerIndex",
          "element",
          "isotope",
          "formalCharge",
          "hydrogenCount",
        ],
        ["radicalElectrons", "atomMapNumber", "assignedTetrahedralStereo"],
        path,
      );
      const id = string(atom.id, `${path}.id`);
      unique(atomIds, id, `${path}.id`);
      unique(
        atomIndices,
        integer(atom.providerIndex, `${path}.providerIndex`, 0),
        `${path}.providerIndex`,
      );
      string(atom.element, `${path}.element`);
      integer(atom.formalCharge, `${path}.formalCharge`);
      if (atom.isotope !== null) integer(atom.isotope, `${path}.isotope`, 1);
      if (atom.hydrogenCount !== null)
        integer(atom.hydrogenCount, `${path}.hydrogenCount`, 0);
      if (Object.hasOwn(atom, "atomMapNumber"))
        integer(atom.atomMapNumber, `${path}.atomMapNumber`, 1);
      if (Object.hasOwn(atom, "assignedTetrahedralStereo")) {
        choice(
          atom.assignedTetrahedralStereo,
          ["R", "S", "r", "s"],
          `${path}.assignedTetrahedralStereo`,
        );
        assignedTetrahedralAtoms.add(id);
      }
      if (Object.hasOwn(atom, "radicalElectrons")) {
        if (atom.radicalElectrons !== 1 && atom.radicalElectrons !== 2)
          fail(
            `${path}.radicalElectrons`,
            "Expected one or two radical electrons.",
          );
        radicalAtoms.set(id, atom.radicalElectrons);
      }
    },
  );
  const bondIds = new Set<string | number>();
  const bondIndices = new Set<string | number>();
  const bonds = new Map<
    string,
    {
      atoms: readonly [string, string];
      dativeFrom?: string;
      assignedDoubleStereo?: SemanticBond["assignedDoubleStereo"];
      unknownDoubleStereo: boolean;
      unknownTetrahedralAtoms?: readonly string[];
    }
  >();
  array(value.bonds, "$.bonds", INPUT_LIMITS.maxBonds).forEach((entry, i) => {
    const path = `$.bonds[${i}]`;
    const bond = record(entry, path);
    fields(
      bond,
      ["id", "providerIndex", "atoms"],
      [
        "dativeFrom",
        "assignedDoubleStereo",
        "unknownDoubleStereo",
        "unknownTetrahedralAtoms",
      ],
      path,
    );
    const id = string(bond.id, `${path}.id`);
    unique(bondIds, id, `${path}.id`);
    unique(
      bondIndices,
      integer(bond.providerIndex, `${path}.providerIndex`, 0),
      `${path}.providerIndex`,
    );
    const atoms = endpoints(bond.atoms, atomIds, `${path}.atoms`);
    let dativeFrom: string | undefined;
    if (Object.hasOwn(bond, "dativeFrom")) {
      dativeFrom = string(bond.dativeFrom, `${path}.dativeFrom`);
      if (!atoms.includes(dativeFrom))
        fail(
          `${path}.dativeFrom`,
          "The dative donor must be a semantic endpoint.",
        );
    }
    if (
      Object.hasOwn(bond, "unknownDoubleStereo") &&
      (bond.unknownDoubleStereo !== true || dativeFrom !== undefined)
    )
      fail(
        `${path}.unknownDoubleStereo`,
        "An explicit unknown stereo declaration requires a non-dative double bond.",
      );
    let assignedDoubleStereo: SemanticBond["assignedDoubleStereo"];
    if (Object.hasOwn(bond, "assignedDoubleStereo")) {
      const field = `${path}.assignedDoubleStereo`;
      const assignment = bond.assignedDoubleStereo;
      if (
        assignment !== "E" &&
        assignment !== "Z" &&
        assignment !== "e" &&
        assignment !== "z"
      )
        fail(field, "Expected an E, Z, e or z double-bond descriptor.");
      if (
        dativeFrom ||
        bond.unknownDoubleStereo ||
        Object.hasOwn(bond, "unknownTetrahedralAtoms")
      )
        fail(
          field,
          "Assigned double-bond stereo conflicts with another declaration on this bond.",
        );
      assignedDoubleStereo = assignment;
    }
    let unknownTetrahedralAtoms: readonly string[] | undefined;
    if (Object.hasOwn(bond, "unknownTetrahedralAtoms")) {
      const field = `${path}.unknownTetrahedralAtoms`;
      const centers = array(bond.unknownTetrahedralAtoms, field, 2, 1).map(
        (value, i) => string(value, `${field}[${i}]`),
      );
      if (
        dativeFrom !== undefined ||
        bond.unknownDoubleStereo === true ||
        new Set(centers).size !== centers.length ||
        centers.some(
          (center) =>
            !atoms.includes(center) || assignedTetrahedralAtoms.has(center),
        )
      )
        fail(
          field,
          "Unknown tetrahedral centers must be distinct, unassigned endpoints of a single bond.",
        );
      unknownTetrahedralAtoms = centers;
    }
    bonds.set(id, {
      atoms,
      ...(dativeFrom !== undefined && { dativeFrom }),
      ...(assignedDoubleStereo && { assignedDoubleStereo }),
      unknownDoubleStereo: bond.unknownDoubleStereo === true,
      ...(unknownTetrahedralAtoms && { unknownTetrahedralAtoms }),
    });
  });

  const depiction = record(value.depiction, "$.depiction");
  fields(
    depiction,
    [
      "generation",
      "profile",
      "coordinates",
      "axes",
      "atoms",
      "bonds",
      "coverage",
    ],
    ["covalentContinuations"],
    "$.depiction",
  );
  string(depiction.generation, "$.depiction.generation");
  choice(depiction.profile, ["supplied-bijective@1"], "$.depiction.profile");
  choice(depiction.coordinates, ["drawing"], "$.depiction.coordinates");
  choice(
    depiction.axes,
    ["x-right-y-up", "x-right-y-down"],
    "$.depiction.axes",
  );
  const displayIds = new Set<string | number>();
  const mappedAtoms = new Set<string | number>();
  const displayToAtom = new Map<string, string>();
  array(depiction.atoms, "$.depiction.atoms", INPUT_LIMITS.maxAtoms, 1).forEach(
    (entry, i) => {
      const path = `$.depiction.atoms[${i}]`;
      const atom = record(entry, path);
      fields(atom, ["id", "atomId", "origin", "x", "y", "label"], [], path);
      const id = string(atom.id, `${path}.id`);
      const atomId = string(atom.atomId, `${path}.atomId`);
      unique(displayIds, id, `${path}.id`);
      unique(mappedAtoms, atomId, `${path}.atomId`);
      if (!atomIds.has(atomId))
        fail(`${path}.atomId`, "Unknown semantic atom.");
      choice(atom.origin, ["mapped"], `${path}.origin`);
      if (typeof atom.x !== "number" || typeof atom.y !== "number")
        fail(path, "Expected finite drawing coordinates.");
      const label = string(atom.label, `${path}.label`, true);
      const electrons = radicalAtoms.get(atomId);
      if (
        electrons !== undefined &&
        (!label.endsWith("•".repeat(electrons)) ||
          label.split("•").length !== electrons + 1 ||
          !label.slice(0, -electrons).trim())
      )
        fail(
          `${path}.label`,
          "A radical label must include its atom and exact electron marks.",
        );
      displayToAtom.set(id, atomId);
    },
  );
  if (mappedAtoms.size !== atomIds.size)
    fail(
      "$.depiction.atoms",
      "This profile requires a complete atom bijection.",
    );
  const displayBondIds = new Set<string | number>();
  const mappedBonds = new Set<string | number>();
  const wedgeOrigins = new Set<string>();
  array(depiction.bonds, "$.depiction.bonds", INPUT_LIMITS.maxBonds).forEach(
    (entry, i) => {
      const path = `$.depiction.bonds[${i}]`;
      const bond = record(entry, path);
      fields(bond, ["id", "bondId", "atoms", "style"], ["from"], path);
      unique(displayBondIds, string(bond.id, `${path}.id`), `${path}.id`);
      const bondId = string(bond.bondId, `${path}.bondId`);
      unique(mappedBonds, bondId, `${path}.bondId`);
      const semantic = bonds.get(bondId);
      if (!semantic) fail(`${path}.bondId`, "Unknown semantic bond.");
      const pair = endpoints(bond.atoms, displayIds, `${path}.atoms`);
      if (
        !semantic.atoms.includes(displayToAtom.get(pair[0]) ?? "") ||
        !semantic.atoms.includes(displayToAtom.get(pair[1]) ?? "")
      ) {
        fail(
          `${path}.atoms`,
          "Depiction endpoints disagree with the semantic bond.",
        );
      }
      const style = choice(
        bond.style,
        [
          "single",
          "double",
          "crossed-double",
          "triple",
          "solid-wedge",
          "hashed-wedge",
          "wavy",
          "dative",
        ],
        `${path}.style`,
      );
      if ((style === "crossed-double") !== semantic.unknownDoubleStereo)
        fail(
          `${path}.style`,
          "A crossed double bond requires matching explicit unknown stereochemistry.",
        );
      if (semantic.assignedDoubleStereo && style !== "double")
        fail(
          `${path}.style`,
          "An assigned double-bond descriptor requires a double bond.",
        );
      if (semantic.unknownTetrahedralAtoms && style !== "wavy")
        fail(
          `${path}.style`,
          "An explicit unknown tetrahedral marker requires a wavy bond.",
        );
      if (style === "dative") {
        const from = string(bond.from, `${path}.from`);
        if (
          !pair.includes(from) ||
          !semantic.dativeFrom ||
          displayToAtom.get(from) !== semantic.dativeFrom
        )
          fail(
            `${path}.from`,
            "The drawing must originate at the declared dative donor.",
          );
      } else if (semantic.dativeFrom)
        fail(
          `${path}.style`,
          "A declared dative bond requires the dative style.",
        );
      else if (style === "solid-wedge" || style === "hashed-wedge") {
        const from = string(bond.from, `${path}.from`);
        if (!pair.includes(from))
          fail(`${path}.from`, "Wedge origin must be a depiction endpoint.");
        wedgeOrigins.add(displayToAtom.get(from)!);
      } else if (Object.hasOwn(bond, "from"))
        fail(
          `${path}.from`,
          "A drawing origin requires a directed bond style.",
        );
    },
  );
  if (mappedBonds.size !== bondIds.size)
    fail(
      "$.depiction.bonds",
      "This profile requires a complete bond bijection.",
    );
  for (const atom of assignedTetrahedralAtoms)
    if (!wedgeOrigins.has(atom))
      fail(
        "$.depiction.bonds",
        "An assigned tetrahedral center requires a mapped wedge.",
      );
  if (Object.hasOwn(value, "stereoGroups")) {
    const centers = new Set<string | number>();
    const identifiers = new Set<string | number>();
    const unknownCenters = new Set(
      [...bonds.values()].flatMap(
        ({ unknownTetrahedralAtoms }) => unknownTetrahedralAtoms ?? [],
      ),
    );
    array(value.stereoGroups, "$.stereoGroups", atomIds.size, 1).forEach(
      (entry, i) => {
        const path = `$.stereoGroups[${i}]`;
        const group = record(entry, path);
        const kind = choice(
          group.kind,
          ["absolute", "and", "or"],
          `${path}.kind`,
        );
        fields(
          group,
          kind === "absolute"
            ? ["kind", "atomIds"]
            : ["kind", "number", "atomIds"],
          [],
          path,
        );
        const identifier =
          kind === "absolute"
            ? kind
            : `${kind}:${integer(group.number, `${path}.number`, 1)}`;
        unique(identifiers, identifier, path);
        array(group.atomIds, `${path}.atomIds`, atomIds.size, 1).forEach(
          (member, j) => {
            const point = `${path}.atomIds[${j}]`;
            const atom = string(member, point);
            if (!wedgeOrigins.has(atom) || unknownCenters.has(atom))
              fail(
                point,
                "An enhanced stereo center requires a mapped wedge at a specified atom.",
              );
            if (kind !== "absolute" && assignedTetrahedralAtoms.has(atom))
              fail(
                point,
                "A relative stereo center cannot declare an absolute CIP assignment.",
              );
            unique(centers, atom, point);
          },
        );
      },
    );
  }
  const coverage = record(depiction.coverage, "$.depiction.coverage");
  fields(coverage, ["status", "missing"], [], "$.depiction.coverage");
  const status = choice(
    coverage.status,
    ["complete", "partial"],
    "$.depiction.coverage.status",
  );
  const missing = array(coverage.missing, "$.depiction.coverage.missing", 256);
  missing.forEach((item, i) =>
    string(item, `$.depiction.coverage.missing[${i}]`),
  );
  if ((status === "complete") !== (missing.length === 0))
    fail(
      "$.depiction.coverage",
      "Coverage must identify missing preparation information.",
    );
  if (Object.hasOwn(depiction, "covalentContinuations")) {
    if (status !== "partial")
      fail(
        "$.depiction.coverage",
        "An open fragment requires partial coverage.",
      );
    validateCovalentContinuations(
      depiction.covalentContinuations,
      value as unknown as PreparedMolecule,
    );
  }
  const molecule = value as unknown as PreparedMolecule;
  if (Object.hasOwn(molecule.provider.options, "h5msm"))
    validateSystemSelection(molecule);
  return molecule;
}

// A saved selection records its provenance. Only the Python host can compare
// that declaration with the original file and resolve the atom axes again.
const atomAxes = [
  "topologyIndex",
  "analysisIndex",
  "sourceIndex",
  "chemicalAtomIndex",
  "structureAtomIndex",
] as const;
type SystemAtom = { readonly atomId: string } & Record<
  (typeof atomAxes)[number],
  number
>;

function validateSystemSelection(molecule: PreparedMolecule): void {
  const path = "$.provider.options.h5msm";
  const selection = record(molecule.provider.options.h5msm, path);
  fields(
    selection,
    ["schemaVersion", "name", "analysis", "frame", "kind", "index", "atoms"],
    [],
    path,
  );
  const analysis = reference(selection.analysis, path + ".analysis");
  const frame = record(selection.frame, path + ".frame");
  const keys = [
    "analysisIndex",
    "structureIndex",
    "sourceIndex",
    "chemicalStateIndex",
  ];
  fields(frame, [...keys, "preparation"], [], path + ".frame");
  for (const key of keys) integer(frame[key], path + ".frame." + key, 0);
  const name = string(selection.name, path + ".name", true);
  const kind = choice(
    selection.kind,
    ["molecule", "chain", "group"],
    path + ".kind",
  );
  const index = integer(selection.index, path + ".index", 0);
  const state = `chemical_states/${frame.chemicalStateIndex}`;
  const context = molecule.context;
  if (
    selection.schemaVersion !== 1 ||
    analysis.owner !== "MolSysMT" ||
    (molecule.depiction.covalentContinuations !== undefined &&
      !sameJson(molecule.provider.options.carrier, analysis)) ||
    !/^[a-f0-9]{64}$/.test(analysis.generation) ||
    !sameJson(context.molecule, {
      ...analysis,
      id: (name ? name + " · " : "") + kind + " " + index,
    }) ||
    !sameJson(frame.preparation, { ...analysis, id: state }) ||
    !sameJson(context.preparation, frame.preparation) ||
    context.chemicalState !== state ||
    context.structure !==
      `structure ${frame.analysisIndex} · source ${frame.sourceIndex} · stored ${frame.structureIndex}`
  )
    fail(path, "H5MSM selection and molecular context disagree.");
  const size = molecule.atoms.length;
  const seen = atomAxes.map(() => new Set<number>());
  let previous = -1;
  array(selection.atoms, path + ".atoms", size, size).forEach((value, i) => {
    const here = `${path}.atoms[${i}]`;
    const row = record(value, here);
    fields(row, ["atomId", ...atomAxes], [], here);
    for (const [j, key] of atomAxes.entries())
      unique(
        seen[j]!,
        integer(row[key], here + "." + key, 0),
        here + "." + key,
      );
    const atom = molecule.atoms[i]!;
    const topology = row.topologyIndex as number;
    if (
      row.atomId !== atom.id ||
      topology <= previous ||
      row.chemicalAtomIndex !== topology ||
      atom.providerIndex !==
        (molecule.depiction.covalentContinuations ? topology : i)
    )
      fail(here, "H5MSM atom mapping and drawing disagree.");
    previous = topology;
  });
}

export function systemAtom(
  molecule: PreparedMolecule,
  atomId: string,
): SystemAtom | undefined {
  const selection = molecule.provider.options.h5msm as
    | { readonly atoms: readonly SystemAtom[] }
    | undefined;
  return selection?.atoms.find((row) => row.atomId === atomId);
}

function layerText(value: JsonValue | undefined, path: string): string {
  const text = string(value, path);
  if (text.length > 96)
    throw new SketcherError("input-limit", "Layer label limit exceeded.", path);
  return text;
}

function requireDepiction(
  value: JsonValue | undefined,
  molecule: PreparedMolecule,
  path = "$.target",
  diagnostic = "Layer targets a different molecular depiction.",
): void {
  const target = record(value, path);
  fields(target, ["documentId", "context", "depictionGeneration"], [], path);
  if (
    target.documentId !== molecule.id ||
    target.depictionGeneration !== molecule.depiction.generation ||
    !sameMolecularContext(
      context(target.context, `${path}.context`),
      molecule.context,
    )
  )
    fail(path, diagnostic);
}

function validateCovalentContinuations(
  input: JsonValue | undefined,
  molecule: PreparedMolecule,
): void {
  const path = "$.depiction.covalentContinuations";
  const value = record(input, path);
  fields(
    value,
    [
      "schemaVersion",
      "target",
      "source",
      "sourceStructureIndex",
      "sourceChemicalStateIndex",
      "retainedAtoms",
      "cuts",
    ],
    [],
    path,
  );
  if (value.schemaVersion !== 1)
    throw new SketcherError(
      "unsupported-schema",
      "Unsupported covalent continuation schema.",
      path,
    );
  requireDepiction(
    value.target,
    molecule,
    `${path}.target`,
    "Continuations target a different molecular depiction.",
  );
  reference(value.source, `${path}.source`);
  integer(value.sourceStructureIndex, `${path}.sourceStructureIndex`, 0);
  integer(
    value.sourceChemicalStateIndex,
    `${path}.sourceChemicalStateIndex`,
    0,
  );
  const atomIds = new Set(molecule.atoms.map(({ id }) => id));
  const retained = new Map<string, number>();
  const sourceIndices = new Set<string | number>();
  const sourceAtomIds = new Set<string | number>();
  const atoms = array(
    value.retainedAtoms,
    `${path}.retainedAtoms`,
    atomIds.size,
    atomIds.size,
  );
  for (const [i, entry] of atoms.entries()) {
    const rowPath = `${path}.retainedAtoms[${i}]`;
    const row = record(entry, rowPath);
    fields(row, ["atomId", "sourceIndex", "sourceAtomId"], [], rowPath);
    const id = string(row.atomId, `${rowPath}.atomId`);
    if (!atomIds.has(id) || retained.has(id))
      fail(rowPath, "Every retained atom needs one exact source binding.");
    const index = integer(row.sourceIndex, `${rowPath}.sourceIndex`, 0);
    unique(sourceIndices, index, rowPath);
    unique(
      sourceAtomIds,
      layerText(row.sourceAtomId, `${rowPath}.sourceAtomId`),
      rowPath,
    );
    retained.set(id, index);
  }
  const bonds = new Set<string | number>();
  const pairs = new Set<string | number>();
  const outsideIndices = new Map<number, string>();
  const outsideIds = new Map<string, number>();
  const cuts = array(value.cuts, `${path}.cuts`, 16, 1);
  for (const [i, entry] of cuts.entries()) {
    const rowPath = `${path}.cuts[${i}]`;
    const row = record(entry, rowPath);
    fields(
      row,
      [
        "sourceBondIndex",
        "atomId",
        "external",
        "order",
        "evidence",
        "direction",
      ],
      [],
      rowPath,
    );
    unique(
      bonds,
      integer(row.sourceBondIndex, `${rowPath}.sourceBondIndex`, 0),
      rowPath,
    );
    const local = retained.get(string(row.atomId, `${rowPath}.atomId`));
    if (local === undefined) fail(rowPath, "Unknown retained atom.");
    const outside = record(row.external, `${rowPath}.external`);
    fields(
      outside,
      ["sourceIndex", "sourceAtomId", "label"],
      [],
      `${rowPath}.external`,
    );
    const index = integer(
      outside.sourceIndex,
      `${rowPath}.external.sourceIndex`,
      0,
    );
    const id = layerText(
      outside.sourceAtomId,
      `${rowPath}.external.sourceAtomId`,
    );
    const label = layerText(outside.label, `${rowPath}.external.label`);
    const identity = JSON.stringify([id, label]);
    if (
      sourceIndices.has(index) ||
      sourceAtomIds.has(id) ||
      (outsideIndices.has(index) && outsideIndices.get(index) !== identity) ||
      (outsideIds.has(id) && outsideIds.get(id) !== index)
    )
      fail(
        rowPath,
        "An external atom must have one stable identity outside the retained map.",
      );
    outsideIndices.set(index, identity);
    outsideIds.set(id, index);
    unique(pairs, `${local}/${index}`, rowPath);
    if (row.order !== 1)
      throw new SketcherError(
        "unsupported-feature",
        "Only single covalent continuations are admitted.",
        rowPath,
      );
    choice(row.evidence, ["explicit", "inferred"], `${rowPath}.evidence`);
    const direction = record(row.direction, `${rowPath}.direction`);
    fields(direction, ["x", "y"], [], `${rowPath}.direction`);
    const { x, y } = direction;
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      Math.abs(Math.hypot(x, y) - 1) > 1e-6
    )
      fail(rowPath, "Supply a unit direction in the depiction axes.");
  }
}

/** Admit bounded host annotations against the exact depicted semantic atoms. */
export function prepareMolecularAnnotations(
  input: unknown,
  molecule: PreparedMolecule,
): MolecularAnnotations {
  const value = header(input, "molecular-annotations");
  fields(value, ["schemaVersion", "kind", "id", "target", "marks"], [], "$");
  requireDepiction(value.target, molecule);
  const atoms = new Set(molecule.depiction.atoms.map(({ atomId }) => atomId));
  const ids = new Set<string>();
  array(value.marks, "$.marks", 32, 1).forEach((item, i) => {
    const path = `$.marks[${i}]`;
    const mark = record(item, path);
    const kind = choice(
      mark.kind,
      ["label", "arrow", "region"],
      `${path}.kind`,
    );
    unique(ids, layerText(mark.id, `${path}.id`), `${path}.id`);
    const anchor = (name: JsonValue | undefined, key: string) => {
      const atom = string(name, key);
      if (!atoms.has(atom))
        fail(key, "Annotation anchor is not a depicted atom.");
      return atom;
    };
    if (kind === "label") {
      fields(mark, ["kind", "id", "atomId", "text"], [], path);
      anchor(mark.atomId, `${path}.atomId`);
      layerText(mark.text, `${path}.text`);
    } else if (kind === "arrow") {
      fields(mark, ["kind", "id", "from", "to"], [], path);
      if (anchor(mark.from, `${path}.from`) === anchor(mark.to, `${path}.to`))
        fail(path, "An arrow needs two distinct atoms.");
    } else {
      fields(mark, ["kind", "id", "atomIds"], [], path);
      const region = new Set<string>();
      array(mark.atomIds, `${path}.atomIds`, 32, 2).forEach((atom, j) => {
        const key = `${path}.atomIds[${j}]`;
        unique(region, anchor(atom, key), key);
      });
    }
  });
  return value as unknown as MolecularAnnotations;
}

/** Admit presentation and correspondence. Quantity-record reading stays with its owner. */
export function prepareMolecularAtomLayer(
  input: unknown,
  molecule: PreparedMolecule,
): MolecularAtomLayer {
  const value = header(input, "molecular-atom-layer");
  fields(
    value,
    [
      "schemaVersion",
      "kind",
      "id",
      "label",
      "target",
      "result",
      "quantity",
      "legend",
      "atoms",
    ],
    ["scale"],
    "$",
  );
  layerText(value.label, "$.label");
  requireDepiction(value.target, molecule);
  reference(value.result, "$.result");
  const quantity = record(value.quantity, "$.quantity");
  fields(quantity, ["field", "unit", "record"], ["recordText"], "$.quantity");
  layerText(quantity.field, "$.quantity.field");
  layerText(quantity.unit, "$.quantity.unit");
  const linear = Object.hasOwn(value, "scale");
  if (linear) {
    const scale = record(value.scale, "$.scale");
    fields(scale, ["kind", "domain"], [], "$.scale");
    choice(scale.kind, ["linear"], "$.scale.kind");
    const [lower, upper] = array(scale.domain, "$.scale.domain", 2, 2);
    if (
      typeof lower !== "number" ||
      typeof upper !== "number" ||
      lower >= upper ||
      !Number.isFinite(upper - lower)
    )
      fail(
        "$.scale.domain",
        "A linear scale needs finite increasing endpoints.",
      );
  }

  const categories = new Set<string>();
  const colors = new Set<string>();
  array(value.legend, "$.legend", linear ? 2 : 8, linear ? 2 : 0).forEach(
    (item, i) => {
      const path = `$.legend[${i}]`;
      const category = record(item, path);
      fields(category, ["id", "label", "color"], [], path);
      unique(categories, layerText(category.id, `${path}.id`), `${path}.id`);
      layerText(category.label, `${path}.label`);
      const color = string(category.color, `${path}.color`);
      if (!/^#[\da-f]{6}$/iu.test(color))
        fail(`${path}.color`, "Use a six-digit hexadecimal color.");
      unique(colors, color.toLowerCase(), `${path}.color`);
    },
  );

  const semantic = new Map(
    molecule.atoms.map((atom) => [atom.id, atom.providerIndex]),
  );
  const depiction = new Map(
    molecule.depiction.atoms.map((atom) => [atom.id, atom.atomId]),
  );
  const displayIds = new Set<string>();
  const recordIndices = new Set<number>();
  array(value.atoms, "$.atoms", 256, depiction.size).forEach((item, i) => {
    const path = `$.atoms[${i}]`;
    const row = record(item, path);
    const status = choice(row.status, ["present", "missing"], `${path}.status`);
    const mapping = ["atomId", "displayId", "providerIndex", "status"];
    fields(
      row,
      status === "present"
        ? [
            ...mapping,
            "recordIndex",
            linear ? "fraction" : "category",
            "formattedValue",
          ]
        : [...mapping, "reason"],
      [],
      path,
    );
    const atomId = string(row.atomId, `${path}.atomId`);
    const displayId = string(row.displayId, `${path}.displayId`);
    const providerIndex = integer(
      row.providerIndex,
      `${path}.providerIndex`,
      0,
    );
    if (
      depiction.get(displayId) !== atomId ||
      semantic.get(atomId) !== providerIndex
    )
      fail(path, "Layer row does not match the exact depicted atom.");
    unique(displayIds, displayId, `${path}.displayId`);
    if (status === "missing") {
      layerText(row.reason, `${path}.reason`);
      return;
    }
    if (linear) {
      if (
        typeof row.fraction !== "number" ||
        row.fraction < 0 ||
        row.fraction > 1
      )
        fail(
          `${path}.fraction`,
          "A calibrated color position must be between zero and one.",
        );
    } else if (!categories.has(string(row.category, `${path}.category`)))
      fail(`${path}.category`, "Layer row has no legend category.");
    layerText(row.formattedValue, `${path}.formattedValue`);
    unique(
      recordIndices,
      integer(row.recordIndex, `${path}.recordIndex`, 0),
      `${path}.recordIndex`,
    );
  });
  if ([...recordIndices].some((index) => index >= recordIndices.size))
    fail(
      "$.atoms",
      "Available rows must cover contiguous quantity-record indices.",
    );
  if (
    recordIndices.size
      ? Object.keys(record(quantity.record, "$.quantity.record")).length === 0
      : quantity.record !== null
  )
    fail(
      "$.quantity.record",
      "Supply an owner record for available values, or null for all-missing data.",
    );
  if (
    Object.hasOwn(quantity, "recordText") &&
    (!recordIndices.size ||
      !matchesOwnerJsonText(quantity.recordText, quantity.record))
  )
    fail(
      "$.quantity.recordText",
      "The original JSON must match the retained quantity record.",
    );
  return value as unknown as MolecularAtomLayer;
}

/** Accept exact multi-parent/native-result references without scientific inference. */
export function prepareSuppliedInteractionDocument(
  input: unknown,
): InteractionDocument {
  const value = header(input, "interaction-document");
  fields(
    value,
    ["schemaVersion", "kind", "id", "mode", "parents", "analyses"],
    [],
    "$",
  );
  choice(value.mode, ["ligand-centered", "interface-centered"], "$.mode");
  const parents = new Set<string | number>();
  array(value.parents, "$.parents", INPUT_LIMITS.maxParents, 1).forEach(
    (item, i) => {
      unique(
        parents,
        contextKey(context(item, `$.parents[${i}]`)),
        `$.parents[${i}]`,
      );
    },
  );
  const results = new Set<string | number>();
  array(value.analyses, "$.analyses", INPUT_LIMITS.maxAnalyses, 1).forEach(
    (entry, i) => {
      const path = `$.analyses[${i}]`;
      const analysis = record(entry, path);
      fields(analysis, ["result", "parents"], [], path);
      unique(
        results,
        JSON.stringify(
          referenceKey(reference(analysis.result, `${path}.result`)),
        ),
        `${path}.result`,
      );
      const localParents = new Set<string | number>();
      array(
        analysis.parents,
        `${path}.parents`,
        INPUT_LIMITS.maxParents,
        1,
      ).forEach((item, j) => {
        const parentPath = `${path}.parents[${j}]`;
        const key = contextKey(context(item, parentPath));
        if (!parents.has(key))
          fail(
            parentPath,
            "Analysis refers to an undeclared molecular context.",
          );
        unique(localParents, key, parentPath);
      });
    },
  );
  return value as unknown as InteractionDocument;
}
