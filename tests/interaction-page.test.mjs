import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createInteractionPageController,
  describeAromaticContactCriteria,
  describeBakerHubbardCriteria,
  describeInteractionLimits,
  describeInteractionMeasurementField,
  getInteractionObservationMeasurements,
  getInteractionPageStatus,
  getInteractionPageWindow,
  inspectInteractionPage,
  prepareInteractionPage,
} from "../dist/index.js";
import { deferred } from "./fixtures.mjs";

const corpus = JSON.parse(
  readFileSync(new URL("./data/molsysmt-interactions.json", import.meta.url)),
);
const fixture = (id = "observed") =>
  structuredClone(corpus.cases.find((c) => c.id === id).projection);

test("mixed measurement columns reject unsafe integers even after JSON rounding", () => {
  for (const sign of [1, -1]) {
    const page = fixture();
    const field = sign > 0 ? "positive_charge" : "negative_charge";
    page.native.page.measurements[field] = [
      sign * Number.MAX_SAFE_INTEGER,
      sign * 1.25,
    ];
    assert.deepEqual(prepareInteractionPage(page), page);
    const raw = JSON.stringify(page).replace(
      "9007199254740991",
      "9007199254740993",
    );
    assert.throws(() => prepareInteractionPage(JSON.parse(raw)), {
      code: "invalid-input",
      path: "$.native.page.measurements",
      message: /safe integer range/,
    });
  }
});

test("measurement labels retain the bridge leg and distinguish angle vertices", () => {
  for (const [field, label] of [
    ["leg_2_dha_angle", "leg 2 D–H–A angle"],
    ["leg_1_hda_angle", "leg 1 H–D–A angle"],
    ["dha_angle", "D–H–A angle"],
    ["plane_angle", "plane angle"],
    ["other_hda_angle_limit", "other hda angle limit"],
  ])
    assert.equal(describeInteractionMeasurementField(field), label);
});

test("matches each native relation to the owner's evaluation sets independently of the query", () => {
  // The two contacts have members [0,1] and [2,1].
  const scoped = (
    mode,
    atom_indices,
    atom_indices_b,
    universe_indices = null,
  ) => {
    const input = fixture();
    input.native.evaluationScope = {
      mode,
      atom_indices,
      atom_indices_b,
      universe_indices,
    };
    return prepareInteractionPage(input);
  };
  scoped("internal", null, null);
  scoped("incident", [1], null);
  scoped("between", [1], [0, 2]);
  for (const args of [
    ["internal", [0, 1], null],
    ["internal", null, null, [0, 1]],
    ["internal", null, [1]],
    ["incident", null, null],
    ["incident", [0], null],
    ["incident", [1], [2]],
    ["between", null, [0, 2]],
    ["between", [1], null],
    ["between", [1], [0, 1, 2]],
    ["between", [1], [0]],
    ["between", [1], [0, 2], [0, 1]],
  ])
    assert.throws(() => scoped(...args), /evaluation scope/);
  const mediated = fixture();
  mediated.native.evaluationScope = {
    mode: "between",
    atom_indices: [1],
    atom_indices_b: [0, 2],
    universe_indices: [0, 1, 2],
  };
  mediated.native.page.participant_atoms.splice(1, 0, 2);
  mediated.native.page.participant_atom_offsets = [0, 2, 3, 4, 5];
  mediated.native.evaluationScope.atom_indices_b = [2];
  assert.deepEqual(prepareInteractionPage(mediated), mediated);
  mediated.native.evaluationScope.universe_indices = [1, 2];
  assert.throws(() => prepareInteractionPage(mediated), /evaluation scope/);
});

test("known source atom indices are unique even if the bindings repeat the same mistake", () => {
  const page = fixture();
  page.native.page.atom_source_indices[1] = 0;
  page.correspondence.atoms.find((a) => a.index === 1).sourceIndex = 0;
  assert.throws(() => prepareInteractionPage(page), /Duplicate native/);
  const sparse = fixture();
  sparse.native.page.n_atoms += 2;
  sparse.native.page.atom_source_indices.push(-1, -1);
  sparse.native.page.structure_source_indices[2] = 1;
  assert.deepEqual(prepareInteractionPage(sparse), sparse);
});

test("receives all seven real MolSysMT pages with exact parents and original native declarations", () => {
  for (const { projection } of corpus.cases) {
    const accepted = prepareInteractionPage(projection);
    assert.deepEqual(accepted, projection);
    assert.ok(Object.isFrozen(accepted.native.page.parameters));
    assert.notEqual(accepted, projection);
  }
  const inspection = inspectInteractionPage(fixture());
  assert.equal(inspection.coverage, "evaluated");
  assert.equal(inspection.partial, false);
  assert.equal(inspection.observations.length, 2);
  assert.deepEqual(
    inspection.observations[0].participants.map((p) => p.role),
    ["positive", "negative"],
  );
  assert.deepEqual(
    inspection.observations[1].participants.flatMap((p) =>
      p.atoms.map((a) => a.atomId),
    ),
    ["K", "Cl"],
  );
  assert.deepEqual(inspection.observations[0].analysis, fixture().analysis);
});

test("reuses owned pages while receiving changed copies and counting their full nested extent", () => {
  const input = fixture();
  input.native.page.parameters.padding = "x".repeat(550_000);
  const accepted = prepareInteractionPage(input);
  assert.equal(prepareInteractionPage(accepted), accepted);
  assert.equal(inspectInteractionPage(accepted).projection, accepted);

  const parameters = accepted.native.page.parameters;
  input.native.page.parameters = { left: parameters, right: parameters };
  assert.throws(() => prepareInteractionPage(input), { code: "input-limit" });
  assert.equal(accepted.native.page.parameters, parameters);

  const changed = structuredClone(accepted);
  changed.native.page.atom_source_indices.pop();
  Object.freeze(changed);
  assert.throws(() => prepareInteractionPage(changed), /source-map dimensions/);
});

test("distinguishes evaluated empty, unevaluated and partial pages including the last and zero-limit pages", () => {
  assert.equal(
    inspectInteractionPage(fixture("evaluated-empty")).coverage,
    "evaluated-empty",
  );
  assert.equal(
    inspectInteractionPage(fixture("unevaluated")).coverage,
    "unevaluated",
  );
  for (const id of ["first-page", "last-page", "zero-limit"]) {
    const inspection = inspectInteractionPage(fixture(id));
    assert.equal(inspection.coverage, "evaluated");
    assert.equal(inspection.partial, true);
  }
  assert.equal(
    inspectInteractionPage(fixture("last-page")).observations[0]
      .occurrenceIndex,
    1,
  );
  const pbc = prepareInteractionPage(fixture("periodic")).native.page;
  assert.deepEqual(pbc.image_vectors, [
    [0, 0, 0],
    [-1, 0, 0],
  ]);
});

test("admits a sparse native page on a large exact source axis within its separate budget", () => {
  const input = fixture();
  const { page, evaluationScope } = input.native;
  page.n_atoms = 8192;
  page.source_n_atoms = 8192;
  page.atom_source_indices = Array.from(
    { length: page.n_atoms },
    (_, i) => page.atom_source_indices[i] ?? i,
  );
  evaluationScope.universe_indices = Array.from(
    { length: page.n_atoms },
    (_, i) => i,
  );
  assert.deepEqual(prepareInteractionPage(input), input);
  const tooLarge = structuredClone(input);
  tooLarge.native.page.n_atoms++;
  tooLarge.native.page.source_n_atoms++;
  tooLarge.native.page.atom_source_indices.push(8192);
  assert.throws(() => prepareInteractionPage(tooLarge), /extent/);
  page.atom_source_indices.pop();
  assert.throws(() => prepareInteractionPage(input), /source-map dimensions/);
});

test("ionic limits show the original inclusive rule without implying verification", () => {
  const input = fixture();
  const describe = () =>
    describeInteractionLimits(prepareInteractionPage(input));
  assert.match(describe(), /Minimum distance ≤ 0\.4 nm.*float64/);
  const { parameters } = input.native.page;
  parameters.distance_threshold.value = 0.39999999999999997;
  assert.match(describe(), /0\.39999999999999997 nm/);
  parameters.distance_threshold.unit = "pm";
  assert.equal(describe(), null);
  parameters.distance_threshold.unit = "nm";
  parameters.distance_comparison = "strict";
  assert.equal(describe(), null);
  parameters.distance_comparison = "less_than_or_equal";
  delete parameters.cutoff_roundoff;
  assert.equal(describe(), null);
});

test("the bond and every water leg show the actual strict H–A and D–H–A limits", () => {
  const { cases } = JSON.parse(
    readFileSync(new URL("./data/molsysmt-participants.json", import.meta.url)),
  );
  for (const name of ["hydrogen-bonds", "one-water", "two-water-reverse"]) {
    const input = cases.find(({ id }) => id === name).projection;
    const describe = () =>
      describeInteractionLimits(prepareInteractionPage(input));
    const { parameters } = input.native.page;
    const leg = parameters.hbond_parameters ?? parameters;
    assert.equal(
      describe(),
      describeBakerHubbardCriteria(prepareInteractionPage(input)),
    );
    assert.match(
      describe(),
      /H–A < 0\.25 nm · D–H–A > 2\.0943951023931953 rad/,
    );
    assert.equal(
      describe().includes("each bridge leg"),
      name !== "hydrogen-bonds",
    );
    leg.angle_reference = "hydrogen_donor_acceptor";
    assert.equal(describe(), null);
    leg.angle_reference = "donor_hydrogen_acceptor";
    leg.comparisons = "inclusive";
    assert.equal(describe(), null);
    leg.comparisons = "strict";
    leg.angle_threshold.unit = "dimensionless";
    assert.equal(describe(), null);
    leg.angle_threshold.unit = "radians";
    leg.distance_threshold.value = 0;
    assert.equal(describe(), null);
  }
  const rings = cases.find(({ id }) => id === "rings-edge").projection;
  assert.equal(describeInteractionLimits(prepareInteractionPage(rings)), null);
});

test("prints only the declared least-squares aromatic criteria with their native units", () => {
  const { cases } = JSON.parse(
    readFileSync(new URL("./data/molsysmt-participants.json", import.meta.url)),
  );
  const { projection } = cases.find(({ id }) => id === "rings-edge");
  const description = (input) =>
    describeAromaticContactCriteria(prepareInteractionPage(input));
  assert.match(
    description(projection),
    /parallel or edge-to-face.*centroid distance ≤ 0.6 nm/,
  );
  const { parameters } = projection.native.page;
  parameters.geometry = ["parallel"];
  assert.equal(description(projection), null);
  parameters.geometry = "parallel";
  assert.match(description(projection), /π–π · parallel · /);
  parameters.distance_threshold.unit = "angstrom";
  assert.equal(description(projection), null);
  assert.equal(description(fixture()), null);
});

test("native navigation uses query offsets and exposes no adjacent offset for a zero-limit page", () => {
  for (const [id, previousOffset, nextOffset] of [
    ["first-page", null, 1],
    ["last-page", 0, null],
    ["zero-limit", null, null],
  ]) {
    const input = prepareInteractionPage(fixture(id));
    const range = getInteractionPageWindow(input);
    assert.equal(range.previousOffset, previousOffset);
    assert.equal(range.nextOffset, nextOffset);
    assert.equal(range.total, 2);
    assert.ok(Object.isFrozen(range));
  }
});

test("reports exact page states and reads measurements by occurrence ID, including a nonzero page", () => {
  for (const [id, status] of [
    ["observed", "observations"],
    ["last-page", "observations"],
    ["zero-limit", "window-empty"],
    ["evaluated-empty", "evaluated-empty"],
    ["unevaluated", "unevaluated"],
  ])
    assert.equal(
      getInteractionPageStatus(prepareInteractionPage(fixture(id))),
      status,
    );
  const page = prepareInteractionPage(fixture("last-page"));
  assert.equal(getInteractionObservationMeasurements(page, 0), null);
  const entries = getInteractionObservationMeasurements(page, 1);
  assert.deepEqual(
    entries.find((entry) => entry.field === "distance"),
    {
      field: "distance",
      value: page.native.page.measurements.distance[0],
      unit: "nm",
    },
  );
  assert.ok(Object.isFrozen(entries[0]) && Object.isFrozen(entries));
});

test("preserves the declared native atom query and refuses a false relation or malformed selection", () => {
  const input = fixture("last-page");
  const query = { mode: "within_selection", atomIndices: [1, 2] };
  assert.deepEqual(prepareInteractionPage({ ...input, query }).query, query);
  for (const invalid of [
    { ...query, atomIndices: [1, 1] },
    { ...query, atomIndices: [3] },
    { ...query, atomIndices: [0, 1] },
    { ...query, mode: "across_selection_boundary" },
    { ...query, mode: "unknown" },
  ]) {
    assert.throws(() => prepareInteractionPage({ ...input, query: invalid }), {
      code: "invalid-input",
    });
  }
});

test("retains producer attribution separately from the current reader and opaque quantity records", () => {
  const input = fixture();
  input.native.page.software.molsysmt = "historical-producer-version";
  input.reader.version = "different-reader-version";
  const inspection = inspectInteractionPage(input);
  assert.equal(
    inspection.projection.native.page.software.molsysmt,
    "historical-producer-version",
  );
  assert.equal(
    inspection.projection.reader.version,
    "different-reader-version",
  );
  assert.equal(inspection.quantities, "opaque");
  assert.deepEqual(
    inspection.projection.native.quantityRecords,
    input.native.quantityRecords,
  );
  assert.equal("distance" in inspection.observations[0], false);
  // No browser seal verification is claimed: this opaque mutation is retained.
  input.native.quantityRecords.distance.digest = "unverified-in-this-runtime";
  assert.equal(
    prepareInteractionPage(input).native.quantityRecords.distance.digest,
    "unverified-in-this-runtime",
  );
});

test("rejects stale internal context, ambiguous atoms, missing bindings and native map disagreements", () => {
  const mutations = [
    (x) => (x.analysis.generation = "old"),
    (x) => (x.document.analyses[0].parents[0].structure = "old-frame"),
    (x) => (x.correspondence.frames[0].structure = "old-frame"),
    (x) => x.correspondence.atoms.pop(),
    (x) => (x.correspondence.atoms[0].sourceIndex = 999),
    (x) => (x.correspondence.atoms[2].atomId = "Na"),
    (x) => (x.correspondence.authority = "guessed-from-indices"),
  ];
  for (const mutate of mutations) {
    const x = fixture();
    mutate(x);
    assert.throws(() => prepareInteractionPage(x));
  }
});

test("preserves the original quantity map text and refuses an inconsistent map", () => {
  const input = fixture();
  const text = JSON.stringify(input.native.quantityRecords, null, 2);
  input.native.quantityRecordsText = text;
  const restored = prepareInteractionPage(JSON.parse(JSON.stringify(input)));
  assert.equal(restored.native.quantityRecordsText, text);
  input.native.quantityRecordsText = '{"dista\\u006ece":null,' + text.slice(1);
  assert.throws(() => prepareInteractionPage(input), {
    code: "invalid-input",
    message: /Repeated field “distance” in the embedded record/,
  });
  input.native.quantityRecordsText = "{}";
  assert.throws(() => prepareInteractionPage(input), { code: "invalid-input" });
  input.native.quantityRecordsText = "[";
  assert.throws(() => prepareInteractionPage(input), { code: "invalid-input" });
});

test("rejects corrupted CSR/page/coverage/unit shapes before exposing an inspection", () => {
  const mutations = [
    (x) => (x.native.page.relation_participant_offsets[1] = 0),
    (x) => x.native.page.participant_atom_offsets.pop(),
    (x) => (x.native.page.relation_indices[0] = 99),
    (x) => (x.native.page.occurrence_indices[1] = 0),
    (x) => (x.native.page.evaluated_structure_indices = []),
    (x) => (x.native.page.next_offset = 2),
    (x) => x.native.page.measurements.distance.pop(),
    (x) => delete x.native.page.measure_units.distance,
    (x) => (x.native.quantityRecords.distance.manifest.field = "wrong-field"),
    (x) => (x.native.page.image_offsets = [0, 1, 2]),
    (x) => (x.native.page.limit = 257),
  ];
  for (const mutate of mutations) {
    const x = fixture();
    mutate(x);
    assert.throws(() => prepareInteractionPage(x));
  }
});

test("native participants remain variable-size role-bearing groups in a synthetic compound contract control", () => {
  const input = fixture("first-page");
  // Synthetic receiving control, not a claim of native compound detection.
  input.native.page.participant_atoms = [0, 2, 1];
  input.native.page.participant_atom_offsets = [0, 2, 3];
  const participants =
    inspectInteractionPage(input).observations[0].participants;
  assert.deepEqual(
    participants[0].atoms.map((a) => a.atomId),
    ["Na", "K"],
  );
  assert.equal(participants[1].role, "negative");
});

test("owns JSON without executing accessors or accepting nonfinite quantities", () => {
  let calls = 0;
  const unsafe = fixture();
  Object.defineProperty(unsafe, "reader", {
    get() {
      calls++;
      return {};
    },
    enumerable: true,
  });
  assert.throws(() => prepareInteractionPage(unsafe));
  assert.equal(calls, 0);
  const input = fixture();
  const accepted = prepareInteractionPage(input);
  input.correspondence.atoms[0].atomId = "changed";
  assert.equal(accepted.correspondence.atoms[0].atomId, "Na");
  input.native.page.measurements.distance[0] = Infinity;
  assert.throws(() => prepareInteractionPage(input));
});

test("interaction-page replacements preserve accepted data across failure and retire stale native pages", async () => {
  const gate = deferred();
  let slow = false;
  const controller = createInteractionPageController({
    instanceId: "native-page",
    prepare(input) {
      return slow ? gate.promise : input;
    },
  });
  const initial = await controller.replace(fixture());
  assert.equal(initial.status, "accepted");
  assert.equal((await controller.replace({})).status, "failed");
  assert.equal(controller.state.accepted, initial.snapshot);
  slow = true;
  const old = controller.replace(fixture("first-page"));
  const latest = controller.replace(fixture("evaluated-empty"));
  slow = false;
  gate.resolve(fixture("first-page"));
  assert.equal((await old).status, "superseded");
  const accepted = await latest;
  assert.equal(
    inspectInteractionPage(accepted.snapshot.document).coverage,
    "evaluated-empty",
  );
  assert.equal(accepted.snapshot.generation, 2);
  controller.dispose();
});
