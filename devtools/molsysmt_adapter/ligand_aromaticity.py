"""Receive the pinned native 1IEP aromaticity derivative without reclassification."""

import hashlib

from devtools.rdkit_adapter import prepare_source

from . import project_interactions

ARTIFACT_SHA256 = "23f9d2c9c0cf04463bc00f21fe2eaafaebe39a23495b6d57c9ac17c88c4e51d6"
ANALYSIS = "1IEP_aromatic_ring_contact_control"


def _check_geometry(coordinates, measurements, np):
    # Independent coordinate check of the eight retained measurements. The
    # stored analysis alone decides which rings qualify as an observation.
    rings = coordinates.reshape(2, 6, 3)
    centroids = rings.mean(axis=1)
    centered = rings - centroids[:, None, :]
    _, _, axes = np.linalg.svd(centered, full_matrices=False)
    normals = axes[:, -1, :]
    separation = centroids[1] - centroids[0]
    angle = np.arccos(np.clip(abs(normals[0] @ normals[1]), 0, 1))
    expected = {"distance": np.linalg.norm(separation), "plane_angle": angle}
    for i, suffix in enumerate(("a", "b")):
        normal = normals[i]
        planar = separation - (separation @ normal) * normal
        plane_difference = centered[i] @ normal
        expected[f"offset_{suffix}"] = np.linalg.norm(planar)
        expected[f"rms_deviation_{suffix}"] = np.sqrt(np.mean(plane_difference**2))
        expected[f"max_deviation_{suffix}"] = np.max(np.abs(plane_difference))
    assert expected.keys() == measurements.keys()
    for field, value in expected.items():
        np.testing.assert_allclose(value, measurements[field][0], rtol=0, atol=1e-12)


def aromatic_case(path, paths, files, ligand, receptor, msm, puw, np):
    if (
        path.suffix != ".h5msm"
        or not path.is_file()
        or path.stat().st_size > 2_000_000
        or hashlib.sha256(path.read_bytes()).hexdigest() != ARTIFACT_SHA256
    ):
        raise ValueError("Supply the exact MolSysMT 1IEP aromaticity H5MSM attachment.")
    source = msm.h5msm.read(str(path))
    native = source.interactions[ANALYSIS]
    history = source.chemical_states.get_preparation_history()
    report = history[-1]["report"]
    assert report["schema"] == "molsysmt.1iep_aromaticity_receiving@1"
    assert [entry["source_sha256"] for entry in report["sources"]] == [
        files[key]["sha256"] for key in ("receptor", "ligand")
    ]
    receptor_axis, ligand_axis = report["source_to_output_atom_indices"]
    assert list(receptor_axis) == list(range(4412))
    assert list(ligand_axis) == list(range(4412, 4481))
    assert report["source_structure_indices"] == [0, 0]
    assert report["output_structure_index"] == 0
    assert msm.get(source, n_atoms=True, n_bonds=True, n_structures=True) == [4481, 4542, 1]
    coordinates = puw.get_value(msm.get(source, coordinates=True), to_unit="nm")
    for axis, original in ((receptor_axis, receptor), (ligand_axis, ligand)):
        np.testing.assert_allclose(
            coordinates[:, axis],
            puw.get_value(msm.get(original, coordinates=True), to_unit="nm"),
            rtol=0,
            atol=1e-12,
        )
        assert msm.get(source, element="atom", selection=list(axis), atom_type=True) == msm.get(
            original, element="atom", atom_type=True
        )

    raw = native.to_page(limit=1)
    assert raw["total_count"] == 1 and list(raw["relation_types"]) == ["pi_pi"]
    assert list(raw["atom_source_indices"]) == list(range(4481))
    assert list(raw["structure_source_indices"]) == [0]
    assert list(raw["participant_roles"]) == ["ring_a", "ring_b"]
    assert list(raw["participant_atom_offsets"]) == [0, 6, 12]
    endpoints = list(map(int, raw["participant_atoms"]))
    assert all(index < 4412 for index in endpoints[:6])
    assert all(index >= 4412 for index in endpoints[6:])
    assert all(msm.get(source, element="atom", selection=endpoints, atom_is_aromatic=True))
    assert list(raw["evidence"]) == ["declared_aromatic_edge_to_face_geometry"]
    _check_geometry(coordinates[0, endpoints], raw["measurements"], np)

    source_ref = {"owner": "molsysmt", "id": ANALYSIS, "generation": ARTIFACT_SHA256}
    frame = "1IEP-aromaticity/structure-0"
    ligand_ref = {
        "owner": "bindingmt-1iep-reference",
        "id": "STI/explicit-hydrogens",
        "generation": files["ligand"]["sha256"],
    }
    prepared = prepare_source(
        {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": "1iep-aromatic-STI",
            "context": {
                "molecule": ligand_ref,
                "chemicalState": "retained-prepared-STI-explicit-hydrogen-state",
                "structure": frame,
                "preparation": ligand_ref | {"owner": "rdkit", "id": "STI-explicit-hydrogens-2d"},
            },
            "original": {
                "format": "sdf",
                "data": paths["ligand"].read_bytes().decode("utf-8"),
                "source": ligand_ref,
            },
        }
    )
    document = prepared["document"]
    assert [atom["element"] for atom in document["atoms"]] == msm.get(
        ligand, element="atom", atom_type=True
    )
    ring_atoms = endpoints[:6]
    atom_names, atom_ids, group_numbers, group_names, chains = msm.get(
        source,
        element="atom",
        selection=ring_atoms,
        atom_name=True,
        atom_id=True,
        group_id=True,
        group_name=True,
        chain_id=True,
    )
    assert set(zip(group_numbers, group_names, chains)) == {("253", "TYR", "A")}
    receptor_context = {
        "molecule": source_ref | {"id": "1IEP/aromaticity/receptor/TYR-A253"},
        "chemicalState": "declared-aromaticity-only",
        "structure": frame,
        "preparation": source_ref | {"id": "1IEP/aromaticity/receptor-ring-summary"},
    }
    atoms = [
        {
            "index": index,
            "sourceIndex": index,
            "atomId": name,
            "sourceAtomId": atom_id,
        }
        for index, name, atom_id in zip(ring_atoms, atom_names, atom_ids, strict=True)
    ]
    contexts = [document["context"], receptor_context]
    identifier = "1iep-aromatic-ring-contact"
    page = project_interactions(
        native,
        {
            "analysis": source_ref,
            "structureIndex": 0,
            "offset": 0,
            "limit": 1,
            "document": {
                "schemaVersion": 1,
                "kind": "interaction-document",
                "id": identifier,
                "mode": "ligand-centered",
                "parents": contexts,
                "analyses": [{"result": source_ref, "parents": contexts}],
            },
            "correspondence": {
                "authority": "caller-declared@1",
                "atoms": [
                    {
                        "index": int(index),
                        "sourceIndex": int(index),
                        "parentIndex": 0,
                        "atomId": atom["id"],
                    }
                    for index, atom in zip(ligand_axis, document["atoms"], strict=True)
                ]
                + [
                    {key: atom[key] for key in ("index", "sourceIndex", "atomId")}
                    | {"parentIndex": 1}
                    for atom in atoms
                ],
                "frames": [
                    {"parentIndex": i, "index": 0, "sourceIndex": 0, "structure": frame}
                    for i in range(len(contexts))
                ],
            },
        },
    )
    return {
        "profile": "aromatic-contact",
        "ligandSmiles": prepared["exports"]["smiles"],
        "pages": [
            {
                "id": identifier,
                "input": {
                    "schemaVersion": 2,
                    "kind": "interaction-diagram",
                    "id": identifier,
                    "page": page,
                    "parents": [
                        {
                            "parentIndex": 0,
                            "label": "STI · 1IEP reference ligand",
                            "molecule": document,
                        },
                        {
                            "parentIndex": 1,
                            "label": "TYR 253 · chain A",
                            "summary": {
                                "kind": "source-summary",
                                "atomIds": atom_names,
                                "reason": "MolSysMT declares aromaticity for the selected ring. A prepared receptor chemical depiction is unavailable.",
                                "provenance": {
                                    "chainId": "A",
                                    "groupId": "253",
                                    "groupName": "TYR",
                                    "atoms": atoms,
                                },
                            },
                        },
                    ],
                    "composition": {"mode": "ligand-centered", "focusParentIndex": 0},
                    "groups": [],
                },
            }
        ],
    }
