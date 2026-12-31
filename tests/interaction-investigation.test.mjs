import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  compareInteractionDiagrams,
  createInteractionDiagramController,
  getInteractionRecordConflict,
  prepareInteractionPage,
} from "../dist/index.js";
import { deferred, reference } from "./fixtures.mjs";
import {
  compareFrames,
  describePair,
  filterPair,
} from "../examples/system-links.mjs";

const native = JSON.parse(
  readFileSync(new URL("./data/molsysmt-interactions.json", import.meta.url)),
);
function frame(id) {
  const page = structuredClone(
    native.cases.find((item) => item.id === id).projection,
  );
  return {
    schemaVersion: 2,
    kind: "interaction-diagram",
    id,
    page,
    parents: page.document.parents.map((parent, parentIndex) => ({
      parentIndex,
      label: parent.molecule.id,
      summary: {
        kind: "source-summary",
        atomIds: page.correspondence.atoms
          .filter((a) => a.parentIndex === parentIndex)
          .map((a) => a.atomId),
        reason: "Exact analytical source atom subset.",
        provenance: { parent: parent.molecule },
      },
    })),
    composition: {
      mode: "interface-centered",
      left: [0],
      right: [1],
      mediators: [],
    },
    groups: [],
  };
}

function binding(left, right) {
  const contexts = compareInteractionDiagrams(left, right);
  return {
    schemaVersion: 1,
    authority: reference("analytical-axis"),
    left: contexts.left.target,
    right: contexts.right.target,
    atoms: [0, 1, 2].map((index) => ({ left: index, right: index })),
  };
}

test("compares exact native role presence and preserves all occurrence indices", () => {
  const observed = frame("observed"),
    empty = frame("evaluated-empty");
  const mapped = compareInteractionDiagrams(
    observed,
    empty,
    binding(observed, empty),
  );
  assert.equal(mapped.status, "mapped");
  assert.equal(mapped.left.coverage, "evaluated");
  assert.equal(mapped.right.coverage, "evaluated-empty");
  assert.deepEqual(
    mapped.rows.map((row) => row.presence),
    ["left-only", "left-only"],
  );
  assert.deepEqual(
    mapped.rows.flatMap((row) => row.leftOccurrences),
    observed.page.native.page.occurrence_indices,
  );
  assert.ok(Object.isFrozen(mapped.rows[0].roles[0].atomIndices));
  const retained = compareInteractionDiagrams(
    observed,
    observed,
    binding(observed, observed),
  );
  assert.deepEqual(
    retained.rows.map((row) => row.presence),
    ["both", "both"],
  );
  const repeated = frame("observed");
  const page = repeated.page.native.page;
  page.relation_indices[1] = page.relation_indices[0];
  page.evidence = page.evidence.map(
    () => "synthetic-parallel-occurrence-control",
  );
  const parallel = compareInteractionDiagrams(
    repeated,
    empty,
    binding(repeated, empty),
  );
  assert.equal(parallel.rows.length, 1);
  assert.deepEqual(parallel.rows[0].leftOccurrences, page.occurrence_indices);
});

test("a shared native ID keeps its occurrence and ordered relation across structures", () => {
  const left = frame("observed");
  const right = frame("evaluated-empty");
  // Synthetic second structure with the same two relations.
  const native = (right.page.native = structuredClone(left.page.native));
  const raw = native.page;
  raw.structure_indices = [1, 1];
  raw.evaluated_structure_indices = [1];
  raw.execution_records[0].structure_indices = [1];
  const compare = () =>
    compareInteractionDiagrams(left, right, binding(left, right));
  const conflict = () =>
    getInteractionRecordConflict(
      prepareInteractionPage(right.page),
      prepareInteractionPage(left.page),
    );
  assert.deepEqual(conflict(), { kind: "occurrence", index: 0 });
  assert.equal(compare().status, "unavailable");
  assert.match(compare().reason, /occurrence 0/);
  raw.occurrence_indices = [2, 3];
  assert.equal(conflict(), null);
  assert.equal(compare().status, "mapped");
  for (const change of [
    (p) => (p.relation_types[1] = "other"),
    (p) => (p.participant_roles[2] = "other"),
    (p) => (p.participant_atoms[2] = 0),
  ]) {
    right.page.native = structuredClone(native);
    change(right.page.native.page);
    assert.deepEqual(conflict(), { kind: "relation", index: 1 });
    assert.equal(compare().status, "unavailable");
    assert.match(compare().reason, /relation 1/);
    assert.equal(compareInteractionDiagrams(left, right).status, "independent");
  }
});

test("native relation IDs survive compact catalogues and overlapping page offsets", () => {
  const first = frame("first-page").page;
  const last = frame("last-page").page;
  const full = frame("observed").page;
  const check = (a, b) =>
    getInteractionRecordConflict(
      prepareInteractionPage(a),
      prepareInteractionPage(b),
    );
  assert.equal(check(first, last), null);
  assert.equal(check(full, last), null);
  assert.equal(check(last, full), null);
  const raw = last.native.page;
  raw.occurrence_indices = [0];
  assert.deepEqual(check(first, last), { kind: "occurrence", index: 0 });
  raw.occurrence_indices = [1];
  raw.relation_catalog_indices = raw.relation_indices = [0];
  assert.deepEqual(check(first, last), { kind: "relation", index: 0 });
  raw.participant_atoms = [0, 1];
  assert.equal(check(first, last), null);
  assert.deepEqual(check(full, last), { kind: "occurrence", index: 1 });
  const different = structuredClone(first);
  different.analysis.id = "other";
  assert.throws(
    () => getInteractionRecordConflict(first, different),
    /same analysis/,
  );
});

function livePage(id) {
  const diagram = frame(id);
  return {
    diagram,
    frame: { preparation: diagram.page.document.parents[0].preparation },
    atoms: {
      sourceIndices: [0, 1, 2],
      topologyIndices: [0, 2, 1],
      chemicalAtomIndices: [0, 2, 1],
      structureAtomIndices: [1, 2, 0],
    },
  };
}
test("the live frame comparison requires every host axis and the original preparation", () => {
  const a = livePage("observed"),
    b = livePage("evaluated-empty");
  const result = compareFrames(a, b, compareInteractionDiagrams);
  assert.equal(result.status, "mapped");
  assert.deepEqual(
    result.rows.flatMap((r) => r.leftOccurrences),
    [0, 1],
  );
  assert.ok(result.rows.every((r) => r.presence === "left-only"));
  for (const change of [
    (v) => (v.frame.preparation.id = "other"),
    (v) => (v.diagram.page.native.page.parameters.extra = 1),
    (v) => v.diagram.page.correspondence.atoms.pop(),
    (v) => (v.diagram.page.correspondence.atoms[0].atomId = "other"),
    ...Object.keys(a.atoms).map((key) => (v) => v.atoms[key].reverse()),
  ]) {
    const other = structuredClone(b);
    change(other);
    assert.equal(
      compareFrames(a, other, compareInteractionDiagrams).status,
      "unavailable",
    );
  }
  for (const which of ["unevaluated", "first-page"]) {
    assert.equal(
      compareFrames(livePage(which), b, compareInteractionDiagrams).status,
      "unavailable",
    );
    assert.equal(
      compareFrames(b, livePage(which), compareInteractionDiagrams).status,
      "unavailable",
    );
  }
});

test("only compares complete evaluated coverage under an exact equivalent source scope", () => {
  const observed = frame("observed");
  for (const id of ["first-page", "unevaluated"]) {
    const other = frame(id);
    assert.equal(
      compareInteractionDiagrams(observed, other, binding(observed, other))
        .status,
      "unavailable",
    );
  }
  const other = frame("evaluated-empty");
  const incomplete = binding(observed, other);
  incomplete.atoms.pop();
  assert.equal(
    compareInteractionDiagrams(observed, other, incomplete).status,
    "unavailable",
  );
  const bad = binding(observed, other);
  bad.atoms[0].right = 1;
  assert.throws(() => compareInteractionDiagrams(observed, other, bad), {
    code: "invalid-input",
  });
  const old = binding(observed, other);
  other.page.native.page.parameters.additionalCriteria = "different";
  assert.equal(
    compareInteractionDiagrams(observed, other, old).status,
    "unavailable",
  );
  assert.equal(
    compareInteractionDiagrams(observed, other).status,
    "independent",
  );
  const rings = JSON.parse(
    readFileSync(new URL("./data/interaction-diagrams.json", import.meta.url)),
  ).cases[0].input;
  const mixed = compareInteractionDiagrams(observed, rings);
  assert.equal(mixed.status, "independent");
  assert.notEqual(mixed.left.method, mixed.right.method);
  assert.deepEqual(mixed.right.target.parents, rings.page.document.parents);
  assert.deepEqual(mixed.right.parameters, rings.page.native.page.parameters);
});

test("retiring a controller cancels queued work and preserves monotonic acceptance after recovery", async () => {
  const gate = deferred();
  let calls = 0,
    signal;
  const controller = createInteractionDiagramController({
    instanceId: "retirement",
    prepare: async (input, context) => {
      if (++calls === 2) {
        signal = context.signal;
        await gate.promise;
      }
      return input;
    },
  });
  const initial = await controller.replace(frame("observed"));
  const running = controller.replace(frame("evaluated-empty"));
  const queued = controller.replace(frame("unevaluated"));
  controller.retire();
  assert.equal(controller.state.accepted, null);
  assert.equal(controller.state.operation.status, "idle");
  assert.deepEqual(controller.state.work, { running: 1, queued: 0 });
  assert.equal(signal.aborted, true);
  assert.equal((await queued).status, "superseded");
  const next = controller.replace(frame("unevaluated"));
  gate.resolve();
  assert.equal((await running).status, "superseded");
  const recovered = await next;
  assert.equal(recovered.status, "accepted");
  assert.equal(recovered.snapshot.generation, initial.snapshot.generation + 1);
  controller.dispose();
});

test("paired filters bind a whole source index to the same ordered role", () => {
  const pair = [livePage("observed"), livePage("evaluated-empty")];
  const report = describePair(
    pair,
    compareFrames(...pair, compareInteractionDiagrams),
  );
  const match = (role, source, presence = "all") =>
    filterPair(report, presence, role, source)?.groups.map((g) => g.number);
  assert.deepEqual(match("positive", "0"), [1]);
  assert.deepEqual(match("positive", "1"), []);
  assert.deepEqual(match("negative", "1"), [1, 2]);
  assert.deepEqual(match("positive", "2", "left-only"), [2]);
  assert.deepEqual(match("positive", "2", "right-only"), []);
  assert.deepEqual(match("", "0", "both"), []);
  assert.deepEqual(match("", "  "), [1, 2]);
  for (const malformed of ["-1", "0x2", "1e1", "2.0", "+2", "9007199254740992"])
    assert.equal(match("", malformed), undefined);
  assert.deepEqual(report.groups[1].observations[1], []);
  assert.deepEqual(
    report.groups[1].observations[0][0].measurements.map((m) => m.value),
    [0.3, 1, -1],
  );
  assert.throws(
    () => describePair(pair, { status: "unavailable" }),
    /unavailable-comparison/,
  );
});
