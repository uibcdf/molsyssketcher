"""Exercise the explicit production draft handoff with the native owners."""

import hashlib
import json
from pathlib import Path

import pytest

from devtools.molsysmt_adapter._private.smonitor import DraftSnapshotError
from devtools.molsysmt_adapter.receive_draft import _write_h5msm, receive_validated_draft
from devtools.rdkit_adapter._private.smonitor import PreparationError, UnsupportedFeatureError
from devtools.rdkit_adapter.draft import prepare_draft

CORPUS = Path(__file__).resolve().parents[3] / "tests/data/editor-experiment.json"


@pytest.fixture
def snapshot():
    source = json.loads(CORPUS.read_text())["source"]
    request = {
        "schemaVersion": 1,
        "kind": "molecular-draft-request",
        "revision": "owner-receiving-test",
        "source": {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": source["id"],
            "original": source["original"],
            "context": source["context"],
        },
        "graph": None,
    }
    opened = prepare_draft(request)["graph"]
    request["graph"] = {"atoms": opened["atoms"][1:], "bonds": opened["bonds"][1:]}
    accepted = prepare_draft(request)
    return {
        **request,
        "kind": "validated-molecular-draft",
        "provider": accepted["provider"],
        "exports": accepted["exports"],
    }


def test_native_handoff_returns_exact_labels_source_and_zero_structures(snapshot, tmp_path):
    import molsysmt as msm

    payload = json.dumps(snapshot).encode()
    system, receipt = receive_validated_draft(payload)
    assert receipt["inputSha256"] == hashlib.sha256(payload).hexdigest()
    assert receipt["revision"] == snapshot["revision"]
    assert receipt["source"] == snapshot["source"]
    assert receipt["validationProvider"] == snapshot["provider"]
    assert receipt["atomIndices"] == {"atom:1": 0, "atom:2": 1}
    assert receipt["bondIndices"] == {"bond:1": 0}
    assert receipt["isomericSmiles"] == "CO"
    assert receipt["nStructures"] == 0
    destination = tmp_path / "topology.h5msm"
    file_receipt = _write_h5msm(system, destination)
    original_file = destination.read_bytes()
    assert file_receipt == {
        "format": "h5msm/1.0",
        "sha256": hashlib.sha256(original_file).hexdigest(),
    }
    restored = msm.h5msm.read(str(destination))
    assert msm.get(restored, n_structures=True) == 0
    assert msm.get(restored, element="atom", atom_id=True, atom_type=True) == [
        ["atom:1", "atom:2"],
        ["C", "O"],
    ]
    assert msm.get(
        restored, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True
    ) == [
        ["bond:1"],
        [[0, 1]],
        [1],
    ]
    with pytest.raises(FileExistsError):
        _write_h5msm(system, destination)
    assert destination.read_bytes() == original_file
    assert list(tmp_path.iterdir()) == [destination]


def test_topology_with_an_added_unbound_atom_and_no_bonds(snapshot):
    import molsysmt as msm

    snapshot["graph"] = {
        "atoms": [{"id": "draft-atom:1", "element": "N", "isotope": None, "formalCharge": 0}],
        "bonds": [],
    }
    request = {k: snapshot[k] for k in ("schemaVersion", "revision", "source", "graph")}
    snapshot["exports"] = prepare_draft({**request, "kind": "molecular-draft-request"})["exports"]
    system, receipt = receive_validated_draft(json.dumps(snapshot).encode())
    assert receipt["isomericSmiles"] == "N"
    assert receipt["atomIndices"] == {"draft-atom:1": 0}
    assert receipt["bondIndices"] == {}
    assert msm.get(system, n_structures=True) == 0
    assert msm.get(system, element="atom", atom_id=True, atom_type=True) == [
        ["draft-atom:1"],
        ["N"],
    ]
    assert msm.get(system, n_bonds=True) == 0


def test_owner_refuses_edited_file_kind_and_duplicate_members(snapshot):
    snapshot["kind"] = "sketcher-workspace-draft"
    with pytest.raises(DraftSnapshotError):
        receive_validated_draft(json.dumps(snapshot).encode())
    with pytest.raises(DraftSnapshotError):
        receive_validated_draft(b'{"kind":"first","kind":"second"}')


def test_owner_rechecks_the_retained_source_identity(snapshot):
    snapshot["graph"]["atoms"][0]["element"] = "N"
    with pytest.raises(UnsupportedFeatureError):
        receive_validated_draft(json.dumps(snapshot).encode())


def test_owner_refuses_smiles_from_a_different_revision(snapshot):
    snapshot["exports"]["smiles"] = "CCO"
    with pytest.raises(PreparationError):
        receive_validated_draft(json.dumps(snapshot).encode())


def test_owner_refuses_a_mol_with_the_same_chemistry_but_a_different_axis(snapshot):
    from rdkit import Chem

    molecule = Chem.MolFromMolBlock(snapshot["exports"]["mol"])
    snapshot["exports"]["mol"] = Chem.MolToMolBlock(Chem.RenumberAtoms(molecule, [1, 0]))
    with pytest.raises(PreparationError):
        receive_validated_draft(json.dumps(snapshot).encode())
