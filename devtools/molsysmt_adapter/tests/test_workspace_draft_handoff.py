"""Exercise the explicit production draft handoff with the native owners."""

import hashlib
import json
from pathlib import Path

import pytest

from devtools.molsysmt_adapter._private.smonitor import DraftSnapshotError, DraftTopologyError
from devtools.molsysmt_adapter.receive_draft import (
    _convert_draft_topology,
    _write_h5msm,
    receive_validated_draft,
)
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


@pytest.mark.parametrize("kind", ["atom", "bond"])
def test_owner_refuses_an_identity_outside_the_retained_source(snapshot, kind):
    snapshot["graph"][kind + "s"][0]["id"] = kind + ":99"
    if kind == "atom":
        snapshot["graph"]["bonds"][0]["atoms"][0] = "atom:99"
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


def test_native_conversion_rejects_map_loss_even_with_matching_topology():
    import molsysmt as msm
    from rdkit import Chem

    graph = json.loads(CORPUS.read_text())["initialGraph"]
    source = Chem.MolFromSmiles("[CH3:1]CO")
    report = msm.get_conversion_report(source, to_form="molsysmt.MolSys")
    assert report.outcome == "lossy"
    assert [(i.kind, i.scope) for i in report.issues if i.attribute == "atom_map"] == [
        ("unsupported", "source_metadata")
    ]
    with pytest.raises(DraftTopologyError) as caught:
        _convert_draft_topology(source, graph, msm)
    assert isinstance(caught.value.__cause__, msm.NotCompatibleConversionError)
    assert [atom.GetAtomMapNum() for atom in source.GetAtoms()] == [1, 0, 0]
    _, indices, bonds = _convert_draft_topology(Chem.MolFromSmiles("CCO"), graph, msm)
    assert indices == {"atom:0": 0, "atom:1": 1, "atom:2": 2}
    assert bonds == {"bond:0": 0, "bond:1": 1}


def test_recorda_reopens_owner_conversion_and_strict_map_refusal(tmp_path):
    import molsysmt as msm
    from rdkit import Chem

    recorda = pytest.importorskip("recorda")
    graph = json.loads(CORPUS.read_text())["initialGraph"]
    with recorda.session("owner", path=tmp_path / "conversion") as session:
        with recorda.call("test.receiver", return_recorda=True) as parent:
            _convert_draft_topology(Chem.MolFromSmiles("CCO"), graph, msm)
            with pytest.raises(DraftTopologyError) as caught:
                _convert_draft_topology(Chem.MolFromSmiles("[CH3:1]CO"), graph, msm)
    assert isinstance(caught.value.__cause__, msm.NotCompatibleConversionError)
    reopened = recorda.inspect_operation(session.path, parent.operation_id)
    assert reopened == parent.record
    accepted, refused = [op for op in reopened.operations if op["name"] == "molsysmt.convert"]
    for op in (accepted, refused):
        assert op["parent_id"] == parent.operation_id
        assert op["parameters"]["strict"] is True
    assert accepted["status"] == "succeeded"
    assert accepted["outputs"]["graph_preflight"]["outcome"] == "equivalent"
    assert refused["status"] == "failed"
    loss = refused["outputs"]["rejection"]
    assert loss["reason"] == "strict_loss"
    assert loss["fields"] == ["atom_map"]
