"""Depict the open residues of the exact 1BRS ionic carrier."""

import json
from hashlib import sha256
from pathlib import Path

from devtools.rdkit_adapter.preparation import _label

from ._private.smonitor import CorrespondenceError
from .open_fragments import SOURCE_ID, _layout_open_graph


def _require_match(condition):
    if not condition:
        raise CorrespondenceError()


def prepare_ionic_fragments(model, report, report_bytes, analysis, msm, puw, np):
    from rdkit import Chem
    from rdkit.Chem import rdDepictor

    carrier_state = report["output_chemical_state_index"]
    carrier_frame = report["output_structure_index"]
    source_frame = report["source_structure_index"]
    source_state = report["source_chemical_state_index"]
    source_file = Path(msm.systems["Barnase-Barstar"]["1brs.bcif.gz"])
    revision = sha256(source_file.read_bytes()).hexdigest()
    _require_match(revision == report["source_sha256"])
    source = msm.convert(source_file, to_form="molsysmt.MolSys", get_missing_bonds=True)
    source_ref = {"owner": "MolSysMT", "id": SOURCE_ID, "generation": revision}

    rows = sorted(
        (i, origin)
        for fragment in report["fragments"]
        for i, origin in zip(fragment["output_atom_indices"], fragment["source_atoms"], strict=True)
    )
    _require_match([i for i, _ in rows] == list(range(msm.get(model, n_atoms=True))))
    source_indices = [origin["atom_index"] for _, origin in rows]
    _require_match(len(set(source_indices)) == len(rows))
    _require_match(model.topology.atoms["isotope"].isna().all())
    carrier_names, carrier_ids, elements = msm.get(
        model, element="atom", atom_name=True, atom_id=True, atom_type=True
    )
    source_names, source_ids, source_elements = msm.get(
        source,
        element="atom",
        selection=source_indices,
        atom_name=True,
        atom_id=True,
        atom_type=True,
    )
    for i, origin in rows:
        _require_match(carrier_names[i] == source_names[i] == origin["atom_name"])
        _require_match(str(carrier_ids[i]) == str(source_ids[i]) == origin["atom_id"])
        _require_match(elements[i] == source_elements[i])
    carrier_xyz = puw.get_value(
        msm.get(model, coordinates=True, structure_indices=[carrier_frame]), to_unit="nm"
    )
    source_xyz = puw.get_value(
        msm.get(
            source, coordinates=True, structure_indices=[source_frame], selection=source_indices
        ),
        to_unit="nm",
    )
    np.testing.assert_allclose(carrier_xyz, source_xyz, rtol=0, atol=1e-12)
    charge = model.get(formal_charge=True)
    hydrogens = model.get(n_explicit_hydrogens=True)
    _require_match(not any(model.get(n_implicit_hydrogens=True)))
    carrier_bonds = list(model.chemical_states.get_bonds(chemical_state=carrier_state).itertuples())
    source_bonds = source.chemical_states.get_bonds(chemical_state=source_state)
    allowed_orders = {1: (Chem.BondType.SINGLE, "single"), 2: (Chem.BondType.DOUBLE, "double")}
    groups = []
    for fragment, name in zip(report["fragments"], ("ARG-A83", "ASP-D39"), strict=True):
        graph = Chem.RWMol()
        atoms, bonds, drawings, retained, cuts = [], [], [], [], []
        selected = fragment["output_atom_indices"]
        retained_by_source = {}
        positions = {}
        for i, origin in zip(selected, fragment["source_atoms"], strict=True):
            atom_id = origin["atom_name"]
            atom = Chem.Atom(elements[i])
            atom.SetNoImplicit(True)
            atom.SetFormalCharge(int(charge[i]))
            atom.SetNumExplicitHs(int(hydrogens[i]))
            positions[i] = graph.AddAtom(atom)
            row = {
                "atomId": atom_id,
                "sourceIndex": origin["atom_index"],
                "sourceAtomId": origin["atom_id"],
            }
            retained.append(row)
            retained_by_source[row["sourceIndex"]] = row
            atoms.append(
                {
                    "id": atom_id,
                    "providerIndex": i,
                    "element": elements[i],
                    "isotope": None,
                    "formalCharge": atom.GetFormalCharge(),
                    "hydrogenCount": atom.GetNumExplicitHs(),
                }
            )
        for bond in carrier_bonds:
            a, b = int(bond.atom1_index), int(bond.atom2_index)
            if a not in positions and b not in positions:
                continue
            _require_match(a in positions and b in positions)
            _require_match(bond.bond_type == "covalent" and not bond.is_aromatic)
            rdkit_type, style = allowed_orders[bond.bond_order]
            graph.AddBond(positions[a], positions[b], rdkit_type)
            identifier = f"bond:{bond.Index}"
            pair = [carrier_names[a], carrier_names[b]]
            bonds.append({"id": identifier, "providerIndex": int(bond.Index), "atoms": pair})
            drawings.append(
                {
                    "id": f"drawing:{identifier}",
                    "bondId": identifier,
                    "atoms": [f"drawing:{atom_id}" for atom_id in pair],
                    "style": style,
                }
            )

        _require_match(len(fragment["cut_bonds"]) == 2)
        for cut in fragment["cut_bonds"]:
            _require_match(cut["relationship"] == "covalent" and cut["order"] == 1)
            ends = cut["source_atoms"]
            inside, outside = sorted(
                ends, key=lambda atom: atom["atom_index"] not in retained_by_source
            )
            first, second = sorted(atom["atom_index"] for atom in ends)
            _require_match(outside["atom_index"] not in source_indices)
            _require_match(
                str(source.topology.atoms.loc[outside["atom_index"], "atom_id"])
                == outside["atom_id"]
            )
            exact = source_bonds.loc[
                (source_bonds.atom1_index == first) & (source_bonds.atom2_index == second)
            ]
            (bond,) = exact.itertuples()
            _require_match(bond.evidence == cut["evidence"])
            known_orders = exact.bond_order.dropna()
            _require_match(known_orders.empty or known_orders.iloc[0] == cut["order"])
            cuts.append(
                {
                    "sourceBondIndex": int(bond.Index),
                    "atomId": retained_by_source[inside["atom_index"]]["atomId"],
                    "order": cut["order"],
                    "evidence": cut["evidence"],
                    "external": {
                        "sourceIndex": outside["atom_index"],
                        "sourceAtomId": outside["atom_id"],
                        "label": f"{outside['group_name']} {outside['chain_id']}:{outside['group_id']} {outside['atom_name']}",
                    },
                }
            )

        displayed = _layout_open_graph(graph, atoms, cuts, _label, Chem, rdDepictor, np)
        identifier = f"1brs-ionic/{name}"
        version = Chem.rdBase.rdkitVersion
        generation = sha256(
            json.dumps([analysis["generation"], name, version, displayed, cuts]).encode()
        ).hexdigest()
        context = {
            "molecule": analysis | {"id": identifier},
            "structure": f"1BRS/ionic-fragments/structure-{carrier_frame}",
            "chemicalState": f"owner-prepared-state-{carrier_state}",
            "preparation": {
                "owner": "RDKit",
                "id": "mapped-open-fragment-2d",
                "generation": generation,
            },
        }
        groups.append(
            {
                "schemaVersion": 1,
                "kind": "prepared-molecule",
                "id": identifier,
                "context": context,
                "original": {
                    "format": "molsysmt-1brs-ionic-report+json",
                    "data": report_bytes.decode("utf-8"),
                    "source": analysis
                    | {
                        "id": f"{analysis['id']}/preparation-report",
                        "generation": sha256(report_bytes).hexdigest(),
                    },
                },
                "provider": {
                    "name": "RDKit",
                    "version": version,
                    "route": "mapped-open-fragment-2d",
                    "options": {
                        "carrier": analysis,
                        "hydrogenPolicy": report["hydrogen_policy"],
                        "stereochemistry": report["stereo_policy"],
                    },
                },
                "atoms": atoms,
                "bonds": bonds,
                "depiction": {
                    "generation": generation,
                    "profile": "supplied-bijective@1",
                    "coordinates": "drawing",
                    "axes": "x-right-y-up",
                    "atoms": displayed,
                    "bonds": drawings,
                    "coverage": {
                        "status": "partial",
                        "missing": ["External covalent atoms", "Unassigned stereochemistry"],
                    },
                    "covalentContinuations": {
                        "schemaVersion": 1,
                        "target": {
                            "documentId": identifier,
                            "context": context,
                            "depictionGeneration": generation,
                        },
                        "source": source_ref,
                        "sourceStructureIndex": source_frame,
                        "sourceChemicalStateIndex": source_state,
                        "retainedAtoms": retained,
                        "cuts": cuts,
                    },
                },
            }
        )
    return groups, {
        "analysis": analysis,
        "nativeStructureIndex": carrier_frame,
        "nativeChemicalStateIndex": carrier_state,
        "source": source_ref,
        "sourceStructureIndex": source_frame,
        "sourceChemicalStateIndex": source_state,
        "sourceAtomCount": msm.get(source, n_atoms=True),
        "atoms": [
            {
                "nativeIndex": i,
                "sourceIndex": atom["atom_index"],
                "sourceAtomId": atom["atom_id"],
            }
            for i, atom in rows
        ],
    }
