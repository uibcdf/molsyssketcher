"""Receive owner-native real-interface observations, declared limits and source geometry."""

import json
import os
import subprocess

import numpy as np
import pytest
import pyunitwizard as puw

from devtools.molsysmt_adapter.complex_corpus import OUTPUT, generate
from devtools.molsysmt_adapter.diagram_corpus import OUTPUT as DIAGRAMS
from devtools.molsysmt_adapter.projection import verify_quantity_records


@pytest.mark.parametrize("page_size", (2, 4, 8))
def test_fresh_real_interface_retains_declared_source_chemistry_limits_and_matches_native_geometry(
    tmp_path,
    page_size,
):
    fresh = generate(os.environ.get("MOLSYSSKETCHER_HISTORICAL_1BRS"), page_size=page_size)
    stored = json.loads(OUTPUT.read_text())
    assert fresh["declaration"] == stored["declaration"]
    assert len(fresh["cases"]) == 16 // page_size
    received = []
    for c in fresh["cases"]:
        page = c["input"]["page"]["native"]
        verify_quantity_records(page["page"], page["quantityRecords"])
        native = page["page"]
        if page_size == 8:
            parents = c["input"]["parents"]
            assert len(parents) == 2 and c["input"]["composition"]["left"] == [0]
            provenance = [parent["summary"]["provenance"] for parent in parents]
            assert [value["moleculeIndex"] for value in provenance] == [0, 1]
            bindings = c["input"]["page"]["correspondence"]["atoms"]
            assert {binding["index"] for binding in bindings} == set(native["participant_atoms"])
            assert [
                (v["index"], v["atomId"], v["sourceIndex"], index)
                for index, side in enumerate(provenance)
                for v in side["atoms"]
            ] == [(v["index"], v["atomId"], v["sourceIndex"], v["parentIndex"]) for v in bindings]
            assert all(
                atom["groupId"] and atom["groupName"]
                for side in provenance
                for atom in side["atoms"]
            )
        assert native["total_count"] == 16
        assert native["offset"] == len(received)
        assert native["occurrence_indices"] == list(
            range(native["offset"], native["offset"] + page_size)
        )
        received.extend(native["occurrence_indices"])
        assert native["next_offset"] == (len(received) if len(received) < 16 else None)
        record = puw.QuantityRecord.from_dict(c["reference"]["participantCoordinates"])
        xyz = puw.get_value(
            record.to_quantity(field="participant_coordinates", unit="nm", form="pint"),
            to_unit="nm",
        )[0]
        coords = xyz.reshape(page_size, 3, 3)
        donor, hydrogen, acceptor = coords[:, 0, :], coords[:, 1, :], coords[:, 2, :]

        def angle(a, b):
            return np.arccos(
                np.clip(
                    np.sum(a * b, axis=1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1)),
                    -1,
                    1,
                )
            )

        expected = {
            "donor_hydrogen_distance": np.linalg.norm(donor - hydrogen, axis=1),
            "donor_acceptor_distance": np.linalg.norm(donor - acceptor, axis=1),
            "hydrogen_acceptor_distance": np.linalg.norm(hydrogen - acceptor, axis=1),
            "dha_angle": angle(donor - hydrogen, acceptor - hydrogen),
            "hda_angle": angle(hydrogen - donor, acceptor - donor),
        }
        for field, value in expected.items():
            unit = "radians" if field.endswith("angle") else "nm"
            q = puw.QuantityRecord.from_dict(page["quantityRecords"][field]).to_quantity(
                field=field, unit=unit, form="pint"
            )
            np.testing.assert_allclose(
                puw.get_value(q, to_unit=unit), value, rtol=1e-12, atol=1e-12
            )
        assert native["parameters"]["assume_complete_connectivity"] is True
    assert received == list(range(16))
    path = tmp_path / "fresh.json"
    path.write_text(json.dumps(fresh, allow_nan=False))
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import fs from 'node:fs';import assert from 'node:assert/strict';
import {buildInteractionDiagramScene,inspectInteractionDiagram,prepareInteractionDiagramSnapshot} from './dist/index.js';
for(const c of JSON.parse(fs.readFileSync(process.argv[1])).cases){
 const s=buildInteractionDiagramScene(c.input,(t,z)=>({x:0,y:-z,width:t.length*z*.5,height:z}),{instanceId:'fresh-real-interface',generation:1});
 assert.deepEqual(s.document,c.input);assert.equal(s.incidences.length,3*c.input.page.native.page.limit);assert.ok(s.fragments.every(f=>f.scene===null));
 const info=inspectInteractionDiagram(s);assert.equal(info.partial,true);assert.equal(info.pagination.total,16);
 assert.deepEqual(info.quantities.records,c.input.page.native.quantityRecords);
 const saved=prepareInteractionDiagramSnapshot({schemaVersion:3,kind:'interaction-diagram-snapshot',coordinateSystem:'nonphysical-drawing-units',routingAlgorithm:s.routing.algorithm,document:s.document,pins:s.pins,presentation:s.presentation,filter:s.filter});
 assert.deepEqual(saved.document,c.input);
}
""",
            str(path),
        ],
        cwd=DIAGRAMS.parents[2],
        check=True,
        capture_output=True,
    )


def test_provisional_control_refuses_unreviewed_bytes_before_native_preparation(
    tmp_path, monkeypatch
):
    import molsysmt as msm

    def forbidden(*args, **kwargs):
        raise AssertionError("Unreviewed source reached chemical preparation")

    monkeypatch.setattr(msm, "convert", forbidden)
    path = tmp_path / "unreviewed.h5msm"
    path.write_bytes(b"not the reviewed protein model")
    with pytest.raises(ValueError, match="reviewed source bytes"):
        generate(path)
