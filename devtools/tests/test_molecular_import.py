"""Native owner evidence for the declared molecular source and export profile."""

import json
import subprocess
import sys

import pytest
from rdkit import Chem

from devtools.check_svg_chemistry import (
    verify_assigned_double_stereo,
    verify_assigned_tetrahedral_stereo,
)
from devtools.rdkit_adapter import prepare_source
from devtools.rdkit_adapter._private.smonitor import (
    ArgumentError,
    MalformedInputError,
    UnsupportedFeatureError,
)
from devtools.rdkit_adapter.import_controls import CASES, bond_stereo_refusals, generate


@pytest.fixture(scope="module")
def controls():
    return {item["id"]: item for item in generate()}


@pytest.mark.parametrize(
    "case_id",
    [case_id for case_id, _, _ in CASES],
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
    unknown_endpoints = item["unknownDoubleEndpoints"]
    unknown_tetrahedral = item.get("unknownTetrahedral")
    stereo_groups = item.get("stereoGroups", [])
    assert exports["smiles"] == (
        None
        if unknown_endpoints or unknown_tetrahedral or stereo_groups
        else item["referenceSmiles"]
    )
    exported = Chem.MolFromMolBlock(exports["mol"], removeHs=False, strictParsing=True)
    assert Chem.MolToSmiles(exported, isomericSmiles=True) == item["referenceSmiles"]
    verify_assigned_double_stereo(exported, document, item.get("assignedDoubleStereo", {}))
    verify_assigned_tetrahedral_stereo(
        exported, document, item.get("assignedTetrahedralStereo", {})
    )
    assert document.get("stereoGroups", []) == stereo_groups
    assert sorted(
        (str(group.GetGroupType()), group.GetReadId(), sorted(a.GetIdx() for a in group.GetAtoms()))
        for group in exported.GetStereoGroups()
    ) == sorted(
        (
            f"STEREO_{group['kind'].upper()}",
            group.get("number", 0),
            sorted(int(atom.rsplit(":", 1)[1]) for atom in group["atomIds"]),
        )
        for group in stereo_groups
    )
    if stereo_groups:
        assert exports["mol"].splitlines()[3].endswith("V3000")
    radicals = item.get("radicals", {})
    assert {
        atom["providerIndex"]: atom["radicalElectrons"]
        for atom in document["atoms"]
        if "radicalElectrons" in atom
    } == radicals
    atom_map_numbers = item.get("atomMapNumbers", {})
    assert {
        atom["providerIndex"]: atom["atomMapNumber"]
        for atom in document["atoms"]
        if "atomMapNumber" in atom
    } == atom_map_numbers
    assert {
        atom.GetIdx(): atom.GetAtomMapNum() for atom in exported.GetAtoms() if atom.GetAtomMapNum()
    } == atom_map_numbers
    if atom_map_numbers:
        reread_smiles = Chem.MolFromSmiles(exports["smiles"])
        assert Chem.MolToSmiles(reread_smiles, isomericSmiles=True) == item["referenceSmiles"]
        expected_version = "V3000" if max(atom_map_numbers.values()) > 999 else "V2000"
        assert exports["mol"].splitlines()[3].endswith(expected_version)
    assert {
        atom.GetIdx(): atom.GetNumRadicalElectrons()
        for atom in exported.GetAtoms()
        if atom.GetNumRadicalElectrons()
    } == radicals
    unknown = [
        {bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()}
        for bond in exported.GetBonds()
        if bond.GetStereo() == Chem.BondStereo.STEREOANY
    ]
    assert unknown == ([set(unknown_endpoints)] if unknown_endpoints else [])
    expected_centers = set(unknown_tetrahedral["centers"]) if unknown_tetrahedral else set()
    assert {
        center.centeredOn
        for center in Chem.FindPotentialStereo(exported)
        if center.type == Chem.StereoType.Atom_Tetrahedral
        and center.specified == Chem.StereoSpecified.Unknown
    } == expected_centers
    Chem.ReapplyMolBlockWedging(exported)
    assert [
        {bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()}
        for bond in exported.GetBonds()
        if bond.GetBondDir() == Chem.BondDir.UNKNOWN
    ] == ([set(unknown_tetrahedral["endpoints"])] if unknown_tetrahedral else [])
    if case_id == "sdf-crlf-alkene":
        assert "\r\n>  <control_id>\r\n" in document["original"]["data"]
        assert "control_id" not in exports["mol"]

    smiles = next(smiles for name, _, smiles in CASES if name == case_id)
    native = Chem.MolFromSmiles(smiles)
    directed = [
        (bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())
        for bond in native.GetBonds()
        if bond.GetBondType() == Chem.BondType.DATIVE
    ]
    atoms = {atom["id"]: atom["providerIndex"] for atom in document["atoms"]}
    display = {atom["id"]: atom["atomId"] for atom in document["depiction"]["atoms"]}
    semantic = {bond["id"]: bond for bond in document["bonds"]}
    declared_unknown = [
        {atoms[atom] for atom in bond["atoms"]}
        for bond in semantic.values()
        if bond.get("unknownDoubleStereo")
    ]
    assert declared_unknown == unknown
    assert [
        (
            {atoms[atom] for atom in bond["atoms"]},
            {atoms[atom] for atom in bond["unknownTetrahedralAtoms"]},
        )
        for bond in semantic.values()
        if "unknownTetrahedralAtoms" in bond
    ] == (
        [(set(unknown_tetrahedral["endpoints"]), expected_centers)] if unknown_tetrahedral else []
    )
    received = []
    for bond in document["depiction"]["bonds"]:
        declared = semantic[bond["bondId"]]
        if bond["style"] == "dative":
            donor = declared["dativeFrom"]
            acceptor = next(atom for atom in declared["atoms"] if atom != donor)
            assert donor == display[bond["from"]]
            received.append((atoms[donor], atoms[acceptor]))
        else:
            assert "dativeFrom" not in declared
        assert (bond["style"] == "crossed-double") == (declared.get("unknownDoubleStereo") is True)
        assert (bond["style"] == "wavy") == ("unknownTetrahedralAtoms" in declared)
    assert sorted(received) == sorted(directed)
    if directed:
        assert "V3000" in exports["mol"]


def test_preserves_explicit_hydrogen_and_disconnected_atoms(controls):
    request = controls["smiles-triple"]["request"]
    for data, hydrogen_count, bond_count in [("[H]OC", 1, 2), ("[Na+].[Cl-]", 0, 0)]:
        result = prepare_source({**request, "original": {**request["original"], "data": data}})
        assert sum(atom["element"] == "H" for atom in result["document"]["atoms"]) == hydrogen_count
        assert len(result["document"]["bonds"]) == bond_count
        parsed = Chem.MolFromMolBlock(result["exports"]["mol"], removeHs=False)
        assert sum(atom.GetAtomicNum() == 1 for atom in parsed.GetAtoms()) == hydrogen_count


def test_refuses_wavy_bond_unrelated_to_a_tetrahedral_center(controls):
    from rdkit.Chem import rdDepictor

    molecule = Chem.MolFromSmiles("CCO")
    molecule.GetBondWithIdx(0).SetBondDir(Chem.BondDir.UNKNOWN)
    rdDepictor.Compute2DCoords(molecule)
    data = Chem.MolToMolBlock(molecule)
    request = controls["mol-v2000-wavy-tetra"]["request"]
    with pytest.raises(UnsupportedFeatureError):
        prepare_source({**request, "original": {**request["original"], "data": data}})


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
        ("smiles", "FC=CCl", UnsupportedFeatureError),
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


@pytest.mark.parametrize(
    "data",
    [
        "FC(Cl)=[C@AL1]=C(Br)I",
        "F[C@](F)(Cl)Br",
        "C/C",
        "C/C=C",
        "F/C=C/Cl.C/C",
    ],
)
def test_refuses_lost_smiles_stereo_declarations(controls, data):
    request = controls["smiles-triple"]["request"]
    with pytest.raises(UnsupportedFeatureError):
        prepare_source({**request, "original": {**request["original"], "data": data}})


@pytest.mark.parametrize("case", bond_stereo_refusals(), ids=lambda case: case["id"])
def test_refuses_stereo_bond_markers_without_a_native_assignment(controls, case):
    request = controls["mol-v2000-tetra"]["request"]
    raw = case["input"]
    with pytest.raises(UnsupportedFeatureError):
        prepare_source(
            {
                **request,
                "original": {
                    **request["original"],
                    "format": raw["format"],
                    "data": raw["data"],
                },
            }
        )


def test_host_stereo_setting_cannot_hide_an_explicit_unsupported_center(controls):
    request = controls["smiles-triple"]["request"]
    data = "FC(Cl)=[C@AL1]=C(Br)I.F[C@@](Cl)(Br)I"
    configured = Chem.GetAllowNontetrahedralChirality()
    try:
        Chem.SetAllowNontetrahedralChirality(False)
        with pytest.raises(UnsupportedFeatureError):
            prepare_source({**request, "original": {**request["original"], "data": data}})
    finally:
        Chem.SetAllowNontetrahedralChirality(configured)


@pytest.mark.parametrize(
    ("case_id", "representative"),
    [
        ("mol-v3000-relative-alkene-z", "z"),
        ("mol-v3000-relative-alkene-e", "e"),
    ],
)
def test_relative_alkene_retains_geometry_without_an_absolute_descriptor(
    controls, case_id, representative
):
    from rdkit.Chem import rdCIPLabeler

    item = controls[case_id]
    result = prepare_source(item["request"])
    assert result["document"]["stereoGroups"] == [
        {"kind": "or", "number": 7, "atomIds": ["atom:4", "atom:7"]}
    ]
    assert all("assignedDoubleStereo" not in bond for bond in result["document"]["bonds"])
    reread = Chem.MolFromMolBlock(result["exports"]["mol"], removeHs=False, strictParsing=True)
    rdCIPLabeler.AssignCIPLabels(reread)
    assert reread.GetBondWithIdx(2).GetProp("_CIPCode") == representative


@pytest.mark.parametrize(
    ("data", "label"),
    [("F[C@TH1](Cl)(Br)I", "S"), ("C/C=C/F", "E"), ("F/C=C(/Cl)\\Br", "Z")],
)
def test_admits_owner_assigned_smiles_stereo(controls, data, label):
    request = controls["smiles-triple"]["request"]
    result = prepare_source({**request, "original": {**request["original"], "data": data}})
    assert result["document"]["original"]["data"] == data
    assignments = {
        item[key]
        for axis, key in (
            ("atoms", "assignedTetrahedralStereo"),
            ("bonds", "assignedDoubleStereo"),
        )
        for item in result["document"][axis]
        if key in item
    }
    assert assignments == {label}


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
