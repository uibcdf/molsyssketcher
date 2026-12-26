import assert from "node:assert/strict";
import test from "node:test";
import { checkCatalogue } from "../examples/system-catalogue.mjs";
import { requestQt } from "../examples/workspace-provider.mjs";

const digest = "a".repeat(64);
const row = {
  analysis: { owner: "MolSysMT", id: "sample", generation: digest },
  nAtoms: 3,
  nStructures: 2,
};
const result = {
  kind: "h5msm-analysis-inventory",
  schemaVersion: 1,
  fileSha256: digest,
  interactionLayer: "named",
  analyses: [row],
  reader: { name: "MolSysMT", version: "example" },
};

test("analysis names follow the Python code point limit and retain significant spaces", () => {
  const named = (id) => ({ ...row, analysis: { ...row.analysis, id } });
  checkCatalogue(
    {
      ...result,
      analyses: [
        named("salt bridge"),
        named("salt  bridge"),
        named("𝛼".repeat(256)),
      ],
    },
    digest,
  );
  assert.throws(
    () =>
      checkCatalogue({ ...result, analyses: [named("𝛼".repeat(257))] }, digest),
    /invalid-catalogue/,
  );
});

test("a catalogue belongs to one file and gives each analysis its own exact name", () => {
  checkCatalogue(result, digest);
  assert.throws(() => checkCatalogue(result, "b".repeat(64)));
  for (const patch of [
    { schemaVersion: 2 },
    { reader: null },
    { kind: "other" },
    { analyses: [] },
    { analyses: [row, row] },
    { interactionLayer: "empty" },
    { analyses: [{ ...row, nAtoms: false }] },
    { analyses: [{ ...row, nStructures: -1 }] },
    {
      analyses: [
        { ...row, analysis: { ...row.analysis, generation: "b".repeat(64) } },
      ],
    },
    { analyses: [{ ...row, analysis: { ...row.analysis, owner: "other" } }] },
    { analyses: [{ ...row, analysis: { ...row.analysis, id: "   " } }] },
  ])
    assert.throws(() => checkCatalogue({ ...result, ...patch }, digest));
  for (const interactionLayer of ["empty", "absent"])
    checkCatalogue({ ...result, interactionLayer, analyses: [] }, digest);
});

test("a canceled Qt job disconnects and a delayed channel cannot launch a retired job", async () => {
  const calls = [];
  const subscribers = new Set();
  const channel = Promise.resolve({
    prepared: {
      connect: (fn) => subscribers.add(fn),
      disconnect: (fn) => subscribers.delete(fn),
    },
    inspectSystem: (key) => calls.push(key),
    cancel: (key) => calls.push("cancel " + key),
  });
  const early = new AbortController();
  const first = requestQt(channel, "inspectSystem", "early", "", early.signal);
  early.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.deepEqual(calls, []);
  const active = new AbortController();
  const second = requestQt(
    channel,
    "inspectSystem",
    "active",
    "",
    active.signal,
  );
  await channel;
  assert.equal(subscribers.size, 1);
  for (const callback of subscribers) callback("early", "{}");
  assert.equal(subscribers.size, 1);
  active.abort();
  await assert.rejects(second, { name: "AbortError" });
  assert.equal(subscribers.size, 0);
  assert.deepEqual(calls, ["active", "cancel active"]);
});
