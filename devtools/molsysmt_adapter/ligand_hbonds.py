"""Receive the public prepared 1IEP Baker–Hubbard calculation with exact source axes."""

from devtools.rdkit_adapter import prepare_source

CUTOFFS = (0.25, 0.10)


def classified_cases(paths, files, ligand, receptor, msm, puw, pages):
    ligand_axis = list(range(69))
    receptor_axis = list(range(69, 4481))
    combined = msm.merge(
        [ligand, receptor],
        structure_indices=[[0], [0]],
        keep_ids=True,
        to_form="molsysmt.MolSys",
    )
    assert msm.get(combined, n_atoms=True, n_structures=True) == [4481, 1]
    native = [
        msm.interactions.hbonds.get_hbonds(
            combined,
            selection=ligand_axis,
            selection_2=receptor_axis,
            structure_indices=[0],
            method="baker_hubbard",
            selection_mode="between",
            distance_threshold=f"{cutoff} nm",
            angle_threshold="120 degrees",
            pbc=False,
            assume_complete_connectivity=True,
        )
        for cutoff in CUTOFFS
    ]
    group_of = msm.get(receptor, element="atom", group_index=True)
    owner_page = native[0].to_page(limit=8)
    assert owner_page["total_count"] == 5 and native[1].n_interactions == 0
    groups = {group_of[index - 69] for index in owner_page["participant_atoms"] if index >= 69}
    axis = [*ligand_axis, *(69 + index for index, group in enumerate(group_of) if group in groups)]
    owner_coordinates = msm.get(combined, coordinates=True, selection=axis)
    source = {
        "owner": "bindingmt-1iep-reference",
        "id": "STI/explicit-hydrogens",
        "generation": files["ligand"]["sha256"],
    }
    prepared = prepare_source(
        {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": "1IEP-STI-explicit-hydrogens",
            "context": {
                "molecule": source,
                "chemicalState": "retained-prepared-STI-explicit-hydrogen-state",
                "structure": "1IEP-reference-frame-0",
                "preparation": source | {"owner": "rdkit", "id": "STI-explicit-hydrogens-2d"},
            },
            "original": {
                "format": "sdf",
                "data": paths["ligand"].read_bytes().decode("utf-8"),
                "source": source,
            },
        }
    )
    document = prepared["document"]
    assert len(document["atoms"]) == 69
    assert [atom["element"] for atom in document["atoms"]] == msm.get(
        ligand, element="atom", atom_type=True
    )
    results = []
    scope = {
        "evaluation": "all 69 prepared ligand atoms and 4412 prepared protein atoms",
        "retention": "complete native occurrence set and receptor groups of the 0.25 nm result",
        "files": files,
    }
    for cutoff, analysis in zip(CUTOFFS, native, strict=True):
        retained = analysis.remap(atom_indices=axis)
        assert list(retained.atom_source_indices) == axis
        assert retained.n_interactions == analysis.n_interactions
        packed = msm.convert(retained, to_form="molsysmt.InteractionsDict")
        packed.data["parameters"]["molsyssketcher_source_scope"] = scope
        packed.data["source_id"] = "1IEP-prepared-reference-pair"
        retained = msm.convert(packed, to_form="molsysmt.Interactions")
        results.append(
            {
                "cutoffNm": cutoff,
                "profile": "baker-hubbard",
                "pages": pages(
                    retained,
                    cutoff,
                    document,
                    receptor,
                    axis,
                    owner_coordinates,
                    msm,
                    puw,
                    profile="baker-hubbard",
                ),
            }
        )
    return {
        "classifiedCases": results,
        "classifiedLigandSmiles": prepared["exports"]["smiles"],
        "classifiedScope": {
            **scope,
            "retainedSourceAtomIndices": axis,
            "assumeCompleteConnectivity": True,
        },
    }
