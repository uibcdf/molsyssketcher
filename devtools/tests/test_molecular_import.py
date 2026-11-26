"""Native owner evidence for the declared molecular source and export profile."""

import json
import subprocess
import sys

import pytest
from rdkit import Chem

from devtools.rdkit_adapter import prepare_source
from devtools.rdkit_adapter._private.smonitor import (
    ArgumentError,
    MalformedInputError,
    UnsupportedFeatureError,
)
from devtools.rdkit_adapter.import_controls import generate


@pytest.fixture(scope="module")
def controls():
    return {item["id"]: item for item in generate()}


@pytest.mark.parametrize(
    "case_id",
    [
        "smiles-triple",
        "smiles-isotope",
        "mol-v2000-tetra",
        "mol-v3000-alkene",
        "sdf-crlf-alkene",
        "sdf-tetra",
    ],
)
def test_native_source_and_owner_exports(controls, case_id):
    item = controls[case_id]
    request = item["request"]
    result = prepare_source(request)
    document, exports = result["document"], result["exports"]
    assert result["kind"] == "molecular-preparation-result"
    assert document["id"] == request["documentId"]
    assert document["original"] == request["original"]
    assert document["context"] == request["context"]
    assert document["depiction"]["generation"] == request["context"]["preparation"]["generation"]
    assert document["provider"]["name"] == "RDKit"
    assert document["provider"]["options"]["drawingCoordinates"] == "nonphysical"
    assert {a["id"] for a in document["atoms"]} == {
        a["atomId"] for a in document["depiction"]["atoms"]
    }
    display_atoms = {atom["id"]: atom["atomId"] for atom in document["depiction"]["atoms"]}
    assert {b["id"]: set(b["atoms"]) for b in document["bonds"]} == {
        b["bondId"]: {display_atoms[endpoint] for endpoint in b["atoms"]}
        for b in document["depiction"]["bonds"]
    }
    assert exports["smiles"] == item["referenceSmiles"]
    exported = Chem.MolFromMolBlock(exports["mol"], removeHs=False, strictParsing=True)
    assert Chem.MolToSmiles(exported, isomericSmiles=True) == item["referenceSmiles"]
    if case_id == "sdf-crlf-alkene":
        assert "\r\n>  <control_id>\r\n" in document["original"]["data"]
        assert "control_id" not in exports["mol"]


def test_preserves_explicit_hydrogen_and_disconnected_atoms(controls):
    request = controls["smiles-triple"]["request"]
    for data, hydrogen_count, bond_count in [("[H]OC", 1, 2), ("[Na+].[Cl-]", 0, 0)]:
        result = prepare_source({**request, "original": {**request["original"], "data": data}})
        assert sum(atom["element"] == "H" for atom in result["document"]["atoms"]) == hydrogen_count
        assert len(result["document"]["bonds"]) == bond_count
        parsed = Chem.MolFromMolBlock(result["exports"]["mol"], removeHs=False)
        assert sum(atom.GetAtomicNum() == 1 for atom in parsed.GetAtoms()) == hydrogen_count


def test_rejects_bad_input_without_format_fallback(controls):
    request = controls["sdf-crlf-alkene"]["request"]
    original = request["original"]
    for format_name, data, error in [
        ("sdf", original["data"] * 2, UnsupportedFeatureError),
        ("sdf", original["data"].replace("$$$$", ""), UnsupportedFeatureError),
        ("sdf", original["data"] + "orphan content", UnsupportedFeatureError),
        ("mol", original["data"], UnsupportedFeatureError),
        ("sdf", original["data"].replace("V2000", "BADVERSION"), MalformedInputError),
        ("smiles", "C(", MalformedInputError),
        ("smiles", "FC(Cl)Br", UnsupportedFeatureError),
        ("sdf", "X" * 131073, ArgumentError),
        ("sdf", "😀" * 65537, ArgumentError),
        ("mol", "\ud800", ArgumentError),
        ("mol", "C\x00", ArgumentError),
        ("pdb", "C", ArgumentError),
    ]:
        with pytest.raises(error):
            prepare_source(
                {**request, "original": {**original, "format": format_name, "data": data}}
            )


def test_stdio_results_and_metadata_only_failure(controls):
    command = [sys.executable, "-m", "devtools.rdkit_adapter", "--stdio"]
    item = controls["smiles-triple"]
    valid = subprocess.run(
        command, input=json.dumps(item["request"]), text=True, capture_output=True, timeout=8
    )
    assert valid.returncode == 0
    assert json.loads(valid.stdout)["exports"]["smiles"] == item["referenceSmiles"]
    for source in ["{private-marker", "   ", "[" * 1100 + "]" * 1100]:
        invalid = subprocess.run(command, input=source, text=True, capture_output=True, timeout=8)
        assert invalid.returncode == 2
        assert json.loads(invalid.stdout) == {"status": "failed", "code": "MSS-RDKIT-ARGUMENT"}
        assert "private-marker" not in invalid.stderr
