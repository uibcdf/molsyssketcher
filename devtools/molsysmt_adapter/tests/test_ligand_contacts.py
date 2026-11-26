"""Independent numerical and built-module receiving for the pinned public 1IEP pair."""

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest
import pyunitwizard as puw

from devtools.molsysmt_adapter.ligand_contacts import INPUTS, SOURCE_DIR, generate

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def native():
    if not all((SOURCE_DIR / filename).is_file() for filename, _ in INPUTS.values()):
        pytest.skip(
            "The exact 1IEP prepared input pair from the sibling BindingMT checkout is required."
        )
    return generate()


def test_native_window_pair_identity_and_sealed_distances(native):
    positive, empty = native["cases"]
    assert positive["cutoffNm"] == 0.32 and empty["cutoffNm"] == 0.20
    assert len(empty["pages"]) == 1
    assert [page["input"]["page"]["native"]["page"]["offset"] for page in positive["pages"]] == [
        0,
        3,
        6,
        9,
    ]
    seen, ids = set(), []
    for item in positive["pages"] + empty["pages"]:
        entry = item["input"]
        page = entry["page"]
        native_page = page["native"]["page"]
        axis = native_page["atom_source_indices"]
        assert len(axis) == len(set(axis)) == 2266
        assert native_page["source_n_atoms"] == 4481 and axis != list(range(len(axis)))
        assert native_page["evaluated_structure_indices"] == [0]
        assert native_page["parameters"]["pbc"] is False
        assert native_page["parameters"]["classification"] == "geometric-proximity"
        expected_count = 10 if native_page["parameters"]["cutoff_nm"] == 0.32 else 0
        assert native_page["total_count"] == expected_count
        endpoints = item["reference"]["catalogIndices"]
        assert endpoints == native_page["participant_atoms"]
        lookup = {row["index"]: row for row in page["correspondence"]["atoms"]}
        assert all(axis[row["index"]] == row["sourceIndex"] for row in lookup.values())
        for ligand, receptor in zip(endpoints[::2], endpoints[1::2], strict=True):
            assert ligand < 37 <= receptor
            binding = lookup[receptor]
            assert binding["sourceIndex"] == 69 + int(binding["atomId"].split(":")[1])
            pair = (axis[ligand], axis[receptor])
            assert pair not in seen
            seen.add(pair)
        ids.extend(native_page["occurrence_indices"])
        coordinates = puw.QuantityRecord.from_dict(item["reference"]["coordinates"]).to_quantity(
            field="contact_coordinates",
            unit="nm",
            form="pint",
        )
        values = puw.get_value(coordinates, to_unit="nm")[0]
        expected = np.linalg.norm(values[::2] - values[1::2], axis=1)
        record = puw.QuantityRecord.from_dict(
            page["native"]["quantityRecords"]["distance"]
        ).to_quantity(
            field="distance",
            unit="nm",
            form="pint",
        )
        np.testing.assert_allclose(expected, native_page["measurements"]["distance"], atol=1e-12)
        np.testing.assert_array_equal(
            puw.get_value(record, to_unit="nm"), native_page["measurements"]["distance"]
        )
    assert ids == list(range(10)) and len(seen) == 10
    assert len({endpoint for _, endpoint in seen}) < 10


def test_fresh_1iep_crosses_the_built_public_module(native, tmp_path):
    generated = tmp_path / "1iep.json"
    generated.write_text(json.dumps(native, allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildInteractionDiagramScene, getInteractionPageStatus,
  inspectInteractionDiagram, getInteractionPageWindow } from './dist/index.js';
for (const scope of JSON.parse(fs.readFileSync(process.argv[1])).cases) {
  let previous;
  for (const {input} of scope.pages) {
    const scene = buildInteractionDiagramScene(input,
      (text, size) => ({x:0,y:-size,width:text.length*size/2,height:size}),
      {instanceId:'fresh-1iep', generation:1});
    assert.deepEqual(scene.document, input);
    assert.equal(scene.fragments[0].scene.atoms.length, 37);
    assert.ok(scene.fragments.slice(1).every(({scene}) => scene === null));
    const info = inspectInteractionDiagram(scene);
    assert.equal(info.quantities.measureUnits.distance, 'nm');
    assert.deepEqual(info.quantities.records, input.page.native.quantityRecords);
    assert.equal(getInteractionPageStatus(input.page),
      scope.cutoffNm === .32 ? 'observations' : 'evaluated-empty');
    if (previous) {
      assert.equal(getInteractionPageWindow(previous).nextOffset, info.pagination.offset);
      assert.deepEqual(previous.analysis, input.page.analysis);
    }
    previous = input.page;
  }
}
""",
            str(generated),
        ],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )


def test_caller_units_keep_the_same_native_contact_set(native):
    with puw.context(standard_units=["angstrom", "degrees", "ps", "e"]):
        before = puw.configure.report()
        result = generate()
        after = puw.configure.report()
    assert before["standard_units"] == after["standard_units"]
    assert before["provenance"] == after["provenance"]
    for expected_case, found_case in zip(native["cases"], result["cases"], strict=True):
        for expected, found in zip(expected_case["pages"], found_case["pages"], strict=True):
            first = expected["input"]["page"]["native"]["page"]
            second = found["input"]["page"]["native"]["page"]
            assert second["participant_atoms"] == first["participant_atoms"]
            assert second["measure_units"] == first["measure_units"] == {"distance": "nm"}
            np.testing.assert_allclose(
                second["measurements"]["distance"], first["measurements"]["distance"], atol=1e-12
            )


def test_unreviewed_reference_cannot_enter_native_preparation(tmp_path, monkeypatch):
    import molsysmt as msm

    def forbidden(*args, **kwargs):
        raise AssertionError("Unexpected conversion of unreviewed source bytes")

    monkeypatch.setattr(msm, "convert", forbidden)
    (tmp_path / INPUTS["ligand"][0]).write_text("unreviewed data")
    with pytest.raises(ValueError, match="differ from the declared 1IEP input"):
        generate(tmp_path)


@pytest.fixture(scope="module")
def observed(native):
    pytest.importorskip("pharmacophoremt")
    pytest.importorskip("pharmacophoremt_features")
    inputs = generate(include_hypothesis=True)
    assert inputs["cases"] == native["cases"]
    return inputs


def test_observed_inventory_keeps_native_geometry_coverage_and_hydrogen_atoms(observed):
    from pharmacophoremt_features import FeatureInventoryPayload

    native = observed["pharmacophore"]
    payload = native["payload"]
    profile = "native-classical-v1"
    raw = observed["pharmacophoreText"].encode("utf-8")
    reader = FeatureInventoryPayload.from_bytes(raw, payload_profile=profile)
    assert reader.to_bytes() == raw and json.loads(raw) == native
    inventory = reader.to_inventory(required_families=payload["evaluated_families"])
    assert payload["parent"]["artifact_sha256"] == INPUTS["ligand"][1]
    assert payload["parent"]["artifact_bytes"] == (SOURCE_DIR / INPUTS["ligand"][0]).stat().st_size
    assert inventory["selected_atom_indices"] == list(range(69))
    assert inventory["structure_index"] == 0 and inventory["chemical_state"] == "structure"
    assert reader.describe()["coverage"] == {
        "aromatic ring": {"count": 4, "status": "completed"},
        "hb acceptor": {"count": 5, "status": "completed"},
        "hb donor": {"count": 3, "status": "completed"},
        "negative charge": {"count": 0, "status": "evaluated_empty"},
        "positive charge": {"count": 1, "status": "completed"},
    }
    assert "hydrophobicity" not in payload["coverage"]
    diagram = observed["cases"][0]["pages"][0]["input"]
    drawings = {
        atom["sourceIndex"]
        for atom in diagram["page"]["correspondence"]["atoms"]
        if atom["parentIndex"] == 0
    }
    donors = [row for row in inventory["features"] if row["kind"] == "hb donor"]
    assert [row["geometry_atom_indices"] for row in donors] == [[12, 43], [19, 47], [31, 58]]
    assert all(
        first in drawings and second not in drawings
        for first, second in (row["geometry_atom_indices"] for row in donors)
    )
    assert len(observed["pharmacophoreDisplay"]) == len(inventory["features"])
    for row, visible in zip(inventory["features"], observed["pharmacophoreDisplay"], strict=True):
        assert puw.get_value(row["center"], to_unit="nm").shape == (3,)
        assert set(visible) == {
            field for field in ("center", "direction", "normal", "charge") if row[field] is not None
        }
        for field, declaration in visible.items():
            expected = puw.get_value(row[field], to_unit=declaration["unit"])
            np.testing.assert_allclose(declaration["value"], expected)
        for field in ("direction", "normal"):
            if row[field] is not None:
                value = puw.get_value(row[field], to_unit="dimensionless")
                np.testing.assert_allclose(np.linalg.norm(value), 1)


def test_hypothesis_owner_round_trip_preserves_geometry_and_criteria_under_host_units(observed):
    import pharmacophoremt as phmt
    from pharmacophoremt_features import FeatureInventoryPayload

    with puw.context(standard_units=["picometer", "femtosecond", "radians"]):
        before = puw.configure.report()
        alternative = generate(include_hypothesis=True)
        assert puw.configure.report()["standard_units"] == before["standard_units"]
        assert puw.configure.report()["provenance"] == before["provenance"]

    for control in (observed, alternative):
        hypothesis = control["pharmacophoreHypothesis"]
        observed_payload = control["pharmacophore"]
        assert hypothesis["sourcePayloadSha256"] == observed_payload["payload_sha256"]
        original = FeatureInventoryPayload.from_bytes(
            control["pharmacophoreText"].encode("utf-8"), payload_profile="native-classical-v1"
        ).to_inventory(required_families=observed_payload["payload"]["evaluated_families"])
        restored = phmt.io.from_json(hypothesis["nativeText"])
        orientation = hypothesis["directionTolerance"]
        record = json.loads(orientation["recordText"])
        assert record == orientation["record"]
        tolerance = puw.QuantityRecord.from_dict(record).to_quantity(
            field="direction_tolerance", unit="degree", form="pint"
        )
        assert puw.get_value(tolerance, to_unit="degree") == orientation["value"] == 25
        np.testing.assert_allclose(puw.get_value(tolerance, to_unit="radians"), np.deg2rad(25))
        shapes = [site.shape.shape_name for site in restored.interaction_sites]
        assert {shape: shapes.count(shape) for shape in set(shapes)} == {
            "sphere and vector": 3,
            "disk": 4,
            "sphere": 6,
        }
        assert restored.ref_struct == original["structure_index"] == 0
        for site, feature, declaration in zip(
            restored.interaction_sites,
            original["features"],
            hypothesis["sites"],
            strict=True,
        ):
            assert site.features == [feature["kind"]]
            assert site.metadata["atom_indices"] == feature["atom_indices"]
            assert site.metadata["geometry_atom_indices"] == feature["geometry_atom_indices"]
            assert declaration["shape"] == site.shape.shape_name
            assert declaration["radiusNm"] == 0.12
            assert declaration["essential"] is True and declaration["weight"] == 1
            np.testing.assert_allclose(puw.get_value(site.radius, to_unit="nm"), 0.12, atol=1e-13)
            np.testing.assert_allclose(
                puw.get_value(site.center, to_unit="nm"),
                puw.get_value(feature["center"], to_unit="nm"),
                atol=1e-13,
            )
            for field in ("direction", "normal"):
                if feature[field] is not None:
                    result = puw.get_value(getattr(site.shape, field), to_unit="dimensionless")
                    np.testing.assert_allclose(
                        result,
                        puw.get_value(feature[field], to_unit="dimensionless"),
                        atol=1e-13,
                    )
                    np.testing.assert_allclose(declaration["orientation"], result, atol=1e-13)
            if site.shape.shape_name == "sphere":
                assert declaration["orientation"] is None


def test_built_module_admits_pharmacophore_scope_and_refuses_misbound_snapshots(observed, tmp_path):
    path = tmp_path / "observed.json"
    path.write_text(json.dumps(observed, allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildInteractionDiagramScene, prepareInteractionDiagram,
  prepareInteractionDiagramSnapshot, prepareInteractionPharmacophore } from './dist/index.js';
const { cases, pharmacophore: native, pharmacophoreText: nativeText, pharmacophoreHypothesis } =
  JSON.parse(fs.readFileSync(process.argv[1]));
const document = prepareInteractionDiagram(cases[0].pages[0].input);
const {page} = document;
const scene = buildInteractionDiagramScene(document,
  (text, size) => ({x:0,y:-size,width:text.length*size/2,height:size}),
  {instanceId:'observed-1iep', generation:1});
const layer = {
  schemaVersion: 1, kind: 'interaction-pharmacophore', native, nativeText,
  target: {
    documentId: document.id, analysis: page.analysis,
    structureIndex: page.structureIndex, pageOffset: page.native.page.offset,
    occurrenceIndices: page.native.page.occurrence_indices, parentIndex: 0,
    context: document.parents[0].molecule.context,
  },
};
const received = prepareInteractionPharmacophore(layer, document);
assert.deepEqual(received, layer);
assert.ok(Object.isFrozen(received.native.payload.inventory.features[0].direction));
const saved = {
  schemaVersion: 5, kind: 'interaction-diagram-snapshot', document,
  coordinateSystem: 'nonphysical-drawing-units', routingAlgorithm: scene.routing.algorithm,
  pins: [], presentation: {collapsedParents: []}, filter: {occurrenceIndices: null},
  atomLayers: null, pharmacophore: layer,
};
assert.deepEqual(prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved))), saved);
const invalid = [
  (x) => x.target.pageOffset++,
  (x) => x.target.parentIndex++,
  (x) => x.target.context = {...x.target.context, structure: 'foreign-frame'},
];
const invalidRecords = [
  (x) => x.native.payload.parent.artifact_sha256 = 'a'.repeat(64),
  (x) => x.native.payload.inventory.structure_index++,
  (x) => x.native.payload.inventory.features[0].geometry_atom_indices[0] = 69,
  (x) => x.native.payload.inventory.features[0].direction = null,
  (x) => x.native.payload.inventory.features[0].center.manifest.field = 'different',
  (x) => x.native.payload.coverage['hb donor'].count++,
];
for (const change of invalid) {
  const changed = structuredClone(saved);
  change(changed.pharmacophore);
  assert.throws(() => prepareInteractionDiagramSnapshot(changed), {code: 'invalid-input'});
}
for (const change of invalidRecords) {
  const changed = structuredClone(saved);
  change(changed.pharmacophore);
  changed.pharmacophore.nativeText = JSON.stringify(changed.pharmacophore.native);
  assert.throws(() => prepareInteractionDiagramSnapshot(changed), {code: 'invalid-input'});
}
const changedText = structuredClone(saved);
changedText.pharmacophore.nativeText = '{}';
assert.throws(() => prepareInteractionDiagramSnapshot(changedText), {code: 'invalid-input'});
assert.throws(() => prepareInteractionPharmacophore(layer, cases[0].pages[1].input),
  {code: 'invalid-input'});
const model = {...layer, schemaVersion: 2, display: 'hypothesis', hypothesis: pharmacophoreHypothesis};
const snapshot = {...saved, pharmacophore: model};
for (const display of ['observed', 'hypothesis']) {
  const retained = {...snapshot, pharmacophore: {...model, display}};
  assert.deepEqual(prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(retained))), retained);
}
for (const change of [
  (layer) => layer.display = 'unsupplied',
  (layer) => layer.hypothesis.sourcePayloadSha256 = 'a'.repeat(64),
  (layer) => layer.hypothesis.directionTolerance.unit = 'radian',
  (layer) => layer.hypothesis.directionTolerance.value = 26,
  (layer) => layer.hypothesis.directionTolerance.recordText = '{}',
  (layer) => layer.hypothesis.sites[0].radiusNm = 0.24,
  (layer) => layer.hypothesis.sites[0].shape = 'disk',
  (layer) => layer.hypothesis.sites[0].orientation[0] = 1,
]) {
  const changed = structuredClone(snapshot);
  change(changed.pharmacophore);
  assert.throws(() => prepareInteractionDiagramSnapshot(changed), {code: 'invalid-input'});
}
for (const change of [
  (native) => native.ref_struct = 1,
  (native) => native.metadata.chemical_state = 'reference',
  (native) => native.interaction_sites[0].metadata.geometry_atom_indices[1] = 41,
  (native) => native.interaction_sites[0].shape.center[0] = 99,
  (native) => native.interaction_sites[0].shape.direction = [0, 0, 0],
  (native) => native.metadata.source_inventory.features[0].direction.values[0] = 0.1,
]) {
  const changed = structuredClone(snapshot);
  const owner = JSON.parse(changed.pharmacophore.hypothesis.nativeText);
  change(owner);
  changed.pharmacophore.hypothesis.nativeText = JSON.stringify(owner);
  assert.throws(() => prepareInteractionDiagramSnapshot(changed), {code: 'invalid-input'});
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


def test_1iep_native_hydrogen_bonds_keep_original_explicit_roles_and_criterion(native, tmp_path):
    from devtools.molsysmt_adapter import verify_quantity_records

    admitted = generate(include_hbonds=True)
    positive, empty = admitted["classifiedCases"]
    assert admitted["cases"] == native["cases"]
    assert [item["input"]["page"]["native"]["page"]["offset"] for item in positive["pages"]] == [
        0,
        3,
    ]
    seen = []
    for case in (positive, empty):
        for item in case["pages"]:
            document = item["input"]
            page = document["page"]["native"]["page"]
            records = json.loads(document["page"]["native"]["quantityRecordsText"])
            verify_quantity_records(page, records)
            assert page["software"]["molsysmt"]
            assert page["parameters"]["assume_complete_connectivity"] is True
            assert page["parameters"]["comparisons"] == "strict"
            assert page["source_n_atoms"] == 4481
            assert page["evaluated_structure_indices"] == [0]
            assert page["total_count"] == (5 if case is positive else 0)
            assert len(document["parents"][0]["molecule"]["atoms"]) == 69
            entries = document["page"]["correspondence"]["atoms"]
            assert len([row for row in entries if row["parentIndex"] == 0]) == 69
            if not page["occurrence_indices"]:
                continue
            assert page["participant_roles"] == ["donor", "hydrogen", "acceptor"] * len(
                page["occurrence_indices"]
            )
            assert set(page["relation_types"]) == {"hbond"}
            source = page["atom_source_indices"]
            seen.extend(
                tuple(source[index] for index in page["participant_atoms"][i : i + 3])
                for i in range(0, len(page["participant_atoms"]), 3)
            )
            value = puw.QuantityRecord.from_dict(item["reference"]["coordinates"]).to_quantity(
                field="contact_coordinates", unit="nm", form="pint"
            )
            points = puw.get_value(value, to_unit="nm").reshape(-1, 3, 3)
            donor, hydrogen, acceptor = points.transpose(1, 0, 2)
            hd, ha = donor - hydrogen, acceptor - hydrogen
            cosine = (hd * ha).sum(axis=1) / (
                np.linalg.norm(hd, axis=1) * np.linalg.norm(ha, axis=1)
            )
            np.testing.assert_allclose(
                page["measurements"]["hydrogen_acceptor_distance"],
                np.linalg.norm(ha, axis=1),
                atol=1e-12,
            )
            np.testing.assert_allclose(
                page["measurements"]["dha_angle"], np.arccos(cosine), atol=1e-12
            )
            assert all(
                distance < 0.25 for distance in page["measurements"]["hydrogen_acceptor_distance"]
            )
            assert all(angle > np.deg2rad(120) for angle in page["measurements"]["dha_angle"])
    assert len(set(seen)) == 5
    assert sum(donor < 69 for donor, _, _ in seen) == 3
    assert sum(acceptor < 69 for _, _, acceptor in seen) == 2
    path = tmp_path / "hbonds.json"
    path.write_text(json.dumps(admitted["classifiedCases"]))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInteractionDiagramScene, describeBakerHubbardCriteria, getInteractionPageStatus} from './dist/index.js';
for (const {pages, cutoffNm} of JSON.parse(readFileSync(process.argv[1]))) {
  for (const {input} of pages) {
    const scene = buildInteractionDiagramScene(input,
      (text,size) => ({x:0,y:-size,width:text.length*size/2,height:size}),
      {instanceId:'hbonds',generation:1});
    assert.ok(describeBakerHubbardCriteria(input.page).includes('supplied connectivity assumed complete'));
    assert.ok(scene.observations.every((row)=>row.known && row.title.text.startsWith('Hydrogen bond')));
    assert.equal(getInteractionPageStatus(input.page), cutoffNm === .25 ? 'observations' : 'evaluated-empty');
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
