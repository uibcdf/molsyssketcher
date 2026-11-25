import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  prepareSuppliedMolecule,
  MolecularSvgView,
  buildMolecularScene,
  hitTestMolecularScene,
} from "../dist/index.js";
const root = resolve(import.meta.dirname, ".."),
  source = join(root, "examples/data/bts-source.json"),
  prepared = join(root, "examples/data/bts-prepared.json");
const pointer = "/rcsb_chem_comp_descriptor/SMILES_stereo";
const stage = (
  out,
  input = prepared,
  capture = source,
  path = pointer,
  installedPrefix,
) =>
  spawnSync(
    process.execPath,
    [
      join(root, "devtools/stage-molecular-example.mjs"),
      out,
      input,
      capture,
      path,
    ],
    {
      encoding: "utf8",
      timeout: 30000,
      env: {
        ...process.env,
        MOLSYSSKETCHER_INSTALLED_PREFIX: installedPrefix ?? "",
      },
    },
  );

test("BTS handoff binds the retained declaration to a complete mapped preparation and relocatable asset manifest", () => {
  const temp = mkdtempSync(join(tmpdir(), "mss-handoff-"));
  try {
    const site = join(temp, "site"),
      run = stage(site);
    assert.equal(run.status, 0, run.stderr);
    const original = readFileSync(source),
      doc = prepareSuppliedMolecule(
        JSON.parse(readFileSync(join(site, "document.json"))),
      );
    assert.equal(
      typeof MolecularSvgView.prototype.inspectSelection,
      "function",
    );
    assert.equal(doc.atoms.length, 17);
    assert.equal(doc.bonds.length, 18);
    assert.equal(
      doc.original.data,
      JSON.parse(original).rcsb_chem_comp_descriptor.SMILES_stereo,
    );
    assert.deepEqual(readFileSync(join(site, "source.json")), original);
    const binding = JSON.parse(readFileSync(join(site, "binding.json")));
    assert.equal(
      binding.sourceSha256,
      createHash("sha256").update(original).digest("hex"),
    );
    assert.deepEqual(binding.sourceReference, doc.original.source);
    const manifest = JSON.parse(
      readFileSync(join(site, "handoff-manifest.json")),
    );
    for (const f of manifest.files)
      assert.equal(
        createHash("sha256")
          .update(readFileSync(join(site, f.path)))
          .digest("hex"),
        f.sha256,
      );
    assert.ok(manifest.files.some((f) => f.path === manifest.module));
    assert.ok(
      readFileSync(join(site, "app.mjs"), "utf8").includes(
        "./assets/share/molsyssketcher/dist/index.js",
      ),
    );
    assert.deepEqual(
      doc.depiction.atoms.map((a) => a.atomId).sort(),
      doc.atoms.map((a) => a.id).sort(),
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("mismatched source fields and existing destinations refuse without replacing accepted caller outputs", () => {
  const temp = mkdtempSync(join(tmpdir(), "mss-handoff-refusal-"));
  try {
    for (const path of [
      "/missing",
      "/chem_comp/id",
      "/__proto__/polluted",
      "bad-pointer",
      "/bad~3",
    ]) {
      const site = join(temp, "bad");
      assert.notEqual(stage(site, prepared, source, path).status, 0);
      assert.equal(existsSync(site), false);
    }
    const occupied = join(temp, "occupied");
    writeFileSync(occupied, "preserve");
    assert.notEqual(stage(occupied).status, 0);
    assert.equal(readFileSync(occupied, "utf8"), "preserve");
    const otherCapture = join(temp, "other-source.json");
    const changed = JSON.parse(readFileSync(source));
    changed.chem_comp.name = "A different retained record with the same SMILES";
    writeFileSync(otherCapture, JSON.stringify(changed));
    const refused = join(temp, "different-capture");
    assert.notEqual(stage(refused, prepared, otherCapture).status, 0);
    assert.equal(existsSync(refused), false);
    const site = join(temp, "site");
    assert.equal(stage(site).status, 0);
    writeFileSync(join(site, "app.mjs"), "tampered");
    const result = spawnSync(process.execPath, [join(site, "server.mjs")], {
      encoding: "utf8",
      timeout: 10000,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /digest mismatch/);
    assert.ok(!result.stdout.includes('"ready":true'));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("example staging preserves installed resource bytes and rejects a changed module", () => {
  const temp = mkdtempSync(join(tmpdir(), "mss-installed-handoff-"));
  try {
    const initial = join(temp, "initial");
    const staged = stage(initial);
    assert.equal(staged.status, 0, staged.stderr);
    const prefix = join(initial, "assets"),
      target = join(temp, "copy");
    const receive = (out) => stage(out, prepared, source, pointer, prefix);
    const accepted = receive(target);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.deepEqual(
      readFileSync(join(target, "handoff-manifest.json")),
      readFileSync(join(initial, "handoff-manifest.json")),
    );
    writeFileSync(
      join(prefix, "share/molsyssketcher/dist/index.js"),
      "changed",
    );
    const bad = join(temp, "bad"),
      refused = receive(bad);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /Installed resource digest mismatch/);
    assert.equal(existsSync(bad), false);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("actual scene hits expose the declared ScenePick fields for atom and bond events", () => {
  const document = JSON.parse(readFileSync(prepared)).document;
  const scene = buildMolecularScene(
    document,
    (t, s) => ({ x: 0, y: -s, width: t.length * s * 0.5, height: s }),
    { instanceId: "event-shape", generation: 1 },
  );
  const atom = scene.atoms[0],
    bond = scene.bonds[0],
    a = scene.atoms.find((a) => a.displayId === bond.atoms[0]),
    b = scene.atoms.find((a) => a.displayId === bond.atoms[1]);
  for (const [point, kind] of [
    [atom.position, "atom"],
    [
      {
        x: (a.position.x + b.position.x) / 2,
        y: (a.position.y + b.position.y) / 2,
      },
      "bond",
    ],
  ]) {
    const pick = hitTestMolecularScene(scene, point);
    assert.equal(pick.kind, kind);
    assert.deepEqual(
      Object.keys(pick).sort(),
      [
        "kind",
        "semanticId",
        "displayId",
        "instanceId",
        "documentId",
        "sceneGeneration",
        "depictionGeneration",
        "context",
      ].sort(),
    );
  }
});

test("the interaction gallery stages the same mapped native sources and rejects unsupported server profiles", () => {
  const temp = mkdtempSync(join(tmpdir(), "mss-interaction-site-"));
  try {
    const site = join(temp, "site");
    const result = spawnSync(
      process.execPath,
      [join(root, "devtools/stage-interaction-example.mjs"), site],
      { encoding: "utf8", timeout: 30000 },
    );
    assert.equal(result.status, 0, result.stderr);
    const manifest = JSON.parse(
      readFileSync(join(site, "handoff-manifest.json")),
    );
    assert.equal(manifest.kind, "interaction-navigation-example");
    for (const file of manifest.files)
      assert.equal(
        createHash("sha256")
          .update(readFileSync(join(site, file.path)))
          .digest("hex"),
        file.sha256,
      );
    assert.deepEqual(
      readFileSync(join(site, "diagrams.json")),
      readFileSync(join(root, "tests/data/interaction-diagrams.json")),
    );
    assert.deepEqual(
      readFileSync(join(site, "real-interface.json")),
      readFileSync(join(root, "tests/data/real-interface.json")),
    );
    const html = readFileSync(join(site, "index.html"), "utf8");
    const script = readFileSync(join(site, "app.mjs"), "utf8");
    assert.ok(script.includes("./assets/share/molsyssketcher/dist/index.js"));
    assert.ok(script.includes('"./diagrams.json"'));
    assert.ok(html.includes('src="./app.mjs"'));
    assert.ok(!html.includes('<script type="module">'));
    assert.ok(!html.includes('href="/"'));
    assert.notEqual(
      spawnSync(
        process.execPath,
        [join(root, "devtools/stage-interaction-example.mjs"), site],
        { encoding: "utf8", timeout: 30000 },
      ).status,
      0,
    );
    manifest.kind = "unsupported-site";
    writeFileSync(
      join(site, "handoff-manifest.json"),
      JSON.stringify(manifest),
    );
    const refused = spawnSync(process.execPath, [join(site, "server.mjs")], {
      encoding: "utf8",
      timeout: 10000,
    });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /finite staged 2D example manifest/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
