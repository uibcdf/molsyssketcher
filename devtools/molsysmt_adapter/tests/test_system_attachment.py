"""Resolve prepared axes from owner-written H5MSM files with independent layer order."""

from hashlib import sha256

import molsysmt as msm
import numpy as np
import pytest
import pyunitwizard as puw
from molsysmt.native import Structures, Topology

from devtools.molsysmt_adapter import system_inventory
from devtools.molsysmt_adapter._private import system_geometry
from devtools.molsysmt_adapter._private.smonitor import (
    ArgumentError,
    CorrespondenceError,
    GeometryMismatchError,
    GeometryUnavailableError,
)
from devtools.molsysmt_adapter.system_inventory import inspect_h5msm


def _link(axis, source, target, indices, name="sample"):
    return {
        "axis": axis,
        "source": source,
        "target": target,
        "source_name": name if source == "interactions" else None,
        "target_name": name if target == "interactions" else None,
        "indices": indices,
    }


def _maps():
    return [
        _link("atom", "interactions", "topology", [2, 0]),
        _link("atom", "structures", "topology", [2, 0, 1]),
        _link("atom", "chemical_states", "topology", [1, 2, 0]),
        _link("structure", "interactions", "structures", [2, 0]),
        _link("structure_state", "structures", "chemical_states", [1, 1, 0]),
    ]


def _write(tmp_path, links, *, states=2, parameters=None, full=False, other=False, topology=None):
    chemistry = msm.ChemicalStates(n_atoms=3)
    for _ in range(states):
        chemistry.append_state()
    size = 3 if full else 2
    analysis = msm.Interactions.from_records(
        [],
        n_atoms=size,
        n_structures=size,
        evaluated_structure_indices=[0],
        method="candidate",
        parameters=parameters or {},
        source_id="independent",
        atom_source_indices=[7, 11, 1][:size],
        source_n_atoms=12,
        structure_source_indices=[4, 9, 2][:size],
        source_n_structures=10,
    )
    analyses = {"sample": analysis}
    if other:
        analyses["other"] = analysis
    path = tmp_path / "prepared.h5msm"
    msm.h5msm.write_layers(
        path,
        topology=Topology(n_atoms=3) if topology is None else topology,
        chemical_states=chemistry,
        structures=Structures(coordinates=puw.quantity(np.zeros((3, 3, 3)), "nm")),
        interactions=analyses,
        associations=links,
        format_version="1.0",
    )
    return path.read_bytes()


def _request(raw, **kwargs):
    analysis = {"owner": "MolSysMT", "id": "sample", "generation": sha256(raw).hexdigest()}
    return {"analysis": analysis, "offset": 0, "limit": 2, "resolve": True, **kwargs}


def _contact(tmp_path, *, distance=3.0, pbc=False):
    # Analysis atoms 0, 1 have source indices 7, 11 and refer to stored
    # atoms 2, 0. Analysis frame 0 identifies source 4 and stored frame 2.
    links = _maps()
    links[1] = _link("atom", "structures", "topology", [0, 1, 2])
    chemistry = msm.ChemicalStates(n_atoms=3)
    for _ in range(2):
        chemistry.append_state()
    coords = np.zeros((3, 3, 3))
    coords[:, 1, 0] = 0.11
    coords[:, 2, 0] = [0.16, 0.24, 0.30]
    analysis = msm.Interactions.from_records(
        [
            dict(
                structure_index=0,
                interaction_type="geometric_contact",
                participants=[
                    dict(role="left_atom", atom_indices=[0]),
                    dict(role="right_atom", atom_indices=[1]),
                ],
                measurements={"distance": distance},
            )
        ],
        n_atoms=2,
        n_structures=2,
        evaluated_structure_indices=[0],
        method="molsysmt.structure.get_contacts",
        parameters={
            "method": "distance_cutoff",
            "profile": "paired_heavy_atoms",
            "method_definition": "molsyssketcher.geometric_contact.paired_heavy_atoms@1",
            "pbc": pbc,
        },
        measure_units={"distance": "angstrom"},
        source_id="nonidentity-control",
        atom_source_indices=[7, 11],
        source_n_atoms=12,
        structure_source_indices=[4, 9],
        source_n_structures=10,
    )
    path = tmp_path / "permuted.h5msm"
    msm.h5msm.write_layers(
        path,
        topology=Topology(n_atoms=3),
        chemical_states=chemistry,
        structures=Structures(coordinates=puw.quantity(coords, "nm")),
        interactions={"sample": analysis},
        associations=links,
        format_version="1.0",
    )
    raw = path.read_bytes()
    return inspect_h5msm(raw, _request(raw, limit=1, pageOffset=0))["window"]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_measurement_uses_the_stored_atom_and_frame_axes_without_changing_units(tmp_path, units):
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        window = _contact(tmp_path)
        check = window["coordinateCheck"]
        assert check["frame"]["structureIndex"] == 2 and check["frame"]["sourceIndex"] == 4
        assert check["observations"][0]["roles"] == {"left_atom": [2], "right_atom": [0]}
        assert check["measurements"] == {"distance": [3.0]} and check["measureUnits"] == {
            "distance": "angstrom"
        }


@pytest.mark.parametrize("distance", [1.1, 1.6, 3.00000001])
def test_plausible_distance_for_wrong_atoms_or_frame_is_refused(tmp_path, distance):
    with pytest.raises(GeometryMismatchError):
        _contact(tmp_path, distance=distance)


def test_periodic_page_retains_records_without_a_nonperiodic_check(tmp_path):
    assert _contact(tmp_path, pbc=True)["coordinateCheck"] is None


def test_structure_size_guard_precedes_coordinate_read(tmp_path, monkeypatch):
    monkeypatch.setattr(system_geometry, "MAX_COORDINATE_ROWS", 8)

    def unexpected(*args, **kwargs):
        pytest.fail("Oversized coordinate layer reached the geometry provider")

    monkeypatch.setattr(msm.structure, "get_distances", unexpected)
    with pytest.raises(GeometryUnavailableError):
        _contact(tmp_path)


def test_duplicate_labels_resolve_distinct_membership_before_any_conversion(tmp_path):
    topology = Topology(n_atoms=3, n_groups=2, n_chains=1)
    topology.groups["group_id"] = [10, 10]
    topology.groups["group_name"] = ["ARG", "ARG"]
    topology.chains["chain_id"] = ["A"]
    topology.atoms["chain_index"] = [0, 0, 0]
    topology.atoms["group_index"] = [0, 1, 1]
    raw = _write(tmp_path, _maps(), topology=topology)
    request = _request(raw, limit=1)
    result = inspect_h5msm(raw, request | {"targets": True})["window"]
    first, second = result["targets"][-2:]
    assert first["name"] == second["name"] == "ARG A10"
    assert first["topologyIndices"] == [0] and second["topologyIndices"] == [1, 2]
    preparation = result["attachment"]["frames"][0]["preparation"]
    for row, reason in ((first, "reordered-chemistry"), (second, "incomplete-map")):
        params = request | {
            "preparation": preparation,
            "target": {"kind": "group", "index": row["index"]},
        }
        assert inspect_h5msm(raw, params)["window"]["selection"] == {
            "target": row,
            "status": "unavailable",
            "reason": reason,
        }


def test_named_analysis_inverts_only_unique_links_and_retains_distinct_origins(
    tmp_path, monkeypatch
):
    raw = _write(tmp_path, _maps())
    monkeypatch.setattr(msm.h5msm, "read", lambda *_: pytest.fail("whole-system read"))
    monkeypatch.setattr(msm, "get", lambda *_a, **_k: pytest.fail("joint query on reordered axes"))
    request = _request(raw)
    window = inspect_h5msm(raw, request)["window"]
    resolved = window.pop("attachment")
    assert window == inspect_h5msm(raw, request | {"resolve": False})["window"]
    assert window["sourceId"] == "independent"
    assert resolved["status"] == "attached" and resolved["stateEvidence"] == "explicit"
    assert resolved["atoms"] == {
        "sourceIndices": [7, 11],
        "topologyIndices": [2, 0],
        "structureAtomIndices": [0, 1],
        "chemicalAtomIndices": [1, 2],
    }
    assert resolved["frames"] == [
        {
            "analysisIndex": i,
            "sourceIndex": source,
            "structureIndex": frame,
            "chemicalStateIndex": i,
            "preparation": request["analysis"] | {"id": f"chemical_states/{i}"},
        }
        for i, (source, frame) in enumerate([(4, 2), (9, 0)])
    ]
    second = resolved["frames"][1]
    selection = request | {"preparation": second["preparation"]}
    page = inspect_h5msm(raw, selection | {"offset": 1})["window"]
    assert page["attachment"]["frames"] == [second]
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, selection)


@pytest.mark.parametrize(
    "omit,reason",
    [
        (0, "missing-topology-link"),
        (2, "missing-topology-link"),
        (3, "missing-structure-link"),
        (4, "missing-structure-state-link"),
    ],
)
def test_equal_axes_or_links_of_another_analysis_never_supply_a_missing_map(tmp_path, omit, reason):
    links = _maps()
    for link in links[:4]:
        link["indices"] = "identity"
    if links[omit]["source"] == "interactions":
        links[omit]["source_name"] = "other"
    else:
        links.pop(omit)
    raw = _write(tmp_path, links, full=True, other=True)
    request = _request(raw)
    window = inspect_h5msm(raw, request)["window"]
    assert window.pop("attachment") == {"status": "unattached", "reason": reason}
    assert window == inspect_h5msm(raw, request | {"resolve": False})["window"]
    assert window["analysis"] == request["analysis"]
    assert [r["coverage"] for r in window["structures"]] == ["evaluated-empty", "unevaluated"]
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(
            raw, request | {"preparation": request["analysis"] | {"id": "chemical_states/0"}}
        )


def test_unrelated_unlinked_axis_prevents_implicit_joint_state_query(tmp_path):
    links = _maps()[:4]
    for link in links:
        link["indices"] = "identity"
    raw = _write(tmp_path, links, full=True, other=True, states=1)
    window = inspect_h5msm(raw, _request(raw))["window"]
    assert window["attachment"] == {
        "status": "unattached",
        "reason": "missing-structure-state-link",
    }


def test_repeated_frames_keep_their_own_source_and_coverage(tmp_path):
    links = _maps()[:4]
    for link in links[:3]:
        link["indices"] = "identity"
    links[3]["indices"] = [2, 0, 2]
    raw = _write(tmp_path, links, full=True, states=1)
    window = inspect_h5msm(raw, _request(raw, limit=3))["window"]
    frames = window["attachment"]["frames"]
    assert [row["structureIndex"] for row in frames] == [2, 0, 2]
    assert [row["sourceIndex"] for row in frames] == [4, 9, 2]
    assert [row["chemicalStateIndex"] for row in frames] == [0, 0, 0]
    assert [row["coverage"] for row in window["structures"]] == [
        "evaluated-empty",
        "unevaluated",
        "unevaluated",
    ]


def test_replaced_preparation_with_same_name_counts_and_state_is_stale(tmp_path):
    raw = _write(tmp_path, _maps())
    request = _request(raw, limit=1)
    window = inspect_h5msm(raw, request)["window"]
    prep = window["attachment"]["frames"][0]["preparation"]
    links = _maps()
    links[1]["indices"] = "identity"
    other = tmp_path / "other"
    other.mkdir()
    replacement = _write(other, links)
    current = _request(replacement, limit=1)
    assert current["analysis"]["generation"] != prep["generation"]
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(replacement, current | {"preparation": prep})
    updated = inspect_h5msm(replacement, current)["window"]["attachment"]
    assert updated["atoms"]["structureAtomIndices"] == [2, 0]
    assert updated["frames"][0]["preparation"]["id"] == prep["id"]


@pytest.mark.parametrize(
    "edge,indices",
    [
        (0, [2, -1]),
        (1, [2, -1, 1]),
        (2, [1, -1, 0]),
        (3, [2, -1]),
        (4, [-1, 1, 0]),
    ],
)
def test_incomplete_maps_fail_even_outside_the_first_page(tmp_path, edge, indices):
    links = _maps()
    links[edge]["indices"] = indices
    raw = _write(tmp_path, links)
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, _request(raw, limit=1))


def test_unknown_state_remains_unknown_even_if_only_one_state_exists(tmp_path):
    links = _maps()
    links[4]["indices"] = [0, 0, -1]
    raw = _write(tmp_path, links, states=1)
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, _request(raw))


@pytest.mark.parametrize("reverse", [[1, -1, 0], [1, 1, 0]])
def test_reverse_structure_map_must_be_unambiguous(tmp_path, reverse):
    links = _maps()
    links[3] = _link("structure", "structures", "interactions", reverse)
    raw = _write(tmp_path, links)
    if reverse[1] != -1:
        with pytest.raises(CorrespondenceError):
            inspect_h5msm(raw, _request(raw))
        return
    frames = inspect_h5msm(raw, _request(raw))["window"]["attachment"]["frames"]
    assert [r["structureIndex"] for r in frames] == [2, 0]


@pytest.mark.parametrize("conflict", ["parameter", "state-link", "atom-link"])
def test_independent_declarations_must_agree(tmp_path, conflict):
    links = _maps()
    parameters = {}
    if conflict == "state-link":
        links.append(_link("structure_state", "interactions", "chemical_states", [0, 0]))
    elif conflict == "atom-link":
        # A directed cycle can contain three individually valid permutations.
        links[0] = _link("atom", "topology", "interactions", [1, -1, 0])
        links.append(_link("atom", "interactions", "chemical_states", [2, 1]))
    else:
        parameters["chemical_state_index"] = 0
    raw = _write(tmp_path, links, parameters=parameters)
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, _request(raw, limit=1))


def test_stale_preparation_or_invalid_request_fails_before_provider_access(monkeypatch):
    monkeypatch.setattr(system_inventory, "check_dependency", lambda *a, **kw: pytest.fail())
    raw = b"changed"
    request = _request(raw)
    prep = request["analysis"] | {"id": "chemical_states/0"}
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(
            raw, request | {"preparation": prep | {"generation": sha256(b"old").hexdigest()}}
        )
    for patch in (
        {"resolve": 1},
        {"resolve": False, "preparation": prep},
        {"preparation": {}},
        {"preparation": prep | {"owner": "other"}},
    ):
        with pytest.raises(ArgumentError):
            inspect_h5msm(raw, request | patch)
