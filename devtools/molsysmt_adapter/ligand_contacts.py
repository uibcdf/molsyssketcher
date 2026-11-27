"""Receive a public 1IEP prepared pair through native geometry and exact source axes."""

import argparse
import hashlib
import json
from pathlib import Path

from devtools._owner_json import owner_json_text

from . import project_interactions

SOURCE_DIR = Path(__file__).resolve().parents[3] / "bindingmt/tests/data/vina_torsions"
INPUTS = {
    "ligand": (
        "1iep_ligand.sdf",
        "051b8742c32adc05c07fb486a4e7c9327f84e131cee33ac4e6a568d07553eb38",
    ),
    "receptor": (
        "1iep_receptorH.pdb",
        "5f6aee6029f9a2a2c2be32d4eb948ae70808690573e1b69a0850cdffd7048ca7",
    ),
}
METHOD = "molsysmt.structure.get_contacts"
DEFINITION = "molsyssketcher.geometric_contact.paired_heavy_atoms@1"
PAGE_LIMIT = 3
THRESHOLDS_NM = (0.32, 0.20)


def _load_inputs(directory):
    paths, declarations = {}, {}
    for key, (filename, expected) in INPUTS.items():
        path = Path(directory) / filename
        if not path.is_file() or path.stat().st_size > 400_000:
            raise ValueError("Supply the bounded 1IEP reference files from BindingMT.")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != expected:
            raise ValueError("The reference bytes differ from the declared 1IEP input.")
        paths[key] = path
        declarations[key] = {"file": filename, "sha256": digest}
    return paths, declarations


def _quantity_nm(data, puw):
    return puw.get_value(data, to_unit="nm")


def _prepare_axes(paths, msm, puw, Chem, np):
    from devtools.rdkit_adapter import prepare_source

    original = next(Chem.SDMolSupplier(str(paths["ligand"]), removeHs=False), None)
    if original is None or original.GetNumConformers() != 1 or original.GetNumAtoms() != 69:
        raise ValueError("The reference must contain the exact one-pose 1IEP ligand.")
    ligand = msm.convert(original, to_form="molsysmt.MolSys")
    receptor = msm.convert(str(paths["receptor"]), to_form="molsysmt.MolSys")
    for atom in original.GetAtoms():
        atom.SetIntProp("_MSSSourceAtomIndex", atom.GetIdx())
    heavy = Chem.RemoveHs(original)
    ligand_indices = [atom.GetIntProp("_MSSSourceAtomIndex") for atom in heavy.GetAtoms()]
    assert ligand_indices == [
        atom.GetIdx() for atom in original.GetAtoms() if atom.GetAtomicNum() > 1
    ]
    assert (len(ligand_indices), heavy.GetNumBonds()) == (37, 41)
    assert msm.get(ligand, element="atom", atom_id=True) == [str(i) for i in range(69)]
    receptor_indices = list(
        map(int, msm.select(receptor, selection='molecule_type=="protein" and atom_type!="H"'))
    )
    assert msm.get(receptor, n_atoms=True, n_structures=True) == [4412, 1]
    assert len(receptor_indices) == 2229

    merged = msm.merge(
        [ligand, receptor],
        selections=[ligand_indices, receptor_indices],
        structure_indices=[[0], [0]],
        keep_ids=True,
        to_form="molsysmt.MolSys",
    )
    coordinates = msm.get(merged, coordinates=True)
    native = _quantity_nm(coordinates, puw)[0]
    reference_ligand = _quantity_nm(msm.get(ligand, coordinates=True), puw)[0]
    reference_receptor = _quantity_nm(msm.get(receptor, coordinates=True), puw)[0]
    split = len(ligand_indices)
    np.testing.assert_array_equal(native[:split], reference_ligand[ligand_indices])
    np.testing.assert_array_equal(native[split:], reference_receptor[receptor_indices])
    atom_axes = ligand_indices + [69 + i for i in receptor_indices]
    assert len(set(atom_axes)) == len(atom_axes) == msm.get(merged, n_atoms=True)

    ligand_source = {
        "owner": "bindingmt-1iep-reference",
        "id": "STI/heavy-atoms",
        "generation": INPUTS["ligand"][1],
    }
    ligand_context = {
        "molecule": ligand_source,
        "chemicalState": "retained-prepared-STI-heavy-atom-state",
        "structure": "1IEP-reference-frame-0",
        "preparation": {"owner": "rdkit", "id": "STI-heavy-2d", "generation": INPUTS["ligand"][1]},
    }
    prepared = prepare_source(
        {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": "1IEP-STI-heavy",
            "context": ligand_context,
            "original": {
                "format": "mol",
                "data": Chem.MolToMolBlock(heavy),
                "source": ligand_source,
            },
        }
    )
    assert [a["element"] for a in prepared["document"]["atoms"]] == [
        atom.GetSymbol() for atom in heavy.GetAtoms()
    ]
    assert prepared["exports"]["smiles"] == Chem.MolToSmiles(heavy, isomericSmiles=True)
    return merged, receptor, coordinates, atom_axes, prepared, ligand


def _contacts(merged, source_axis, split, cutoff, reference, msm, puw):
    common = {
        "structure_indices": [0],
        "pbc": False,
        "use_gpu": False,
        "parallel": False,
        "num_threads": 1,
    }
    ligand = list(range(split))
    receptor = list(range(split, len(source_axis)))
    (pairs,) = msm.structure.get_contacts(
        merged,
        selection=ligand,
        selection_2=receptor,
        threshold=puw.quantity(cutoff, "nm", form="pint"),
        output_type="pairs",
        output_indices="atom",
        **common,
    )
    pairs = sorted(tuple(map(int, pair)) for pair in pairs)
    assert len(pairs) == len(set(pairs))
    records = []
    if pairs:
        (lengths,) = _quantity_nm(
            msm.structure.get_distances(
                merged,
                selection=[pair[0] for pair in pairs],
                selection_2=[pair[1] for pair in pairs],
                pairs=True,
                **common,
            ),
            puw,
        )
        for (ligand_atom, receptor_atom), distance in zip(pairs, lengths, strict=True):
            assert 0 <= ligand_atom < split <= receptor_atom < len(source_axis)
            records.append(
                {
                    "structure_index": 0,
                    "interaction_type": "geometric_contact",
                    "participants": [
                        {"role": "ligand_atom", "atom_indices": [ligand_atom]},
                        {"role": "receptor_atom", "atom_indices": [receptor_atom]},
                    ],
                    "measurements": {"distance": float(distance)},
                }
            )
    return msm.Interactions.from_records(
        records,
        n_atoms=len(source_axis),
        n_structures=1,
        evaluated_structure_indices=[0],
        method=METHOD,
        measure_units={"distance": "nm"},
        parameters={
            "method": "distance_cutoff",
            "profile": "paired_heavy_atoms",
            "method_definition": DEFINITION,
            "cutoff_nm": cutoff,
            "pbc": False,
            "classification": "geometric-proximity",
            "receptor_selection": "protein heavy atoms",
            "ligand_selection": "STI heavy atoms",
            "reference": reference,
        },
        source_id="1IEP-prepared-reference-pair",
        software={"molsysmt": msm.__version__},
        atom_source_indices=source_axis,
        source_n_atoms=4481,
        structure_source_indices=[0],
        evaluation_mode="between",
        evaluation_atom_indices=ligand,
        evaluation_atom_indices_b=receptor,
    )


def _pages(
    analysis,
    cutoff,
    document,
    receptor,
    source_axis,
    coordinates,
    msm,
    puw,
    *,
    profile="geometric",
):
    atom_keys, atom_names, atom_types, atom_groups = msm.get(
        receptor,
        element="atom",
        atom_id=True,
        atom_name=True,
        atom_type=True,
        group_index=True,
    )
    group_keys, group_names, chain_indices = msm.get(
        receptor,
        element="group",
        group_id=True,
        group_name=True,
        chain_index=True,
    )
    chain_keys = msm.get(receptor, element="chain", chain_id=True)
    focus = {"parentIndex": 0, "label": "STI · 1IEP reference ligand", "molecule": document}
    base = {"owner": "molsyssketcher-1iep-control", "generation": INPUTS["receptor"][1]}
    ref = base | {"id": f"1IEP/{profile}/{cutoff:.2f}nm"}
    prefix = "1iep" if profile == "geometric" else f"1iep-{profile}"
    query = analysis.query(structure_indices=[0])
    pages = []
    offset = 0
    while offset is not None:
        raw = query.to_page(offset=offset, limit=PAGE_LIMIT)
        identifier = f"{prefix}-{cutoff:.2f}nm-page-{offset}"
        contexts, parents = [document["context"]], [focus]
        bindings = [
            {"index": i, "sourceIndex": source_axis[i], "parentIndex": 0, "atomId": atom["id"]}
            for i, atom in enumerate(document["atoms"])
        ]
        split = len(bindings)
        groups = {}
        for index in sorted({int(i) for i in raw["participant_atoms"] if i >= split}):
            receptor_index = source_axis[index] - 69
            groups.setdefault(int(atom_groups[receptor_index]), []).append((index, receptor_index))
        for group, endpoints in sorted(groups.items()):
            parent_index = len(parents)
            chain = chain_keys[int(chain_indices[group])]
            context = {
                "molecule": base | {"id": f"1IEP/receptor/group-{group}"},
                "chemicalState": "source-geometry-only",
                "structure": "1IEP-reference-frame-0",
                "preparation": base | {"id": "1IEP/receptor/contact-endpoint-summary"},
            }
            contexts.append(context)
            entries = []
            for index, receptor_index in endpoints:
                entry = {
                    "index": index,
                    "sourceIndex": source_axis[index],
                    "receptorAtomIndex": receptor_index,
                    "sourceAtomId": str(atom_keys[receptor_index]),
                    "atomName": atom_names[receptor_index],
                    "element": atom_types[receptor_index],
                    "atomId": f"receptor-atom:{receptor_index}",
                }
                entries.append(entry)
                bindings.append(
                    {key: entry[key] for key in ("index", "sourceIndex", "atomId")}
                    | {"parentIndex": parent_index}
                )
            parents.append(
                {
                    "parentIndex": parent_index,
                    "label": f"{group_names[group]} {group_keys[group]} · chain {chain}",
                    "summary": {
                        "kind": "source-summary",
                        "atomIds": [entry["atomId"] for entry in entries],
                        "reason": "Prepared receptor chemical depiction is unavailable. This panel lists the receptor atoms participating in this page.",
                        "provenance": {
                            "profile": "1iep-reference-contact-endpoints@1",
                            "chainId": chain,
                            "groupIndex": group,
                            "groupId": str(group_keys[group]),
                            "groupName": group_names[group],
                            "atoms": entries,
                        },
                    },
                }
            )
        page = project_interactions(
            analysis,
            {
                "document": {
                    "schemaVersion": 1,
                    "kind": "interaction-document",
                    "id": identifier,
                    "mode": "ligand-centered",
                    "parents": contexts,
                    "analyses": [{"result": ref, "parents": contexts}],
                },
                "analysis": ref,
                "structureIndex": 0,
                "offset": offset,
                "limit": PAGE_LIMIT,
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
        endpoints = [int(index) for index in raw["participant_atoms"]]
        # The complete native relation catalog is retained. This oracle record has
        # the same catalog atom order and carries its own declared physical unit.
        geometry = puw.QuantityRecord.from_quantity(
            coordinates[:, endpoints, :], field="contact_coordinates"
        ).to_dict()
        pages.append(
            {
                "id": identifier,
                "input": {
                    "schemaVersion": 2,
                    "kind": "interaction-diagram",
                    "id": identifier,
                    "page": page,
                    "parents": parents,
                    "composition": {"mode": "ligand-centered", "focusParentIndex": 0},
                    "groups": [],
                },
                "reference": {"catalogIndices": endpoints, "coordinates": geometry},
            }
        )
        offset = raw["next_offset"]
    return pages


def _reference_hypothesis(saved, families, source_digest, phmt, puw):
    from pharmacophoremt.screening import PoseEvaluator

    inventory = saved.to_inventory(required_families=families)
    model = phmt.modeler.from_feature_inventory(
        inventory, name="STI reference hypothesis", radius="0.12 nm"
    )
    text = phmt.io.as_json(model)
    restored = phmt.io.from_json(text)
    native_shapes = [site["shape"] for site in json.loads(text)["interaction_sites"]]
    degrees = PoseEvaluator(restored, direction_tolerance="25 degrees").direction_tolerance
    angle = puw.quantity(degrees, "degree", form="pint")
    record = puw.QuantityRecord.from_quantity(angle, field="direction_tolerance").to_dict()
    return {
        "nativeText": text,
        "sourcePayloadSha256": source_digest,
        "sites": [
            {
                "shape": site.shape.shape_name,
                "radiusNm": float(puw.get_value(site.radius, to_unit="nm")),
                "orientation": native.get("direction", native.get("normal")),
                "essential": site.essential,
                "weight": site.weight,
            }
            for site, native in zip(restored.interaction_sites, native_shapes, strict=True)
        ],
        "directionTolerance": {
            "value": degrees,
            "unit": "degree",
            "record": record,
            "recordText": owner_json_text(record),
        },
    }


def _capture_pharmacophore(ligand, source_bytes, puw, *, hypothesis=False):
    import pharmacophoremt as phmt
    from pharmacophoremt_features import FeatureInventoryPayload

    families = ["hb donor", "hb acceptor", "aromatic ring", "positive charge", "negative charge"]
    capture = phmt.modeler.capture_features(
        ligand, structure_index=0, chemical_state="structure", features=families
    )
    parent = {
        "source_key": "1IEP/STI",
        "occurrence_key": "1IEP/STI/0",
        "artifact_sha256": INPUTS["ligand"][1],
        "artifact_bytes": source_bytes,
        "n_atoms": 69,
        "preparation": "Exact reference SD frame with supplied explicit hydrogens",
        "mapping_policy": "caller-declared-local-atom-axis@1",
    }
    saved = FeatureInventoryPayload.from_capture(
        capture, parent=parent, payload_profile="native-classical-v1"
    )
    native_text = saved.to_bytes().decode("utf-8")
    native = json.loads(native_text)
    display = []
    for row in native["payload"]["inventory"]["features"]:
        geometry = {}
        for field in ("center", "direction", "normal", "charge"):
            record = row[field]
            if record is None:
                continue
            manifest = record["manifest"]
            unit = manifest["unit"]
            quantity = puw.QuantityRecord.from_dict(record).to_quantity(
                field=manifest["field"], unit=unit, form="pint"
            )
            value = puw.get_value(quantity, to_unit=unit)
            geometry[field] = {
                "value": float(value) if field == "charge" else value.tolist(),
                "unit": unit,
            }
        display.append(geometry)
    result = {
        "pharmacophore": native,
        "pharmacophoreText": native_text,
        "pharmacophoreDisplay": display,
    }
    if hypothesis:
        result["pharmacophoreHypothesis"] = _reference_hypothesis(
            saved, families, native["payload_sha256"], phmt, puw
        )
    return result


def generate(
    directory=SOURCE_DIR,
    *,
    include_pharmacophore=False,
    include_hypothesis=False,
    include_hbonds=False,
    aromatic_artifact=None,
):
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw
    from rdkit import Chem

    paths, files = _load_inputs(directory)
    reference = {
        "id": "1IEP",
        "ligandId": "STI",
        "frame": 0,
        "files": files,
        "preparation": "Externally prepared and coordinate-aligned reference pair retained by BindingMT",
        "sourceAxis": "Original SD atom indices followed by original PDB atom indices offset by 69",
    }
    merged, receptor, coordinates, source_axis, prepared, ligand = _prepare_axes(
        paths, msm, puw, Chem, np
    )
    document = prepared["document"]
    cases = []
    for cutoff in THRESHOLDS_NM:
        analysis = _contacts(
            merged, source_axis, len(document["atoms"]), cutoff, reference, msm, puw
        )
        cases.append(
            {
                "cutoffNm": cutoff,
                "pages": _pages(
                    analysis, cutoff, document, receptor, source_axis, coordinates, msm, puw
                ),
            }
        )
    features = (
        _capture_pharmacophore(
            ligand, paths["ligand"].stat().st_size, puw, hypothesis=include_hypothesis
        )
        if include_pharmacophore or include_hypothesis
        else {}
    )
    if include_hbonds:
        from .ligand_hbonds import classified_cases

        features.update(classified_cases(paths, files, ligand, receptor, msm, puw, _pages))
    if aromatic_artifact is not None:
        from .ligand_aromaticity import aromatic_case

        features["aromaticCase"] = aromatic_case(
            aromatic_artifact, paths, files, ligand, receptor, msm, puw, np
        )
    _load_inputs(directory)
    return {
        "schemaVersion": 1,
        "reference": reference,
        "ligandSmiles": prepared["exports"]["smiles"],
        "cases": cases,
        **features,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source-dir", type=Path, default=SOURCE_DIR)
    parser.add_argument("--observed-features", action="store_true")
    parser.add_argument("--reference-hypothesis", action="store_true")
    parser.add_argument("--native-hydrogen-bonds", action="store_true")
    parser.add_argument("--native-aromaticity", type=Path)
    options = parser.parse_args()
    data = generate(
        options.source_dir,
        include_pharmacophore=options.observed_features,
        include_hypothesis=options.reference_hypothesis,
        include_hbonds=options.native_hydrogen_bonds,
        aromatic_artifact=options.native_aromaticity,
    )
    with options.output.open("x", encoding="utf-8") as handle:
        json.dump(data, handle, allow_nan=False)
        handle.write("\n")


if __name__ == "__main__":
    main()
