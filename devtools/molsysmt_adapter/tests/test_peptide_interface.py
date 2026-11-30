"""Owner-native controls for the declared peptide interface."""

import json
import os

import numpy as np
import pytest

from devtools.molsysmt_adapter import verify_quantity_records
from devtools.molsysmt_adapter.peptide_interface import CYCLIC, _model, _parent, make_examples


@pytest.fixture(scope="module")
def examples():
    pytest.importorskip("molsysmt")
    pytest.importorskip("rdkit")
    return make_examples(legacy_source=os.getenv("MOLSYSSKETCHER_TEST_LEGACY_PROLINE"))["cases"]


def test_capped_and_cyclic_axes_match_the_declared_sources(examples):
    modeled, _ = examples
    document = modeled["windows"][0]
    details = document["peptideDetails"]
    assert (details["sourceFrame"], details["chemicalStateIndex"]) == (0, 0)
    assert details["sourceRevision"] == document["page"]["analysis"]["generation"]
    cap, cycle = details["parents"]
    assert [g["name"] for g in cap["groups"]] == ["ACE", "PRO", "NME"]
    assert cap["backbone"] == {
        "kind": "linear",
        "n": {"groupIndex": 1, "capped": True},
        "c": {"groupIndex": 1, "capped": True},
    }
    assert cycle["backbone"] == {"kind": "cyclic"}
    assert cycle["backboneGroups"] == [3, 4]
    assert modeled["referenceSmiles"] == ["CNC(=O)[C@@H]1CCCN1C(C)=O", "O=C1CNC(=O)CN1"]
    for item in details["parents"]:
        i = item["parentIndex"]
        assert [(a["sourceIndex"], a["atomId"]) for g in item["groups"] for a in g["atoms"]] == [
            (a["sourceIndex"], a["atomId"])
            for a in document["page"]["correspondence"]["atoms"]
            if a["parentIndex"] == i
        ]


def test_all_windows_preserve_native_roles_scope_and_distance_seals(examples):
    for item, expected in zip(examples, (10, 1), strict=True):
        occurrences = []
        for document in item["windows"]:
            native = document["page"]["native"]
            page = native["page"]
            occurrences.extend(page["occurrence_indices"])
            assert page["participant_roles"] == ["left_atom", "right_atom"] * len(
                page["occurrence_indices"]
            )
            assert page["total_count"] == expected
            assert json.loads(native["quantityRecordsText"]) == native["quantityRecords"]
            verify_quantity_records(page, native["quantityRecords"])
        assert occurrences == list(range(expected))


def test_historical_fallback_keeps_atom_inventory_separate_from_heavy_atom_query(examples):
    modeled, historical = examples
    left = historical["windows"][0]["parents"][0]
    assert "molecule" in modeled["windows"][0]["parents"][0]
    assert "molecule" not in left
    assert "without complete stored bond orders" in left["summary"]["reason"]
    assert len(left["summary"]["atomIds"]) == 26
    document = historical["windows"][0]
    scope = document["page"]["native"]["evaluationScope"]
    assert scope["atom_indices"] == [1, 4, 5, 6, 7, 10, 13, 16, 18, 19, 20, 22]
    assert scope["atom_indices_b"] == list(range(26, 34))
    assert document["peptideDetails"]["parents"][0]["evidence"]["untypedStoredBonds"] == 26
    assert historical["referenceSmiles"][0] is None


def test_ambiguous_source_has_no_invented_endpoints_or_prepared_depiction():
    msm = pytest.importorskip("molsysmt")
    Chem = pytest.importorskip("rdkit.Chem")
    rdDepictor = pytest.importorskip("rdkit.Chem.rdDepictor")
    system = _model(CYCLIC, msm, Chem, rdDepictor)
    bonds = system.chemical_states.get_bonds()
    components = system.topology.atoms["group_index"].to_numpy()
    crosslinks = list(
        map(
            int,
            np.flatnonzero(components[bonds["atom1_index"]] != components[bonds["atom2_index"]]),
        )
    )
    assert len(crosslinks) == 2
    system.chemical_states.remove_bonds(crosslinks)
    parent, detail, bindings, heavy, reference = _parent(
        system,
        system,
        0,
        8,
        0,
        {"molecule": {"id": "disconnected-control"}},
        "Disconnected diglycine declaration",
        msm,
        Chem,
    )
    assert detail["backbone"]["kind"] == "unassessed"
    assert set(detail["backbone"]) == {"kind", "reason"}
    assert "Disconnected" in detail["backbone"]["reason"]
    assert parent["summary"]["reason"] == detail["backbone"]["reason"]
    assert "molecule" not in parent
    assert len(bindings) == len(heavy) == 8 and reference is None
