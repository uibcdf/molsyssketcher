"""Create a source-development Molecular View layer from RDKit reference masses."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

from argdigest import arg_digest
from depdigest import check_dependency
from smonitor import METADATA_ONLY, signal

from devtools._owner_json import owner_json_text

from .preparation import prepare_smiles

FIELD = "atomic_mass"
UNIT = "dalton"
LEGEND = (
    ("low", "Below 14", "#168078"),
    ("middle", "14 to below 20", "#8b5bc1"),
    ("high", "20 and above", "#aa5819"),
)
LINEAR_DOMAIN = (0, 40)
LINEAR_LEGEND = (("low", "0", "#168078"), ("high", "40 or more", "#a74980"))


@signal(tags=["molsyssketcher", "rdkit", "atom-mass"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.rdkit_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"request": {"kind": "molsyssketcher_rdkit", "rules": ["request"]}},
)
def prepare_atom_mass_layer(request, *, linear: bool = False):
    """Bind RDKit standard atomic weights or explicit isotope masses to one preparation."""
    document = prepare_smiles(request)["document"]
    check_dependency("pyunitwizard", caller="molsyssketcher.rdkit.prepare_atom_mass_layer")
    import pyunitwizard as puw
    from rdkit import Chem, rdBase

    periodic = Chem.GetPeriodicTable()
    by_atom = {atom["id"]: atom for atom in document["atoms"]}
    masses, rows = [], []
    for display in document["depiction"]["atoms"]:
        atom = by_atom[display["atomId"]]
        element, isotope = atom["element"], atom["isotope"]
        mass = (
            periodic.GetAtomicWeight(element)
            if isotope is None
            else periodic.GetMassForIsotope(element, isotope)
        )
        row = {
            "atomId": atom["id"],
            "displayId": display["id"],
            "providerIndex": atom["providerIndex"],
        }
        if mass <= 0:
            row.update(status="missing", reason="RDKit has no reference mass for this isotope.")
        else:
            row.update(
                status="present",
                recordIndex=len(masses),
                formattedValue=f"{mass:.5f}",
            )
            if linear:
                lower, upper = LINEAR_DOMAIN
                row["fraction"] = min(1.0, (mass - lower) / (upper - lower))
            else:
                row["category"] = "low" if mass < 14 else "middle" if mass < 20 else "high"
            masses.append(mass)
        rows.append(row)

    record = None
    if masses:
        quantity = puw.quantity(masses, UNIT, form="pint")
        record = puw.QuantityRecord.from_quantity(quantity, field=FIELD).to_dict()
        received = puw.QuantityRecord.from_dict(record).to_quantity(
            field=FIELD, unit=UNIT, form="pint"
        )
        if list(puw.get_value(received, to_unit=UNIT)) != masses:
            raise RuntimeError("The atomic-mass record failed the field, unit and value handshake.")
    layer = {
        "schemaVersion": 1,
        "kind": "molecular-atom-layer",
        "id": "rdkit-reference-atomic-mass",
        "label": "Reference atomic mass",
        "target": {
            "documentId": document["id"],
            "context": document["context"],
            "depictionGeneration": document["depiction"]["generation"],
        },
        "quantity": {
            "field": FIELD,
            "unit": UNIT,
            "record": record,
        },
        "legend": [
            {"id": category, "label": label, "color": color}
            for category, label, color in (LINEAR_LEGEND if linear else LEGEND)
        ],
        "atoms": rows,
    }
    if linear:
        layer["scale"] = {"kind": "linear", "domain": list(LINEAR_DOMAIN)}
    layer["result"] = {
        "owner": f"RDKit/{rdBase.rdkitVersion}",
        "id": "periodic-table-reference-atomic-mass/1",
        "generation": sha256(
            json.dumps(layer, sort_keys=True, allow_nan=False).encode()
        ).hexdigest(),
    }
    if record is not None:
        layer["quantity"]["recordText"] = owner_json_text(record)
    return layer


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("request", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with args.request.open("rb") as handle:
        raw = handle.read(16_385)
    if len(raw) > 16_384:
        parser.error("The bounded source request exceeds 16 KiB.")
    layer = prepare_atom_mass_layer(json.loads(raw))
    with args.output.open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(layer, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
