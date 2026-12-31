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


def check(browser, qt, output):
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
    (output / "sha256.json").write_text(json.dumps(digests, indent=2) + "\n")
    print("Verified 18 file pairs and eight H5MSM topologies.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for label in ("browser", "qt", "output"):
        parser.add_argument(label, type=Path)
    args = parser.parse_args()
    check(args.browser, args.qt, args.output)
