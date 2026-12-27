import assert from "node:assert/strict";
import test from "node:test";
import {
  INPUT_LIMITS,
  SketcherError,
  prepareSuppliedMolecule,
  prepareSuppliedInteractionDocument,
  sameJsonValue,
  sameMolecularContext,
} from "../dist/index.js";
import { context, interaction, molecule } from "./fixtures.mjs";

function refuses(
  input,
  code = "invalid-input",
  prepare = prepareSuppliedMolecule,
) {
  assert.throws(
    () => prepare(input),
    (error) => error instanceof SketcherError && error.code === code,
  );
}

test("bounded JSON comparison ignores only object key order", () => {
  const a = { analysis: { id: "a  b", frame: 0 }, atoms: [17, 18, 17] };
  const b = { atoms: [17, 18, 17], analysis: { frame: 0, id: "a  b" } };
  assert(sameJsonValue(a, b));
  assert(!sameJsonValue(a, { ...b, atoms: [17, 17, 18] }));
  assert(!sameJsonValue(a, { ...b, atoms: [17, 18] }));
  assert(!sameJsonValue(a, { ...b, extra: null }));
  assert(!sameJsonValue(a, { ...b, analysis: { frame: 0, id: "a b" } }));
  assert(!sameJsonValue(JSON.stringify(a), JSON.stringify(b)));
  assert(!sameJsonValue(false, 0));
  assert(!sameJsonValue(JSON.parse('{"__proto__": 1}'), {}));
  assert(sameJsonValue(null, null));
  const unreadable = {
    get value() {
      assert.fail("unexpected read");
    },
  };
  for (const invalid of [undefined, NaN, Infinity, unreadable, [1, , 2]]) {
    assert.throws(() => sameJsonValue(invalid, invalid), {
      code: "invalid-input",
    });
  }
  assert.throws(
    () => sameJsonValue(null, "x".repeat(INPUT_LIMITS.maxTextLength + 1)),
    { code: "input-limit" },
  );
});

test("retains original bytes and explicit provider/semantic/display maps independently of ordering", () => {
  const input = molecule();
  input.provider.build = "synthetic-builder";
  const accepted = prepareSuppliedMolecule(input);
  assert.equal(accepted.provider.build, "synthetic-builder");
  assert.equal(accepted.original.data, "CO\n");
  assert.equal(accepted.atoms[0].id, "oxygen");
  assert.equal(accepted.depiction.atoms[0].atomId, "carbon");
  input.original.data = "changed";
  input.atoms.reverse();
  assert.equal(accepted.original.data, "CO\n");
  assert.equal(accepted.atoms[0].id, "oxygen");
  assert.throws(() => {
    accepted.depiction.atoms[0].x = 10;
  }, TypeError);
  assert.throws(() => {
    accepted.provider.options.changed = true;
  }, TypeError);
  input.provider.build = 123;
  refuses(input);
});

test("rejects broken identities, mappings and bond correspondence", () => {
  for (const mutate of [
    (x) => {
      x.atoms[1].id = x.atoms[0].id;
    },
    (x) => {
      x.atoms[1].providerIndex = x.atoms[0].providerIndex;
    },
    (x) => {
      x.bonds[0].atoms[0] = "absent";
    },
    (x) => {
      x.bonds[0].atoms[0] = "oxygen";
    },
    (x) => {
      x.depiction.atoms[0].atomId = "absent";
    },
    (x) => {
      x.depiction.atoms[0].atomId = "oxygen";
    },
    (x) => {
      x.depiction.atoms.pop();
    },
    (x) => {
      x.depiction.bonds.length = 0;
    },
    (x) => {
      x.depiction.bonds[0].bondId = "absent";
    },
    (x) => {
      x.depiction.bonds[0].atoms[0] = "oxygen";
    },
  ]) {
    const input = molecule();
    mutate(input);
    refuses(input);
  }
  const input = molecule();
  input.atoms.push({ ...input.atoms[0], id: "third", providerIndex: 2 });
  input.depiction.atoms.push({
    ...input.depiction.atoms[0],
    id: "display-third",
    atomId: "third",
  });
  input.depiction.bonds[0].atoms[1] = "display-third";
  refuses(input);
});

test("preserves repeated owner atom-map numbers on distinct atoms", () => {
  const input = molecule();
  input.atoms[0].atomMapNumber = 1234;
  input.atoms[1].atomMapNumber = 1234;
  const accepted = prepareSuppliedMolecule(input);
  assert.deepEqual(
    accepted.atoms.map(({ id, atomMapNumber }) => [id, atomMapNumber]),
    [
      ["oxygen", 1234],
      ["carbon", 1234],
    ],
  );
  for (const invalid of [0, -1, 1.5, "1234", Number.MAX_SAFE_INTEGER + 1]) {
    input.atoms[0].atomMapNumber = invalid;
    refuses(input);
  }
});

test("preserves the case of owner CIP descriptors on an exact double bond", () => {
  const input = molecule();
  input.bonds[0].assignedDoubleStereo = "Z";
  input.depiction.bonds[0].style = "double";
  input.depiction.bonds[0].atoms.reverse();
  for (const assignment of ["E", "Z", "e", "z"]) {
    input.bonds[0].assignedDoubleStereo = assignment;
    assert.equal(
      prepareSuppliedMolecule(input).bonds[0].assignedDoubleStereo,
      assignment,
    );
  }
  for (const mutate of [
    (candidate) => {
      candidate.bonds[0].assignedDoubleStereo = "cis";
    },
    (candidate) => {
      candidate.bonds[0].assignedDoubleStereo = undefined;
    },
    (candidate) => {
      candidate.depiction.bonds[0].style = "single";
    },
    (candidate) => {
      candidate.bonds[0].dativeFrom = "carbon";
    },
    (candidate) => {
      candidate.bonds[0].unknownDoubleStereo = true;
    },
    (candidate) => {
      candidate.bonds[0].unknownTetrahedralAtoms = ["carbon"];
    },
  ]) {
    const candidate = structuredClone(input);
    mutate(candidate);
    refuses(candidate);
  }
});

test("enhanced stereo groups retain their identities and require explicit distinct wedge origins", () => {
  const input = molecule();
  const atom = input.depiction.atoms[0];
  const drawing = input.depiction.bonds[0];
  drawing.style = "solid-wedge";
  drawing.from = atom.id;
  input.stereoGroups = [{ kind: "or", number: 7, atomIds: [atom.atomId] }];
  assert.deepEqual(
    prepareSuppliedMolecule(input).stereoGroups,
    input.stereoGroups,
  );
  for (const change of [
    (candidate) => {
      candidate.stereoGroups[0].number = 0;
    },
    (candidate) => {
      candidate.stereoGroups[0].atomIds = ["missing"];
    },
    (candidate) => {
      candidate.stereoGroups[0].atomIds.push(atom.atomId);
    },
    (candidate) => {
      delete candidate.stereoGroups[0].number;
    },
    (candidate) => {
      candidate.stereoGroups.push({ ...candidate.stereoGroups[0], number: 9 });
    },
    (candidate) => {
      candidate.depiction.bonds[0].style = "single";
      delete candidate.depiction.bonds[0].from;
    },
  ]) {
    const candidate = structuredClone(input);
    change(candidate);
    refuses(candidate);
  }
});

test("retains case-sensitive CIP descriptors at specified tetrahedral centers", () => {
  const input = molecule();
  const center = input.depiction.atoms[0];
  const atom = input.atoms.find(({ id }) => id === center.atomId);
  atom.assignedTetrahedralStereo = "s";
  input.depiction.bonds[0].style = "solid-wedge";
  input.depiction.bonds[0].from = center.id;
  input.stereoGroups = [{ kind: "absolute", atomIds: [atom.id] }];
  assert.equal(
    prepareSuppliedMolecule(input).atoms.find(({ id }) => id === atom.id)
      .assignedTetrahedralStereo,
    "s",
  );
  for (const kind of ["and", "or"]) {
    const candidate = structuredClone(input);
    candidate.stereoGroups[0] = { kind, number: 1, atomIds: [atom.id] };
    refuses(candidate);
  }
  delete input.stereoGroups;
  input.bonds[0].unknownTetrahedralAtoms = [atom.id];
  refuses(input);
  delete input.bonds[0].unknownTetrahedralAtoms;
  input.depiction.bonds[0].style = "single";
  delete input.depiction.bonds[0].from;
  refuses(input);
});

test("preserves explicit wedge origin across endpoint order and rejects missing direction", () => {
  const input = molecule();
  input.depiction.bonds[0].style = "solid-wedge";
  input.depiction.bonds[0].from = "display-o";
  const first = prepareSuppliedMolecule(input);
  input.depiction.bonds[0].atoms.reverse();
  assert.equal(
    prepareSuppliedMolecule(input).depiction.bonds[0].from,
    first.depiction.bonds[0].from,
  );
  delete input.depiction.bonds[0].from;
  refuses(input);
  input.depiction.bonds[0].from = "oxygen";
  refuses(input);
});

test("admits dative direction only when the same donor is an exact semantic and drawing endpoint", () => {
  const input = molecule();
  input.bonds[0].dativeFrom = "oxygen";
  Object.assign(input.depiction.bonds[0], {
    style: "dative",
    from: "display-o",
  });
  input.bonds[0].atoms.reverse();
  input.depiction.bonds[0].atoms.reverse();
  assert.equal(prepareSuppliedMolecule(input).bonds[0].dativeFrom, "oxygen");
  for (const mutate of [
    (value) => delete value.bonds[0].dativeFrom,
    (value) => (value.bonds[0].dativeFrom = "unknown-atom"),
    (value) => delete value.depiction.bonds[0].from,
    (value) => (value.depiction.bonds[0].from = "display-c"),
    (value) => (value.depiction.bonds[0].style = "single"),
    (value) => (value.depiction.bonds[0].style = "solid-wedge"),
  ]) {
    const candidate = structuredClone(input);
    mutate(candidate);
    refuses(candidate);
  }
});

test("reports unsupported schema, generated mappings and axis conventions explicitly", () => {
  let input = molecule();
  input.schemaVersion = 2;
  refuses(input, "unsupported-schema");
  input = molecule();
  input.depiction.atoms[0].origin = "generated";
  refuses(input, "unsupported-feature");
  input = molecule();
  input.depiction.axes = "reflected";
  refuses(input, "unsupported-feature");
  input = molecule();
  input.extraChemistry = {};
  refuses(input, "unsupported-feature");
});

test("keeps partial coverage distinct from complete preparation", () => {
  const input = molecule();
  input.depiction.coverage = {
    status: "partial",
    missing: ["stereo assignment"],
  };
  assert.deepEqual(
    prepareSuppliedMolecule(input).depiction.coverage,
    input.depiction.coverage,
  );
  input.depiction.coverage.missing = [];
  refuses(input);
  input.depiction.coverage = { status: "complete", missing: ["stereo"] };
  refuses(input);
});

test("bounds input and refuses cyclic, nonfinite, sparse, executable or accessor data", () => {
  let input = molecule();
  input.provider.options.cycle = input;
  refuses(input);
  input = molecule();
  input.depiction.atoms[0].x = NaN;
  refuses(input);
  input = molecule();
  input.atoms[0].formalCharge = 0.5;
  refuses(input);
  input = molecule();
  input.provider.options.callback = () => {};
  refuses(input);
  input = molecule();
  input.provider.options.array = new Array(1);
  refuses(input);
  input = molecule();
  input.provider.options.date = new Date();
  refuses(input);
  input = molecule();
  let called = false;
  Object.defineProperty(input.provider.options, "secret", {
    enumerable: true,
    get() {
      called = true;
      return "x";
    },
  });
  refuses(input);
  assert.equal(called, false);
  input = molecule();
  input.original.data = "x".repeat(INPUT_LIMITS.maxTextLength + 1);
  refuses(input, "input-limit");
  input = molecule();
  let nested = input.provider.options;
  for (let i = 0; i < 40; i++) {
    nested.next = {};
    nested = nested.next;
  }
  refuses(input, "input-limit");
});

test("does not change prototypes when copying a JSON __proto__ key", () => {
  const input = molecule();
  input.provider.options = JSON.parse('{"__proto__":{"polluted":true}}');
  const prepared = prepareSuppliedMolecule(input);
  assert.equal(
    Object.getPrototypeOf(prepared.provider.options),
    Object.prototype,
  );
  assert.equal(prepared.provider.options.polluted, undefined);
  assert.equal(prepared.provider.options.__proto__.polluted, true);
});

test("accepts independently referenced molecular parents and native analyses in both modes", () => {
  for (const mode of ["ligand-centered", "interface-centered"]) {
    const input = interaction(mode);
    const prepared = prepareSuppliedInteractionDocument(input);
    assert.deepEqual(prepared.analyses, input.analyses);
    assert.equal(prepared.parents.length, 2);
    input.parents[0].structure = "changed";
    assert.equal(prepared.parents[0].structure, "0");
    assert.throws(() => {
      prepared.analyses[0].result.generation = "4";
    }, TypeError);
  }
});

test("refuses duplicate, missing and stale analysis parents without matching labels", () => {
  for (const mutate of [
    (x) => {
      x.parents.push(structuredClone(x.parents[0]));
    },
    (x) => {
      x.analyses[0].parents[0].structure = "1";
    },
    (x) => {
      x.analyses[0].parents[0].preparation.generation = "2";
    },
    (x) => {
      x.analyses[0].parents[0].molecule.owner = "another-source";
    },
    (x) => {
      x.analyses[0].parents.push(structuredClone(x.analyses[0].parents[0]));
    },
    (x) => {
      x.analyses.push(structuredClone(x.analyses[0]));
    },
  ]) {
    const input = interaction();
    mutate(input);
    refuses(input, "invalid-input", prepareSuppliedInteractionDocument);
  }
});

test("molecular context equality includes owner, generation, state, structure and preparation", () => {
  const original = context();
  assert.equal(sameMolecularContext(original, structuredClone(original)), true);
  for (const mutate of [
    (x) => {
      x.molecule.owner = "other";
    },
    (x) => {
      x.molecule.generation = "2";
    },
    (x) => {
      x.chemicalState = "other";
    },
    (x) => {
      x.structure = "1";
    },
    (x) => {
      x.preparation.generation = "2";
    },
  ]) {
    const next = structuredClone(original);
    mutate(next);
    assert.equal(sameMolecularContext(original, next), false);
  }
});
