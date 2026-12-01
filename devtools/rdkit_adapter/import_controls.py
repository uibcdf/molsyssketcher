"""Generate finite, source-owned import inputs and independent native references."""

import argparse
import json
from pathlib import Path

from rdkit import Chem
from rdkit.Chem import rdDepictor

from .corpus import request_for

CASES = (
    ("smiles-triple", "smiles", "N#CCO"),
    ("smiles-isotope", "smiles", "[13CH3][NH3+]"),
    ("mol-v2000-tetra", "mol", "N[C@@H](C)C(=O)O"),
    ("mol-v3000-alkene", "mol", r"F/C=C\F"),
    ("sdf-crlf-alkene", "sdf", "F/C=C/F"),
    ("sdf-tetra", "sdf", "N[C@H](C)C(=O)O"),
    ("smiles-dative-copper", "smiles", "N->[Cu+2]<-N"),
    ("smiles-dative-zinc-reversed", "smiles", "[Zn+2]<-NCCN"),
    ("mol-v3000-dative-zinc", "mol", "CO->[Zn+2]<-N"),
    ("sdf-dative-platinum", "sdf", "[NH3]->[Pt+2](<-N)<-O"),
    ("mol-v2000-unknown-alkene", "mol", "FC=CCl"),
    ("mol-v3000-unknown-alkene", "mol", "OC(C)=C(Cl)F"),
    ("sdf-mixed-alkene-stereo", "sdf", "F/C=C/F.FC=CCl"),
    ("mol-v2000-wavy-tetra", "mol", "NC(C)C(=O)O"),
    ("mol-v3000-wavy-tetra", "mol", "FC(Cl)(Br)I"),
    ("sdf-mixed-tetra-stereo", "sdf", "FC(Cl)[C@H](Br)I"),
    ("mol-v3000-shared-wavy-centers", "mol", "FC(Cl)C(Br)I"),
    ("sdf-mixed-unknown-markers", "sdf", "NC(C)C(=O)O.FC=CCl"),
    ("smiles-isotope-radical", "smiles", "[13CH2]C"),
    ("mol-v2000-two-electrons", "mol", "[CH2]"),
    ("mol-v3000-oxygen-radical", "mol", "CC[O]"),
    ("sdf-charged-radical", "sdf", "[Na+].[O-]"),
    ("smiles-atom-maps", "smiles", "[OH:1234][C:999](=[O:7])[CH2:7]N"),
    ("mol-v2000-atom-maps", "mol", "[CH3:7][CH2:999]O"),
    ("mol-v3000-atom-maps", "mol", "[13CH3:1000][C:12](=[O:35])O"),
    ("sdf-v3000-atom-maps", "sdf", "[CH3:2048][OH:2048]"),
    ("mol-v3000-relative-stereo", "mol", "[C@H](F)(CC)[C@H](C)O |o7:0,4|"),
    ("mol-v3000-separate-or-groups", "mol", "C[C@H](F)C[C@H](O)Cl |o3:1,o9:4|"),
    ("sdf-v3000-mixed-stereo-groups", "sdf", "C[C@H](F)C[C@H](O)[C@H](Br)Cl |a:1,o5:4,&8:6|"),
    ("mol-v3000-independent-stereo-components", "mol", "N[C@@H](C)C(=O)O.C[C@H](F)O |a:1,o3:7|"),
    ("smiles-maleic-acid", "smiles", r"O=C(O)/C=C\C(=O)O"),
    ("mol-v3000-fumaric-acid", "mol", "O=C(O)/C=C/C(=O)O"),
    ("sdf-assigned-isotope", "sdf", r"[2H]/C(F)=C(/Cl)Br"),
    ("sdf-isotopic-tetrahedral", "sdf", "[2H][13C@](F)(Cl)[H]"),
    ("smiles-pseudoasymmetric-r", "smiles", "F[C@H]([C@H](Br)Cl)[C@@H](Br)Cl"),
    ("smiles-pseudoasymmetric-s", "smiles", "F[C@@H]([C@H](Br)Cl)[C@@H](Br)Cl"),
    ("smiles-pseudoasymmetric-e", "smiles", r"F/C(Cl)=C(\[C@H](Br)I)[C@@H](Br)I"),
    ("sdf-v3000-pseudoasymmetric-z", "sdf", "F/C(Cl)=C(/[C@H](Br)I)[C@@H](Br)I"),
    ("mol-v3000-relative-alkene-z", "mol", "F/C(Cl)=C(/[C@H](Br)I)[C@@H](Br)I |o7:4,7|"),
    ("mol-v3000-relative-alkene-e", "mol", "F/C(Cl)=C(/[C@@H](Br)I)[C@H](Br)I |o7:4,7|"),
)

ASSIGNED_ALKENES = {
    "mol-v3000-alkene": {1: "Z"},
    "sdf-crlf-alkene": {1: "E"},
    "sdf-mixed-alkene-stereo": {1: "E"},
    "smiles-maleic-acid": {3: "Z"},
    "mol-v3000-fumaric-acid": {3: "E"},
    "sdf-assigned-isotope": {2: "E"},
    "smiles-pseudoasymmetric-e": {2: "e"},
    "sdf-v3000-pseudoasymmetric-z": {2: "z"},
}

ASSIGNED_TETRAHEDRAL = {
    "mol-v2000-tetra": {1: "S"},
    "sdf-tetra": {1: "R"},
    "sdf-mixed-tetra-stereo": {3: "R"},
    "mol-v3000-independent-stereo-components": {1: "S"},
    "sdf-isotopic-tetrahedral": {1: "R"},
    "smiles-pseudoasymmetric-r": {1: "r", 2: "S", 5: "R"},
    "smiles-pseudoasymmetric-s": {1: "s", 2: "S", 5: "R"},
    "smiles-pseudoasymmetric-e": {4: "R", 7: "S"},
    "sdf-v3000-pseudoasymmetric-z": {4: "R", 7: "S"},
}

UNKNOWN_ALKENES = {
    "mol-v2000-unknown-alkene": (1, 2),
    "mol-v3000-unknown-alkene": (1, 3),
    "sdf-mixed-alkene-stereo": (5, 6),
    "sdf-mixed-unknown-markers": (7, 8),
}
UNKNOWN_TETRAHEDRAL = {
    "mol-v2000-wavy-tetra": {"endpoints": (1, 2), "centers": (1,)},
    "mol-v3000-wavy-tetra": {"endpoints": (1, 2), "centers": (1,)},
    "sdf-mixed-tetra-stereo": {"endpoints": (0, 1), "centers": (1,)},
    "mol-v3000-shared-wavy-centers": {"endpoints": (1, 3), "centers": (1, 3)},
    "sdf-mixed-unknown-markers": {"endpoints": (1, 2), "centers": (1,)},
}


def generate():
    controls = []
    for case_id, format_name, smiles in CASES:
        parser = Chem.SmilesParserParams()
        parser.removeHs = False
        molecule = Chem.MolFromSmiles(smiles, parser)
        unknown_endpoints = UNKNOWN_ALKENES.get(case_id)
        if unknown_endpoints:
            molecule.GetBondBetweenAtoms(*unknown_endpoints).SetStereo(Chem.BondStereo.STEREOANY)
        unknown_tetrahedral = UNKNOWN_TETRAHEDRAL.get(case_id)
        if unknown_tetrahedral:
            molecule.GetBondBetweenAtoms(*unknown_tetrahedral["endpoints"]).SetBondDir(
                Chem.BondDir.UNKNOWN
            )
        reference_smiles = Chem.MolToSmiles(molecule, isomericSmiles=True)
        radicals = {
            atom.GetIdx(): atom.GetNumRadicalElectrons()
            for atom in molecule.GetAtoms()
            if atom.GetNumRadicalElectrons()
        }
        atom_map_numbers = {
            atom.GetIdx(): atom.GetAtomMapNum()
            for atom in molecule.GetAtoms()
            if atom.GetAtomMapNum()
        }
        stereo_groups = []
        for group in molecule.GetStereoGroups():
            kind = str(group.GetGroupType()).removeprefix("STEREO_").lower()
            stereo_groups.append(
                {
                    "kind": kind,
                    "atomIds": [f"atom:{atom.GetIdx()}" for atom in group.GetAtoms()],
                    **({"number": group.GetReadId()} if kind != "absolute" else {}),
                }
            )
        stereo_groups.sort(key=lambda group: (group["kind"], group.get("number", 0)))
        if stereo_groups:
            Chem.ForwardStereoGroupIds(molecule)
        if format_name == "smiles":
            data = " " + smiles + "\n"
        else:
            rdDepictor.Compute2DCoords(molecule)
            data = Chem.MolToMolBlock(molecule, forceV3000="v3000" in case_id)
            if format_name == "sdf":
                data += ">  <control_id>\n" + case_id + "\n\n$$$$\n"
        if "crlf" in case_id:
            data = data.replace("\n", "\r\n")
        legacy = request_for({"id": case_id, "smiles": smiles})
        context = legacy["context"]
        context["chemicalState"] = f"declared-{format_name}"
        controls.append(
            {
                "id": case_id,
                "referenceSmiles": reference_smiles,
                "unknownDoubleEndpoints": unknown_endpoints,
                **(
                    {"assignedDoubleStereo": ASSIGNED_ALKENES[case_id]}
                    if case_id in ASSIGNED_ALKENES
                    else {}
                ),
                **(
                    {"assignedTetrahedralStereo": ASSIGNED_TETRAHEDRAL[case_id]}
                    if case_id in ASSIGNED_TETRAHEDRAL
                    else {}
                ),
                **({"unknownTetrahedral": unknown_tetrahedral} if unknown_tetrahedral else {}),
                **({"radicals": radicals} if radicals else {}),
                **({"atomMapNumbers": atom_map_numbers} if atom_map_numbers else {}),
                **({"stereoGroups": stereo_groups} if stereo_groups else {}),
                "request": {
                    "schemaVersion": 1,
                    "kind": "molecular-preparation-request",
                    "documentId": legacy["documentId"],
                    "original": {"format": format_name, "data": data, "source": legacy["source"]},
                    "context": context,
                },
            }
        )
    return controls


def bond_stereo_refusals():
    """Mark known writer output to exercise conflicting input declarations."""
    controls = []
    for case_id, format_name, smiles, index, v3000, marker in (
        ("mol-v2000-orphan-wedge", "mol", "CCO", 0, False, 1),
        ("sdf-v3000-orphan-dash", "sdf", "CCO.F[C@](Cl)(Br)I", 0, True, 3),
        ("mol-v2000-orphan-cross", "mol", "CC=C", 1, False, 3),
        ("sdf-v3000-orphan-cross", "sdf", "CC=C", 1, True, 2),
    ):
        molecule = Chem.MolFromSmiles(smiles)
        rdDepictor.Compute2DCoords(molecule)
        lines = Chem.MolToMolBlock(molecule, forceV3000=v3000).splitlines()
        if v3000:
            row = lines.index("M  V30 BEGIN BOND") + 1 + index
            assert lines[row].startswith(f"M  V30 {index + 1} ") and "CFG=" not in lines[row]
            lines[row] += f" CFG={marker}"
        else:
            row = 4 + molecule.GetNumAtoms() + index
            assert lines[row][9:12].strip() in ("", "0")
            lines[row] = lines[row][:9] + f"{marker:3d}" + lines[row][12:]
        data = "\n".join(lines) + "\n"
        if format_name == "sdf":
            data += ">  <label>\nMarked bond control\n\n$$$$\n"
        controls.append(
            {
                "id": case_id,
                "input": {
                    "format": format_name,
                    "data": data,
                    "fileName": f"{case_id}.{format_name}",
                },
            }
        )
    return controls


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--stereo-interface", action="store_true")
    arguments = parser.parse_args()
    diagrams = Path(__file__).resolve().parents[2] / "tests/data/interaction-diagrams.json"
    diagram = json.loads(diagrams.read_text(encoding="utf-8"))["cases"][0]["input"]
    payload = {"schemaVersion": 1, "controls": generate(), "diagram": diagram}
    if arguments.stereo_interface:
        from devtools.molsysmt_adapter.stereo_interface import make_stereo_interface

        payload["bondStereoRefusals"] = bond_stereo_refusals()
        payload["stereoInterface"] = make_stereo_interface(payload["controls"])
        payload["tetrahedralInterface"] = make_stereo_interface(
            payload["controls"], "mol-v3000-shared-wavy-centers"
        )
        payload["radicalInterface"] = make_stereo_interface(
            payload["controls"], "smiles-isotope-radical"
        )
        payload["atomMapInterface"] = make_stereo_interface(payload["controls"], "smiles-atom-maps")
        payload["enhancedStereoInterface"] = make_stereo_interface(
            payload["controls"], "mol-v3000-relative-stereo"
        )
        payload["assignedStereoInterface"] = make_stereo_interface(
            payload["controls"], "mol-v3000-fumaric-acid"
        )
        payload["pseudoasymmetricStereoInterface"] = make_stereo_interface(
            payload["controls"], "sdf-v3000-pseudoasymmetric-z"
        )
        payload["assignedTetrahedralInterface"] = make_stereo_interface(
            payload["controls"], "sdf-isotopic-tetrahedral"
        )
    arguments.output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
