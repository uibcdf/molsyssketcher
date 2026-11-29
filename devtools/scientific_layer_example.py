"""Stage exact public-layer inputs from retained RDKit and MolSysMT controls."""

import argparse
import json
from pathlib import Path

from devtools._owner_json import owner_json_text
from devtools.molsysmt_adapter import verify_quantity_records
from devtools.rdkit_adapter import prepare_smiles
from devtools.rdkit_adapter.atom_mass import prepare_atom_mass_layer

ROOT = Path(__file__).resolve().parents[1]


def _read(path):
    return json.loads((ROOT / path).read_bytes())


def _mass_layer(document):
    request = {
        "smiles": document["original"]["data"],
        "source": document["original"]["source"],
        "documentId": document["id"],
        "context": document["context"],
    }
    fresh = prepare_smiles(request)["document"]
    # Retained examples can predate the optional atom-map annotation.
    for retained, prepared in zip(document["atoms"], fresh["atoms"], strict=True):
        if "atomMapNumber" not in retained:
            prepared.pop("atomMapNumber", None)
    if fresh != document:
        raise RuntimeError("The fresh provider preparation differs from the retained depiction.")
    return prepare_atom_mass_layer(request, linear=True)


def inputs():
    molecule = _read("examples/data/bts-prepared.json")["document"]
    molecular_layer = _mass_layer(molecule)
    atoms = [atom["id"] for atom in molecule["atoms"]]
    annotations = {
        "schemaVersion": 1,
        "kind": "molecular-annotations",
        "id": "bts-reading-marks",
        "target": molecular_layer["target"],
        "marks": [
            {"id": "label-a", "kind": "label", "atomId": atoms[0], "text": "Reading anchor"},
            {"id": "arrow-a", "kind": "arrow", "from": atoms[8], "to": atoms[10]},
            {"id": "region-a", "kind": "region", "atomIds": [atoms[13], atoms[14], atoms[16]]},
        ],
    }
    examples = _read("tests/data/interaction-diagrams.json")["cases"]
    diagrams = []
    for case_id in ("two-water-interface-centered", "rings-parallel-ligand-centered"):
        diagram = next(case["input"] for case in examples if case["id"] == case_id)
        page = diagram["page"]
        native = page["native"]
        verify_quantity_records(native["page"], native["quantityRecords"])
        native["quantityRecordsText"] = owner_json_text(native["quantityRecords"])
        layers = {
            "schemaVersion": 1,
            "kind": "interaction-atom-layers",
            "target": {
                "documentId": diagram["id"],
                "analysis": page["analysis"],
                "structureIndex": page["structureIndex"],
                "pageOffset": native["page"]["offset"],
                "occurrenceIndices": native["page"]["occurrence_indices"],
            },
            "layers": [
                {"parentIndex": parent["parentIndex"], "layer": _mass_layer(parent["molecule"])}
                for parent in diagram["parents"]
            ],
        }
        diagrams.append({"document": diagram, "atomLayers": layers})
    return {
        "molecular": {
            "document": molecule,
            "atomLayer": molecular_layer,
            "annotations": annotations,
        },
        "diagrams": diagrams,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = inputs()
    with args.output.open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(data, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
