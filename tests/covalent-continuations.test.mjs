import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildMolecularScene,
  hitTestMolecularScene,
  prepareMolecularViewSnapshot,
  prepareSuppliedMolecule,
} from "../dist/index.js";

const fixture = JSON.parse(
  readFileSync(new URL("./data/rdkit-prepared.json", import.meta.url)),
).cases[0].document;

function example() {
  const document = structuredClone(fixture);
  document.depiction.coverage = {
    status: "partial",
    missing: ["External atoms"],
  };
  document.depiction.covalentContinuations = {
    schemaVersion: 1,
    target: {
      documentId: document.id,
      context: structuredClone(document.context),
      depictionGeneration: document.depiction.generation,
    },
    source: { owner: "contract-test", id: "source", generation: "revision" },
    sourceStructureIndex: 5,
    sourceChemicalStateIndex: 2,
    retainedAtoms: document.atoms.map(({ id }, i) => ({
      atomId: id,
      sourceIndex: i + 20,
      sourceAtomId: String(i + 20),
    })),
    cuts: [
      {
        sourceBondIndex: 17,
        atomId: document.atoms[0].id,
        external: { sourceIndex: 90, sourceAtomId: "90", label: "External N" },
        order: 1,
        evidence: "inferred",
        direction: { x: 0, y: 1 },
      },
    ],
  };
  return document;
}

test("open cut geometry enters visible bounds and stays outside semantic picking", () => {
  const document = example(),
    measure = (text, size) => ({
      x: 0,
      y: -size,
      width: (text.length * size) / 2,
      height: size,
    });
  const options = { instanceId: "test", generation: 1 };
  const scene = buildMolecularScene(document, measure, options);
  const continuation = scene.covalentContinuations;
  const { from, to, cap } = continuation.strokes[0];
  assert.equal(scene.atoms.length, document.atoms.length);
  assert.equal(scene.bonds.length, document.bonds.length);
  assert.equal(Math.abs(to.y - from.y), 40);
  for (const point of cap) {
    assert.ok(
      point.x > scene.bounds.x && point.x < scene.bounds.x + scene.bounds.width,
    );
    assert.ok(
      point.y > scene.bounds.y &&
        point.y < scene.bounds.y + scene.bounds.height,
    );
  }
  assert.equal(
    hitTestMolecularScene(scene, from).semanticId,
    continuation.declaration.cuts[0].atomId,
  );
  assert.equal(hitTestMolecularScene(scene, to), null);
  document.depiction.axes =
    document.depiction.axes === "x-right-y-up"
      ? "x-right-y-down"
      : "x-right-y-up";
  const flipped = buildMolecularScene(document, measure, options)
    .covalentContinuations.strokes[0];
  assert.equal(flipped.to.y - flipped.from.y, from.y - to.y);
});

test("snapshot reopens immutable source cuts with exact targeting", () => {
  const document = example();
  const outcome = prepareMolecularViewSnapshot(
    JSON.parse(
      JSON.stringify({
        schemaVersion: 1,
        kind: "molecular-view-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        document,
        annotations: null,
        atomLayer: null,
      }),
    ),
  );
  assert.deepEqual(outcome.document, document);
  assert.ok(
    Object.isFrozen(
      outcome.document.depiction.covalentContinuations.cuts[0].external,
    ),
  );
  const accepted = prepareSuppliedMolecule(fixture);
  assert.equal(
    Object.hasOwn(accepted.depiction, "covalentContinuations"),
    false,
  );
});

test("wrong targets, atom axes and unsupported covalent marks refuse", () => {
  for (const mutate of [
    (d) => {
      d.target = { ...d.target, depictionGeneration: "retired" };
    },
    (d) => {
      d.target.context.chemicalState = "other-state";
    },
    (d) => {
      d.target.context.structure = "other-model";
    },
    (d) => {
      d.retainedAtoms.pop();
    },
    (d) => {
      d.retainedAtoms[0].atomId = "foreign";
    },
    (d) => {
      d.cuts[0].external.sourceIndex = d.retainedAtoms[0].sourceIndex;
    },
    (d) => {
      d.cuts[0].external.sourceAtomId = d.retainedAtoms[0].sourceAtomId;
    },
    (d) => {
      d.cuts.push({ ...d.cuts[0], sourceBondIndex: 52 });
    },
    (d) => {
      d.cuts[0].order = 2;
    },
    (d) => {
      d.cuts[0].direction.y = 0;
    },
    (d) => {
      d.cuts[0].direction.x = Infinity;
    },
  ]) {
    const document = example();
    mutate(document.depiction.covalentContinuations);
    assert.throws(() => prepareSuppliedMolecule(document), {
      name: "SketcherError",
    });
  }
  const document = example();
  document.depiction.coverage = { status: "complete", missing: [] };
  assert.throws(() => prepareSuppliedMolecule(document), /partial coverage/);
});
