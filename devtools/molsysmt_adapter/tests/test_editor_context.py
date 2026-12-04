"""Receive a native ethanol interaction with the editor's exact source context."""

import json
from math import pi

import pytest

from devtools.editor_experiment.native_interactions import OUTPUT, generate
from devtools.molsysmt_adapter import verify_quantity_records


def test_editor_hydrogen_bond_retains_native_scope_roles_and_quantities():
    result = generate()
    assert result == json.loads(OUTPUT.read_text())
    source = result["source"]
    page = result["page"]
    native = page["native"]
    observed = native["page"]
    assert source["original"]["data"] == "CCO\n"
    context = source["context"]
    assert context == page["document"]["parents"][0]
    assert context == page["document"]["analyses"][0]["parents"][0]
    assert native["evaluationScope"]["mode"] == "between"
    assert observed["parameters"]["method"] == "baker_hubbard"
    assert observed["occurrence_indices"] == [0]
    assert observed["participant_roles"] == ["donor", "hydrogen", "acceptor"]
    members = {atom["index"]: atom for atom in page["correspondence"]["atoms"]}
    donor, hydrogen, acceptor = [members[index] for index in observed["participant_atoms"]]
    assert (donor["sourceIndex"], donor["parentIndex"], donor["atomId"]) == (2, 0, "O2")
    assert (hydrogen["parentIndex"], hydrogen["atomId"]) == (0, "H9")
    assert (acceptor["sourceIndex"], acceptor["parentIndex"], acceptor["atomId"]) == (3, 1, "O3")
    assert observed["measure_units"]["donor_acceptor_distance"] == "nm"
    assert observed["measurements"]["donor_acceptor_distance"] == pytest.approx([0.3])
    assert observed["measure_units"]["dha_angle"] == "radians"
    assert observed["measurements"]["dha_angle"] == pytest.approx([pi])
    verify_quantity_records(observed, native["quantityRecords"])
