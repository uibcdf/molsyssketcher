"""Receive an explicitly exported ethanol experiment draft in MolSysMT."""

import argparse
import hashlib
import json
from pathlib import Path

from .corpus import graph, request

FILE_LIMIT = 256 * 1024


def _rebuild_draft(molecule, declared, Chem, rdBase):
    source = graph(molecule)
    if not isinstance(declared, dict) or declared.keys() != {"atoms", "bonds"}:
        raise ValueError("Expected the validated draft graph.")
    atoms, bonds = declared["atoms"], declared["bonds"]
    expected_atoms, expected_bonds = source["atoms"], source["bonds"]
    if atoms == expected_atoms[1:]:
        molecule.RemoveAtom(0)
        expected_atoms, expected_bonds = expected_atoms[1:], expected_bonds[1:]
    if atoms != expected_atoms or any(type(atom["formalCharge"]) is not int for atom in atoms):
        raise ValueError("Draft atoms differ from the supported ethanol correspondence.")
    if not isinstance(bonds, list) or len(bonds) != len(expected_bonds):
        raise ValueError("Draft bonds differ from the supported ethanol correspondence.")
    order_types = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}
    for bond, expected, native_bond in zip(bonds, expected_bonds, molecule.GetBonds(), strict=True):
        if (
            not isinstance(bond, dict)
            or bond.keys() != expected.keys()
            or bond["id"] != expected["id"]
            or bond["atoms"] != expected["atoms"]
            or type(bond["order"]) is not int
            or bond["order"] not in order_types
        ):
            raise ValueError("Draft bond identity, endpoints or order are unsupported.")
        native_bond.SetBondType(order_types[bond["order"]])
    candidate = molecule.GetMol()
    with rdBase.BlockLogs():
        Chem.SanitizeMol(candidate)
    return candidate


def receive(payload):
    """Return a fresh MolSysMT system and its topology receipt."""
    if len(payload) > FILE_LIMIT:
        raise ValueError("The validated draft file is too large.")
    snapshot = json.loads(payload.decode("utf-8"))
    if (
        not isinstance(snapshot, dict)
        or snapshot.keys() != {"schemaVersion", "kind", "revision", "source", "validation"}
        or type(snapshot["schemaVersion"]) is not int
        or snapshot["schemaVersion"] != 1
        or snapshot["kind"] != "validated-ethanol-draft-experiment"
    ):
        raise ValueError("Expected a version 1 validated ethanol draft.")
    revision = snapshot["revision"]
    if (
        not isinstance(revision, dict)
        or revision.keys() != {"instanceId", "generation"}
        or not isinstance(revision["instanceId"], str)
        or not revision["instanceId"].strip()
        or type(revision["generation"]) is not int
        or revision["generation"] < 1
    ):
        raise ValueError("The draft revision is missing or invalid.")
    source = request("CCO\n", "original")
    if snapshot["source"] != {
        "original": {"format": "smiles", "data": source["smiles"], "source": source["source"]},
        "context": source["context"],
    }:
        raise ValueError("The draft source does not match the ethanol control.")
    validation = snapshot["validation"]
    if (
        not isinstance(validation, dict)
        or validation.keys() != {"status", "graph", "provider", "isomericSmiles"}
        or validation["status"] != "valid"
    ):
        raise ValueError("The draft requires an accepted native validation.")
    provider = validation["provider"]
    if (
        not isinstance(provider, dict)
        or provider.keys() != {"name", "operation", "version"}
        or provider["name"] != "RDKit"
        or provider["operation"] != "SanitizeMol"
        or not isinstance(provider["version"], str)
        or not provider["version"].strip()
    ):
        raise ValueError("Expected a named RDKit sanitization receipt.")

    from rdkit import Chem, rdBase

    draft = validation["graph"]
    molecule = _rebuild_draft(Chem.RWMol(Chem.MolFromSmiles(source["smiles"])), draft, Chem, rdBase)
    smiles = Chem.MolToSmiles(molecule)
    if smiles != validation["isomericSmiles"]:
        raise ValueError("The rebuilt draft disagrees with its validated isomeric SMILES.")

    import molsysmt as msm

    system = msm.convert(molecule, to_form="molsysmt.MolSys")
    atom_ids = [atom["id"] for atom in draft["atoms"]]
    bond_ids = [bond["id"] for bond in draft["bonds"]]
    indices = {atom_id: index for index, atom_id in enumerate(atom_ids)}
    native_ids, elements = msm.get(system, element="atom", atom_id=True, atom_type=True)
    native_bonds, endpoints, orders = msm.get(
        system, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True
    )
    structures = int(msm.get(system, n_structures=True))
    if (
        native_ids != [str(index) for index in range(len(atom_ids))]
        or elements != [atom["element"] for atom in draft["atoms"]]
        or native_bonds != [str(index) for index in range(len(bond_ids))]
        or [sorted(pair) for pair in endpoints]
        != [sorted(indices[atom] for atom in bond["atoms"]) for bond in draft["bonds"]]
        or list(orders) != [bond["order"] for bond in draft["bonds"]]
        or structures != 0
    ):
        raise ValueError("MolSysMT returned a different topology or unexpected structures.")
    msm.set(system, element="atom", atom_id=atom_ids)
    msm.set(system, element="bond", bond_id=bond_ids)
    if (
        msm.get(system, element="atom", atom_id=True) != atom_ids
        or msm.get(system, element="bond", bond_id=True) != bond_ids
    ):
        raise ValueError("MolSysMT did not retain the exact draft labels.")

    return system, {
        "schemaVersion": 1,
        "kind": "molsysmt-validated-ethanol-draft-receipt",
        "inputSha256": hashlib.sha256(payload).hexdigest(),
        "revision": revision,
        "source": snapshot["source"],
        "validationProvider": provider,
        "isomericSmiles": smiles,
        "receiver": {"molsysmt": msm.__version__, "rdkit": rdBase.rdkitVersion},
        "atomIndices": indices,
        "bondIndices": {bond_id: index for index, bond_id in enumerate(bond_ids)},
        "nStructures": structures,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("draft", type=Path)
    args = parser.parse_args()
    try:
        with args.draft.open("rb") as file:
            _, receipt = receive(file.read(FILE_LIMIT + 1))
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Draft refused. {exc}\n")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
