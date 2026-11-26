"""Receive the owner-defined BindingMT four-ion surface example in both views."""

import argparse
import hashlib
import json
from pathlib import Path

from devtools._owner_json import owner_json_text

from . import project_interactions

SOURCE = Path(__file__).resolve().parents[3] / "bindingmt/examples/site_interface/source.h5msm"
SOURCE_SHA = "eb3174c05f4a9ab0a562eeb1fb151e3ca17c4e149af49ceb74de965613babe4d"
SOURCE_ID = "bindingmt-authored-site-interface-v1"
AREA_FIELD = "bindingmt.burial.area"
SIDE_NAMES = ("region", "partner")
AREA_UNIT = "nm²"
LEGEND = [
    {"id": "zero", "label": "0 nm²", "color": "#c2d7dd"},
    {"id": "high", "label": "1 nm²", "color": "#6a2076"},
]


def _require_source(path):
    source = Path(path)
    if (
        not source.is_file()
        or source.stat().st_size != 133184
        or hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA
    ):
        raise ValueError("Use the exact frozen BindingMT site-interface source.")
    return source


def _quantity(puw, record, field, unit):
    data = puw.QuantityRecord.from_dict(record).to_quantity(field=field, unit=unit, form="pint")
    return puw.get_value(data, to_unit=unit)


def _owner_results(system, frame, msm, bmt):
    source = {"owner": "bindingmt.example", "id": SOURCE_ID, "revision": SOURCE_SHA}
    site = bmt.BindingSite.from_selection(
        system,
        "formal_charge>0",
        source=source,
        structure_indices=[frame],
        chemical_state="structure",
        name="Authored candidate region",
    )
    region = site.resolve_region(system, structure_index=frame)
    participants = {
        "region": region["projection"]["exported_target_atom_indices"],
        "partner": [
            int(i)
            for i in msm.select(
                system,
                "formal_charge<0",
                structure_indices=[frame],
                chemical_state="structure",
            )
        ],
    }
    contacts = bmt.calculate_interface_contacts(
        system,
        participants=participants,
        cutoff="0.3 nm",
        structure_index=frame,
        source_id=SOURCE_ID,
        max_dense_pairs=16,
    )
    burial = bmt.calculate_interface_burial(
        system,
        participants=participants,
        structure_index=frame,
        source_id=SOURCE_ID,
        probe_radius="0.14 nm",
        n_sphere_points=240,
        hydrogen_policy="as_supplied",
        max_surface_evaluations=1440,
    )
    footprint = contacts.project_footprint(participant="region")
    return region, contacts, burial, footprint


def _native_analysis(contacts, frame, state, msm, puw):
    calculation = contacts.contact_calculation
    measures = _quantity(puw, calculation["distances"], "bindingmt.contacts.distances", "nm")
    pairs = calculation["local_pairs"]
    assert len(pairs) == len(measures) == len(calculation["source_pairs"])
    records = [
        {
            "structure_index": frame,
            "interaction_type": "geometric_contact",
            "participants": [
                {"role": f"{name}_atom", "atom_indices": [int(index)]}
                for name, index in zip(SIDE_NAMES, pair, strict=True)
            ],
            "measurements": {"distance": float(value)},
        }
        for pair, value in zip(pairs, measures, strict=True)
    ]
    first, second = (calculation["participants"][side]["local_atom_indices"] for side in SIDE_NAMES)
    return msm.Interactions.from_records(
        records,
        n_atoms=4,
        n_structures=3,
        evaluated_structure_indices=[frame],
        method="bindingmt.calculate_interface_contacts",
        source_id=SOURCE_ID,
        measure_units={"distance": "nm"},
        software={
            "bindingmt": calculation["producer"]["bindingmt_version"],
            "molsysmt": calculation["producer"]["molsysmt_version"],
        },
        parameters={
            "method": "distance_cutoff",
            "profile": "fixed_side_atoms",
            "method_definition": calculation["definition"],
            "cutoff_nm": float(
                _quantity(puw, calculation["cutoff"], "bindingmt.contacts.cutoff", "nm")
            ),
            "chemical_state_index": state,
            "pbc": False,
            "contact_record_id": contacts.record_id,
        },
        evaluation_mode="between",
        evaluation_atom_indices=first,
        evaluation_atom_indices_b=second,
    )


def _drawing(index, frame, state, element, charge):
    from devtools.rdkit_adapter import prepare_smiles

    ref = {
        "owner": "BindingMT reference",
        "id": f"{SOURCE_ID}/atom-{index}",
        "generation": SOURCE_SHA,
    }
    scope = {
        "molecule": ref,
        "chemicalState": f"structure-associated-state-{state}",
        "structure": f"source-frame-{frame}",
        "preparation": {"owner": "RDKit", "id": f"ion-{index}-2d", "generation": SOURCE_SHA},
    }
    assert (element, charge) in {("Na", 1), ("Cl", -1)}
    return prepare_smiles(
        {
            "smiles": f"[{element}{'+' if charge == 1 else '-'}]",
            "documentId": f"ion-{index}-frame-{frame}",
            "source": ref,
            "context": scope,
        }
    )["document"]


def _surface_and_layers(burial, parents, target, frame, state, puw):
    calculation = burial.surface_calculation
    records = burial.to_dict()
    producer = {
        "owner": "BindingMT",
        "id": burial.record_id,
        "generation": records["content_sha256"],
    }
    context = calculation["context"]
    assert context["source_id"] == SOURCE_ID and context["source_structure_index"] == frame
    assert context["structure_chemical_state_index"] == state
    assert calculation["numerical"]["burial_usable"] and not calculation["numerical"]["clamped"]
    assert calculation["hydrogen_policy"] == "as_supplied"
    sides, layers = [], []
    for parent, side in zip(parents, SIDE_NAMES, strict=True):
        index, document = parent["parentIndex"], parent["molecule"]
        native = calculation["participants"][side]
        assert native["source_atom_indices"] == native["local_atom_indices"]
        (atom,) = document["atoms"]
        (display,) = document["depiction"]["atoms"]
        (native_value,) = _quantity(puw, native["atomic_loss"], AREA_FIELD, "nm**2")
        value = float(native_value)
        total = float(_quantity(puw, native["side_loss"], AREA_FIELD, "nm**2"))
        assert 0 <= value <= 1 and value == total
        sides.append(
            {
                "parentIndex": index,
                "sourceAtomIndices": native["source_atom_indices"],
                "areaNm2": total,
            }
        )
        layers.append(
            {
                "parentIndex": index,
                "layer": {
                    "schemaVersion": 1,
                    "kind": "molecular-atom-layer",
                    "id": f"{side}-buried-area",
                    "label": "Buried solvent-accessible area",
                    "target": {
                        "documentId": document["id"],
                        "context": document["context"],
                        "depictionGeneration": document["depiction"]["generation"],
                    },
                    "result": producer,
                    "quantity": {
                        "field": AREA_FIELD,
                        "unit": AREA_UNIT,
                        "record": native["atomic_loss"],
                        "recordText": owner_json_text(native["atomic_loss"]),
                    },
                    "scale": {"kind": "linear", "domain": [0, 1]},
                    "legend": LEGEND,
                    "atoms": [
                        {
                            "atomId": atom["id"],
                            "displayId": display["id"],
                            "providerIndex": atom["providerIndex"],
                            "status": "present",
                            "recordIndex": 0,
                            "formattedValue": f"{value:.6g}",
                            "fraction": value,
                        }
                    ],
                },
            }
        )
    return {
        "schemaVersion": 2,
        "kind": "interaction-atom-layers",
        "target": target,
        "layers": layers,
        "surface": {
            "definition": calculation["definition"],
            "sourceId": SOURCE_ID,
            "result": producer,
            "sourceStructureIndex": frame,
            "chemicalStateIndex": state,
            "probeRadiusNm": float(
                _quantity(puw, calculation["probe_radius"], "bindingmt.burial.probe_radius", "nm")
            ),
            "spherePoints": calculation["n_sphere_points"],
            "sides": sides,
            "record": records,
            "recordText": owner_json_text(records),
        },
    }


def _pair_document(analysis, ref, identifier, frame, parents, bindings):
    contexts = [parent["molecule"]["context"] for parent in parents]
    projected = project_interactions(
        analysis,
        {
            "analysis": ref,
            "structureIndex": frame,
            "limit": 2,
            "offset": 0,
            "document": {
                "schemaVersion": 1,
                "kind": "interaction-document",
                "id": identifier,
                "mode": "interface-centered",
                "parents": contexts,
                "analyses": [{"result": ref, "parents": contexts}],
            },
            "correspondence": {
                "authority": "caller-declared@1",
                "atoms": bindings,
                "frames": [
                    {
                        "parentIndex": i,
                        "index": frame,
                        "sourceIndex": frame,
                        "structure": context["structure"],
                    }
                    for i, context in enumerate(contexts)
                ],
            },
        },
    )
    return {
        "schemaVersion": 1,
        "kind": "interaction-diagram",
        "id": identifier,
        "page": projected,
        "parents": parents,
        "composition": {
            "mode": "interface-centered",
            "left": [0],
            "right": [1],
            "mediators": [],
        },
        "groups": [],
    }


def _case(system, frame, msm, bmt, puw, *, include_energy, include_projection):
    region, contacts, burial, footprint = _owner_results(system, frame, msm, bmt)
    state = int(region["projection"]["axes"]["chemical_state_index"])
    assert contacts.contact_calculation["context"]["structure_chemical_state_index"] == state
    elements, charges = msm.get(
        system,
        element="atom",
        structure_indices=[frame],
        chemical_state="structure",
        atom_type=True,
        formal_charge=True,
    )
    parents, bindings = [], []
    for parent_index, side in enumerate(SIDE_NAMES):
        (index,) = contacts.participants[side]["source_atom_indices"]
        assert burial.surface_calculation["participants"][side]["source_atom_indices"] == [index]
        drawing = _drawing(index, frame, state, elements[index], int(charges[index]))
        parents.append(
            {
                "parentIndex": parent_index,
                "label": f"{side.title()} · source atom {index}",
                "molecule": drawing,
            }
        )
        bindings.append(
            {
                "index": index,
                "sourceIndex": index,
                "parentIndex": parent_index,
                "atomId": drawing["atoms"][0]["id"],
            }
        )
    identifier = f"bindingmt-site-frame-{frame}"
    ref = {
        "owner": "BindingMT",
        "id": contacts.record_id,
        "generation": contacts.to_dict()["content_sha256"],
    }
    document = _pair_document(
        _native_analysis(contacts, frame, state, msm, puw),
        ref,
        identifier,
        frame,
        parents,
        bindings,
    )
    layers = _surface_and_layers(
        burial,
        parents,
        {
            "documentId": identifier,
            "analysis": ref,
            "structureIndex": frame,
            "pageOffset": 0,
            "occurrenceIndices": document["page"]["native"]["page"]["occurrence_indices"],
        },
        frame,
        state,
        puw,
    )
    result = {
        "id": identifier,
        "document": document,
        "atomLayers": layers,
        "contactRecord": contacts.to_dict(),
        "candidateSourceAtoms": region["projection"]["exported_target_atom_indices"],
        "observedFootprint": footprint.source_atom_indices,
    }
    if include_energy:
        from .interface_energy import calculate_pair

        left, right = [binding["sourceIndex"] for binding in bindings]
        energies = {}
        for mode, excluded in (("standard", False), ("excluded", True)):
            analysis, generation = calculate_pair(
                system,
                frame,
                state,
                elements,
                charges,
                (SOURCE_ID, SOURCE_SHA, left, right),
                excluded=excluded,
            )
            name = f"{SOURCE_ID}/nonbonded/{mode}/frame-{frame}/state-{state}"
            energy_ref = {"owner": "MolSysMT", "id": name, "generation": generation}
            energies[mode] = _pair_document(
                analysis, energy_ref, f"{identifier}-{mode}", frame, parents, bindings
            )
        result["energyDocuments"] = energies
    if include_projection:
        from .cartesian_projection import add_projection

        for view in (document, *result.get("energyDocuments", {}).values()):
            add_projection(system, view, SOURCE_SHA, msm, puw)
    return result


def generate(source=SOURCE, *, include_energy=False, include_projection=False):
    selected = _require_source(source)
    import bindingmt as bmt
    import molsysmt as msm
    import pyunitwizard as puw

    system = msm.h5msm.read(str(selected))
    assert msm.get(system, n_atoms=True, n_structures=True) == [4, 3]
    cases = [
        _case(
            system,
            frame,
            msm,
            bmt,
            puw,
            include_energy=include_energy,
            include_projection=include_projection,
        )
        for frame in range(3)
    ]
    _require_source(selected)
    return {"schemaVersion": 1, "sourceSha256": SOURCE_SHA, "cases": cases}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--nonbonded-energy", action="store_true")
    parser.add_argument("--cartesian-projection", action="store_true")
    args = parser.parse_args()
    data = generate(
        args.source,
        include_energy=args.nonbonded_energy,
        include_projection=args.cartesian_projection,
    )
    with args.output.open("x", encoding="utf-8") as target:
        json.dump(data, target, allow_nan=False)
        target.write("\n")


if __name__ == "__main__":
    main()
