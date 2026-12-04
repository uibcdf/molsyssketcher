"""Receive the private validated draft by way of the MolSysMT public API."""

import hashlib
import json

import pytest

from devtools.editor_experiment.corpus import OUTPUT
from devtools.editor_experiment.receive_validated_draft import receive


@pytest.fixture
def snapshot():
    fixture = json.loads(OUTPUT.read_text())
    return {
        "schemaVersion": 1,
        "kind": "validated-ethanol-draft-experiment",
        "revision": {"instanceId": "native-test", "generation": 2},
        "source": {name: fixture["source"][name] for name in ("original", "context")},
        "validation": fixture["cases"]["remove-terminal-carbon"]["validation"],
    }


def test_molsysmt_receives_stable_draft_labels_and_no_structures(snapshot):
    import molsysmt as msm

    payload = json.dumps(snapshot).encode()
    system, receipt = receive(payload)

    assert receipt["inputSha256"] == hashlib.sha256(payload).hexdigest()
    assert receipt["revision"] == snapshot["revision"]
    assert receipt["source"] == snapshot["source"]
    assert receipt["isomericSmiles"] == "CO"
    assert receipt["atomIndices"] == {"atom:1": 0, "atom:2": 1}
    assert receipt["bondIndices"] == {"bond:1": 0}
    assert receipt["nStructures"] == msm.get(system, n_structures=True) == 0
    assert msm.get(system, element="atom", atom_id=True, atom_type=True) == [
        ["atom:1", "atom:2"],
        ["C", "O"],
    ]
    assert msm.get(
        system, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True
    ) == [["bond:1"], [[0, 1]], [1]]


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("status", "failed", "accepted native validation"),
        ("isomericSmiles", "CCO", "disagrees with its validated isomeric SMILES"),
    ],
)
def test_refuses_unaccepted_or_inconsistent_validation(snapshot, field, value, message):
    snapshot["validation"][field] = value
    with pytest.raises(ValueError, match=message):
        receive(json.dumps(snapshot).encode())


def test_refuses_changed_atom_correspondence(snapshot):
    snapshot["validation"]["graph"]["atoms"][0]["id"] = "atom:0"
    with pytest.raises(ValueError, match="Draft atoms differ"):
        receive(json.dumps(snapshot).encode())


def test_rechecks_native_valence_of_a_draft_marked_valid(snapshot):
    from rdkit import Chem

    snapshot["validation"]["graph"]["bonds"][0]["order"] = 3
    with pytest.raises(Chem.AtomValenceException):
        receive(json.dumps(snapshot).encode())
