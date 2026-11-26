"""Receive the completed BindingMT quantities and exact built public file contract."""

import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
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
        reloaded = bmt.BindingInterface(json.loads(surface["recordText"]), experimental=True)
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
                json.loads(layer["layer"]["quantity"]["recordText"])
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
    s=>s.recordText='{}',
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


@pytest.fixture(scope="module")
def energetic(received):
    pytest.importorskip("openmm")
    selected = generate(include_energy=True)
    for expected, item in zip(received["cases"], selected["cases"], strict=True):
        assert item["document"]["parents"] == expected["document"]["parents"]
        assert item["observedFootprint"] == expected["observedFootprint"]
    return selected


def test_energy_engine_readback_uses_exact_model_axes_and_units(energetic):
    import molsysmt as msm
    import openmm as mm
    from openmm import unit

    standard = []
    source = msm.h5msm.read(str(SOURCE))
    for frame, item in enumerate(energetic["cases"]):
        frame_coordinates = msm.get(source, coordinates=True, structure_indices=[frame])[0]
        assert item["document"]["page"]["native"]["page"]["total_count"] == int(frame < 2)
        for name, document in item["energyDocuments"].items():
            native = document["page"]["native"]
            page = native["page"]
            model = page["parameters"]
            assert page["evaluated_structure_indices"] == [frame]
            assert page["total_count"] == 1 and page["relation_types"] == ["nonbonded_potential"]
            assert model["source_structure_index"] == frame
            assert model["chemical_state_index"] == [0, 1, 1][frame]
            assert document["parents"] == item["document"]["parents"]
            left, right = model["source_atom_indices"]
            assert [left, right] == [[1, 0], [2, 3], [2, 3]][frame]
            assert native["evaluationScope"]["atom_indices"] == [left]
            assert native["evaluationScope"]["atom_indices_b"] == [right]
            assert model["cross_exception"] == name
            owner_records = json.loads(model["owner_quantity_text"])
            assert owner_records["coordinates"] == model["coordinate_record"]
            assert owner_records["energy"] == native["quantityRecords"]["potential_energy"]
            xml = model["model"]["text"]
            assert hashlib.sha256(xml.encode()).hexdigest() == model["model"]["sha256"]
            system = mm.XmlSerializer.deserialize(xml)
            (force,) = system.getForces()
            assert force.getName() == "NonbondedForce"
            assert force.getNonbondedMethod() == mm.NonbondedForce.NoCutoff
            assert force.getNumExceptions() == int(name == "excluded")
            if name == "excluded":
                first, second, charge_product, _, epsilon = force.getExceptionParameters(0)
                assert {first, second} == {left, right}
                assert charge_product.value_in_unit(unit.elementary_charge**2) == 0
                assert epsilon.value_in_unit(unit.kilojoules_per_mole) == 0
            for index in range(4):
                charge, _, epsilon = force.getParticleParameters(index)
                assert charge.value_in_unit(unit.elementary_charge) == int(index == left) - int(
                    index == right
                )
                assert epsilon.value_in_unit(unit.kilojoules_per_mole) == 0
            coordinates = puw.QuantityRecord.from_dict(owner_records["coordinates"]).to_quantity(
                field="nonbonded_coordinates", unit="nm", form="pint"
            )
            np.testing.assert_array_equal(
                puw.get_value(coordinates, to_unit="nm"),
                puw.get_value(frame_coordinates, to_unit="nm"),
            )
            context = mm.Context(
                system, mm.VerletIntegrator(0.001), mm.Platform.getPlatformByName("Reference")
            )
            try:
                context.setPositions(puw.get_value(coordinates, to_unit="nm") * unit.nanometers)
                total = context.getState(getEnergy=True).getPotentialEnergy()
            finally:
                del context
            record = puw.QuantityRecord.from_dict(owner_records["energy"])
            saved = record.to_quantity(field="potential_energy", unit="kJ/mol", form="pint")
            (value,) = puw.get_value(saved, to_unit="kJ/mol")
            assert value == page["measurements"]["potential_energy"][0]
            assert value == pytest.approx(total.value_in_unit(unit.kilojoules_per_mole))
            if name == "excluded":
                assert value == 0.0
            else:
                assert value < 0.0
                standard.append(value)
    np.testing.assert_allclose(standard, [-555.7418305775279] * 2 + [-92.623638429588])


def test_nonbonded_receives_alternate_energy_policy_and_exact_files(energetic, tmp_path):
    with puw.context(standard_units=["angstrom", "ps", "kcal/mol", "e", "K", "radians"]):
        before = puw.configure.report()
        alternate = generate(include_energy=True)
        after = puw.configure.report()
    assert before["standard_units"] == after["standard_units"]
    assert before["provenance"] == after["provenance"]
    for first, second in zip(energetic["cases"], alternate["cases"], strict=True):
        for name, case in first["energyDocuments"].items():
            new_case = second["energyDocuments"][name]
            page = case["page"]["native"]["page"]
            changed = new_case["page"]["native"]["page"]
            assert (
                page["measure_units"] == changed["measure_units"] == {"potential_energy": "kJ/mol"}
            )
            assert page["participant_atoms"] == changed["participant_atoms"]
            assert changed["measurements"]["potential_energy"] == pytest.approx(
                page["measurements"]["potential_energy"]
            )
    path = tmp_path / "energy.json"
    path.write_text(json.dumps([energetic, alternate], allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildInteractionDiagramScene, inspectNonbondedEnergy, prepareInteractionDiagramSnapshot,
} from './dist/index.js';
const fixtures = JSON.parse(fs.readFileSync(process.argv[1]));
for (const {cases} of fixtures) for (const row of cases) {
  assert.equal(inspectNonbondedEnergy(row.document), null);
  for (const [mode, document] of Object.entries(row.energyDocuments)) {
    const scene = buildInteractionDiagramScene(document,
      (text, size) => ({x:0,y:-size,width:text.length*size/2,height:size}),
      {instanceId:'native-energy', generation:1});
    const evidence = inspectNonbondedEnergy(scene.document);
    assert.ok(Object.isFrozen(evidence.sourceAtomIndices));
    assert.equal(evidence.exclusion, mode);
    assert.deepEqual(evidence.sourceAtomIndices,
      document.page.correspondence.atoms.map(({sourceIndex}) => sourceIndex));
    assert.equal(evidence.unit, 'kJ/mol');
    assert.equal(scene.topology.observations.length, 1);
    const file = {schemaVersion: 1, kind:'interaction-diagram-snapshot',
      coordinateSystem:'nonphysical-drawing-units', routingAlgorithm:scene.routing.algorithm,
      pins:scene.pins, presentation:scene.presentation, document};
    assert.deepEqual(prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(file))), file);
    for (const mutate of [
      p => p.source_structure_index++,
      p => p.chemical_state_index++,
      p => p.source_atom_indices.reverse(),
      p => p.nonbonded_method = 'PME',
      p => p.model.sha256 = '',
      p => p.coordinate_record.manifest.unit = 'angstrom',
      p => p.owner_quantity_text = '{}',
    ]) {
      const broken = structuredClone(file);
      mutate(broken.document.page.native.page.parameters);
      assert.throws(() => prepareInteractionDiagramSnapshot(broken), {code:'invalid-input'});
    }
    const differentValue = structuredClone(file);
    differentValue.document.page.native.quantityRecords.potential_energy.values[0] += 1;
    assert.throws(() => prepareInteractionDiagramSnapshot(differentValue), {code:'invalid-input'});
  }
}
""",
            str(path),
        ],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )


def test_cartesian_projection_uses_exact_source_axes_and_retains_native_transform(
    received, tmp_path
):
    import molsysmt as msm

    with puw.context(standard_units=["angstrom", "ps", "radians"]):
        before = puw.configure.report()
        result = generate(include_projection=True)
        assert puw.configure.report()["standard_units"] == before["standard_units"]
    source = msm.h5msm.read(str(SOURCE))
    distances = []
    for frame, item in enumerate(result["cases"]):
        document = item["document"]
        projection = document["cartesianProjection"]
        records = json.loads(projection["recordsText"])
        for field, unit in [
            ("source_coordinates", "nm"),
            ("origin", "nm"),
            ("rotation", "dimensionless"),
            ("angle", "degree"),
            ("projected_coordinates", "nm"),
        ]:
            quantity = puw.QuantityRecord.from_dict(records[field]).to_quantity(
                field=field, unit=unit, form="pint"
            )
            records[field] = puw.get_value(quantity, to_unit=unit)
        indices = [point["sourceIndex"] for point in projection["points"]]
        coordinates = msm.get(
            source, coordinates=True, selection=indices, structure_indices=[frame]
        )
        np.testing.assert_array_equal(
            records["source_coordinates"], puw.get_value(coordinates, to_unit="nm")[0]
        )
        rotation = records["rotation"]
        np.testing.assert_allclose(rotation @ rotation.T, np.eye(3), atol=1e-14)
        assert np.linalg.det(rotation) == pytest.approx(1)
        assert records["angle"] == 30
        expected = (records["source_coordinates"] - records["origin"]) @ rotation.T
        np.testing.assert_allclose(records["projected_coordinates"], expected, atol=1e-14)
        np.testing.assert_array_equal(
            records["projected_coordinates"],
            [point["coordinatesNm"] for point in projection["points"]],
        )
        distances.append(np.linalg.norm(expected[0] - expected[1]))
        assert projection["sourceFrame"] == frame
        assert item["document"]["parents"] == received["cases"][frame]["document"]["parents"]
    np.testing.assert_allclose(distances, [0.25, 0.25, 1.5])
    path = tmp_path / "cartesian.json"
    path.write_text(json.dumps(result))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareInteractionDiagram, prepareInteractionDiagramSnapshot, buildInteractionDiagramScene} from './dist/index.js';
const {cases} = JSON.parse(readFileSync(process.argv[1]));
for (const {document, atomLayers} of cases) {
  const scene = buildInteractionDiagramScene(document,
    (text, size) => ({x:0,y:-size,width:text.length*size/2,height:size}),
    {instanceId:'cartesian', generation:1});
  const saved = {kind:'interaction-diagram-snapshot', schemaVersion:4,
    coordinateSystem:'nonphysical-drawing-units', routingAlgorithm:scene.routing.algorithm,
    document, pins:scene.pins,presentation:scene.presentation,filter:scene.filter,atomLayers};
  assert.deepEqual(prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved))), saved);
  for (const change of [
    x=>x.sourceFrame++, x=>x.chemicalStateIndex++, x=>x.points.reverse(),
    x=>x.rotation[0][0] = 42, x=>x.recordsText='{}', x=>x.target.pageOffset++,
  ]) {
    const bad = structuredClone(document);
    change(bad.cartesianProjection);
    assert.throws(() => prepareInteractionDiagram(bad), {code:'invalid-input'});
  }
}
""",
            str(path),
        ],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )
