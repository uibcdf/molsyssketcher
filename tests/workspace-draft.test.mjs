import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMolecularDraftEdit,
  isDraftInteractionHistorical,
  MolecularDraftHistory,
  molecularDraftSourceRestriction,
  supportsMolecularDraftSource,
  prepareMolecularViewDraftSnapshot,
  prepareSketcherWorkspaceDraftSnapshot,
} from "../dist/index.js";
import ethanol from "./data/editor-experiment.json" with { type: "json" };
import native from "./data/editor-native-interactions.json" with { type: "json" };
import interfaces from "./data/real-interface.json" with { type: "json" };

function snapshot(graph = ethanol.initialGraph, sourceEdited = false) {
  return {
    schemaVersion: 1,
    kind: "sketcher-workspace-draft",
    workspace: {
      schemaVersion: 1,
      kind: "sketcher-workspace-snapshot",
      molecular: {
        schemaVersion: 1,
        kind: "molecular-view-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        document: native.source,
        atomLayer: null,
        annotations: null,
      },
      interaction: {
        schemaVersion: 3,
        kind: "interaction-diagram-snapshot",
        coordinateSystem: "nonphysical-drawing-units",
        routingAlgorithm: "rectilinear-congestion@2",
        document: interfaces.cases[0].input,
        pins: [],
        presentation: { collapsedParents: [] },
        filter: { occurrenceIndices: null },
      },
    },
    draft: { graph, sourceEdited, nextAtom: 1, nextBond: 1, selection: null },
  };
}

test("the halogen profile is versioned separately for both draft file kinds", () => {
  for (const element of ["F", "Cl", "Br", "I"]) {
    const graph = applyMolecularDraftEdit(ethanol.initialGraph, {
      kind: "replace-terminal-atom",
      atomId: "atom:2",
      atom: { id: "draft-atom:1", element, isotope: null, formalCharge: 0 },
      bondId: "draft-bond:1",
    });
    const pair = snapshot(graph, true);
    pair.draft.nextAtom = pair.draft.nextBond = 2;
    pair.draft.selection = { kind: "atom", semanticId: "draft-atom:1" };
    const single = {
      kind: "molecular-view-draft",
      molecular: pair.workspace.molecular,
      draft: pair.draft,
      schemaVersion: 1,
    };
    for (const [file, read] of [
      [pair, prepareSketcherWorkspaceDraftSnapshot],
      [single, prepareMolecularViewDraftSnapshot],
    ]) {
      assert.throws(() => read(file), /unsupported/u);
      file.schemaVersion = 2;
      assert.deepEqual(read(file), file);
      const invalid = structuredClone(file);
      invalid.draft.graph.bonds.at(-1).order = 2;
      assert.throws(() => read(invalid), /single bond/u);
      invalid.draft.graph.bonds.pop();
      assert.throws(() => read(invalid), /single bond/u);
    }
  }
});

test("a single molecule draft keeps exact lineage without an interaction snapshot", () => {
  const { workspace, draft } = snapshot();
  const file = {
    schemaVersion: 1,
    kind: "molecular-view-draft",
    molecular: workspace.molecular,
    draft,
  };
  assert.deepEqual(prepareMolecularViewDraftSnapshot(file), file);
  assert.throws(() => prepareSketcherWorkspaceDraftSnapshot(file));
  assert.throws(() => prepareMolecularViewDraftSnapshot(snapshot()));
  assert.throws(() =>
    prepareMolecularViewDraftSnapshot({ ...file, interaction: null }),
  );
  assert.throws(
    () => prepareMolecularViewDraftSnapshot({ ...file, schemaVersion: 2 }),
    /unsupported/u,
  );
  const changed = structuredClone(file);
  changed.draft.graph.atoms[0].element = "N";
  assert.throws(
    () => prepareMolecularViewDraftSnapshot(changed),
    /identity scope/u,
  );
});

test("a saved unvalidated graph owns its source, selection and retired identities", () => {
  const graph = applyMolecularDraftEdit(ethanol.initialGraph, {
    kind: "set-bond-order",
    bondId: "bond:1",
    order: 3,
  });
  const file = snapshot(graph, true);
  file.draft.selection = { kind: "bond", semanticId: "bond:1" };
  file.draft.nextAtom = 3;
  const saved = prepareSketcherWorkspaceDraftSnapshot(
    JSON.parse(JSON.stringify(file)),
  );
  file.draft.selection.semanticId = "bond:0";
  assert.equal(saved.draft.selection.semanticId, "bond:1");
  assert.equal(saved.draft.graph.bonds[1].order, 3);
  assert.equal(saved.draft.nextAtom, 3);
  assert.equal(saved.draft.sourceEdited, true);
  assert.equal(saved.workspace.molecular.document.original.data, "CCO\n");
  assert(Object.isFrozen(saved.draft.graph));
});

test("a changed or retired draft cannot claim the original interaction context is current", () => {
  const changed = applyMolecularDraftEdit(ethanol.initialGraph, {
    kind: "remove-atom",
    atomId: "atom:0",
  });
  assert.throws(
    () => prepareSketcherWorkspaceDraftSnapshot(snapshot(changed)),
    /retired source context/u,
  );
  const backToOriginal = prepareSketcherWorkspaceDraftSnapshot(
    snapshot(ethanol.initialGraph, true),
  );
  assert.equal(backToOriginal.draft.sourceEdited, true);
  assert.equal(
    isDraftInteractionHistorical(
      native.source.context,
      native.page,
      backToOriginal.draft.sourceEdited,
    ),
    true,
  );
});

test("draft files refuse reassigned identities, unavailable selections and rewound counters", () => {
  const file = structuredClone(snapshot());
  file.draft.sourceEdited = true;
  file.draft.graph.atoms[0].element = "N";
  assert.throws(
    () => prepareSketcherWorkspaceDraftSnapshot(file),
    /identity scope/u,
  );
  file.draft.graph.atoms[0].element = "C";
  file.draft.selection = { kind: "atom", semanticId: "lost" };
  assert.throws(
    () => prepareSketcherWorkspaceDraftSnapshot(file),
    /selection is unavailable/u,
  );
  file.draft.selection = null;
  file.draft.graph.atoms.push({
    id: "draft-atom:1",
    element: "C",
    isotope: null,
    formalCharge: 0,
  });
  assert.throws(
    () => prepareSketcherWorkspaceDraftSnapshot(file),
    /identity scope/u,
  );
  file.draft.nextAtom = 2;
  assert.equal(
    prepareSketcherWorkspaceDraftSnapshot(file).draft.graph.atoms.length,
    4,
  );
});

test("historic status targets the exact native owner context and preserves independent results", () => {
  const { context } = native.source;
  assert.equal(
    isDraftInteractionHistorical(context, native.page, false),
    false,
  );
  assert.equal(isDraftInteractionHistorical(context, native.page, true), true);
  assert.equal(
    isDraftInteractionHistorical(ethanol.source.context, native.page, true),
    false,
  );
  assert.equal(
    isDraftInteractionHistorical(
      {
        ...context,
        preparation: { ...context.preparation, generation: "other" },
      },
      native.page,
      true,
    ),
    false,
  );
  assert.equal(
    isDraftInteractionHistorical(context, interfaces.cases[0].input.page, true),
    false,
  );
});

test("draft history is bounded and a new edit discards the redo branch", () => {
  const history = new MolecularDraftHistory();
  const states = Array.from({ length: 12 }, (_, index) =>
    Object.freeze({ index }),
  );
  for (const state of states.slice(0, -1)) history.record(state);
  assert.equal(history.undoCount, 8);
  let current = states.at(-1);
  for (let index = 10; index >= 3; index--) {
    current = history.undo(current);
    assert.equal(current, states[index]);
  }
  assert.equal(history.undo(current), undefined);
  current = history.redo(current);
  assert.equal(current, states[4]);
  assert.equal(history.redoCount, 7);
  history.record(current);
  assert.equal(history.redoCount, 0);
  history.clear();
  assert.equal(history.undoCount, 0);
});

test("draft admission reports declarations even on a removed source atom", () => {
  assert.equal(molecularDraftSourceRestriction(ethanol.source), null);
  for (const [field, value, reason] of [
    ["formalCharge", 1, /charge/u],
    ["atomMapNumber", 1234, /atom maps/u],
    ["isotope", 13, /isotope/u],
    ["radicalElectrons", 1, /radical/u],
    ["element", "S", /terminal/u],
  ]) {
    const file = snapshot(
      {
        atoms: ethanol.initialGraph.atoms.slice(1),
        bonds: ethanol.initialGraph.bonds.slice(1),
      },
      true,
    );
    const source = structuredClone(file.workspace.molecular.document);
    file.workspace.molecular.document = source;
    assert.deepEqual(prepareSketcherWorkspaceDraftSnapshot(file), file);
    source.atoms[0][field] = value;
    assert.equal(supportsMolecularDraftSource(source), false);
    assert.match(molecularDraftSourceRestriction(source), reason);
    assert.throws(() => prepareSketcherWorkspaceDraftSnapshot(file));
  }
});
