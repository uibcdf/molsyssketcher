"""Receive the owner's deposited 1BRS open fragments as prepared 2D documents."""

import argparse
import base64
import hashlib
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from ._private.smonitor import CorrespondenceError
from .projection import project_pair_diagram

ARCHIVE_SHA = "d5546073aa6ec44037eacebc893582dd8cc481129be3f73ae22b2697355dd2d7"
SOURCE_ID = "1BRS/deposited/revision-1.4/assembly-1/model-1"
CUTOFF = 0.35


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def _receive_archive(path):
    with Path(path).open("rb") as handle:
        data = handle.read(100_001)
    if len(data) > 100_000 or _sha(data) != ARCHIVE_SHA:
        raise ValueError("Supply the frozen MolSysMT #662 fragment ZIP.")
    with ZipFile(BytesIO(data)) as archive:
        members = archive.infolist()
        if len(members) != 8 or any(
            entry.file_size > 225_000 or entry.filename != Path(entry.filename).name
            for entry in members
        ):
            raise ValueError("Expected the bounded owner archive members.")
        files = {}
        for line in archive.read("SHA256SUMS").decode("ascii").splitlines():
            digest, name = line.split()
            if name not in archive.namelist() or name in files:
                raise ValueError("Invalid owner checksum inventory.")
            content = archive.read(name)
            if _sha(content) != digest:
                raise ValueError("Fragment member checksum differs from the owner declaration.")
            files[name] = content
    assert set(files) == {entry.filename for entry in members} - {"SHA256SUMS"}
    return json.loads(files["reference.json"]), files


def _layout_open_graph(graph, atoms, cuts, label_atom, Chem, rdDepictor, np):
    """Lay out owner-declared chemistry with transient endpoints for the cuts."""
    index = {atom["id"]: i for i, atom in enumerate(atoms)}
    tips = []
    for cut in cuts:
        start = index[cut["atomId"]]
        # Layout-only endpoints keep open valences explicit during preparation.
        placeholder = Chem.Atom(0)
        placeholder.SetNoImplicit(True)
        endpoint = graph.AddAtom(placeholder)
        graph.AddBond(start, endpoint, Chem.BondType.SINGLE)
        tips.append((start, endpoint))

    layout = graph.GetMol()
    Chem.SanitizeMol(layout)
    rdDepictor.Compute2DCoords(layout, forceRDKit=True, canonOrient=True)
    xyz = layout.GetConformer().GetPositions()
    displayed = []
    for i, atom in enumerate(atoms):
        native = layout.GetAtomWithIdx(i)
        if (
            native.GetNumRadicalElectrons() != 0
            or native.GetTotalNumHs() != atom["hydrogenCount"]
            or native.GetFormalCharge() != atom["formalCharge"]
        ):
            raise CorrespondenceError()
        displayed.append(
            {
                "id": f"drawing:{atom['id']}",
                "atomId": atom["id"],
                "origin": "mapped",
                "x": xyz[i, 0],
                "y": xyz[i, 1],
                "label": label_atom(native),
            }
        )
    for cut, (first, last) in zip(cuts, tips, strict=True):
        delta = xyz[last, :2] - xyz[first, :2]
        x, y = (delta / np.linalg.norm(delta)).tolist()
        cut["direction"] = {"x": x, "y": y}
    return displayed


def _fragment(key, info, files, source, directory, msm, puw, np, Chem, rdDepictor):
    entry = info["fragments"][key]
    path = directory / entry["fragment"]["file"]
    raw = files[path.name]
    assert _sha(raw) == entry["fragment"]["sha256"]
    path.write_bytes(raw)
    model = msm.h5msm.read(path)
    names, elements, ids = msm.get(
        model, element="atom", atom_name=True, atom_type=True, atom_id=True
    )
    rows = entry["atom_map"]
    selection = [row["source"]["atom_index"] for row in rows]

    def coordinates(item, selected):
        return puw.get_value(
            msm.get(item, coordinates=True, selection=selected, structure_indices=[0]),
            to_unit="nm",
        )

    np.testing.assert_allclose(
        coordinates(model, "all"), coordinates(source, selection), rtol=0, atol=1e-14
    )
    readiness = msm.physchem.get_chemical_readiness(model)["fields"]
    assert len(rows) == len(ids) == 4
    assert not entry["generated_atom_indices"] and not entry["added_terminal_groups"]
    for field, expected in entry["fields_in_fragment"].items():
        current = readiness[field]
        assert current["status"] == expected["status"]
        if current["status"] == "present":
            assert current["values"].tolist() == expected["values"]
    chemistry = {
        "charges": readiness["formal_charge"]["values"].tolist(),
        "hydrogens": readiness["n_explicit_hydrogens"]["values"].tolist(),
    }
    source_names, source_ids = msm.get(
        source, element="atom", selection=selection, atom_name=True, atom_id=True
    )
    local, retained, atoms = {}, [], []
    graph = Chem.RWMol()
    for i, (row, name, element, atom_id) in enumerate(zip(rows, names, elements, ids, strict=True)):
        left, right = row["fragment"], row["source"]
        assert (left["atom_index"], left["atom_id"], left["atom_name"], left["element_symbol"]) == (
            i,
            str(atom_id),
            name,
            element,
        )
        assert (right["atom_id"], right["atom_name"]) == (str(source_ids[i]), source_names[i])
        atom = Chem.Atom(element)
        atom.SetNoImplicit(True)
        atom.SetNumExplicitHs(chemistry["hydrogens"][i])
        atom.SetFormalCharge(chemistry["charges"][i])
        graph.AddAtom(atom)
        local[i] = left["atom_id"]
        retained.append(
            {"atomId": local[i], "sourceIndex": selection[i], "sourceAtomId": right["atom_id"]}
        )
        atoms.append(
            {
                "id": local[i],
                "providerIndex": i,
                "element": element,
                "isotope": None,
                "formalCharge": atom.GetFormalCharge(),
                "hydrogenCount": atom.GetNumExplicitHs(),
            }
        )

    bond_types = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE}
    bonds, drawings = [], []
    for i, bond in enumerate(model.chemical_states.get_bonds(chemical_state=0).itertuples()):
        first, second, order = map(int, (bond.atom1_index, bond.atom2_index, bond.bond_order))
        graph.AddBond(first, second, bond_types[order])
        identifier = f"bond:{i}"
        pair = [local[first], local[second]]
        bonds.append({"id": identifier, "providerIndex": i, "atoms": pair})
        drawings.append(
            {
                "id": f"drawing:{identifier}",
                "bondId": identifier,
                "atoms": [f"drawing:{a}" for a in pair],
                "style": "single" if order == 1 else "double",
            }
        )

    cuts = []
    owner_bonds = source.chemical_states.get_bonds(chemical_state=0)
    for cut in entry["covalent_boundary_bonds"]:
        index, local_index, outside = (
            cut["source_bond_index"],
            cut["fragment_atom_index"],
            cut["source_outside"],
        )
        row = owner_bonds.iloc[index]
        assert {int(row.atom1_index), int(row.atom2_index)} == {
            cut["source_inside_atom_index"],
            outside["atom_index"],
        }
        assert selection[local_index] == cut["source_inside_atom_index"]
        assert outside["atom_index"] not in selection and cut["bond_order"] == 1
        cuts.append(
            {
                "sourceBondIndex": index,
                "atomId": local[local_index],
                "order": 1,
                "evidence": cut["source_connectivity_evidence"],
                "external": {
                    "sourceIndex": outside["atom_index"],
                    "sourceAtomId": outside["atom_id"],
                    "label": f"{outside['group_name']} {outside['chain_id']}{outside['group_id']} {outside['atom_name']}",
                },
            }
        )

    def label_atom(native):
        return {
            ("N", 1): "NH",
            ("O", 0): "O",
            ("C", 2): "CH2",
            ("C", 0): "",
        }[native.GetSymbol(), native.GetTotalNumHs()]

    displayed = _layout_open_graph(graph, atoms, cuts, label_atom, Chem, rdDepictor, np)

    source_ref = {"owner": "MolSysMT", "id": SOURCE_ID, "generation": info["source"]["sha256"]}
    revision = _sha(raw)
    fragment_ref = {"owner": "MolSysMT", "id": f"{SOURCE_ID}/{key}", "generation": revision}
    generation = _sha(json.dumps([revision, Chem.rdBase.rdkitVersion, displayed, cuts]).encode())
    context = {
        "molecule": fragment_ref,
        "chemicalState": "fragment-state-0",
        "structure": f"{SOURCE_ID}/structure-0",
        "preparation": {
            "owner": "RDKit",
            "id": "mapped-open-fragment-2d",
            "generation": generation,
        },
    }
    identifier = f"deposited-1brs-{key}"
    molecule = {
        "schemaVersion": 1,
        "kind": "prepared-molecule",
        "id": identifier,
        "original": {
            "format": "h5msm-base64",
            "data": base64.b64encode(raw).decode("ascii"),
            "source": fragment_ref,
        },
        "context": context,
        "provider": {
            "name": "RDKit",
            "version": Chem.rdBase.rdkitVersion,
            "route": "mapped-open-fragment-2d",
            "options": {
                "sourcePreparation": info["provider"],
                "ownerArchiveSha256": ARCHIVE_SHA,
                "hydrogenPolicy": info["hydrogen_policy"],
                "stereochemistry": info["stereochemistry"],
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
                "sourceStructureIndex": entry["source_structure_index"],
                "sourceChemicalStateIndex": entry["source_chemical_state_index"],
                "retainedAtoms": retained,
                "cuts": cuts,
            },
        },
    }
    return molecule, selection


def _native_contacts(source, sides, source_ref, msm, puw, np):
    axes = sides[0] + sides[1]
    to_local = {i: j for j, i in enumerate(axes)}
    common = {
        "structure_indices": [0],
        "pbc": False,
        "parallel": False,
        "use_gpu": False,
        "num_threads": 1,
    }
    (pairs,) = msm.structure.get_contacts(
        source,
        selection=sides[0],
        selection_2=sides[1],
        threshold=puw.quantity(CUTOFF, "nm", form="pint"),
        output_type="pairs",
        output_indices="atom",
        **common,
    )
    pairs = sorted(tuple(map(int, pair)) for pair in pairs)
    xyz = puw.get_value(msm.get(source, coordinates=True, structure_indices=[0]), to_unit="nm")[0]
    expected = np.linalg.norm(xyz[sides[0], None] - xyz[None, sides[1]], axis=-1)
    assert pairs == [
        (sides[0][int(i)], sides[1][int(j)])
        for i, j in zip(*np.where(expected < CUTOFF), strict=True)
    ]
    # This exact reference is an evaluated empty contact query.
    assert not pairs
    return msm.Interactions.from_records(
        [],
        n_atoms=len(axes),
        n_structures=1,
        evaluated_structure_indices=[0],
        method="molsysmt.structure.get_contacts",
        measure_units={"distance": "nm"},
        parameters={
            "method": "distance_cutoff",
            "profile": "paired_heavy_atoms",
            "method_definition": "molsyssketcher.geometric_contact.paired_heavy_atoms@1",
            "cutoff_nm": CUTOFF,
            "pbc": False,
            "source_revision": source_ref["generation"],
            "chemical_state_index": 0,
            "classification": "geometric-proximity",
        },
        source_id=source_ref["id"],
        software={"molsysmt": msm.__version__},
        atom_source_indices=axes,
        source_n_atoms=msm.get(source, n_atoms=True),
        structure_source_indices=[0],
        evaluation_mode="between",
        evaluation_atom_indices=[to_local[i] for i in sides[0]],
        evaluation_atom_indices_b=[to_local[i] for i in sides[1]],
    )


def make_example(archive, directory):
    """Read the checksum-bound fixtures and evaluate the declared deposited scope."""
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw
    from rdkit import Chem
    from rdkit.Chem import rdDepictor

    info, files = _receive_archive(archive)
    owner_path = Path(msm.systems["Barnase-Barstar"]["1brs.bcif.gz"])
    if _sha(owner_path.read_bytes()) != info["source"]["sha256"]:
        raise ValueError("The installed MolSysMT source differs from the declared deposited 1BRS.")
    source = msm.convert(str(owner_path), to_form="molsysmt.MolSys", get_missing_bonds=True)
    parents, sides, bindings = [], [], []
    for p, (key, label) in enumerate(
        (("barnase", "Barnase · Gly A40"), ("barstar", "Barstar · Gly D43"))
    ):
        molecule, indices = _fragment(
            key, info, files, source, Path(directory), msm, puw, np, Chem, rdDepictor
        )
        start = sum(map(len, sides))
        bindings.extend(
            {
                "index": start + i,
                "sourceIndex": source_index,
                "parentIndex": p,
                "atomId": atom["id"],
            }
            for i, (atom, source_index) in enumerate(zip(molecule["atoms"], indices, strict=True))
        )
        sides.append(indices)
        parents.append({"parentIndex": p, "label": label, "molecule": molecule})
    source_ref = parents[0]["molecule"]["depiction"]["covalentContinuations"]["source"]
    native = _native_contacts(source, sides, source_ref, msm, puw, np)
    ref = source_ref | {"id": f"{SOURCE_ID}/geometric-contacts-0.35nm"}
    diagram = project_pair_diagram(
        native,
        ref,
        "deposited-1brs-open-interface",
        0,
        parents,
        [parent["molecule"]["context"] for parent in parents],
        bindings,
        limit=4,
    )
    return {"document": diagram, "ownerArchiveSha256": ARCHIVE_SHA}


def main():
    from tempfile import TemporaryDirectory

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory(prefix="molsyssketcher-open-fragments-") as directory:
        result = make_example(args.archive, directory)
    with args.output.open("x", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, allow_nan=False)


if __name__ == "__main__":
    main()
