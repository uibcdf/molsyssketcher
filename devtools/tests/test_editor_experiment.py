"""Native engine evidence for the fixed internal ethanol draft corpus."""

import json

from rdkit import Chem

from devtools.editor_experiment.corpus import OUTPUT, generate, graph


def test_native_editor_corpus_is_reproducible():
    assert generate() == json.loads(OUTPUT.read_text())


def test_native_validity_and_implicit_hydrogens_are_recomputed():
    corpus = generate()
    assert corpus["source"]["original"]["data"] == "CCO\n"
    for name, smiles in {"single": "CCO", "double": "C=CO", "carbonyl": "CC=O"}.items():
        case = corpus["cases"][name]
        assert case["validation"]["status"] == "valid"
        assert case["validation"]["isomericSmiles"] == smiles
    original = corpus["cases"]["single"]["layouts"][0]["document"]
    edited = corpus["cases"]["double"]["layouts"][0]["document"]
    assert original["atoms"][1]["hydrogenCount"] == 2
    assert edited["atoms"][1]["hydrogenCount"] == 1


def test_invalid_native_draft_is_retained_without_a_fabricated_preparation():
    case = generate()["cases"]["invalid-oxygen"]
    assert case["graph"]["bonds"][1]["order"] == 3
    assert case["validation"]["status"] == "invalid"
    assert case["validation"]["reason"] == "AtomValenceException"
    assert case["layouts"] == []


def test_six_bond_order_layouts_keep_chemistry_and_stable_correspondence():
    corpus = generate()
    count = 0
    for name in ("single", "double", "carbonyl"):
        case = corpus["cases"][name]
        for record in case["layouts"]:
            molecule = Chem.MolFromMolBlock(record["reference"]["molBlock"], removeHs=False)
            assert graph(molecule) == case["graph"]
            assert Chem.MolToSmiles(molecule) == case["validation"]["isomericSmiles"]
            assert [a["id"] for a in record["document"]["atoms"]] == ["atom:0", "atom:1", "atom:2"]
            assert record["document"]["original"]["source"]["generation"] in {
                "original",
                "double",
                "carbonyl",
            }
            count += 1
    assert count == 6


def test_terminal_carbon_deletion_keeps_surviving_ids_after_native_renumbering():
    corpus = generate()
    case = corpus["cases"]["remove-terminal-carbon"]
    assert corpus["source"]["original"]["data"] == "CCO\n"
    assert case["validation"]["isomericSmiles"] == "CO"
    assert [atom["id"] for atom in case["graph"]["atoms"]] == ["atom:1", "atom:2"]
    assert case["graph"]["bonds"] == [{"id": "bond:1", "atoms": ["atom:1", "atom:2"], "order": 1}]

    [layout] = case["layouts"]
    assert layout["preparedToDraft"] == {
        "atoms": {"atom:0": "atom:1", "atom:1": "atom:2"},
        "bonds": {"bond:0": "bond:1"},
    }
    native = Chem.MolFromMolBlock(layout["reference"]["molBlock"], removeHs=False)
    assert [(a.GetIdx(), a.GetAtomMapNum(), a.GetTotalNumHs()) for a in native.GetAtoms()] == [
        (0, 2, 3),
        (1, 3, 1),
    ]
    assert [
        (a["id"], a["providerIndex"], a["atomMapNumber"]) for a in layout["document"]["atoms"]
    ] == [
        ("atom:1", 0, 2),
        ("atom:2", 1, 3),
    ]
    assert layout["document"]["bonds"] == [
        {"id": "bond:1", "providerIndex": 0, "atoms": ["atom:1", "atom:2"]}
    ]
