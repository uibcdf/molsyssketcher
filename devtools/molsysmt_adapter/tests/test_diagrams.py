"""Actual source-native observations joined to verified source-atom depictions."""

import copy
import json
import subprocess
from pathlib import Path

import pytest
import pyunitwizard as puw
from rdkit import Chem

from devtools.molsysmt_adapter import project_interactions, verify_quantity_records
from devtools.molsysmt_adapter.diagram_corpus import OUTPUT, generate
from devtools.molsysmt_adapter.participant_corpus import hydrogen_bonds

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def corpus():
    return generate()


def test_actual_fragment_atom_map_labels_and_native_bindings_are_bijective(corpus):
    assert len(corpus["cases"]) == 9
    assert sum(len(c["input"]["parents"]) for c in corpus["cases"]) == 26
    for case in corpus["cases"]:
        diagram = case["input"]
        for parent, reference in zip(diagram["parents"], case["references"]):
            molecule = parent["molecule"]
            parser = Chem.SmilesParserParams()
            parser.removeHs = False
            parsed = Chem.MolFromSmiles(molecule["original"]["data"], parser)
            mapping = {a.GetIdx(): a.GetAtomMapNum() - 1 for a in parsed.GetAtoms()}
            bindings = [
                b
                for b in diagram["page"]["correspondence"]["atoms"]
                if b["parentIndex"] == parent["parentIndex"]
            ]
            assert len(bindings) == len(molecule["atoms"])
            for atom in molecule["atoms"]:
                binding = next(b for b in bindings if b["atomId"] == atom["id"])
                assert binding["index"] == mapping[atom["providerIndex"]] == binding["sourceIndex"]
            assert set(mapping.values()) == set(reference["sourceAtoms"])
            assert (
                molecule["context"] == diagram["page"]["document"]["parents"][parent["parentIndex"]]
            )


def test_actual_chemistry_survives_fragment_parser_and_original_layout_preparation(corpus):
    for case in corpus["cases"]:
        for parent, reference in zip(case["input"]["parents"], case["references"]):
            molecule = Chem.MolFromMolBlock(reference["molBlock"], removeHs=False)
            assert molecule is not None
            assert molecule.GetNumAtoms() == len(parent["molecule"]["atoms"])
            for atom in molecule.GetAtoms():
                atom.SetAtomMapNum(0)
            assert Chem.MolToSmiles(molecule, isomericSmiles=True) == reference["referenceSmiles"]


def test_fresh_and_recorded_diagrams_cross_built_atomic_contract_and_scene(corpus, tmp_path):
    for data in (corpus, json.loads(OUTPUT.read_text())):
        for case in data["cases"]:
            native = case["input"]["page"]["native"]
            verify_quantity_records(native["page"], native["quantityRecords"])
        path = tmp_path / "diagrams.json"
        path.write_text(json.dumps(data, allow_nan=False))
        subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {prepareInteractionDiagram, prepareInteractionDiagramSnapshot,
        buildInteractionDiagramScene, inspectInteractionDiagram} from './dist/index.js';
const measure=(t,s)=>({x:0,y:-s,width:t.length*s*.55,height:s});
for(const c of JSON.parse(fs.readFileSync(process.argv[1])).cases) {
  const scene=buildInteractionDiagramScene(prepareInteractionDiagram(c.input),
    measure,{instanceId:'fresh',generation:1});
  const saved=prepareInteractionDiagramSnapshot({schemaVersion:1,
    kind:'interaction-diagram-snapshot',coordinateSystem:'nonphysical-drawing-units',
    routingAlgorithm:scene.routing.algorithm,document:scene.document,
    pins:scene.pins,presentation:scene.presentation});
  const received=prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved)));
  const reopened=buildInteractionDiagramScene(received.document,measure,
    {instanceId:'fresh-reopened',generation:2},received.pins,received.presentation);
  const indices=c.input.page.native.page.occurrence_indices.slice(-1);
  const filtered=buildInteractionDiagramScene(c.input,measure,
    {instanceId:'fresh-filter',generation:3},[],{collapsedParents:[]},{occurrenceIndices:indices});
  const info=inspectInteractionDiagram(filtered);
  assert.deepEqual(info.display.visibleOccurrenceIndices,indices);
  assert.deepEqual(info.quantities.records,c.input.page.native.quantityRecords);
  assert.deepEqual(info.quantities.measureUnits,c.input.page.native.page.measure_units);
  assert.deepEqual(info.parameters,c.input.page.native.page.parameters);
  assert.deepEqual(info.observations.flatMap(o=>o.participants.map(p=>p.role)),c.input.page.native.page.participant_roles);
  assert.deepEqual(filtered.document,c.input);
  assert.deepEqual(reopened.document,c.input);
  assert.deepEqual(reopened.document.page.native,c.input.page.native);
  assert.deepEqual(reopened.incidences.map(i=>i.member.role),scene.incidences.map(i=>i.member.role));
}
""",
                str(path),
            ],
            cwd=ROOT,
            check=True,
            capture_output=True,
        )


def test_nondefault_policy_survives_full_native_to_depiction_composition():
    with puw.context(standard_units=["angstrom", "degrees", "ps", "e"]):
        before = puw.configure.report()
        data = generate()
        for case in data["cases"]:
            native = case["input"]["page"]["native"]
            verify_quantity_records(native["page"], native["quantityRecords"])
            assert all(
                p["molecule"]["provider"]["options"]["drawingCoordinates"] == "nonphysical"
                for p in case["input"]["parents"]
            )
        after = puw.configure.report()
        assert (
            before["standard_units"] == after["standard_units"]
            and before["provenance"] == after["provenance"]
        )


def test_actual_last_native_page_stays_partial_in_the_public_diagram_scene(corpus, tmp_path):
    diagram = copy.deepcopy(
        next(c["input"] for c in corpus["cases"] if c["id"] == "hydrogen-bonds-interface-centered")
    )
    analysis, _ = hydrogen_bonds()
    page = diagram["page"]
    diagram["page"] = project_interactions(
        analysis,
        {
            "document": page["document"],
            "analysis": page["analysis"],
            "correspondence": page["correspondence"],
            "structureIndex": 0,
            "offset": 1,
            "limit": 1,
        },
    )
    assert diagram["page"]["native"]["page"]["occurrence_indices"] == [1]
    path = tmp_path / "partial.json"
    path.write_text(json.dumps(diagram, allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {buildInteractionDiagramScene,prepareInteractionDiagramSnapshot,inspectInteractionDiagram} from './dist/index.js';
const input=JSON.parse(fs.readFileSync(process.argv[1]));
const measure=(t,n)=>({x:0,y:-n,width:t.length*n*.55,height:n});
const s=buildInteractionDiagramScene(input,measure,{instanceId:'partial',generation:1});
const saved=prepareInteractionDiagramSnapshot({schemaVersion:1,
  kind:'interaction-diagram-snapshot',coordinateSystem:'nonphysical-drawing-units',
  routingAlgorithm:s.routing.algorithm,document:s.document,pins:s.pins,presentation:s.presentation});
const received=prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved)));
const reopened=buildInteractionDiagramScene(received.document,measure,
  {instanceId:'partial-reopened',generation:2},received.pins,received.presentation);
assert.deepEqual(reopened.document,input);
assert.equal(reopened.topology.partial,true);
assert.equal(reopened.observations.length,1);
assert.equal(reopened.observations[0].occurrenceIndex,1);
assert.ok(reopened.header[0].text.includes('partial page'));
const hidden=buildInteractionDiagramScene(input,measure,{instanceId:'partial-filter',generation:3},
  [],{collapsedParents:[]},{occurrenceIndices:[]});
const info=inspectInteractionDiagram(hidden);
assert.equal(info.partial,true);
assert.equal(info.coverage,'evaluated');
assert.equal(info.display.status,'filtered-empty');
assert.deepEqual(info.display.hiddenOccurrenceIndices,[1]);
assert.equal(info.pagination.offset,1);
assert.equal(info.pagination.total,2);
assert.equal(info.pagination.nextOffset,null);
assert.deepEqual(info.quantities.records,input.page.native.quantityRecords);
""",
            str(path),
        ],
        cwd=ROOT,
        check=True,
        capture_output=True,
    )
