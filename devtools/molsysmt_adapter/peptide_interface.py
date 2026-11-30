"""Stage an analytical peptide interface with declared chemistry and legacy fallback."""

import argparse
import hashlib
import json
from pathlib import Path

from devtools._owner_json import owner_json_text
from devtools.rdkit_adapter import prepare_source

from .projection import project_pair_diagram

LEGACY_SHA = "c2c8ae1b6b5324185a94c16dfebb588d7abf6c7df08e4b111af7fa53cc69c03f"
CAPPED = (
    "CC(=O)N1CCC[C@H]1C(=O)NC",
    (
        ("ACE", ("CH3", "C", "O")),
        ("PRO", ("N", "CD", "CG", "CB", "CA", "C", "O")),
        ("NME", ("N", "CH3")),
    ),
)
CYCLIC = (
    "O=C1CNC(=O)CN1",
    (("GLY", ("O", "C", "CA", "N")), ("GLY", ("C", "O", "CA", "N"))),
)
FRAME = 0
CUTOFF = 0.26
PLACEMENT_NM = 0.22
PAGE_LIMIT = 4
CONTACT_METHOD = "molsysmt.structure.get_contacts"
TERMINI_METHOD = "molsysmt.chemical_states.get_peptide_termini"


def _sha(data):
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def _model(declaration, msm, Chem, rdDepictor):
    smiles, groups = declaration
    molecule = Chem.MolFromSmiles(smiles)
    rdDepictor.Compute2DCoords(molecule)
    system = msm.convert(molecule, to_form="molsysmt.MolSys")
    topology = system.topology
    topology.atoms["atom_name"] = [name for _, atoms in groups for name in atoms]
    topology.atoms["group_index"] = [i for i, (_, atoms) in enumerate(groups) for _ in atoms]
    topology.atoms["chain_index"] = 0
    topology.groups["group_id"] = [str(i + 1) for i in range(len(groups))]
    topology.groups["group_name"] = [name for name, _ in groups]
    topology.groups["group_type"] = [
        "amino acid" if name in {"PRO", "GLY"} else "terminal capping" for name, _ in groups
    ]
    topology.groups["molecule_index"] = 0
    topology.chains["chain_id"] = ["A"]
    topology.chains["chain_name"] = ["A"]
    topology.set_atom_molecules([0] * molecule.GetNumAtoms())
    returned = msm.convert(system, to_form="rdkit.Mol")
    assert Chem.MolToSmiles(returned) == Chem.MolToSmiles(molecule)
    assert [(atom.GetIdx(), atom.GetSymbol()) for atom in returned.GetAtoms()] == [
        (atom.GetIdx(), atom.GetSymbol()) for atom in molecule.GetAtoms()
    ]
    assert {
        (frozenset((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())), bond.GetBondType())
        for bond in returned.GetBonds()
    } == {
        (frozenset((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())), bond.GetBondType())
        for bond in molecule.GetBonds()
    }
    return system


def _coordinates(system, msm, puw):
    return puw.get_value(msm.get(system, coordinates=True, structure_indices=[FRAME]), to_unit="nm")


def _contacts(system, coordinates, sides, source, revision, state, msm, puw, np):
    common = dict(
        structure_indices=[FRAME], pbc=False, use_gpu=False, parallel=False, num_threads=1
    )
    (pairs,) = msm.structure.get_contacts(
        system,
        selection=sides[0],
        selection_2=sides[1],
        threshold=puw.quantity(CUTOFF, "nm", form="pint"),
        output_type="pairs",
        output_indices="atom",
        **common,
    )
    pairs = sorted(tuple(map(int, pair)) for pair in pairs)
    left, right = coordinates[0, sides[0]], coordinates[0, sides[1]]
    matrix = np.linalg.norm(left[:, None, :] - right[None, :, :], axis=-1)
    expected = [(sides[0][i], sides[1][j]) for i, j in zip(*np.where(matrix < CUTOFF), strict=True)]
    assert pairs and pairs == expected
    (native,) = puw.get_value(
        msm.structure.get_distances(
            system,
            selection=[i for i, _ in pairs],
            selection_2=[j for _, j in pairs],
            pairs=True,
            **common,
        ),
        to_unit="nm",
    )
    np.testing.assert_allclose(native, matrix[matrix < CUTOFF], rtol=1e-12, atol=0)
    records = [
        {
            "structure_index": FRAME,
            "interaction_type": "geometric_contact",
            "participants": [
                {"role": "left_atom", "atom_indices": [i]},
                {"role": "right_atom", "atom_indices": [j]},
            ],
            "measurements": {"distance": float(length)},
        }
        for (i, j), length in zip(pairs, native, strict=True)
    ]
    return msm.Interactions.from_records(
        records,
        n_atoms=coordinates.shape[1],
        n_structures=1,
        evaluated_structure_indices=[FRAME],
        evaluation_mode="between",
        evaluation_atom_indices=sides[0],
        evaluation_atom_indices_b=sides[1],
        measure_units={"distance": "nm"},
        source_id=source,
        method=CONTACT_METHOD,
        parameters={
            "method": "distance_cutoff",
            "profile": "paired_heavy_atoms",
            "method_definition": "molsyssketcher.geometric_contact.paired_heavy_atoms@1",
            "cutoff_nm": CUTOFF,
            "chemical_state_index": state,
            "source_revision": revision,
            "classification": "geometric-proximity",
            "geometry": "analytical placement of disconnected source partners",
            "placement_nm": PLACEMENT_NM,
            "pbc": False,
        },
        software={"molsysmt": msm.__version__},
    )


def _parent(original, system, offset, count, index, context, label, msm, Chem):
    selection = list(range(offset, offset + count))
    source_ids, source_names, source_groups, chains, elements = msm.get(
        system,
        element="atom",
        selection=selection,
        atom_id=True,
        atom_name=True,
        group_index=True,
        chain_index=True,
        atom_type=True,
    )
    local_ids, names, group_indices, local_elements = msm.get(
        original,
        element="atom",
        atom_id=True,
        atom_name=True,
        group_index=True,
        atom_type=True,
    )
    assert source_ids == local_ids and source_names == names and elements == local_elements
    assert len(set(local_ids)) == count
    (chain,) = set(map(int, chains))
    group_map = {
        int(local): int(source) for local, source in zip(group_indices, source_groups, strict=True)
    }
    assert [group_map[int(group)] for group in group_indices] == source_groups
    assert len(set(group_map.values())) == msm.get(original, n_groups=True)
    group_names = msm.get(original, element="group", group_name=True)
    report = msm.chemical_states.get_peptide_termini(
        original, chemical_state="reference", on_ambiguous="report"
    )
    assert report["selection_atom_indices"].tolist() == list(range(count))
    assert report["method"] == "stored_backbone_connectivity"
    (row,) = report["chains"]
    assert report["chemical_state_index"] == original.chemical_states.reference_chemical_state_index
    untyped = report["evidence"]["untyped_stored_bonds"]
    bonds = original.chemical_states.get_bonds()
    orders_available = "bond_order" in bonds and bonds["bond_order"].notna().all()
    reference = None
    parent = {"parentIndex": index, "label": label}
    if row["status"] == "unassessed":
        backbone = {"kind": "unassessed", "reason": row["reason"]}
    elif row["cyclic"]:
        backbone = {"kind": "cyclic"}
    else:
        backbone = {"kind": "linear"} | {
            end: {
                "groupIndex": group_map[row[f"{end}_terminal_group_index"]],
                "capped": row[f"{end}_capped"],
            }
            for end in ("n", "c")
        }

    if orders_available and row["status"] == "assessed":
        stored = msm.convert(original, to_form="rdkit.Mol")
        prepared = prepare_source(
            {
                "schemaVersion": 1,
                "kind": "molecular-preparation-request",
                "documentId": context["molecule"]["id"],
                "context": context,
                "original": {
                    "format": "mol",
                    "data": Chem.MolToMolBlock(stored),
                    "source": context["molecule"],
                },
            }
        )
        molecule = parent["molecule"] = prepared["document"]
        assert len(molecule["atoms"]) == count
        by_index = {atom["providerIndex"]: atom for atom in molecule["atoms"]}
        ids = [by_index[i]["id"] for i in range(count)]
        assert [by_index[i]["element"] for i in range(count)] == elements
        reference = Chem.MolToSmiles(stored, isomericSmiles=True)
        assert prepared["exports"]["smiles"] == reference
    else:
        ids = [f"source-atom-{i}" for i in selection]
        parent["summary"] = {
            "kind": "source-summary",
            "atomIds": ids,
            "reason": row["reason"]
            if row["status"] == "unassessed"
            else "The source supplies connectivity without complete stored bond orders.",
            "provenance": {"method": TERMINI_METHOD, "source": context["molecule"]},
        }

    groups = [
        {"sourceIndex": group_map[i], "name": name, "atoms": []}
        for i, name in enumerate(group_names)
    ]
    bindings = []
    for source, atom_id, name, group in zip(selection, ids, names, group_indices, strict=True):
        bindings.append(
            {"parentIndex": index, "index": source, "sourceIndex": source, "atomId": atom_id}
        )
        groups[group]["atoms"].append({"sourceIndex": source, "atomId": atom_id, "name": name})
    detail = {
        "parentIndex": index,
        "chainIndex": chain,
        "groups": groups,
        "backboneGroups": [group_map[i] for i in row["group_indices"]],
        "backbone": backbone,
        "evidence": {
            "connectivityCompleteness": report["evidence"]["connectivity_completeness"],
            "untypedStoredBonds": untyped,
        },
    }
    heavy = [source for source, element in zip(selection, elements, strict=True) if element != "H"]
    return parent, detail, bindings, heavy, reference


def _case(key, left, right, revisions, msm, puw, Chem, np):
    left_xyz, right_xyz = (_coordinates(item, msm, puw) for item in (left, right))
    right_xyz = right_xyz - right_xyz[:, :1] + left_xyz[:, :1] + [0, 0, PLACEMENT_NM]
    system = msm.merge([left, right], keep_ids=True, structure_indices=[[FRAME], [FRAME]])
    coordinates = np.concatenate([left_xyz, right_xyz], axis=1)
    system.structures.set_coordinates(value=puw.quantity(coordinates, "nm", form="pint"))
    np.testing.assert_array_equal(_coordinates(system, msm, puw), coordinates)
    owner = "MolSysSketcher peptide control"
    source_name = f"peptide-interface/{key}"
    generation = _sha(
        owner_json_text(
            {
                "revisions": revisions,
                "frame": FRAME,
                "placement_nm": PLACEMENT_NM,
                "coordinates_nm": coordinates.tolist(),
            }
        )
    )
    state = int(system.chemical_states.reference_chemical_state_index)
    assert state == 0
    ref = {"owner": owner, "id": source_name, "generation": generation}
    contexts, parents, details, axes, bindings, references = [], [], [], [], [], []
    offset = 0
    left_label = "Modeled Ace–Pro–NME" if key == "modeled" else "Historical Ace–Pro–NME"
    for index, (original, label, revision) in enumerate(
        zip((left, right), (left_label, "Cyclo(Gly–Gly)"), revisions, strict=True)
    ):
        count = msm.get(original, n_atoms=True)
        context = {
            "molecule": {
                "owner": owner,
                "id": f"{source_name}/side-{index}",
                "generation": revision,
            },
            "chemicalState": f"source-reference-state-{state}",
            "structure": f"{source_name}/frame-{FRAME}/{generation}",
            "preparation": {
                "owner": "MolSysMT" if index == 0 and key == "legacy" else "RDKit",
                "id": f"{source_name}/preparation-{index}",
                "generation": generation,
            },
        }
        parent, detail, atoms, heavy, expected = _parent(
            original, system, offset, count, index, context, label, msm, Chem
        )
        contexts.append(context)
        parents.append(parent)
        details.append(detail)
        axes.append(heavy)
        bindings.extend(atoms)
        references.append(expected)
        offset += count

    analysis = _contacts(system, coordinates, axes, source_name, generation, state, msm, puw, np)
    peptide = {
        "schemaVersion": 1,
        "method": TERMINI_METHOD,
        "sourceId": source_name,
        "sourceRevision": generation,
        "sourceFrame": FRAME,
        "chemicalStateIndex": state,
        "molsysmtVersion": msm.__version__,
        "parents": details,
    }
    windows = []
    offset = 0
    while offset is not None:
        document = project_pair_diagram(
            analysis,
            ref,
            source_name,
            FRAME,
            parents,
            contexts,
            bindings,
            limit=PAGE_LIMIT,
            offset=offset,
        )
        document["peptideDetails"] = peptide
        windows.append(document)
        offset = document["page"]["native"]["page"]["next_offset"]
        if len(windows) > 16:
            raise ValueError("The analytical example exceeded sixteen native windows.")
    return {"id": key, "windows": windows, "referenceSmiles": references}


def make_examples(*, legacy_source=None):
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw
    from rdkit import Chem
    from rdkit.Chem import rdDepictor

    path = (
        Path(legacy_source)
        if legacy_source is not None
        else Path(msm.__file__).parent / "data" / "h5msm" / "proline_dipeptide.h5msm"
    )
    if path.stat().st_size > 200_000 or hashlib.sha256(path.read_bytes()).hexdigest() != LEGACY_SHA:
        raise ValueError("Supply the frozen historical proline dipeptide with --legacy-source.")
    legacy = msm.convert(str(path), to_form="molsysmt.MolSys")
    cyc = _model(CYCLIC, msm, Chem, rdDepictor)
    cap = _model(CAPPED, msm, Chem, rdDepictor)
    cap_sha, cyc_sha = (_sha(owner_json_text(model)) for model in (CAPPED, CYCLIC))
    return {
        "cases": [
            _case("modeled", cap, cyc, (cap_sha, cyc_sha), msm, puw, Chem, np),
            _case("legacy", legacy, cyc, (LEGACY_SHA, cyc_sha), msm, puw, Chem, np),
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--legacy-source", type=Path, help="Checksum-pinned historical H5MSM")
    args = parser.parse_args()
    data = json.dumps(
        make_examples(legacy_source=args.legacy_source), allow_nan=False, ensure_ascii=False
    )
    with args.output.open("x", encoding="utf-8") as destination:
        destination.write(data + "\n")


if __name__ == "__main__":
    main()
