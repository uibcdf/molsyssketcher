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
