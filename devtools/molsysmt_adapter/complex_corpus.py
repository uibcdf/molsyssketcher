"""Orchestrate a declared real-interface control through public MolSysMT operations.

The renderer never assigns chemistry or calculates interactions. This development
control declares covalent types on a copy of a legacy protein model whose stored
edge types are missing. Orders, charges and stereo stay unavailable. It is not an
experimental chemical-state assignment or a claim that every stored edge is safe
to classify this way. The source artifact and explicit control assumptions persist.
"""

import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter_ns

from . import project_interactions

EXPECTED_SOURCE_SHA256 = "90478b3da6ec8cb15a889571d5a6cfdbfd3d0c7a2c2bd414441261930e82db43"

OUTPUT = Path(__file__).resolve().parents[2] / "tests/data/real-interface.json"


def _record_stage(stages, name, started, **extent):
    if stages is None:
        return
    row = {"stage": name, "elapsedMs": (perf_counter_ns() - started) / 1e6, **extent}
    try:
        status = Path("/proc/self/status").read_text()
    except OSError:
        status = ""
    keys = {"VmRSS:": "residentKiB", "VmHWM:": "peakResidentKiB"}
    for line in status.splitlines():
        fields = line.split()
        if fields and fields[0] in keys:
            row[keys[fields[0]]] = int(fields[1])
    stages.append(row)


def _prepare_control(source, *, timings=None):
    """Prepare the same pinned model for the gallery and the H5MSM reader."""
    started = perf_counter_ns()
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw

    stages = None if timings is None else timings.setdefault("stages", [])
    _record_stage(stages, "provider-imported", started)
    source = (
        Path(source)
        if source is not None
        else Path(msm.systems["Barnase-Barstar"]["barnase_barstar.h5msm"])
    )
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if digest != EXPECTED_SOURCE_SHA256:
        raise ValueError(
            "This provisional control requires the reviewed source bytes; request owner reference receiving before changing its chemistry scope."
        )
    started = perf_counter_ns()
    original = msm.convert(str(source), to_form="molsysmt.MolSys")
    assert msm.get(
        original, n_atoms=True, n_groups=True, n_molecules=True, n_bonds=True, n_structures=True
    ) == [3159, 199, 2, 3193, 1]
    _record_stage(stages, "source-open", started, atoms=3159, bytes=source.stat().st_size)
    started = perf_counter_ns()
    original_types = msm.get(original, element="bond", bond_type=True)
    assert all(value is None for value in original_types)
    coordinates = msm.get(original, coordinates=True)
    edges = msm.get(original, element="bond", bonded_atom_pairs=True)
    model = msm.copy(original)
    # Caller-declared preparation of this control only, delegated to the owner.
    # No missing order, charge, stereo, H, edge or coordinate is inferred here.
    msm.set(model, element="bond", bond_type="covalent")
    _record_stage(stages, "legacy-control-copy", started)
    native_started = perf_counter_ns()
    analysis = msm.interactions.hbonds.get_hbonds(
        model,
        method="baker_hubbard",
        selection="molecule_index==0",
        selection_2="molecule_index==1",
        selection_mode="between",
        structure_indices=[0],
        pbc=False,
        assume_complete_connectivity=True,
    )
    if timings is not None:
        timings["nativeCalculationMs"] = (perf_counter_ns() - native_started) / 1e6
    assert analysis.n_interactions == 16
    _record_stage(stages, "native-analysis", native_started, observations=analysis.n_interactions)
    np.testing.assert_array_equal(msm.get(model, element="bond", bonded_atom_pairs=True), edges)
    np.testing.assert_array_equal(
        puw.get_value(msm.get(model, coordinates=True), to_unit="nm"),
        puw.get_value(coordinates, to_unit="nm"),
    )
    assert msm.get(original, element="bond", bond_type=True) == original_types
    assert hashlib.sha256(source.read_bytes()).hexdigest() == digest
    declaration = {
        "profile": "barnase-barstar-legacy-covalent-control@1",
        "source": {
            "owner": "MolSysMT bundled data",
            "file": source.name,
            "sha256": digest,
            "pdbId": "1BRS",
            "kind": "prepared protein-complex model; not the original deposited pose",
        },
        "assignments": {
            "operation": "molsysmt.set",
            "field": "bond_type",
            "value": "covalent",
            "scope": "all 3193 existing legacy protein edges on an independent control copy",
        },
        "assumptions": {
            "completeConnectivity": True,
            "operation": "molsysmt.interactions.hbonds.get_hbonds",
            "method": "baker_hubbard",
            "selectionMode": "between",
            "firstMoleculeIndex": 0,
            "secondMoleculeIndex": 1,
            "pbc": False,
        },
        "unavailable": [
            "bond orders",
            "formal charges",
            "stereochemical declarations",
            "prepared chemical depictions",
        ],
        "preserved": [
            "original source file",
            "original in-memory model",
            "atoms",
            "indexed hydrogens",
            "stored edges",
            "coordinates",
        ],
        "qualification": "Declared development control, not a qualified experimental chemical state or researcher-accepted figure",
    }
    return model, analysis, declaration, coordinates


def generate(source=None, *, timings=None, page_size=2):
    if page_size not in (2, 4, 8):
        raise ValueError("Use an admitted two-, four- or eight-observation interface window.")
    model, analysis, declaration, coordinates = _prepare_control(source, timings=timings)
    import molsysmt as msm
    import pyunitwizard as puw

    stages = None if timings is None else timings["stages"]
    digest = declaration["source"]["sha256"]
    atom_ids, atom_names, atom_types, atom_groups = msm.get(
        model, element="atom", atom_id=True, atom_name=True, atom_type=True, group_index=True
    )
    group_ids, group_names, group_molecules = msm.get(
        model, element="group", group_id=True, group_name=True, molecule_index=True
    )
    molecule_names = msm.get(model, element="molecule", molecule_name=True)

    def ref(identifier):
        return {
            "owner": "molsyssketcher-real-interface-control",
            "id": identifier,
            "generation": digest,
        }

    started = perf_counter_ns()
    query = analysis.query(structure_indices=[0])
    _record_stage(stages, "query", started, observations=query.n_interactions)
    cases = []
    offset = 0
    while offset is not None:
        previous_offset = offset
        started = perf_counter_ns()
        raw = query.to_page(offset=offset, limit=page_size)
        offset = raw["next_offset"]
        _record_stage(
            stages,
            "native-page",
            started,
            offset=previous_offset,
            limit=page_size,
            observations=len(raw["occurrence_indices"]),
            retainedSourceIndices=len(raw["atom_source_indices"]),
        )
        assert offset is None or previous_offset < offset < query.n_interactions
        observed_atoms = sorted(set(map(int, raw["participant_atoms"])))
        side_summaries = page_size == 8
        if side_summaries:
            selections = [
                (
                    molecule,
                    None,
                    [
                        i
                        for i in observed_atoms
                        if int(group_molecules[int(atom_groups[i])]) == molecule
                    ],
                )
                for molecule in (0, 1)
            ]
        else:
            participating = sorted({int(atom_groups[i]) for i in observed_atoms})
            selections = [
                (
                    int(group_molecules[group]),
                    group,
                    [i for i, value in enumerate(atom_groups) if int(value) == group],
                )
                for group in participating
            ]
        contexts, parents, bindings, sources = [], [], [], []
        for parent, (molecule_index, group, indices) in enumerate(selections):
            identity = (
                f"1BRS-prepared/molecule-{molecule_index}"
                if group is None
                else f"1BRS-prepared/group-{group}"
            )
            context = {
                "molecule": ref(identity),
                "chemicalState": declaration["profile"],
                "structure": "prepared-structure-0",
                "preparation": ref(declaration["profile"]),
            }
            contexts.append(context)
            source_atoms = [
                {
                    "index": i,
                    "sourceIndex": int(raw["atom_source_indices"][i]),
                    "sourceAtomId": str(atom_ids[i]),
                    "name": atom_names[i],
                    "element": atom_types[i],
                    "atomId": f"source-atom:{i}",
                    **(
                        {
                            "groupIndex": int(atom_groups[i]),
                            "groupId": str(group_ids[int(atom_groups[i])]),
                            "groupName": group_names[int(atom_groups[i])],
                        }
                        if group is None
                        else {}
                    ),
                }
                for i in indices
            ]
            parents.append(
                {
                    "parentIndex": parent,
                    "label": (
                        f"{molecule_names[molecule_index]} · observed source atoms"
                        if group is None
                        else f"{molecule_names[molecule_index]} · {group_names[group]} {group_ids[group]} · group {group}"
                    ),
                    "summary": {
                        "kind": "source-summary",
                        "atomIds": [a["atomId"] for a in source_atoms],
                        "reason": "Chemical bond orders, charges and stereochemical declarations are unavailable in this legacy model; no prepared residue depiction is supplied.",
                        "provenance": {
                            "control": declaration,
                            "moleculeIndex": molecule_index,
                            "moleculeName": molecule_names[molecule_index],
                            **(
                                {"retention": "observed-participant-atoms"}
                                if group is None
                                else {
                                    "groupIndex": group,
                                    "groupId": str(group_ids[group]),
                                    "groupName": group_names[group],
                                }
                            ),
                            "atoms": source_atoms,
                        },
                    },
                }
            )
            bindings.extend(
                {k: a[k] for k in ["index", "sourceIndex", "atomId"]} | {"parentIndex": parent}
                for a in source_atoms
            )
            sources.append(
                {
                    "parentIndex": parent,
                    "moleculeIndex": molecule_index,
                    "groupIndex": group,
                }
            )
        assert len(parents) <= 8 and len(bindings) <= 128
        result_ref = ref("1BRS-prepared/between-proteins/baker-hubbard")
        identifier = (
            f"barnase-barstar-source-sides-page-{previous_offset}"
            if side_summaries
            else f"barnase-barstar-interface-page-{previous_offset}"
        )
        request = {
            "document": {
                "schemaVersion": 1,
                "kind": "interaction-document",
                "id": identifier,
                "mode": "interface-centered",
                "parents": contexts,
                "analyses": [{"result": result_ref, "parents": contexts}],
            },
            "analysis": result_ref,
            "structureIndex": 0,
            "offset": previous_offset,
            "limit": page_size,
            "correspondence": {
                "authority": "caller-declared@1",
                "atoms": bindings,
                "frames": [
                    {
                        "parentIndex": i,
                        "index": 0,
                        "sourceIndex": int(raw["structure_source_indices"][0]),
                        "structure": c["structure"],
                    }
                    for i, c in enumerate(contexts)
                ],
            },
        }
        started = perf_counter_ns()
        projection = project_interactions(query, request)
        _record_stage(
            stages,
            "projection-with-native-page",
            started,
            offset=previous_offset,
            limit=page_size,
            boundAtoms=len(bindings),
            parents=len(parents),
        )
        indices = []
        for relation in raw["relation_indices"]:
            row = raw["relation_catalog_indices"].tolist().index(relation)
            start, stop = raw["relation_participant_offsets"][row : row + 2]
            first = raw["participant_atom_offsets"][start]
            last = raw["participant_atom_offsets"][stop]
            indices.extend(int(i) for i in raw["participant_atoms"][first:last])
        geometry = puw.QuantityRecord.from_quantity(
            coordinates[:, indices, :], field="participant_coordinates"
        ).to_dict()
        cases.append(
            {
                "id": identifier,
                "input": {
                    "schemaVersion": 2,
                    "kind": "interaction-diagram",
                    "id": identifier,
                    "page": projection,
                    "parents": parents,
                    "composition": {
                        "mode": "interface-centered",
                        "left": [s["parentIndex"] for s in sources if s["moleculeIndex"] == 0],
                        "right": [s["parentIndex"] for s in sources if s["moleculeIndex"] == 1],
                        "mediators": [],
                    },
                    "groups": [],
                },
                "reference": {
                    "sourceAtomIndices": indices,
                    "participantCoordinates": geometry,
                    "nativeObservationCount": analysis.n_interactions,
                },
            }
        )
    return {
        "schemaVersion": 1,
        "scope": "Real prepared protein-interface source with an explicit provisional covalent-edge declaration and unavailable chemical depictions; owner-native calculation and exact source summaries only",
        "declaration": declaration,
        "cases": cases,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--timings-output", type=Path)
    parser.add_argument("--page-size", type=int, choices=(2, 4, 8), default=2)
    args = parser.parse_args()
    if args.timings_output and args.timings_output.resolve() == args.output.resolve():
        parser.error("The fixture and timings require distinct outputs.")
    timings = {} if args.timings_output else None
    started = perf_counter_ns()
    data = generate(args.source, timings=timings, page_size=args.page_size)
    generation_ms = (perf_counter_ns() - started) / 1e6
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, allow_nan=False, indent=2) + "\n")
    if args.timings_output:
        timings["generationMs"] = generation_ms
        native = data["cases"][0]["input"]["page"]["native"]["page"]
        timings["producer"] = native["software"]
        timings["sourceSha256"] = data["declaration"]["source"]["sha256"]
        timings["observations"] = native["total_count"]
        timings["pages"] = len(data["cases"])
        args.timings_output.write_text(json.dumps(timings, allow_nan=False, indent=2) + "\n")
    print(
        f"Prepared {len(data['cases'])} exact native pages from the declared real-interface control."
    )


if __name__ == "__main__":
    main()
