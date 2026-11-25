"""Prepare the fixed Molecular View typography and inspection controls."""

import argparse
import json
from pathlib import Path

from .atom_mass import prepare_atom_mass_layer
from .corpus import ROOT, request_for
from .preparation import prepare_smiles

DENSE = (
    ("charged-branches", "[NH3+]CC([NH3+])([NH3+])C([NH3+])([NH3+])C[NH3+]"),
    ("polyphosphate", "OP(=O)(O)OP(=O)(O)OP(=O)(O)O"),
    ("hydroxy-ring", "Oc1c(O)c(O)c(O)c(O)c1O"),
)


def generate():
    examples = ROOT / "examples/data"
    request = json.loads((examples / "bts-request.json").read_bytes())
    bts = prepare_smiles(request)
    retained = json.loads((examples / "bts-prepared.json").read_bytes())
    if bts["document"] != retained["document"]:
        raise RuntimeError("The retained BTS preparation differs from the live provider.")
    cases = [
        {
            "id": "bts",
            "label": "BTS reference masses",
            "document": bts["document"],
            "referenceSmiles": bts["reference"]["isomericSmiles"],
            "atomLayer": prepare_atom_mass_layer(request),
        }
    ]
    for identifier, smiles in (
        *DENSE,
        ("isotope", "[13CH3]O"),
        ("wedge", "N[C@@H](C)C(=O)O"),
        ("salt", "[Na+].[Cl-]"),
    ):
        prepared = prepare_smiles(request_for({"id": identifier, "smiles": smiles}))
        cases.append(
            {
                "id": identifier,
                "label": identifier.replace("-", " ").capitalize(),
                "document": prepared["document"],
                "referenceSmiles": prepared["reference"]["isomericSmiles"],
            }
        )
    return {"cases": cases}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = generate()
    with args.output.open("x", encoding="utf-8") as output:
        output.write(json.dumps(data, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
