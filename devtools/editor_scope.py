"""Finite provider checks for the proposed editing scope. Run on a disposable directory."""

import argparse
import json
from pathlib import Path

import molsysmt as msm
from rdkit import Chem, rdBase

from devtools.molsysmt_adapter.receive_draft import _write_h5msm, receive_validated_draft
from devtools.rdkit_adapter._private.smonitor import AdapterError
from devtools.rdkit_adapter.corpus import request_for
from devtools.rdkit_adapter.draft import prepare_draft


def source_request(name, data, fmt="smiles"):
    ref = request_for({"id": name, "smiles": data})
    return {
        "schemaVersion": 1,
        "kind": "molecular-draft-request",
        "revision": name,
        "source": {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": name,
            "original": {"format": fmt, "data": data, "source": ref["source"]},
            "context": ref["context"],
        },
        "graph": None,
    }


def profile(request):
    try:
        prepare_draft(request)
        return "accepted"
    except AdapterError as error:
        return type(error).__name__


def axis(mol):
    """Compare attributes in native order, including atom maps and aromatic flags."""
    return (
        [
            (
                a.GetSymbol(),
                a.GetIsotope(),
                a.GetFormalCharge(),
                a.GetNumRadicalElectrons(),
                a.GetTotalNumHs(),
                a.GetAtomMapNum(),
                a.GetIsAromatic(),
            )
            for a in mol.GetAtoms()
        ],
        [
            (
                tuple(sorted((b.GetBeginAtomIdx(), b.GetEndAtomIdx()))),
                str(b.GetBondType()),
                b.GetIsAromatic(),
            )
            for b in mol.GetBonds()
        ],
    )


def exercise(name, text, folder):
    """Check the native providers independently of the draft admission profile."""
    mol = Chem.MolFromSmiles(text)
    assert mol is not None
    smiles = Chem.MolToSmiles(mol, isomericSmiles=True)
    block = Chem.MolToMolBlock(mol)
    reopened = Chem.MolFromMolBlock(block, removeHs=False)
    assert reopened is not None
    row = dict(
        smiles=text,
        sourceDraft=profile(source_request(name, text)),
        smilesRoundTrip=Chem.MolToSmiles(Chem.MolFromSmiles(smiles), isomericSmiles=True) == smiles,
        molRoundTrip=Chem.MolToSmiles(reopened, isomericSmiles=True) == smiles,
        molAxis=axis(reopened) == axis(mol),
    )
    try:
        reopened.RemoveAllConformers()
        system = msm.convert(reopened, to_form="molsysmt.MolSys")
        direct = msm.convert(system, to_form="rdkit.Mol")
        row["directSmiles"] = Chem.MolToSmiles(direct, isomericSmiles=True)
        row["directAxis"] = axis(direct) == axis(mol)
        row["inputMaps"] = [a.GetAtomMapNum() for a in mol.GetAtoms()]
        row["directMaps"] = [a.GetAtomMapNum() for a in direct.GetAtoms()]
        path = folder / (name + ".h5msm")
        msm.h5msm.write(system, str(path), format_version="1.0")
        restored = msm.h5msm.read(str(path))
        row["structures"] = int(msm.get(restored, n_structures=True))
        result = msm.convert(restored, to_form="rdkit.Mol")
        row["returnedSmiles"] = Chem.MolToSmiles(result, isomericSmiles=True)
        row["reopenedMaps"] = [a.GetAtomMapNum() for a in result.GetAtoms()]
        row["roundTrip"] = row["returnedSmiles"] == smiles
        row["returnedAxis"] = axis(result) == axis(mol)
        if name == "mapped":
            row["sourceMapsAfterMol"] = [atom.GetAtomMapNum() for atom in reopened.GetAtoms()]
            row["directFromSmilesMaps"] = [
                atom.GetAtomMapNum()
                for atom in msm.convert(
                    msm.convert(mol, to_form="molsysmt.MolSys"), to_form="rdkit.Mol"
                ).GetAtoms()
            ]
    except Exception as exc:
        raise RuntimeError(f"Provider round trip failed for {name}") from exc
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output", type=Path, help="New directory for the temporary topologies and result.json"
    )
    folder = parser.parse_args().output
    folder.mkdir()
    cases = {
        "control": "CCO",
        "fluorine": "CCF",
        "chlorine": "CCCl",
        "bromine": "CCBr",
        "iodine": "CCI",
        "isotope": "[13CH3]CO",
        "charge": "C[NH3+]",
        "aromatic": "c1ccccc1",
        "stereo": "C[C@H](O)Cl",
        "unknown": "CC=CC",
        "mapped": "[CH3:1]CO",
    }
    report = {
        "rdkit": rdBase.rdkitVersion,
        "molsysmt": msm.__version__,
        "cases": {name: exercise(name, text, folder) for name, text in cases.items()},
    }
    original = source_request("ethanol", "CCO")
    graph = prepare_draft(original)["graph"]
    original["graph"] = graph
    graph["atoms"][2]["element"] = "N"
    report["replaceWithSameId"] = profile(original)
    graph["atoms"][2]["id"] = "draft-atom:1"
    graph["bonds"][1]["id"] = "draft-bond:1"
    graph["bonds"][1]["atoms"][1] = "draft-atom:1"
    prepared = prepare_draft(original)
    snapshot = {
        **original,
        "kind": "validated-molecular-draft",
        "provider": prepared["provider"],
        "exports": prepared["exports"],
    }
    system, receipt = receive_validated_draft(json.dumps(snapshot).encode())
    _write_h5msm(system, folder / "replacement.h5msm")
    restored = msm.h5msm.read(str(folder / "replacement.h5msm"))
    if msm.get(restored, element="atom", atom_id=True) != list(receipt["atomIndices"]):
        raise ValueError("Replacement atom labels changed")
    if msm.get(restored, element="bond", bond_id=True) != list(receipt["bondIndices"]):
        raise ValueError("Replacement bond labels changed")
    if Chem.MolToSmiles(msm.convert(restored, to_form="rdkit.Mol")) != "CCN":
        raise ValueError("Replacement chemistry changed")
    report["replaceWithFreshIds"] = {
        k: receipt[k] for k in ("isomericSmiles", "atomIndices", "bondIndices", "nStructures")
    }
    block = Chem.MolToMolBlock(Chem.MolFromSmiles("CCO"))
    report["sourceFormats"] = {
        fmt: profile(source_request(fmt, text, fmt))
        for fmt, text in (("mol", block), ("sdf", block + "$$$$\n"))
    }
    if report["cases"]["control"]["sourceDraft"] != "accepted":
        raise ValueError("The ethanol control could not open a draft")
    for label in ("control", "fluorine", "chlorine", "bromine", "iodine"):
        row = report["cases"][label]
        if (
            not all(
                row[key]
                for key in (
                    "molAxis",
                    "smilesRoundTrip",
                    "molRoundTrip",
                    "returnedAxis",
                    "roundTrip",
                )
            )
            or row["structures"] != 0
        ):
            raise ValueError(f"Round trip changed {label}")
    if (
        report["replaceWithSameId"] != "UnsupportedFeatureError"
        or receipt["isomericSmiles"] != "CCN"
    ):
        raise ValueError("Unexpected atom replacement or identity policy")
    (folder / "result.json").write_text(json.dumps(report, indent=2) + "\n")
    print(folder / "result.json")


if __name__ == "__main__":
    main()
