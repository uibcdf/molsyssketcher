"""Receive the completed BindingMT quantities and exact built public file contract."""

import json
import subprocess
from pathlib import Path

import pytest
import pyunitwizard as puw

from devtools.molsysmt_adapter.interface_surface import AREA_FIELD, SOURCE, generate

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def received():
    if not SOURCE.is_file():
        pytest.skip("The exact four-ion source from the sibling BindingMT checkout is required.")
    pytest.importorskip("bindingmt")
    return generate()


def test_owner_quantities_and_contact_footprint_remain_distinct(received):
    import bindingmt as bmt

    for frame, item in enumerate(received["cases"]):
        bundle = item["atomLayers"]
        surface = bundle["surface"]
        reloaded = bmt.BindingInterface(surface["record"], experimental=True)
        assert reloaded.to_dict() == surface["record"]
        probe = reloaded.surface_calculation["probe_radius"]
        quantity = puw.QuantityRecord.from_dict(probe).to_quantity(
            field="bindingmt.burial.probe_radius", unit="nm", form="pint"
        )
        assert float(puw.get_value(quantity, to_unit="nm")) == 0.14
        assert surface["spherePoints"] == 240
        expected = [0.4019810742733878, 0.5091500673856637] if frame < 2 else [0, 0]
        assert surface["sourceStructureIndex"] == frame
        assert surface["chemicalStateIndex"] == [0, 1, 1][frame]
        assert [side["sourceAtomIndices"] for side in surface["sides"]] == [
            [[1], [0]],
            [[2], [3]],
            [[2], [3]],
        ][frame]
        assert [side["areaNm2"] for side in surface["sides"]] == pytest.approx(expected)
        assert item["candidateSourceAtoms"] == [[1], [2], [2]][frame]
        assert item["observedFootprint"] == [[1], [2], []][frame]
        native_contact = bmt.BindingInterface(
            item["contactRecord"], experimental=True
        ).contact_calculation
        assert native_contact["local_pairs"] == [[[1, 0]], [[2, 3]], []][frame]
        for side, layer in zip(surface["sides"], bundle["layers"], strict=True):
            (row,) = layer["layer"]["atoms"]
            assert row["status"] == "present"
            quantity = puw.QuantityRecord.from_dict(
                layer["layer"]["quantity"]["record"]
            ).to_quantity(field=AREA_FIELD, unit="nm**2", form="pint")
            (value,) = puw.get_value(quantity, to_unit="nm**2")
            assert value == side["areaNm2"] == row["fraction"]


def test_provider_records_and_nested_surface_files_cross_built_module(received, tmp_path):
    native_file = tmp_path / "surface.json"
    native_file.write_text(json.dumps(received, allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildInteractionDiagramScene,
  getInteractionPageStatus,
  prepareInteractionAtomLayers,
  prepareInteractionDiagramSnapshot,
} from './dist/index.js';
const {cases}=JSON.parse(fs.readFileSync(process.argv[1]));
for (const {document, atomLayers} of cases) {
  const frame=document.page.structureIndex;
  const scene=buildInteractionDiagramScene(document,
    (text,size)=>({x:0,y:-size,width:text.length*size/2,height:size}),
    {instanceId:'native-surface',generation:1});
  assert.equal(getInteractionPageStatus(scene.document.page),frame===2?'evaluated-empty':'observations');
  assert.deepEqual(prepareInteractionAtomLayers(atomLayers,scene.document),atomLayers);
  const snapshot={
    schemaVersion:4,kind:'interaction-diagram-snapshot',coordinateSystem:'nonphysical-drawing-units',
    routingAlgorithm:scene.routing.algorithm,document:scene.document,pins:scene.pins,
    presentation:scene.presentation,filter:scene.filter,atomLayers
  };
  const saved=prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(saved.atomLayers,atomLayers);
  assert.ok(Object.isFrozen(saved.atomLayers.surface.record));
  for (const mutate of [
    s=>s.sourceStructureIndex+=1,
    s=>s.chemicalStateIndex+=1,
    s=>s.sides[0].sourceAtomIndices.reverse().push(999),
    s=>s.record.analyses.surface.calculation.context.source_structure_index+=1,
    s=>s.record.analyses.surface.calculation.numerical.clamped=true,
    s=>s.record.analyses.surface.calculation.participants.region.atomic_loss.digest='different',
    s=>s.result.id='other-native-id',
  ]) {
    const view=structuredClone(snapshot);
    mutate(view.atomLayers.surface);
    assert.throws(()=>prepareInteractionDiagramSnapshot(view), {code:'invalid-input'});
  }
}
assert.throws(()=>prepareInteractionAtomLayers(cases[1].atomLayers,cases[2].document),{code:'invalid-input'});
""",
            str(native_file),
        ],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )


def test_unreviewed_source_is_refused(tmp_path):
    changed = tmp_path / "source.h5msm"
    changed.write_bytes(b"unreviewed source")
    with pytest.raises(ValueError, match="frozen BindingMT"):
        generate(changed)
