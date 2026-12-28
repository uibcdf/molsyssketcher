import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareSuppliedMolecule } from "../../dist/index.js";
import fixture from "../../tests/data/editor-experiment.json" with { type: "json" };
import nativeFixture from "../../tests/data/editor-native-interactions.json" with { type: "json" };
import ionicFixture from "../../tests/data/molsysmt-interactions.json" with { type: "json" };
import { EditExperiment } from "../../.experiment/editor_experiment/session.js";

const create = (editable = true) =>
  new EditExperiment({
    instanceId: "editor-control",
    editable,
    source: fixture.source,
    graph: fixture.initialGraph,
  });
const change = { kind: "set-bond-order", bondId: "bond:0", order: 2 };
const invalid = { kind: "set-bond-order", bondId: "bond:1", order: 3 };
const remove = { kind: "remove-terminal-carbon", atomId: "atom:0" };
const layout = (name, index = 0) => ({
  graph: fixture.cases[name].graph,
  document: fixture.cases[name].layouts[index].document,
});
function deferred() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}

test("typed edit, undo and redo preserve source/IDs/selection and advance generations without reviving observations", () => {
  const session = create(),
    original = JSON.stringify(session.source);
  session.select({ kind: "bond", id: "bond:0" });
  const initial = session.state;
  session.apply(change);
  assert.equal(session.state.generation, 2);
  assert.equal(session.state.graph.bonds[0].order, 2);
  assert.equal(session.state.layout, null);
  assert.equal(session.state.attachedObservation.current, false);
  assert.equal(
    session.receiveValidation(
      session.request("validation"),
      fixture.cases.double.validation,
    ),
    "accepted",
  );
  assert.equal(session.state.validation.status, "valid");
  assert.equal(
    session.receiveLayout(session.request("layout"), layout("double")),
    "accepted",
  );
  assert.equal(session.state.layout.document.original.data, "C=CO");
  session.undo();
  assert.equal(session.state.generation, 3);
  assert.deepEqual(session.state.graph, initial.graph);
  assert.deepEqual(session.state.selection, initial.selection);
  assert.deepEqual(session.state.layout.document, initial.layout.document);
  assert.equal(session.state.layout.generation, 3);
  assert.equal(session.state.layout.basisGeneration, 1);
  assert.equal(session.state.validation.status, "unvalidated");
  assert.equal(session.state.attachedObservation.current, false);
  session.redo();
  assert.equal(session.state.generation, 4);
  assert.equal(session.state.graph.bonds[0].order, 2);
  assert.equal(session.state.layout.document.original.data, "C=CO");
  assert.equal(JSON.stringify(session.source), original);
  assert.equal(Object.isFrozen(session.state.graph.bonds[0]), true);
});

test("validation delivered after edit/undo cannot become current, even when graph content matches again", async () => {
  const session = create(),
    ticket = session.request("validation"),
    delivery = deferred();
  const completion = delivery.promise.then((report) =>
    session.receiveValidation(ticket, report),
  );
  session.apply(change);
  session.undo();
  delivery.resolve(fixture.cases.single.validation);
  assert.equal(await completion, "stale");
  assert.equal(session.state.validation.status, "unvalidated");
  assert.equal(session.state.generation, 3);
  assert.equal(
    session.receiveValidation(
      session.request("validation"),
      fixture.cases.single.validation,
    ),
    "accepted",
  );
  assert.equal(session.state.validation.status, "valid");
});

test("chemical edits retire the dependent native page and retain its exact observations through undo and reopen", () => {
  const unrelated = ionicFixture.cases.find(
    ({ id }) => id === "observed",
  ).projection;
  const options = {
    instanceId: "native-editor-control",
    editable: true,
    source: nativeFixture.source,
    graph: fixture.initialGraph,
    interactionPages: [nativeFixture.page, unrelated],
  };
  const session = new EditExperiment(options);
  const current = () =>
    session.state.interactionPages.map(({ current }) => current);
  const [dependent, independent] = session.state.interactionPages.map(
    ({ page }) => page,
  );
  assert.deepEqual(current(), [true, true]);
  assert.deepEqual(dependent, nativeFixture.page);
  assert.deepEqual(independent, unrelated);

  session.select({ kind: "atom", id: "atom:2" });
  assert.equal(session.apply({ ...change, order: 1 }), false);
  assert.deepEqual(current(), [true, true]);
  const original = session.saveDraft();
  const pending = session.request("validation");

  session.apply(remove);
  const edited = session.saveDraft();
  assert.deepEqual(current(), [false, true]);
  assert.equal(session.undo(), true);
  assert.equal(session.saveDraft(), original);
  assert.deepEqual(current(), [false, true]);
  assert.equal(
    session.receiveValidation(pending, fixture.cases.single.validation),
    "stale",
  );
  assert.equal(session.redo(), true);
  assert.equal(session.saveDraft(), edited);
  assert.deepEqual(current(), [false, true]);

  session.openDraft(original);
  assert.deepEqual(current(), [false, true]);
  const [historical, retained] = session.state.interactionPages;
  assert.equal(historical.page, dependent);
  assert.equal(retained.page, independent);
  assert.deepEqual(
    dependent.native.quantityRecords,
    nativeFixture.page.native.quantityRecords,
  );
  assert.equal(
    dependent.native.quantityRecordsText,
    nativeFixture.page.native.quantityRecordsText,
  );
  assert.deepEqual(dependent.native.page.participant_roles, [
    "donor",
    "hydrogen",
    "acceptor",
  ]);
  const reopened = new EditExperiment(options);
  reopened.openDraft(edited);
  assert.equal(reopened.saveDraft(), edited);
  assert.deepEqual(
    reopened.state.interactionPages.map(({ current }) => current),
    [false, true],
  );
  session.dispose();
  assert.deepEqual(current(), [false, false]);
});

test("a native page for the same molecule in a different exact context enters as historical", () => {
  for (const transform of [
    (context) => (context.structure = "another-frame"),
    (context) => (context.molecule.generation = "another-molecule-revision"),
    (context) => (context.preparation.generation = "another-preparation"),
  ]) {
    const source = structuredClone(nativeFixture.source);
    transform(source.context);
    const session = new EditExperiment({
      instanceId: "native-context-control",
      editable: true,
      source,
      graph: fixture.initialGraph,
      interactionPages: [nativeFixture.page],
    });
    assert.equal(session.state.interactionPages[0].current, false);
    assert.deepEqual(
      session.state.interactionPages[0].page,
      nativeFixture.page,
    );
  }
});

test("only a current native validation can export an immutable draft snapshot", () => {
  const session = create();
  const validation = fixture.cases["remove-terminal-carbon"].validation;
  const refused = () =>
    assert.throws(() => session.exportValidatedDraft(), {
      code: "invalid-input",
    });
  refused();
  session.apply(invalid);
  session.receiveValidation(
    session.request("validation"),
    fixture.cases["invalid-oxygen"].validation,
  );
  refused();
  session.undo();
  session.apply(remove);
  session.receiveValidation(session.request("validation"), validation);

  const snapshot = session.exportValidatedDraft();
  assert.equal(snapshot.schemaVersion, 1);
  assert.deepEqual(snapshot.revision, {
    instanceId: "editor-control",
    generation: 4,
  });
  assert.deepEqual(snapshot.source, {
    original: session.source.original,
    context: session.source.context,
  });
  assert.deepEqual(snapshot.validation, validation);
  assert.equal(Object.isFrozen(snapshot.validation.graph.atoms[0]), true);
  const exported = JSON.stringify(snapshot);
  const saved = session.saveDraft();

  const pending = session.request("validation");
  refused();
  session.undo();
  session.redo();
  assert.equal(session.receiveValidation(pending, validation), "stale");
  refused();

  session.receiveValidation(session.request("validation"), validation);
  session.openDraft(saved);
  refused();
  assert.equal(JSON.stringify(snapshot), exported);
  session.dispose();
  assert.throws(() => session.exportValidatedDraft(), { code: "disposed" });
});

test("saved invalid draft reopens without a current layout, history or previous receipts", () => {
  const session = create();
  session.apply(invalid);
  session.select({ kind: "bond", id: invalid.bondId });
  assert.equal(
    session.receiveValidation(
      session.request("validation"),
      fixture.cases["invalid-oxygen"].validation,
    ),
    "accepted",
  );
  const saved = session.saveDraft();
  const generation = session.state.generation;
  const pending = session.request("validation");
  session.openDraft(saved);
  assert.equal(session.state.generation, generation + 1);
  assert.equal(session.state.validation.status, "unvalidated");
  assert.equal(session.state.layout, null);
  assert.equal(session.state.attachedObservation.current, false);
  assert.equal(session.state.outstanding, 1);
  assert.equal(
    session.receiveValidation(
      pending,
      fixture.cases["invalid-oxygen"].validation,
    ),
    "stale",
  );
  assert.deepEqual(session.state.graph, fixture.cases["invalid-oxygen"].graph);
  assert.deepEqual(session.state.selection, {
    kind: "bond",
    id: invalid.bondId,
  });
  assert.equal(session.undo(), false);
  assert.equal(session.redo(), false);
  assert.equal(session.saveDraft(), saved);
  const reopened = create();
  reopened.openDraft(saved);
  assert.equal(reopened.saveDraft(), saved);
  assert.equal(
    reopened.receiveValidation(
      reopened.request("validation"),
      fixture.cases["invalid-oxygen"].validation,
    ),
    "accepted",
  );
  assert.equal(reopened.state.validation.status, "invalid");
});

test("terminal carbon removal retires the deleted selection and keeps exact surviving IDs through history and reopen", () => {
  const session = create();
  const name = "remove-terminal-carbon";
  const survivor = { kind: "atom", id: "atom:2" };
  const removedSelection = { kind: "bond", id: "bond:0" };
  session.select(removedSelection);
  const original = session.saveDraft();
  const outstanding = session.request("layout");

  session.apply(remove);
  assert.equal(session.state.selection, null);
  assert.equal(session.state.layout, null);
  assert.deepEqual(session.state.graph, fixture.cases[name].graph);
  assert.equal(session.receiveLayout(outstanding, layout("single")), "stale");
  session.select(survivor);
  assert.equal(
    session.receiveLayout(session.request("layout"), layout(name)),
    "accepted",
  );
  assert.deepEqual(
    session.state.layout.document.atoms.map(({ id, providerIndex }) => [
      id,
      providerIndex,
    ]),
    [
      ["atom:1", 0],
      ["atom:2", 1],
    ],
  );
  const saved = session.saveDraft();
  assert.equal(JSON.parse(original).schemaVersion, 1);
  assert.equal(JSON.parse(saved).schemaVersion, 2);
  assert.equal(JSON.parse(saved).sourceText, JSON.parse(original).sourceText);

  assert.equal(session.undo(), true);
  assert.equal(session.saveDraft(), original);
  assert.equal(session.redo(), true);
  assert.equal(session.saveDraft(), saved);
  assert.equal(session.state.layout.origin, "history");
  session.openDraft(original);
  assert.equal(session.saveDraft(), original);
  session.openDraft(saved);
  assert.equal(session.saveDraft(), saved);
  assert.deepEqual(session.state.selection, survivor);
  assert.equal(session.state.layout, null);
  assert.equal(session.state.validation.status, "unvalidated");
  assert.equal(session.undo(), false);
  assert.equal(session.redo(), false);
});

test("terminal carbon removal refuses other deletions, raw provider numbering and malformed reduced drafts atomically", () => {
  const session = create();
  for (const atomId of ["atom:1", "atom:2", "atom:99"])
    assert.throws(() => session.apply({ ...remove, atomId }), {
      code: "unsupported-feature",
    });
  assert.equal(session.state.generation, 1);
  assert.throws(() => create(false).apply(remove), {
    code: "unsupported-feature",
  });
  session.apply(remove);
  const name = "remove-terminal-carbon";
  const report = structuredClone(layout(name));
  const raw = report.document;
  raw.atoms[0].id = "atom:0";
  raw.atoms[1].id = "atom:1";
  raw.bonds[0].id = "bond:0";
  raw.bonds[0].atoms = ["atom:0", "atom:1"];
  raw.depiction.atoms[0].atomId = "atom:0";
  raw.depiction.atoms[1].atomId = "atom:1";
  raw.depiction.bonds[0].bondId = "bond:0";
  assert.doesNotThrow(() => prepareSuppliedMolecule(raw));
  assert.equal(
    session.receiveLayout(session.request("layout"), report),
    "rejected",
  );
  assert.equal(session.state.layout, null);
  session.receiveLayout(session.request("layout"), layout(name));
  const before = session.state;
  assert.throws(() => session.apply(remove), { code: "unsupported-feature" });
  const saved = session.saveDraft();
  for (const modify of [
    (record) => (record.schemaVersion = 1),
    (record) => (record.graph.atoms[0].id = "atom:0"),
    (record) => (record.graph.bonds[0].id = "bond:0"),
    (record) => (record.selection = { kind: "atom", id: "atom:0" }),
  ]) {
    const record = JSON.parse(saved);
    modify(record);
    assert.throws(() => session.openDraft(JSON.stringify(record)));
  }
  assert.deepEqual(session.state, before);
});

test("corrupt, mismatched or read-only draft intake keeps the accepted state", () => {
  const session = create();
  session.apply(change);
  session.receiveLayout(session.request("layout"), layout("double"));
  session.select({ kind: "bond", id: change.bondId });
  const saved = session.saveDraft();
  const before = session.state;
  const mutations = [
    (record) => (record.schemaVersion = 3),
    (record) => (record.sourceText = record.sourceText.replace("CCO", "CCN")),
    (record) => (record.graph.atoms[0].element = "N"),
    (record) => (record.graph.bonds[0].atoms[1] = "atom:2"),
    (record) => (record.selection.kind = "unsupported"),
    (record) => (record.validation = "valid"),
  ];
  for (const mutation of mutations) {
    const record = JSON.parse(saved);
    mutation(record);
    assert.throws(() => session.openDraft(JSON.stringify(record)));
    assert.deepEqual(session.state, before);
  }
  assert.throws(() => session.openDraft("{"));
  const repeated = '{"selection":null,' + saved.slice(1);
  assert.deepEqual(JSON.parse(repeated), JSON.parse(saved));
  assert.throws(
    () => session.openDraft(repeated),
    /Repeated field “selection”/,
  );
  assert.throws(() => session.openDraft("é".repeat(160_000)), {
    code: "input-limit",
  });
  assert.throws(() => create(false).openDraft(saved), {
    code: "unsupported-feature",
  });
  assert.deepEqual(session.state, before);
});

test("same-graph layout destinations receive newest intent in reverse delivery order independently of validation", async () => {
  const session = create(),
    old = session.request("layout"),
    next = session.request("layout");
  const validation = session.request("validation");
  const a = deferred(),
    b = deferred();
  const oldCompletion = a.promise.then((report) =>
    session.receiveLayout(old, report),
  );
  const newCompletion = b.promise.then((report) =>
    session.receiveLayout(next, report),
  );
  b.resolve(layout("single", 1));
  assert.equal(await newCompletion, "accepted");
  const accepted = session.state.layout;
  a.resolve(layout("single", 0));
  assert.equal(await oldCompletion, "stale");
  assert.equal(session.state.layout, accepted);
  assert.equal(
    session.receiveValidation(validation, fixture.cases.single.validation),
    "accepted",
  );
  assert.equal(
    session.receiveLayout(session.request("layout"), layout("double")),
    "rejected",
  );
  assert.equal(session.state.layout, accepted);
});

test("read-only capability rejects chemical writes and foreign tickets without changing state", () => {
  const session = create(false),
    before = JSON.stringify(session.state);
  for (const action of [
    () => session.apply(change),
    () => session.undo(),
    () => session.redo(),
  ])
    assert.throws(action, (error) => error.code === "unsupported-feature");
  assert.equal(JSON.stringify(session.state), before);
  const other = create();
  const ticket = other.request("validation");
  assert.equal(
    session.receiveValidation(ticket, fixture.cases.single.validation),
    "stale",
  );
  assert.equal(other.state.outstanding, 1);
  session.select({ kind: "atom", id: "atom:0" });
  assert.equal(session.state.generation, 1);
  assert.throws(
    () => other.apply({ ...change, bondId: "absent" }),
    (error) => error.code === "invalid-input",
  );
});

test("invalid drafts and unsupported/execution-failed validation stay distinct without dropping graph or source", () => {
  const session = create();
  session.apply({ kind: "set-bond-order", bondId: "bond:1", order: 3 });
  const graph = session.state.graph;
  assert.equal(
    session.receiveValidation(
      session.request("validation"),
      fixture.cases["invalid-oxygen"].validation,
    ),
    "accepted",
  );
  assert.equal(session.state.validation.status, "invalid");
  assert.equal(session.state.graph, graph);
  assert.equal(session.state.layout, null);
  for (const status of ["unsupported", "failed"]) {
    const report = {
      status,
      graph,
      provider: {
        name: "controlled-negative-provider",
        version: "1",
        operation: "receipt-contract",
      },
      reason: "synthetic contract control",
    };
    assert.equal(
      session.receiveValidation(session.request("validation"), report),
      "accepted",
    );
    assert.equal(session.state.validation.status, status);
    assert.equal(session.state.graph, graph);
  }
  assert.equal(
    session.receiveValidation(
      session.request("validation"),
      fixture.cases.single.validation,
    ),
    "rejected",
  );
  assert.equal(session.state.validation.status, "failed");
  assert.equal(session.state.graph, graph);
  session.undo();
  assert.equal(session.state.layout.document.original.data, "CCO\n");
});

test("malformed owner receipts retire their tickets and leave the accepted draft usable", () => {
  const session = create();
  session.apply(change);
  session.receiveLayout(session.request("layout"), layout("double"));
  session.select({ kind: "bond", id: change.bondId });
  const previous = session.state;
  const valid = fixture.cases.double.validation;
  for (const report of [null, { ...valid, provider: { name: "RDKit" } }]) {
    const ticket = session.request("validation");
    assert.equal(session.receiveValidation(ticket, report), "rejected");
    assert.equal(session.state.validation.status, "failed");
    assert.equal(session.state.outstanding, 0);
    assert.equal(session.receiveValidation(ticket, valid), "stale");
  }
  assert.equal(
    session.receiveLayout(session.request("layout"), null),
    "rejected",
  );
  assert.equal(session.state.outstanding, 0);
  assert.equal(session.state.generation, previous.generation);
  assert.equal(session.state.graph, previous.graph);
  assert.equal(session.state.selection, previous.selection);
  assert.equal(session.state.layout, previous.layout);
  const retired = session.request("validation");
  const latest = session.request("validation");
  assert.equal(session.receiveValidation(retired, null), "stale");
  assert.equal(session.state.validation.status, "pending");
  assert.equal(session.receiveValidation(latest, valid), "accepted");
  assert.equal(
    session.exportValidatedDraft().validation.isomericSmiles,
    "C=CO",
  );
});

test("bounded history, honest outstanding receipts, branching and disposal retain no live late result", () => {
  const session = create(),
    a = session.request("validation"),
    b = session.request("validation");
  session.apply(change);
  session.undo();
  assert.throws(
    () => session.request("validation"),
    (error) => error.code === "input-limit",
  );
  assert.equal(
    session.receiveValidation(a, fixture.cases.single.validation),
    "stale",
  );
  assert.equal(
    session.receiveValidation(b, fixture.cases.single.validation),
    "stale",
  );
  for (let index = 0; index < 12; index++)
    session.apply({ ...change, order: index % 2 ? 1 : 2 });
  assert.equal(session.state.undo, 8);
  session.undo();
  assert.equal(session.state.redo, 1);
  session.apply({ ...change, order: 3 });
  assert.equal(session.state.redo, 0);
  const ticket = session.request("layout");
  session.dispose();
  session.dispose();
  assert.equal(session.receiveLayout(ticket, layout("single")), "disposed");
  assert.equal(session.state.layout, null);
  assert.equal(session.state.outstanding, 0);
  assert.throws(
    () => session.request("validation"),
    (error) => error.code === "disposed",
  );
});
