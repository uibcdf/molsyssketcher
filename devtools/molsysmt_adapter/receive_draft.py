"""Receive a validated Sketcher draft as a separate MolSysMT topology."""

import argparse
import json
from hashlib import file_digest
from os import link
from pathlib import Path
from tempfile import TemporaryDirectory

from argdigest import arg_digest
from depdigest import check_dependency
from smonitor import METADATA_ONLY, signal

from devtools.rdkit_adapter._private.smonitor import AdapterError as RDKitError
from devtools.rdkit_adapter.draft import receive_draft_molecule

from ._private.arguments import VALIDATED_DRAFT_FILE_LIMIT
from ._private.smonitor import AdapterError, DraftTopologyError, MissingProviderError


def _require_molsysmt():
    check_dependency(
        "molsysmt",
        caller="molsyssketcher.molsysmt.receive_validated_draft",
        conda_name="molsysmt",
        conda_channel="uibcdf",
        exception_class=MissingProviderError,
    )
    import molsysmt

    return molsysmt


def _topology(system, msm):
    atom_ids, elements = msm.get(system, element="atom", atom_id=True, atom_type=True)
    bond_ids, endpoints, orders = msm.get(
        system, element="bond", bond_id=True, bonded_atom_pairs=True, bond_order=True
    )
    return (
        list(atom_ids),
        list(elements),
        list(bond_ids),
        [tuple(sorted(pair)) for pair in endpoints],
        list(orders),
        int(msm.get(system, n_structures=True)),
    )


def _convert_draft_topology(molecule, graph, msm):
    try:
        system = msm.convert(molecule, to_form="molsysmt.MolSys", strict=True)
    except msm.NotCompatibleConversionError as exc:
        raise DraftTopologyError() from exc
    atom_ids = [atom["id"] for atom in graph["atoms"]]
    indices = {atom_id: index for index, atom_id in enumerate(atom_ids)}
    expected_bonds = {
        tuple(sorted(indices[atom] for atom in bond["atoms"])): (bond["id"], bond["order"])
        for bond in graph["bonds"]
    }
    native_atoms, elements, native_bonds, endpoints, orders, structures = _topology(system, msm)
    if (
        native_atoms != [str(i) for i in range(len(atom_ids))]
        or elements != [atom["element"] for atom in graph["atoms"]]
        or native_bonds != [str(i) for i in range(len(expected_bonds))]
        or len(endpoints) != len(expected_bonds)
        or set(endpoints) != set(expected_bonds)
        or orders != [expected_bonds[pair][1] for pair in endpoints]
        or structures != 0
    ):
        raise DraftTopologyError()
    bond_ids = [expected_bonds[pair][0] for pair in endpoints]
    msm.set(system, element="atom", atom_id=atom_ids)
    if bond_ids:
        msm.set(system, element="bond", bond_id=bond_ids)
    if _topology(system, msm) != (atom_ids, elements, bond_ids, endpoints, orders, 0):
        raise DraftTopologyError()
    return system, indices, {bond_id: i for i, bond_id in enumerate(bond_ids)}


@signal(tags=["molsyssketcher", "molsysmt", "draft"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.molsysmt_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"draft_file": {"kind": "molsyssketcher_molsysmt", "rules": ["validated_draft_file"]}},
)
def receive_validated_draft(draft_file):
    """Return the new native system and a receipt for the exact submitted file bytes."""
    snapshot, input_sha256 = draft_file
    request = {
        "schemaVersion": snapshot["schemaVersion"],
        "kind": "molecular-draft-request",
        "revision": snapshot["revision"],
        "source": snapshot["source"],
        "graph": snapshot["graph"],
    }
    molecule, provider = receive_draft_molecule(request, snapshot["exports"])
    msm = _require_molsysmt()
    system, atom_indices, bond_indices = _convert_draft_topology(molecule, snapshot["graph"], msm)
    return system, {
        "schemaVersion": 1,
        "kind": "molsysmt-validated-draft-receipt",
        "inputSha256": input_sha256,
        "revision": snapshot["revision"],
        "source": snapshot["source"],
        "validationProvider": snapshot["provider"],
        "isomericSmiles": snapshot["exports"]["smiles"],
        "receiver": {"molsysmt": msm.__version__, "rdkit": provider["version"]},
        "atomIndices": atom_indices,
        "bondIndices": bond_indices,
        "nStructures": 0,
    }


def _write_h5msm(system, destination):
    if destination.suffix != ".h5msm":
        raise ValueError("The topology destination must end in .h5msm.")
    msm = _require_molsysmt()
    with TemporaryDirectory(dir=destination.parent, prefix=".draft-topology-") as directory:
        staged = Path(directory) / "topology.h5msm"
        msm.h5msm.write(system, str(staged), format_version="1.0")
        restored = msm.h5msm.read(str(staged))
        if _topology(restored, msm) != _topology(system, msm):
            raise DraftTopologyError()
        with staged.open("rb") as stream:
            digest = file_digest(stream, "sha256").hexdigest()
        link(staged, destination)
    return {"format": "h5msm/1.0", "sha256": digest}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("draft", type=Path)
    parser.add_argument("output", type=Path, nargs="?", help="new H5MSM topology file")
    args = parser.parse_args()
    try:
        with args.draft.open("rb") as stream:
            system, receipt = receive_validated_draft(stream.read(VALIDATED_DRAFT_FILE_LIMIT + 1))
        if args.output is not None:
            receipt["topologyFile"] = _write_h5msm(system, args.output)
    except (AdapterError, RDKitError, OSError, ValueError) as error:
        parser.exit(1, f"Draft refused. {error}\n")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
