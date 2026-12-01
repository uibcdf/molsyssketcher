"""Prepare analytical contacts between prepared chemical fragments and water."""

from copy import deepcopy
from hashlib import sha256

from devtools._owner_json import owner_json_text
from devtools.rdkit_adapter import prepare_source
from devtools.rdkit_adapter.corpus import request_for

from .projection import project_pair_diagram


def make_stereo_interface(controls, case_id="mol-v2000-unknown-alkene"):
    """Bind real RDKit preparations to one exact MolSysMT geometric control."""
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw
    from molsysmt.native import MolSys

    control = next(item for item in controls if item["id"] == case_id)
    fragment = deepcopy(control["request"])
    water = request_for({"id": "stereo-interface-water", "smiles": "O"})
    water = {
        "schemaVersion": 1,
        "kind": "molecular-preparation-request",
        "documentId": water["documentId"],
        "original": {"format": "smiles", "data": "O", "source": water["source"]},
        "context": water["context"],
    }
    if "stereoGroups" in control:
        identifier, label, fragment_elements = (
            "analytical-relative-stereo-contact",
            "Relative stereochemistry",
            ["C", "F", "C", "C", "C", "C", "O"],
        )
    elif "atomMapNumbers" in control:
        identifier, label, fragment_elements = (
            "analytical-atom-mapped-contact",
            "Atom-mapped amide precursor",
            ["O", "C", "O", "C", "N"],
        )
    elif "radicals" in control:
        identifier, label, fragment_elements = (
            "analytical-isotope-radical-contact",
            "Isotope-labelled radical",
            ["C", "C"],
        )
    elif "unknownTetrahedral" in control:
        identifier, label, fragment_elements = (
            "analytical-unknown-tetrahedral-contact",
            "Unknown tetrahedral stereo",
            ["F", "C", "Cl", "C", "Br", "I"],
        )
    elif case_id == "mol-v3000-fumaric-acid":
        identifier, label, fragment_elements = (
            "analytical-assigned-stereo-contact",
            "Fumaric acid",
            ["O", "C", "O", "C", "C", "C", "O", "O"],
        )
    elif case_id == "sdf-v3000-pseudoasymmetric-z":
        identifier, label, fragment_elements = (
            "analytical-pseudoasymmetric-double-bond-contact",
            "Pseudoasymmetric double bond",
            ["F", "C", "Cl", "C", "C", "Br", "I", "C", "Br", "I"],
        )
    elif case_id == "sdf-isotopic-tetrahedral":
        identifier, label, fragment_elements = (
            "analytical-isotopic-tetrahedral-contact",
            "Isotope-labelled stereocenter",
            ["H", "C", "F", "Cl", "H"],
        )
    else:
        identifier, label, fragment_elements = (
            "analytical-unknown-stereo-contact",
            "Unknown alkene",
            ["F", "C", "C", "Cl"],
        )
    # Analytical test positions in nm. RDKit 2D drawing positions never enter the calculation.
    atom_count = len(fragment_elements)
    coordinates = [[*[[3 * i / 10, 0, 0] for i in range(atom_count)], [0, 0, 0.22]]]
    revision = sha256(
        owner_json_text([fragment["original"], water["original"], coordinates]).encode("utf-8")
    ).hexdigest()
    ref = {"owner": "MolSysSketcher analytical control", "id": identifier, "generation": revision}
    contexts, parents, bindings = [], [], []
    elements = []
    for index, (request, label) in enumerate(((fragment, label), (water, "Water"))):
        context = request["context"]
        context["structure"] = f"{identifier}/{revision}/frame-0"
        document = prepare_source(request)["document"]
        contexts.append(context)
        parents.append({"parentIndex": index, "label": label, "molecule": document})
        for atom in document["atoms"]:
            offset = len(elements)
            bindings.append(
                {"index": offset, "sourceIndex": offset, "parentIndex": index, "atomId": atom["id"]}
            )
            elements.append(atom["element"])
    assert elements == [*fragment_elements, "O"]
    system = MolSys(n_atoms=len(elements))
    system.topology.atoms["atom_type"] = elements
    system.structures.append(coordinates=puw.quantity(np.asarray(coordinates), "nm", form="pint"))
    cutoff = 0.25
    left, right = list(range(atom_count)), [atom_count]
    options = dict(structure_indices=[0], pbc=False, use_gpu=False, parallel=False, num_threads=1)
    (pairs,) = msm.structure.get_contacts(
        system,
        selection=left,
        selection_2=right,
        threshold=puw.quantity(cutoff, "nm", form="pint"),
        output_type="pairs",
        output_indices="atom",
        **options,
    )
    np.testing.assert_array_equal(pairs, [[0, atom_count]])
    (distances,) = msm.structure.get_distances(
        system, selection=[0], selection_2=right, pairs=True, **options
    )
    (distance,) = puw.get_value(distances, to_unit="nm")
    np.testing.assert_allclose(distance, 0.22, rtol=1e-12, atol=0)
    analysis = msm.Interactions.from_records(
        [
            {
                "structure_index": 0,
                "interaction_type": "geometric_contact",
                "participants": [
                    {"role": "left_atom", "atom_indices": [0]},
                    {"role": "right_atom", "atom_indices": right},
                ],
                "measurements": {"distance": float(distance)},
            }
        ],
        n_atoms=len(elements),
        n_structures=1,
        evaluated_structure_indices=[0],
        evaluation_mode="between",
        evaluation_atom_indices=left,
        evaluation_atom_indices_b=right,
        measure_units={"distance": "nm"},
        source_id=identifier,
        method="molsysmt.structure.get_contacts",
        parameters={
            "method": "distance_cutoff",
            "profile": "paired_heavy_atoms",
            "method_definition": "molsyssketcher.geometric_contact.paired_heavy_atoms@1",
            "cutoff_nm": cutoff,
            "pbc": False,
            "chemical_state_index": 0,
            "source_revision": revision,
            "geometry": "analytical coordinates for geometric testing",
        },
        software={"molsysmt": msm.__version__},
    )
    return project_pair_diagram(analysis, ref, identifier, 0, parents, contexts, bindings, limit=2)
