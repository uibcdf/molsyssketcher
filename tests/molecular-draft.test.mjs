import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyMolecularDraftEdit,
  prepareMolecularDraftGraph,
} from "../dist/index.js";

const atom = (id, element = "C") => ({
  id,
  element,
  isotope: null,
  formalCharge: 0,
});
const bond = (id, first, second) => ({ id, atoms: [first, second], order: 1 });

test("terminal replacement is atomic and requires fresh identities", () => {
  const source = {
    atoms: [atom("a"), atom("b"), atom("c", "O")],
    bonds: [bond("ab", "a", "b"), bond("bc", "b", "c")],
  };
  const edit = {
    kind: "replace-terminal-atom",
    atomId: "c",
    atom: atom("d", "N"),
    bondId: "bd",
  };
  assert.deepEqual(applyMolecularDraftEdit(source, edit), {
    atoms: [atom("a"), atom("b"), atom("d", "N")],
    bonds: [bond("ab", "a", "b"), bond("bd", "b", "d")],
  });
  for (const invalid of [
    { atomId: "b" },
    { atomId: "missing" },
    { atom: atom("c", "N") },
    { bondId: "bc" },
  ])
    assert.throws(() =>
      applyMolecularDraftEdit(source, { ...edit, ...invalid }),
    );
  source.bonds[1].order = 2;
  assert.throws(() => applyMolecularDraftEdit(source, edit), /single bond/u);
  assert.equal(source.atoms[2].element, "O");
});

test("draft edits keep surviving identities and delete incident bonds atomically", () => {
  const source = {
    atoms: [atom("left"), atom("middle"), atom("right", "O")],
    bonds: [bond("first", "left", "middle"), bond("second", "middle", "right")],
  };
  const original = prepareMolecularDraftGraph(source);
  source.atoms[0].id = "changed outside the draft";
  assert.equal(original.atoms[0].id, "left");
  assert(Object.isFrozen(original.bonds[0].atoms));

  const reduced = applyMolecularDraftEdit(original, {
    kind: "remove-atom",
    atomId: "left",
  });
  assert.deepEqual(reduced.atoms, original.atoms.slice(1));
  assert.deepEqual(reduced.bonds, original.bonds.slice(1));
  const unsaturated = applyMolecularDraftEdit(reduced, {
    kind: "set-bond-order",
    bondId: "second",
    order: 2,
  });
  assert.deepEqual(unsaturated.bonds, [{ ...reduced.bonds[0], order: 2 }]);
  assert.equal(
    applyMolecularDraftEdit(unsaturated, {
      kind: "set-bond-order",
      bondId: "second",
      order: 2,
    }),
    unsaturated,
  );
  const disconnected = applyMolecularDraftEdit(unsaturated, {
    kind: "remove-bond",
    bondId: "second",
  });
  assert.deepEqual(disconnected, { atoms: reduced.atoms, bonds: [] });
  assert.equal(original.bonds.length, 2);
});

test("a draft can be assembled from declarations before chemical validation", () => {
  const empty = prepareMolecularDraftGraph({ atoms: [], bonds: [] });
  const oxygen = { ...atom("o", "O"), isotope: 18, formalCharge: -1 };
  const first = applyMolecularDraftEdit(empty, {
    kind: "add-atom",
    atom: oxygen,
  });
  const second = applyMolecularDraftEdit(first, {
    kind: "add-atom",
    atom: atom("c"),
  });
  const attached = applyMolecularDraftEdit(second, {
    kind: "add-bond",
    bond: bond("oc", "o", "c"),
  });
  assert.deepEqual(attached, {
    atoms: [oxygen, atom("c")],
    bonds: [bond("oc", "o", "c")],
  });
  assert(Object.isFrozen(attached.atoms[0]));
  assert.deepEqual(empty, { atoms: [], bonds: [] });
});

test("refused draft edits preserve the accepted graph and avoid reading accessors", () => {
  const accepted = prepareMolecularDraftGraph({
    atoms: [atom("a"), atom("b")],
    bonds: [bond("ab", "a", "b")],
  });
  const previous = JSON.stringify(accepted);
  for (const edit of [
    { kind: "add-atom", atom: atom("a") },
    { kind: "add-bond", bond: bond("new", "b", "a") },
    { kind: "add-bond", bond: bond("new", "a", "missing") },
    { kind: "add-bond", bond: bond("loop", "a", "a") },
    { kind: "remove-atom", atomId: "missing" },
    { kind: "remove-bond", bondId: "missing" },
    { kind: "set-bond-order", bondId: "ab", order: 4 },
  ]) {
    assert.throws(() => applyMolecularDraftEdit(accepted, edit), {
      code: "invalid-input",
    });
    assert.equal(JSON.stringify(accepted), previous);
  }
  let getterCalls = 0;
  const unsafe = {
    kind: "remove-atom",
    get atomId() {
      getterCalls++;
      return "a";
    },
  };
  assert.throws(() => applyMolecularDraftEdit(accepted, unsafe), {
    code: "invalid-input",
  });
  assert.equal(getterCalls, 0);
  assert.throws(
    () => applyMolecularDraftEdit(accepted, { kind: "assign-stereo" }),
    { code: "unsupported-feature" },
  );
  assert.equal(JSON.stringify(accepted), previous);
});
