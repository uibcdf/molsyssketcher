"""Verify the profile journey's chemical files in both hosts and the owner topology."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

import molsysmt as msm
from rdkit import Chem

from devtools.molsysmt_adapter.receive_draft import _write_h5msm, receive_validated_draft


def read_topology(folder, symbol, path):
    draft = json.loads((folder / (symbol + ".json")).read_text())
    data = (folder / (symbol + "-owner.json")).read_bytes()
    owner = json.loads(data)
    source = draft["workspace"]["molecular"]["document"]
    if (
        owner["graph"] != draft["draft"]["graph"]
        or owner["source"]["original"] != source["original"]
        or owner["source"]["context"] != source["context"]
        or owner["schemaVersion"] != 2
    ):
        raise ValueError(f"Source or graph changed for {symbol}")
    for molecule in (
        Chem.MolFromSmiles((folder / (symbol + ".smi")).read_text().strip()),
        Chem.MolFromMolBlock((folder / (symbol + ".mol")).read_text(), removeHs=False),
    ):
        if molecule is None or Chem.MolToSmiles(molecule, isomericSmiles=True) != "CC" + symbol:
            raise ValueError(f"Chemical file changed for {symbol}")
    system, received = receive_validated_draft(data)
    _write_h5msm(system, path)
    restored = msm.h5msm.read(str(path))
    if (
        received["inputSha256"] != sha256(data).hexdigest()
        or msm.get(restored, n_structures=True) != 0
        or msm.get(restored, element="atom", atom_id=True, atom_type=True)
        != [["atom:0", "atom:1", "draft-atom:1"], ["C", "C", symbol]]
        or msm.get(restored, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True)
        != [["bond:0", "draft-bond:1"], [[0, 1], [1, 2]], [1, 1]]
    ):
        raise ValueError(f"Topology changed for {symbol}")
    return owner


def imported_source(folder):
    file = json.loads((folder / "source-halogen.json").read_text())
    doc = file["molecular"]["document"]
    references = [
        doc["original"]["source"],
        doc["context"]["molecule"],
        doc["context"]["preparation"],
        doc["depiction"],
    ]
    generation = references[0]["generation"]
    if not generation or any(ref["generation"] != generation for ref in references):
        raise ValueError("The imported source has inconsistent generations")
    for ref in references:
        ref["generation"] = "same-import"
    return file


def check_exchange(original, reopened, output, host):
    """Re-read the other host's validated graph and verify the stored topology."""
    digests = {}
    for name, smiles in (
        ("nitrogen", "CCN"),
        ("F", "CCF"),
        ("Cl", "CCCl"),
        ("Br", "CCBr"),
        ("I", "CCI"),
        ("source-halogen", "CC"),
    ):
        saved = json.loads((original / (name + ".json")).read_bytes())
        data = (reopened / (name + "-owner.json")).read_bytes()
        owner = json.loads(data)
        source = saved.get("workspace", saved)["molecular"]["document"]
        graph = saved["draft"]["graph"]
        if (
            owner["graph"] != graph
            or owner["schemaVersion"] != saved["schemaVersion"]
            or owner["source"]["original"] != source["original"]
            or owner["source"]["context"] != source["context"]
            or owner["source"]["documentId"] != source["id"]
            or owner["exports"]["smiles"] != smiles
        ):
            raise ValueError(f"Cross-host ownership changed for {name}")
        system, receipt = receive_validated_draft(data)
        path = output / f"{host}-{name}-reopened.h5msm"
        _write_h5msm(system, path)
        restored = msm.h5msm.read(str(path))
        atoms = graph["atoms"]
        bonds = graph["bonds"]
        indices = {atom["id"]: i for i, atom in enumerate(atoms)}
        if (
            receipt["inputSha256"] != sha256(data).hexdigest()
            or receipt["atomIndices"] != indices
            or receipt["bondIndices"] != {bond["id"]: i for i, bond in enumerate(bonds)}
            or msm.get(restored, n_structures=True) != 0
            or msm.get(restored, element="atom", atom_id=True, atom_type=True)
            != [[a["id"] for a in atoms], [a["element"] for a in atoms]]
            or msm.get(
                restored, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True
            )
            != [
                [b["id"] for b in bonds],
                [[indices[a] for a in b["atoms"]] for b in bonds],
                [b["order"] for b in bonds],
            ]
        ):
            raise ValueError(f"Cross-host topology changed for {name}")
        digests[f"{host}/{name}"] = sha256(data).hexdigest()
    return digests


def check(browser, qt, output, exchange=None):
    output.mkdir()
    digests = {}
    for symbol in ("F", "Cl", "Br", "I"):
        for suffix in (".json", "-owner.json", ".smi", ".mol"):
            name = symbol + suffix
            data = (browser / name).read_bytes()
            other = (qt / name).read_bytes()
            if suffix != "-owner.json" and data != other:
                raise ValueError(f"Host files differ for {name}")
            digests[name] = [sha256(item).hexdigest() for item in (data, other)]
        first = read_topology(browser, symbol, output / ("chromium-" + symbol + ".h5msm"))
        second = read_topology(qt, symbol, output / ("qt-" + symbol + ".h5msm"))
        if not first.pop("revision") or not second.pop("revision") or first != second:
            raise ValueError(f"Owner content differs for {symbol}")
    if (browser / "nitrogen.json").read_bytes() != (qt / "nitrogen.json").read_bytes():
        raise ValueError("The version 1 replacement differs")
    if imported_source(browser) != imported_source(qt):
        raise ValueError("The source-only drafts differ beyond import generation")
    for name in ("nitrogen.json", "source-halogen.json"):
        digests[name] = [sha256((path / name).read_bytes()).hexdigest() for path in (browser, qt)]
    if exchange:
        browser_open, qt_open = exchange
        digests.update(check_exchange(qt, browser_open, output, "chromium"))
        digests.update(check_exchange(browser, qt_open, output, "qt"))
        print("Verified 12 cross-host revalidations and reopened H5MSM topologies.")
    (output / "sha256.json").write_text(json.dumps(digests, indent=2) + "\n")
    print("Verified 18 file pairs and eight H5MSM topologies.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for label in ("browser", "qt", "output"):
        parser.add_argument(label, type=Path)
    parser.add_argument("--cross", type=Path, nargs=2, metavar=("BROWSER_OPEN", "QT_OPEN"))
    args = parser.parse_args()
    check(args.browser, args.qt, args.output, args.cross)
