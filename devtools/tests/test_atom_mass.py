"""Receive the owner mass and unit route through an independent native reader."""

import json
from pathlib import Path

import pyunitwizard as puw
from rdkit import Chem

from devtools.rdkit_adapter import prepare_smiles
from devtools.rdkit_adapter.atom_mass import FIELD, UNIT, prepare_atom_mass_layer
from devtools.rdkit_adapter.corpus import request_for
from devtools.scientific_layer_example import inputs

DATA = Path(__file__).resolve().parents[2] / "examples/data"


def test_retained_bts_mass_layer_has_exact_provider_mapping_and_units():
    request = json.loads((DATA / "bts-request.json").read_text())
    retained = json.loads((DATA / "bts-prepared.json").read_text())
    assert prepare_smiles(request)["document"] == retained["document"]
    layer = prepare_atom_mass_layer(request)
    document = retained["document"]
    assert layer["target"] == dict(
        documentId=document["id"],
        context=document["context"],
        depictionGeneration=document["depiction"]["generation"],
    )
    owner_record = json.loads(layer["quantity"]["recordText"])
    assert owner_record == layer["quantity"]["record"]
    masses = puw.QuantityRecord.from_dict(owner_record).to_quantity(
        field=FIELD, unit=UNIT, form="pint"
    )
    native = Chem.MolFromSmiles(request["smiles"].strip())
    assert len(layer["atoms"]) == len(puw.get_value(masses)) == native.GetNumAtoms() == 17
    for row, display in zip(layer["atoms"], document["depiction"]["atoms"], strict=True):
        assert (row["atomId"], row["displayId"]) == (display["atomId"], display["id"])
        expected = native.GetAtomWithIdx(row["providerIndex"]).GetMass()
        assert puw.get_value(masses)[row["recordIndex"]] == expected
        assert row["formattedValue"] == f"{expected:.5f}"
        assert row["category"] == (
            "low" if expected < 14 else "middle" if expected < 20 else "high"
        )


def test_explicit_carbon_isotope_uses_its_mass():
    request = request_for({"id": "mass-isotope-control", "smiles": "[13CH3]O"})
    with puw.context(standard_units=["kilogram", "angstrom", "degree"]):
        before = puw.configure.report()
        layer = prepare_atom_mass_layer(request)
        assert puw.configure.report()["standard_units"] == before["standard_units"]
    isotope = next(row for row in layer["atoms"] if row["providerIndex"] == 0)
    quantity = puw.QuantityRecord.from_dict(
        json.loads(layer["quantity"]["recordText"])
    ).to_quantity(field="atomic_mass", unit="dalton", form="pint")
    mass = puw.get_value(quantity)[isotope["recordIndex"]]
    assert 13.0 < mass < 13.01
    assert mass == Chem.MolFromSmiles(request["smiles"]).GetAtomWithIdx(0).GetMass()


def test_shared_example_retains_native_measurements_and_one_calibrated_atom_scale():
    bundle = inputs()
    molecule = bundle["molecular"]["atomLayer"]
    assert molecule["scale"] == {"kind": "linear", "domain": [0, 40]}
    assert [len(case["atomLayers"]["layers"]) for case in bundle["diagrams"]] == [4, 2]
    layers = [molecule] + [
        item["layer"] for case in bundle["diagrams"] for item in case["atomLayers"]["layers"]
    ]
    for layer in layers:
        assert layer["legend"] == molecule["legend"]
        assert layer["scale"] == molecule["scale"]
        mass = puw.get_value(
            puw.QuantityRecord.from_dict(layer["quantity"]["record"]).to_quantity(
                field="atomic_mass", unit="dalton", form="pint"
            )
        )
        assert len(mass) == len(layer["atoms"])
        for row in layer["atoms"]:
            value = mass[row["recordIndex"]]
            assert row["fraction"] == min(1, value / 40)
            assert row["formattedValue"] == f"{value:.5f}"
