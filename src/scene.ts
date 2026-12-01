import { SketcherError } from "./diagnostics.js";
import { prepareSuppliedMolecule } from "./documents.js";
import { snapshotJson } from "./json.js";
import {
  distanceToPolygon,
  distanceToSegment,
  expandRect,
  IDENTITY_TRANSFORM,
  insidePolygon,
  rectPoints,
  transformPoint,
  unionRects,
  validateViewportTransform,
} from "./geometry.js";
import type { AffineTransform, Point, Rect } from "./geometry.js";
import type {
  DepictionAtom,
  DepictionBond,
  EnhancedStereoGroup,
  MolecularContext,
  MolecularCovalentContinuations,
  PreparedMolecule,
  ResourceReference,
  SemanticAtom,
  SemanticBond,
} from "./types.js";

export type TextMeasurer = (text: string, fontSize: number) => Rect;
export const ASSIGNED_DOUBLE_STEREO_LEGEND =
  "Double-bond CIP descriptors use the chemical provider's bond assignments.";
export const ASSIGNED_TETRAHEDRAL_STEREO_LEGEND =
  "Tetrahedral CIP descriptors use the chemical provider's atom assignments.";
export const UNKNOWN_DOUBLE_STEREO_LEGEND =
  "Crossed double bonds have explicitly unknown E/Z stereochemistry.";
export const UNKNOWN_TETRAHEDRAL_STEREO_LEGEND =
  "Wavy bonds mark explicitly unknown tetrahedral stereochemistry.";
export const RADICAL_ELECTRONS_LEGEND =
  "Radical dots show the declared unpaired electrons on an atom.";
export const ENHANCED_STEREO_LEGEND =
  "ABS marks absolute configuration. OR marks a single stereoisomer of unspecified absolute configuration. AND marks a mixture. Group tags are local to each molecular drawing.";
export type Theme = "light" | "dark";
export interface SceneOptions {
  readonly instanceId: string;
  readonly generation: number;
  readonly theme?: Theme;
  readonly fontSize?: number;
  readonly fontFamily?: string;
  readonly labelLayout?: "report" | "fit";
}
export interface SceneAtom {
  readonly semanticId: string;
  readonly displayId: string;
  readonly position: Point;
  readonly isotope?: number;
  readonly radicalElectrons?: 1 | 2;
  readonly atomMapNumber?: number;
  readonly assignedTetrahedralStereo?: SemanticAtom["assignedTetrahedralStereo"];
}
export interface SceneGlyph {
  readonly semanticId: string;
  readonly displayId: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
  readonly box: Rect;
  readonly mask: Rect;
  readonly stereoGroup?: string;
}
export interface BondPrimitive {
  readonly kind: "line" | "polygon" | "polyline";
  readonly points: readonly Point[];
}
export interface SceneBond {
  readonly semanticId: string;
  readonly displayId: string;
  readonly style: DepictionBond["style"];
  readonly atoms: readonly [string, string];
  readonly primitives: readonly BondPrimitive[];
  readonly dative?: { readonly donor: string; readonly acceptor: string };
  readonly assignedDoubleStereo?: SemanticBond["assignedDoubleStereo"];
  readonly unknownTetrahedralAtoms?: readonly string[];
}
export interface SceneCovalentContinuations {
  readonly declaration: MolecularCovalentContinuations;
  readonly strokes: readonly {
    readonly from: Point;
    readonly to: Point;
    readonly cap: readonly [Point, Point];
  }[];
}
export interface MolecularScene {
  readonly schemaVersion: 1;
  readonly kind: "molecular-scene";
  readonly instanceId: string;
  readonly generation: number;
  readonly documentId: string;
  readonly depictionGeneration: string;
  readonly context: MolecularContext;
  readonly source: ResourceReference;
  readonly provider: PreparedMolecule["provider"];
  readonly coverage: PreparedMolecule["depiction"]["coverage"];
  readonly theme: Theme;
  readonly font: {
    readonly family: string;
    readonly size: number;
    readonly policy: "browser-generic-sans" | "browser-host-font";
  };
  readonly labelLayout?: {
    readonly policy: "fit";
    readonly requestedSize: number;
    readonly initialOverlaps: number;
    readonly remainingOverlaps: number;
  };
  readonly strokeWidth: number;
  readonly bounds: Rect;
  readonly atoms: readonly SceneAtom[];
  readonly bonds: readonly SceneBond[];
  readonly stereoGroups?: readonly EnhancedStereoGroup[];
  readonly covalentContinuations?: SceneCovalentContinuations;
  readonly glyphs: readonly SceneGlyph[];
  readonly warnings: readonly string[];
}
export interface ScenePick {
  readonly kind: "atom" | "bond";
  readonly semanticId: string;
  readonly displayId: string;
  readonly instanceId: string;
  readonly documentId: string;
  readonly sceneGeneration: number;
  readonly depictionGeneration: string;
  readonly context: MolecularContext;
}

export function validateSceneOptions(options: SceneOptions): void {
  const size = options.fontSize ?? 18,
    theme = options.theme ?? "light";
  if (
    typeof options.instanceId !== "string" ||
    !options.instanceId.trim() ||
    options.instanceId.length > 256 ||
    !Number.isSafeInteger(options.generation) ||
    options.generation < 1 ||
    !Number.isFinite(size) ||
    size < 10 ||
    size > 32 ||
    !["light", "dark"].includes(theme) ||
    !["report", "fit"].includes(options.labelLayout ?? "report")
  )
    throw new SketcherError(
      "invalid-input",
      "Invalid scene identity, generation, typography or theme.",
    );
  validateFontFamily(options.fontFamily ?? "sans-serif");
}

export function validateFontFamily(family: string): void {
  if (
    typeof family !== "string" ||
    !/^[A-Za-z][A-Za-z0-9 -]{0,63}$/u.test(family) ||
    family.trim() !== family
  )
    throw new SketcherError(
      "invalid-input",
      "Supply one declared browser font family.",
    );
}

function labelsOverlap(a: SceneGlyph, b: SceneGlyph): boolean {
  return (
    a.semanticId !== b.semanticId &&
    a.box.x < b.box.x + b.box.width &&
    b.box.x < a.box.x + a.box.width &&
    a.box.y < b.box.y + b.box.height &&
    b.box.y < a.box.y + a.box.height
  );
}

function countLabelOverlaps(glyphs: readonly SceneGlyph[]): number {
  let count = 0;
  for (let i = 0; i < glyphs.length; i++)
    for (let j = i + 1; j < glyphs.length; j++)
      if (labelsOverlap(glyphs[i]!, glyphs[j]!)) count++;
  return count;
}

function chemicalLabel(atom: SemanticAtom): string | null {
  if (atom.hydrogenCount === null) return null;
  return (
    (atom.isotope === null ? "" : String(atom.isotope)) +
    atom.element +
    (atom.hydrogenCount
      ? "H" + (atom.hydrogenCount === 1 ? "" : atom.hydrogenCount)
      : "") +
    (atom.formalCharge
      ? (Math.abs(atom.formalCharge) === 1 ? "" : Math.abs(atom.formalCharge)) +
        (atom.formalCharge > 0 ? "+" : "-")
      : "") +
    "•".repeat(atom.radicalElectrons ?? 0)
  );
}

function labelRuns(
  atom: SemanticAtom,
  display: DepictionAtom,
  position: Point,
  leftHydrogens: boolean,
  size: number,
  measure: TextMeasurer,
  group?: EnhancedStereoGroup,
): SceneGlyph[] {
  if (!display.label && !group) return [];
  if (display.label.length > 128)
    throw new SketcherError(
      "input-limit",
      "The initial scene supports labels of at most 128 characters.",
    );
  const measured = (text: string, fontSize: number): Rect => {
    const box = measure(text, fontSize);
    if (
      ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
      box.width < 0 ||
      box.height <= 0 ||
      box.width > 4096 ||
      box.height > 4096
    ) {
      throw new SketcherError(
        "invalid-input",
        "The text measurer returned unsupported geometry.",
      );
    }
    return box;
  };
  const glyphs: SceneGlyph[] = [];
  const add = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    stereoGroup?: string,
  ): Rect => {
    const box = measured(text, fontSize);
    const placed = {
      x: x + box.x,
      y: y + box.y,
      width: box.width,
      height: box.height,
    };
    glyphs.push({
      semanticId: atom.id,
      displayId: display.id,
      text,
      x,
      y,
      fontSize,
      box: placed,
      mask: expandRect(placed, 2),
      ...(stereoGroup && { stereoGroup }),
    });
    return placed;
  };
  const finish = () => {
    if (group) {
      const label = enhancedStereoLabel(group);
      const fontSize = size * 0.7;
      const bounds = glyphs.length
        ? unionRects(glyphs.map(({ box }) => box))
        : { x: position.x - 4, y: position.y - 4, width: 8, height: 8 };
      const mark = measured(label, fontSize);
      const x = leftHydrogens
        ? bounds.x - mark.width - 2
        : bounds.x + bounds.width + 2;
      add(
        label,
        x - mark.x,
        bounds.y - mark.y - mark.height - 2,
        fontSize,
        label,
      );
    }
    return glyphs;
  };
  if (!display.label) return finish();
  if (chemicalLabel(atom) !== display.label) {
    const raw = measured(display.label, size);
    add(
      display.label,
      position.x - raw.x - raw.width / 2,
      position.y - raw.y - raw.height / 2,
      size,
    );
    return finish();
  }
  const element = measured(atom.element, size);
  const x = position.x - element.x - element.width / 2;
  const baseline = position.y - element.y - element.height / 2;
  const elementBox = add(atom.element, x, baseline, size);
  const script = size * 0.65;
  let left = elementBox.x,
    right = elementBox.x + elementBox.width;
  if (atom.isotope !== null) {
    const text = String(atom.isotope),
      box = measured(text, script);
    const placed = add(
      text,
      left - box.width - box.x - 1,
      baseline - size * 0.4,
      script,
    );
    left = placed.x;
  }
  if (atom.hydrogenCount) {
    const hydrogen = measured("H", size);
    const count = atom.hydrogenCount === 1 ? "" : String(atom.hydrogenCount);
    const countBox = count ? measured(count, script) : null;
    const total = hydrogen.width + (countBox?.width ?? 0);
    const start = leftHydrogens ? left - total - 1 : right + 1;
    const placed = add("H", start - hydrogen.x, baseline, size);
    if (count && countBox)
      add(
        count,
        placed.x + placed.width - countBox.x,
        baseline + size * 0.25,
        script,
      );
    if (!leftHydrogens) right = start + total;
  }
  if (atom.formalCharge) {
    const charge =
      (Math.abs(atom.formalCharge) === 1
        ? ""
        : String(Math.abs(atom.formalCharge))) +
      (atom.formalCharge > 0 ? "+" : "-");
    const box = measured(charge, script);
    add(charge, right - box.x + 1, baseline - size * 0.4, script);
    right += box.width + 1;
  }
  if (atom.radicalElectrons) {
    const dots = "•".repeat(atom.radicalElectrons);
    const box = measured(dots, script);
    add(dots, right - box.x + 1, baseline - size * 0.4, script);
  }
  return finish();
}

function dativePrimitives(
  bond: DepictionBond,
  points: ReadonlyMap<string, Point>,
  glyphs: readonly SceneGlyph[],
): BondPrimitive[] | null {
  const start = bond.from!;
  const end = bond.atoms[start === bond.atoms[0] ? 1 : 0];
  const first = points.get(start)!,
    second = points.get(end)!;
  const dx = second.x - first.x,
    dy = second.y - first.y,
    length = Math.hypot(dx, dy);
  if (length < 0.01) return null;
  const offset = (point: Point, amount: number): Point => ({
    x: point.x - (dy / length) * amount,
    y: point.y + (dx / length) * amount,
  });
  const axis = { x: dx / length, y: dy / length };
  const clearance = (id: string, point: Point, sign: number) => {
    let distance = 0;
    for (const glyph of glyphs) {
      if (glyph.displayId !== id) continue;
      const mask = expandRect(glyph.mask, 1);
      let enter = 0,
        exit = length;
      for (const [key, extent] of [
        ["x", "width"],
        ["y", "height"],
      ] as const) {
        const offset = mask[key] - point[key];
        const direction = axis[key] * sign;
        if (Math.abs(direction) < 1e-9) {
          if (offset > 0 || offset + mask[extent] < 0) exit = -1;
          continue;
        }
        const a = offset / direction,
          b = (offset + mask[extent]) / direction;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
      if (enter <= exit) distance = Math.max(distance, exit);
    }
    return distance + 0.5;
  };
  const begin = clearance(start, first, 1);
  const finish = length - clearance(end, second, -1);
  const headLength = Math.min(8, (finish - begin) * 0.45);
  if (headLength < 2) return null;
  const at = (distance: number) => ({
    x: first.x + distance * axis.x,
    y: first.y + distance * axis.y,
  });
  const tip = at(finish),
    base = at(finish - headLength),
    halfWidth = headLength * 0.55;
  return [
    { kind: "line", points: [at(begin), tip] },
    {
      kind: "polyline",
      points: [offset(base, halfWidth), tip, offset(base, -halfWidth)],
    },
  ];
}

function bondPrimitives(
  bond: DepictionBond,
  points: ReadonlyMap<string, Point>,
): BondPrimitive[] {
  const [start, end] =
    bond.from === bond.atoms[1] ? [bond.atoms[1], bond.atoms[0]] : bond.atoms;
  const first = points.get(start)!,
    second = points.get(end)!;
  const dx = second.x - first.x,
    dy = second.y - first.y,
    length = Math.hypot(dx, dy);
  if (length < 0.01)
    throw new SketcherError(
      "unsupported-feature",
      "Coincident bonded drawing positions cannot be rendered.",
    );
  const normal = { x: -dy / length, y: dx / length };
  const offset = (point: Point, amount: number): Point => ({
    x: point.x + amount * normal.x,
    y: point.y + amount * normal.y,
  });
  const line = (amount: number): BondPrimitive => ({
    kind: "line",
    points: [offset(first, amount), offset(second, amount)],
  });
  if (bond.style === "double") return [line(-2.5), line(2.5)];
  if (bond.style === "crossed-double")
    return [-2.5, 2.5].map((amount) => ({
      kind: "line",
      points: [offset(first, amount), offset(second, -amount)],
    }));
  if (bond.style === "triple") return [line(-4), line(0), line(4)];
  if (bond.style === "solid-wedge")
    return [
      {
        kind: "polygon",
        points: [first, offset(second, 4.5), offset(second, -4.5)],
      },
    ];
  if (bond.style === "hashed-wedge")
    return Array.from({ length: 8 }, (_, i) => {
      const t = (i + 0.5) / 8,
        center = { x: first.x + dx * t, y: first.y + dy * t };
      return {
        kind: "line",
        points: [offset(center, 4.5 * t), offset(center, -4.5 * t)],
      };
    });
  if (bond.style === "wavy")
    return [
      {
        kind: "polyline",
        points: Array.from({ length: 25 }, (_, i) => {
          const t = i / 24;
          return offset(
            { x: first.x + t * dx, y: first.y + t * dy },
            i === 0 || i === 24 ? 0 : Math.sin((i * Math.PI) / 2) * 2,
          );
        }),
      },
    ];
  return [line(0)];
}

/** Geometry only: supplied chemical meaning is never perceived from the picture. */
export function buildMolecularScene(
  input: unknown,
  measureText: TextMeasurer,
  options: SceneOptions,
): MolecularScene {
  const document = prepareSuppliedMolecule(input);
  const requestedSize = options.fontSize ?? 18,
    theme = options.theme ?? "light",
    family = options.fontFamily ?? "sans-serif";
  validateSceneOptions(options);
  if (document.atoms.length > 256 || document.bonds.length > 512)
    throw new SketcherError(
      "input-limit",
      "The initial scene supports at most 256 atoms and 512 bonds.",
    );
  const display = document.depiction.atoms;
  if (
    display.some((a) => Math.abs(a.x) > 1_000_000 || Math.abs(a.y) > 1_000_000)
  )
    throw new SketcherError(
      "input-limit",
      "Drawing coordinate extent exceeds the scene profile.",
    );
  const sourcePoints = new Map(display.map((a) => [a.id, a]));
  const lengths = document.depiction.bonds
    .map((b) => {
      const a = sourcePoints.get(b.atoms[0])!,
        c = sourcePoints.get(b.atoms[1])!;
      return Math.hypot(a.x - c.x, a.y - c.y);
    })
    .sort((a, b) => a - b);
  const median = lengths.length
    ? lengths[Math.floor(lengths.length / 2)]!
    : 1.5;
  if (median < 1e-6)
    throw new SketcherError(
      "unsupported-feature",
      "Drawing bonds are too short for this scene profile.",
    );
  const scale = 48 / median,
    ySign = document.depiction.axes === "x-right-y-up" ? -1 : 1;
  const points = new Map(
    display.map((a) => [
      a.id,
      { x: a.x * scale || 0, y: a.y * scale * ySign || 0 },
    ]),
  );
  const semanticAtoms = new Map(document.atoms.map((a) => [a.id, a]));
  const stereoCenters = new Map(
    (document.stereoGroups ?? []).flatMap((group) =>
      group.atomIds.map((id) => [id, group] as const),
    ),
  );
  const atoms = display.map((a) => {
    const {
      isotope,
      radicalElectrons,
      atomMapNumber,
      assignedTetrahedralStereo,
    } = semanticAtoms.get(a.atomId)!;
    return {
      semanticId: a.atomId,
      displayId: a.id,
      position: points.get(a.id)!,
      ...(isotope !== null && { isotope }),
      ...(radicalElectrons && { radicalElectrons }),
      ...(atomMapNumber && { atomMapNumber }),
      ...(assignedTetrahedralStereo && { assignedTetrahedralStereo }),
    };
  });
  const labelDirections = new Map(
    display.map((a) => {
      const neighbors = document.depiction.bonds
        .filter((b) => b.atoms.includes(a.id))
        .map((b) => points.get(b.atoms[0] === a.id ? b.atoms[1] : b.atoms[0])!);
      const position = points.get(a.id)!;
      const leading =
        neighbors.length > 0 &&
        neighbors.reduce((sum, p) => sum + p.x - position.x, 0) > 1;
      return [a.id, leading] as const;
    }),
  );
  const measureLabels = (size: number, seekDirections = false) => {
    const runs = (a: DepictionAtom, leading: boolean) =>
      labelRuns(
        semanticAtoms.get(a.atomId)!,
        a,
        points.get(a.id)!,
        leading,
        size,
        measureText,
        stereoCenters.get(a.atomId),
      );
    const groups = display.map((a) => runs(a, labelDirections.get(a.id)!));
    if (seekDirections) {
      for (const [index, atom] of display.entries()) {
        const current = groups[index]!;
        if (
          !stereoCenters.has(atom.atomId) &&
          (current.length < 2 || !semanticAtoms.get(atom.atomId)!.hydrogenCount)
        )
          continue;
        const others = groups.flatMap((group, i) => (i === index ? [] : group));
        const overlaps = (glyphs: readonly SceneGlyph[]) =>
          glyphs.reduce(
            (count, a) =>
              count + others.filter((b) => labelsOverlap(a, b)).length,
            0,
          );
        const overlap = overlaps(current);
        if (overlap === 0) continue;
        const alternate = runs(atom, !labelDirections.get(atom.id));
        if (overlaps(alternate) < overlap) groups[index] = alternate;
      }
    }
    return groups.flat();
  };
  let size = requestedSize,
    glyphs = measureLabels(size);
  const initialOverlaps = countLabelOverlaps(glyphs);
  let remainingOverlaps = initialOverlaps;
  const coordinated = document.depiction.bonds.filter(
    ({ style }) => style === "dative",
  );
  const fitsDativeArrows = (labels: readonly SceneGlyph[]) =>
    coordinated.every(
      (bond) => dativePrimitives(bond, points, labels) !== null,
    );
  const crossings = document.depiction.bonds.flatMap(({ style, atoms }) => {
    if (style !== "crossed-double") return [];
    const first = points.get(atoms[0])!,
      second = points.get(atoms[1])!;
    return [{ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }];
  });
  const semanticBonds = new Map(document.bonds.map((bond) => [bond.id, bond]));
  const waves = document.depiction.bonds.flatMap((bond) =>
    semanticBonds.get(bond.bondId)?.unknownTetrahedralAtoms
      ? [bondPrimitives(bond, points)[0]!.points.filter((_, i) => i % 2)]
      : [],
  );
  const visible = (point: Point, labels: readonly SceneGlyph[]) =>
    labels.every(
      ({ mask }) => !insidePolygon(point, rectPoints(expandRect(mask, 2))),
    );
  const showsCrossings = (labels: readonly SceneGlyph[]) =>
    crossings.every((center) => visible(center, labels));
  const showsWaves = (labels: readonly SceneGlyph[]) =>
    waves.every((peaks) =>
      peaks.some(
        (point, i) =>
          i > 0 && visible(peaks[i - 1]!, labels) && visible(point, labels),
      ),
    );
  const showsBondMarks = (labels: readonly SceneGlyph[]) =>
    fitsDativeArrows(labels) && showsCrossings(labels) && showsWaves(labels);
  let marksVisible = showsBondMarks(glyphs);
  if (options.labelLayout === "fit" && (initialOverlaps > 0 || !marksVisible)) {
    const candidates = new Set([
      requestedSize,
      ...[0.85, 0.7, 0.55].map((ratio) => Math.max(10, requestedSize * ratio)),
      10,
    ]);
    for (const candidate of candidates) {
      const measured = measureLabels(candidate, true);
      const overlaps = countLabelOverlaps(measured);
      if (
        (!marksVisible || overlaps < remainingOverlaps) &&
        showsBondMarks(measured)
      ) {
        marksVisible = true;
        size = candidate;
        glyphs = measured;
        remainingOverlaps = overlaps;
      }
      if (marksVisible && remainingOverlaps === 0) break;
    }
  }
  if (!marksVisible)
    throw new SketcherError(
      "unsupported-feature",
      !showsCrossings(glyphs)
        ? "The crossed double bond needs visible space between its atom labels."
        : !showsWaves(glyphs)
          ? "The wavy bond needs visible space between its atom labels."
          : "The dative arrow needs visible space between its atom labels.",
    );
  const bonds = document.depiction.bonds.map((bond) => {
    const { assignedDoubleStereo, unknownTetrahedralAtoms } = semanticBonds.get(
      bond.bondId,
    )!;
    return {
      semanticId: bond.bondId,
      displayId: bond.id,
      style: bond.style,
      atoms: bond.atoms,
      ...(assignedDoubleStereo && { assignedDoubleStereo }),
      ...(unknownTetrahedralAtoms && { unknownTetrahedralAtoms }),
      primitives:
        bond.style === "dative"
          ? dativePrimitives(bond, points, glyphs)!
          : bondPrimitives(bond, points),
      ...(bond.style === "dative" && {
        dative: {
          donor: sourcePoints.get(bond.from!)!.atomId,
          acceptor: sourcePoints.get(
            bond.atoms[bond.from === bond.atoms[0] ? 1 : 0],
          )!.atomId,
        },
      }),
    };
  });
  const declaration = document.depiction.covalentContinuations;
  const covalentContinuations: SceneCovalentContinuations | undefined =
    declaration && {
      declaration,
      strokes: declaration.cuts.map(({ atomId, direction }) => {
        const from = atoms.find(
          ({ semanticId }) => semanticId === atomId,
        )!.position;
        const dx = direction.x,
          dy = direction.y * ySign;
        const to = { x: from.x + dx * 40, y: from.y + dy * 40 };
        return {
          from,
          to,
          cap: [
            { x: to.x - dy * 5, y: to.y + dx * 5 },
            { x: to.x + dy * 5, y: to.y - dx * 5 },
          ],
        };
      }),
    };
  const warnings = remainingOverlaps ? ["overlapping-labels"] : [];
  const bounds = expandRect(
    unionRects([
      ...atoms.map((a) =>
        expandRect({ ...a.position, width: 0, height: 0 }, 6),
      ),
      ...glyphs.map((g) => g.mask),
      ...(covalentContinuations?.strokes.flatMap(({ cap }) =>
        cap.map((point) => expandRect({ ...point, width: 0, height: 0 }, 2)),
      ) ?? []),
      ...bonds.flatMap((b) =>
        b.primitives.flatMap((p) =>
          p.points.map((point) =>
            expandRect({ ...point, width: 0, height: 0 }, 2),
          ),
        ),
      ),
    ]),
    12,
  );
  return snapshotJson({
    schemaVersion: 1,
    kind: "molecular-scene",
    instanceId: options.instanceId,
    generation: options.generation,
    documentId: document.id,
    depictionGeneration: document.depiction.generation,
    context: document.context,
    source: document.original.source,
    provider: document.provider,
    coverage: document.depiction.coverage,
    theme,
    font: {
      family,
      size,
      policy:
        family === "sans-serif" ? "browser-generic-sans" : "browser-host-font",
    },
    ...(options.labelLayout === "fit" && {
      labelLayout: {
        policy: "fit",
        requestedSize,
        initialOverlaps,
        remainingOverlaps,
      },
    }),
    strokeWidth: 1.8,
    bounds,
    atoms,
    bonds,
    ...(document.stereoGroups && { stereoGroups: document.stereoGroups }),
    ...(covalentContinuations && { covalentContinuations }),
    glyphs,
    warnings,
  }) as unknown as MolecularScene;
}

export function describeDativeBond(
  id: string,
  donor: string,
  acceptor: string,
): string {
  return `dative bond ${id}, donor ${donor} to acceptor ${acceptor}`;
}

export function describeUnknownDoubleStereo(id: string): string {
  return `double bond ${id}, explicitly unknown E/Z stereochemistry`;
}

export function describeCipDescriptor(
  value: NonNullable<
    | SemanticAtom["assignedTetrahedralStereo"]
    | SemanticBond["assignedDoubleStereo"]
  >,
): string {
  return value === value.toLowerCase() ? `lowercase ${value}` : value;
}

export function describeRadicalElectrons(count: 1 | 2): string {
  return `${count} unpaired ${count === 1 ? "electron" : "electrons"}`;
}

export function enhancedStereoLabel(group: EnhancedStereoGroup): string {
  return group.kind === "absolute"
    ? "ABS"
    : `${group.kind.toUpperCase()}${group.number}`;
}

export function describeEnhancedStereo(group: EnhancedStereoGroup): string {
  const meaning =
    group.kind === "absolute"
      ? "absolute configuration"
      : group.kind === "or"
        ? "single stereoisomer with unspecified absolute configuration"
        : "mixture of stereoisomers";
  return `${enhancedStereoLabel(group)} enhanced stereo, ${meaning}, centers ${group.atomIds.join(", ")}`;
}

export function describeUnknownTetrahedralStereo(
  id: string,
  centers: readonly string[],
): string {
  return `single bond ${id}, explicitly unknown tetrahedral stereochemistry at ${centers.join(" and ")}`;
}

/** Materialize the exact current scene reference for a resolved object. */
export function createMolecularScenePick(
  scene: MolecularScene,
  kind: ScenePick["kind"],
  target: { readonly semanticId: string; readonly displayId: string },
): ScenePick {
  return Object.freeze({
    kind,
    semanticId: target.semanticId,
    displayId: target.displayId,
    instanceId: scene.instanceId,
    documentId: scene.documentId,
    sceneGeneration: scene.generation,
    depictionGeneration: scene.depictionGeneration,
    context: scene.context,
  });
}

/** Pick in viewport CSS pixels using the same glyph masks and bond primitives. */
export function hitTestMolecularScene(
  scene: MolecularScene,
  point: Point,
  transform: AffineTransform = IDENTITY_TRANSFORM,
  tolerance = 6,
): ScenePick | null {
  validateViewportTransform(transform);
  if (
    ![point.x, point.y, tolerance].every(Number.isFinite) ||
    tolerance < 0 ||
    tolerance > 32
  )
    throw new SketcherError(
      "invalid-input",
      "Invalid viewport point or hit tolerance.",
    );
  const maskDistances = new Map<string, number>();
  for (const glyph of scene.glyphs) {
    const distance = distanceToPolygon(
      point,
      rectPoints(glyph.mask).map((p) => transformPoint(p, transform)),
    );
    maskDistances.set(
      glyph.semanticId,
      Math.min(maskDistances.get(glyph.semanticId) ?? Infinity, distance),
    );
  }
  let nearestAtom: SceneAtom | undefined;
  let atomDistance = Infinity;
  for (const atom of scene.atoms) {
    const position = transformPoint(atom.position, transform);
    const distance = Math.min(
      Math.hypot(position.x - point.x, position.y - point.y),
      maskDistances.get(atom.semanticId) ?? Infinity,
    );
    // Equal distances keep the first depicted atom.
    if (distance < atomDistance) {
      nearestAtom = atom;
      atomDistance = distance;
    }
  }
  if (nearestAtom && atomDistance <= tolerance)
    return createMolecularScenePick(scene, "atom", nearestAtom);
  let best: { bond: SceneBond; distance: number } | null = null;
  // Largest singular value: exact painted round-stroke radius for the view's
  // uniform camera, conservative under an externally supplied shear/stretch.
  const strokeRadius =
    (scene.strokeWidth / 4) *
    (Math.hypot(transform.a + transform.d, transform.b - transform.c) +
      Math.hypot(transform.a - transform.d, transform.b + transform.c));
  for (const bond of scene.bonds)
    for (const primitive of bond.primitives) {
      const points = primitive.points.map((p) => transformPoint(p, transform));
      const distance =
        primitive.kind === "polygon"
          ? distanceToPolygon(point, points)
          : Math.max(
              0,
              Math.min(
                ...points
                  .slice(1)
                  .map((p, i) => distanceToSegment(point, points[i]!, p)),
              ) - strokeRadius,
            );
      if (distance <= tolerance && (!best || distance < best.distance))
        best = { bond, distance };
    }
  return best ? createMolecularScenePick(scene, "bond", best.bond) : null;
}
