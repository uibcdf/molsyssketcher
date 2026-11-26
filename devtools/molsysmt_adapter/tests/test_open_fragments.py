"""Receive the exact deposited owner controls through the built public module."""

import base64
import hashlib
import json
import os
import subprocess
from pathlib import Path

import pytest

from devtools.molsysmt_adapter.open_fragments import _receive_archive, make_example

ROOT = Path(__file__).resolve().parents[3]


def test_fragment_bundle_rejects_unreviewed_bytes(tmp_path):
    wrong = tmp_path / "wrong.zip"
    wrong.write_bytes(b"unreviewed")
    with pytest.raises(ValueError, match="frozen MolSysMT"):
        _receive_archive(wrong)


def test_deposited_open_fragments_and_native_empty_scope(tmp_path):
    archive = os.environ.get("MOLSYSSKETCHER_1BRS_ARCHIVE")
    if not archive:
        pytest.skip("Supply the frozen MolSysMT #662 ZIP with MOLSYSSKETCHER_1BRS_ARCHIVE.")
    fixture = make_example(archive, tmp_path)
    diagram = fixture["document"]
    page = diagram["page"]["native"]["page"]
    assert page["total_count"] == 0 and page["evaluated_structure_indices"] == [0]
    assert page["method"] == "molsysmt.structure.get_contacts"
    assert page["atom_source_indices"] == [294, 295, 296, 297, 2918, 2919, 2920, 2921]
    for parent, indices in zip(diagram["parents"], ([297, 305], [2984, 2990]), strict=True):
        document = parent["molecule"]
        assert len(document["atoms"]) == 4 and len(document["bonds"]) == 3
        assert [atom["hydrogenCount"] for atom in document["atoms"]] == [1, 2, 0, 0]
        assert [atom["formalCharge"] for atom in document["atoms"]] == [0] * 4
        assert (
            hashlib.sha256(base64.b64decode(document["original"]["data"])).hexdigest()
            == (document["original"]["source"]["generation"])
        )
        assert [
            cut["sourceBondIndex"] for cut in document["depiction"]["covalentContinuations"]["cuts"]
        ] == indices
    path = tmp_path / "native.json"
    path.write_text(json.dumps(diagram), encoding="utf-8")
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildInteractionDiagramScene, prepareInteractionDiagram, inspectInteractionDiagram } from "./dist/index.js";
const diagram = JSON.parse(readFileSync(process.argv[1]));
const scene = buildInteractionDiagramScene(diagram,
    (text,size)=>({x:0,y:-size,width:text.length*size/2,height:size}),
    { instanceId: "native-1brs", generation: 1 });
const info = inspectInteractionDiagram(scene);
assert.equal(info.pagination.status, "evaluated-empty");
assert.deepEqual(info.depictions.map((d)=>d.covalentContinuations.cuts.length), [2,2]);
assert.equal(scene.incidences.length, 0);
for (const mutate of [
  f => { f.source.id = "historical-1BRS"; },
  f => { f.source.generation = "foreign-revision"; },
  f => { f.sourceStructureIndex = 1; },
  f => { f.sourceChemicalStateIndex = 1; },
  f => { f.retainedAtoms[0].sourceIndex = 80; },
  f => { f.cuts[0].external.sourceIndex = scene.document.page.native.page.source_n_atoms; },
]) {
  const altered = structuredClone(diagram);
  mutate(altered.parents[0].molecule.depiction.covalentContinuations);
  assert.throws(() => prepareInteractionDiagram(altered), /exact native source/);
}
""",
            str(path),
        ],
        cwd=ROOT,
        check=True,
    )
