"""Exercise the current native draft route and its stereo boundary."""

import json
from pathlib import Path

import pytest

from devtools.rdkit_adapter._private.smonitor import UnsupportedDraftStereoError
from devtools.rdkit_adapter.draft import prepare_draft

CORPUS = Path(__file__).resolve().parents[2] / "tests/data/editor-experiment.json"


def draft_request(smiles):
    source = json.loads(CORPUS.read_text())["source"]
    return {
        "schemaVersion": 1,
        "kind": "molecular-draft-request",
        "revision": "chemical-export-test",
        "source": {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": source["id"],
            "original": {**source["original"], "data": smiles},
            "context": source["context"],
        },
        "graph": None,
    }


def test_draft_export_round_trips_native_chemistry_and_keeps_source():
    from rdkit import Chem

    request = draft_request("CCO\n")
    opened = prepare_draft(request)
    assert opened["exports"] is None
    graph = opened["graph"]
    request["graph"] = {"atoms": graph["atoms"][1:], "bonds": graph["bonds"][1:]}
    result = prepare_draft(request)
    assert result["revision"] == request["revision"]
    assert [atom["id"] for atom in result["document"]["atoms"]] == ["atom:1", "atom:2"]
    assert result["document"]["bonds"][0]["id"] == "bond:1"
    assert request["source"]["original"]["data"] == "CCO\n"
    assert result["exports"]["smiles"] == "CO"
    for restored in (
        Chem.MolFromSmiles(result["exports"]["smiles"]),
        Chem.MolFromMolBlock(result["exports"]["mol"], removeHs=False),
    ):
        assert restored is not None
        assert Chem.MolToSmiles(restored, isomericSmiles=True) == "CO"
        assert not Chem.FindPotentialStereo(restored)


@pytest.mark.parametrize("smiles", ["C/C=C/C", "N[C@@H](C)C(=O)O", "CC=CC"])
def test_stereo_sensitive_sources_are_refused_explicitly(smiles):
    with pytest.raises(UnsupportedDraftStereoError) as refused:
        prepare_draft(draft_request(smiles))
    assert refused.value.code == "MSS-RDKIT-DRAFT-STEREO"
