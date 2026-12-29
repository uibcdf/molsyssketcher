"""Prepare the two unguided reading tasks from checked interface exports."""

import argparse
from pathlib import Path

from ._owner_json import owner_json_text, read_owner_json
from .rdkit_adapter.atom_mass import prepare_atom_mass_layer
from .rdkit_adapter.corpus import request_for
from .rdkit_adapter.preparation import prepare_smiles


def review_pairs(exports):
    analysis = None
    pairs = {}
    for name, smiles, page_name, start, visible in (
        ("a", "COc1ccc(Br)cc1O", "first", 0, [2, 6]),
        ("b", "COc1cc(Cl)ccc1O", "last", 8, [8, 11]),
    ):
        snapshot = read_owner_json((exports / f"{page_name}.json").read_bytes())
        page = snapshot["document"]["page"]
        if (
            page["analysis"]["id"] != "barnase-barstar-legacy-covalent-control@1"
            or (analysis is not None and page["analysis"] != analysis)
            or page["structureIndex"] != 0
            or page["native"]["page"]["occurrence_indices"] != list(range(start, start + 8))
            or snapshot["filter"]["occurrenceIndices"] is not None
        ):
            raise ValueError(f"Expected the checked, unfiltered {page_name} 1BRS page.")
        analysis = page["analysis"]
        snapshot["filter"]["occurrenceIndices"] = visible
        request = request_for({"id": f"review-{name}", "smiles": smiles})
        pairs[name] = {
            "schemaVersion": 1,
            "kind": "sketcher-workspace-snapshot",
            "molecular": {
                "schemaVersion": 1,
                "kind": "molecular-view-snapshot",
                "coordinateSystem": "nonphysical-drawing-units",
                "document": prepare_smiles(request)["document"],
                "atomLayer": prepare_atom_mass_layer(request),
                "annotations": None,
            },
            "interaction": snapshot,
        }
    return pairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, help="Output checked by check_system_interface")
    parser.add_argument("output", type=Path, help="New review directory")
    args = parser.parse_args()
    pairs = review_pairs(args.exports)
    args.output.mkdir()
    for name, pair in pairs.items():
        with (args.output / f"{name}.json").open("x", encoding="utf-8") as file:
            file.write(owner_json_text(pair) + "\n")


if __name__ == "__main__":
    main()
