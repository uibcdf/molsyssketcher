"""Receive the frozen MolSysMT 4G0C bridge and prepare its diagram fragments."""

import json
from hashlib import sha256

from devtools.rdkit_adapter import prepare_smiles

from .projection import _json, project_interactions, verify_quantity_records

DELIVERY = "https://git.uibcdf.org/attachments/1abd283d-e5b9-4951-9a4f-cdb7e01175ca"
FILES = {
    "4g0c-water-bridge.h5msm": "986d4ed2276c8967ad9ece7ab134baa5e08c53b1c8904c934819d446763b65f2",
    "4g0c-water-bridge-page.json": "fe1e7c5cd71c361f91f04c3a43b66b10f9d43c2ad786d2456a556ca85ba1f7c9",
    "4g0c-water-bridge-report.json": "fec80810a6b15522a43db57dcfaaedffbbc6150cd12fb1e000f6939a6a4d5a1a",
}
MMCIF = "23e36ed2d63c8b1155a3ee77751a01812ae2c5a45caf821ae46544a25ea8d4b7"
ANALYSIS = "4G0C_deuterated_water_bridge_control"
ROLES = [4392, 4394, 3050, 4066, 4076, 4392]


def _fragment(system, local_indices, axis, context, label, parent_index):
    import molsysmt as msm
    from pandas import isna
    from rdkit import Chem

    fragment = msm.extract(system, selection=local_indices)
    molecule = msm.convert(fragment, to_form="rdkit.Mol")
    charges = fragment.get(formal_charge=True)
    assert molecule.GetNumAtoms() == len(local_indices)
    for atom, row, charge, index in zip(
        molecule.GetAtoms(),
        fragment.topology.atoms.itertuples(index=False),
        charges,
        local_indices,
        strict=True,
    ):
        assert (atom.GetSymbol(), atom.GetIsotope(), atom.GetFormalCharge()) == (
            row.atom_type,
            0 if isna(row.isotope) else row.isotope,
            charge,
        )
        atom.SetAtomMapNum(axis[index] + 1)

    def edge(bond):
        return tuple(
            sorted((bond.GetBeginAtom().GetAtomMapNum(), bond.GetEndAtom().GetAtomMapNum()))
        )

    owner_bonds = fragment.chemical_states.get_bonds()
    assert len(owner_bonds) == molecule.GetNumBonds()
    assert {
        edge(bond): (
            bond.GetIsAromatic(),
            None if bond.GetIsAromatic() else bond.GetBondTypeAsDouble(),
        )
        for bond in molecule.GetBonds()
    } == {
        tuple(
            sorted(
                (axis[local_indices[row.atom1_index]] + 1, axis[local_indices[row.atom2_index]] + 1)
            )
        ): (row.is_aromatic, None if row.is_aromatic else row.bond_order)
        for row in owner_bonds.itertuples(index=False)
    }
    smiles = Chem.MolToSmiles(molecule, canonical=False, isomericSmiles=True, allHsExplicit=True)
    prepared = prepare_smiles(
        {
            "smiles": smiles,
            "documentId": context["molecule"]["id"],
            "source": context["molecule"],
            "context": context,
        }
    )
    document = prepared["document"]
    index_by_source = {axis[index]: index for index in local_indices}
    bindings = []
    for atom in document["atoms"]:
        source = atom["atomMapNumber"] - 1
        bindings.append(
            {
                "index": index_by_source[source],
                "sourceIndex": source,
                "parentIndex": parent_index,
                "atomId": atom["id"],
            }
        )
    assert {binding["index"] for binding in bindings} == set(local_indices)
    reference = Chem.Mol(molecule)
    for atom in reference.GetAtoms():
        atom.SetAtomMapNum(0)
    rendered = Chem.MolFromMolBlock(prepared["reference"]["molBlock"], removeHs=False)
    for atom in rendered.GetAtoms():
        atom.SetAtomMapNum(0)
    reference_smiles = Chem.MolToSmiles(reference, isomericSmiles=True)
    assert Chem.MolToSmiles(rendered, isomericSmiles=True) == reference_smiles
    return (
        {"parentIndex": parent_index, "label": label, "molecule": document},
        {
            "parentIndex": parent_index,
            "referenceSmiles": reference_smiles,
            "sourceAtoms": [binding["sourceIndex"] for binding in bindings],
        },
        bindings,
    )


def cases_from_delivery(directory, mmcif):
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw
    from rdkit import rdBase

    for name, digest in FILES.items():
        assert sha256((directory / name).read_bytes()).hexdigest() == digest, name
    assert sha256(mmcif.read_bytes()).hexdigest() == MMCIF
    h5msm, native, receipt = (directory / name for name in FILES)
    page = json.loads(native.read_text())
    report = json.loads(receipt.read_text())
    axis = report["atom_source_indices"]
    assert report["h5msm_sha256"] == FILES[h5msm.name]
    assert report["page_sha256"] == FILES[native.name]
    assert report["source_sha256"] == MMCIF
    assert report["analysis_name"] == ANALYSIS
    assert report["source_roles_in_native_leg_order"] == ROLES
    assert report["source_structure_index"] == report["chemical_state_index"] == 0
    assert page["atom_source_indices"] == axis
    assert [axis[index] for index in page["participant_atoms"]] == ROLES
    assert page["occurrence_indices"] == [0] and len(page["measurements"]) == 10

    source = msm.convert(mmcif, to_form="mmcif.PdbxContainers.DataContainer")
    table = source.getObj("atom_site")
    fields, rows = table.getAttributeList(), table.getRowList()
    assert len(rows) == page["source_n_atoms"] == 4509
    positions = np.asarray(
        [
            [rows[index][fields.index(f"Cartn_{coordinate}")] for coordinate in "xyz"]
            for index in axis
        ],
        dtype=float,
    )
    receipts = {}
    for length, time in (("nm", "ps"), ("pm", "fs")):
        with puw.context(default_form="pint", default_parser="pint", standard_units=[length, time]):
            system = msm.h5msm.read(h5msm)
            analysis = system.interactions[ANALYSIS]
            assert _json(analysis.to_page(limit=1), np) == page
            assert system.chemical_states.get_preparation_history()[-1]["report"] == {
                key: value
                for key, value in report.items()
                if key not in {"h5msm_sha256", "page_sha256"}
            }
            atoms = system.topology.atoms
            assert [rows[index][fields.index("id")] for index in axis] == atoms.atom_id.tolist()
            np.testing.assert_allclose(
                puw.get_value(system.structures.get_coordinates(), to_unit="nm")[0],
                positions * 0.1,
                rtol=0,
                atol=2e-15,
            )
            for index in (4394, 4076):
                atom = atoms.iloc[axis.index(index)]
                assert (atom.atom_type, atom.isotope) == ("H", 2)
            receipts[f"{length}/{time}"] = _json(analysis.to_page(limit=1), np)
    assert len(atoms) == len(axis) == report["n_atoms"] == 35
    assert len(system.chemical_states.get_bonds()) == report["n_bonds"] == 34

    base = {"owner": "MolSysMT", "generation": FILES[h5msm.name]}
    contexts, parents, references, bindings = [], [], [], []
    for index, (group, identifier) in enumerate((("AZM", "302"), ("DOD", "1106"), ("PRO", "201"))):
        label = f"{group} A{identifier}"
        context = {
            "molecule": base | {"id": f"4G0C/A/{group}{identifier}"},
            "chemicalState": "chemical-state:0",
            "structure": "structure:0",
            "preparation": base | {"id": f"4G0C/{ANALYSIS}"},
        }
        contexts.append(context)
        groups = system.topology.groups
        group_index = groups.index[
            (groups.group_name == group) & (groups.group_id == identifier)
        ].item()
        local_indices = atoms.index[atoms.group_index == group_index].tolist()
        if group != "PRO":
            parent, reference, mapped = _fragment(
                system, local_indices, axis, context, label, index
            )
            references.append(reference)
        else:
            mapped = [
                {
                    "index": local,
                    "sourceIndex": axis[local],
                    "parentIndex": index,
                    "atomId": f"atom:{axis[local]}",
                }
                for local in local_indices
            ]
            parent = {
                "parentIndex": index,
                "label": label,
                "summary": {
                    "kind": "source-summary",
                    "atomIds": [row["atomId"] for row in mapped],
                    "reason": "Pro201 has two open peptide continuations in the received derivative.",
                    "provenance": report
                    | {
                        "delivery": DELIVERY,
                        "atoms": [
                            binding | {"atomName": atoms.loc[binding["index"], "atom_name"]}
                            for binding in mapped
                        ],
                    },
                },
            }
        parents.append(parent)
        bindings.extend(mapped)
    assert len(bindings) == len(axis)

    result = []
    ref = base | {"id": f"4G0C/{ANALYSIS}"}
    compositions = (
        {"mode": "ligand-centered", "focusParentIndex": 0},
        {"mode": "interface-centered", "left": [0], "right": [2], "mediators": [1]},
    )
    for composition in compositions:
        mode = composition["mode"]
        identifier = f"4g0c-water-bridge-{mode}"
        projected = project_interactions(
            analysis,
            {
                "document": {
                    "schemaVersion": 1,
                    "kind": "interaction-document",
                    "id": identifier,
                    "mode": mode,
                    "parents": contexts,
                    "analyses": [{"result": ref, "parents": contexts}],
                },
                "analysis": ref,
                "structureIndex": 0,
                "offset": 0,
                "limit": 1,
                "correspondence": {
                    "authority": "caller-declared@1",
                    "atoms": bindings,
                    "frames": [
                        {
                            "parentIndex": i,
                            "index": 0,
                            "sourceIndex": 0,
                            "structure": context["structure"],
                        }
                        for i, context in enumerate(contexts)
                    ],
                },
            },
        )
        assert projected["native"]["page"] == page
        for length, time in (("nm", "ps"), ("pm", "fs")):
            with puw.context(
                default_form="pint", default_parser="pint", standard_units=[length, time]
            ):
                verify_quantity_records(
                    receipts[f"{length}/{time}"], projected["native"]["quantityRecords"]
                )
        result.append(
            {
                "id": identifier,
                "references": references,
                "input": {
                    "schemaVersion": 2,
                    "kind": "interaction-diagram",
                    "id": identifier,
                    "page": projected,
                    "parents": parents,
                    "composition": composition,
                    "groups": [
                        {
                            "id": "deuterated-water",
                            "label": parents[1]["label"],
                            "members": [
                                {"occurrenceIndex": 0, "participantIndex": part}
                                for part in (0, 1, 5)
                            ],
                        },
                    ],
                },
            }
        )
    return result, {
        "delivery": DELIVERY,
        "digests": FILES,
        "report": report,
        "nativeRoleOrder": page["participant_roles"],
        "nativeSoftware": page["software"],
        "receiver": {
            "molsysmt": msm.__version__,
            "pyunitwizard": puw.__version__,
            "rdkit": rdBase.rdkitVersion,
        },
        "pintUnitPolicies": list(receipts),
        "measurements": page["measurements"],
        "units": page["measure_units"],
    }
