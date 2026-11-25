import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  compareInteractionDiagrams,
  createInteractionDiagramController,
} from "../dist/index.js";
import { deferred, reference } from "./fixtures.mjs";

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
