"""Exercise the local inventory against independent axes and the MolSysMT #662 inputs."""

import json
import os
import subprocess
import sys
from contextlib import nullcontext
from hashlib import sha256
from io import BytesIO
from math import nextafter
from pathlib import Path
from zipfile import ZipFile

import molsysmt as msm
import numpy as np
import pytest
import pyunitwizard as puw
from molsysmt.native import MolSys

from devtools.molsysmt_adapter import bindingmt_references, deposited_water, system_inventory
from devtools.molsysmt_adapter._private import system_viewer
from devtools.molsysmt_adapter._private.arguments import H5MSM_FILE_LIMIT
from devtools.molsysmt_adapter._private.smonitor import (
    ArgumentError,
    CorrespondenceError,
    CriteriaError,
    GeometryMismatchError,
    HydrogenAngleError,
    HydrogenDistanceError,
    IonicDistanceError,
    MissingProviderError,
    ProviderError,
    UnsupportedProfileError,
)
from devtools.molsysmt_adapter.projection import _json
from devtools.molsysmt_adapter.system_inventory import inspect_h5msm
from devtools.molsysmt_adapter.verify_page import verify_request

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="module")
def references():
    shared = Path(os.environ.get("MOLI_DEV_DATA_ROOT", "/fast_data_2/MolI"))
    local = shared / "molsyssketcher/local_data"
    folder = Path("native/structures-20261212")
    if "MOLI_DEV_DATA_ROOT" not in os.environ and not (local / folder).is_dir():
        pytest.skip("Set MOLI_DEV_DATA_ROOT to the shared root for the MolSysMT #662 controls.")
    manifest = (ROOT / "devguide/shared-development-inputs.sha256").read_text()
    pins = {name: digest for digest, name in (line.split() for line in manifest.splitlines())}
    files = {}
    for archive in ("three-references.zip", "4g0c-water-bridge.zip"):
        name = folder / archive
        raw = (local / name).read_bytes()
        assert sha256(raw).hexdigest() == pins[str(name)]
        if archive == "three-references.zip":
            files.update(bindingmt_references._receive(local / name))
            continue
        with ZipFile(BytesIO(raw)) as bundle:
            sums = bundle.read("SHA256SUMS").decode("ascii").splitlines()
            assert {path: digest for digest, path in (line.split() for line in sums)} == (
                deposited_water.FILES
            )
            for path, digest in deposited_water.FILES.items():
                payload = bundle.read(path)
                assert sha256(payload).hexdigest() == digest
                files[path] = payload
    return files


def _named_file(path, **analyses):
    msm.h5msm.write_layers(
        path, topology=MolSys(n_atoms=2).topology, interactions=analyses, format_version="1.0"
    )
    return path.read_bytes()


def _empty(atoms, frames):
    return msm.Interactions.from_records(
        [], n_atoms=atoms, n_structures=frames, evaluated_structure_indices=[0], method="example"
    )


def test_absent_and_present_empty_layers_are_distinct(tmp_path):
    path = tmp_path / "topology.h5msm"
    msm.h5msm.write_layers(path, topology=MolSys(n_atoms=2).topology, format_version="1.0")
    absent = inspect_h5msm(path.read_bytes(), {})
    empty = inspect_h5msm(_named_file(tmp_path / "empty.h5msm"), {})
    assert (absent["interactionLayer"], empty["interactionLayer"]) == ("absent", "empty")
    assert absent["analyses"] == empty["analyses"] == []
    assert "window" not in absent and "window" not in empty


def test_discovery_reads_only_headers_then_one_requested_layer(tmp_path, monkeypatch):
    raw = _named_file(tmp_path / "two.h5msm", z=_empty(5, 2), a=_empty(3, 1))
    calls = []
    read_layers = msm.h5msm.read_layers

    def record(path, **kwargs):
        calls.append(kwargs)
        return read_layers(path, **kwargs)

    monkeypatch.setattr(msm.h5msm, "read", lambda *_: pytest.fail("read the entire system"))
    monkeypatch.setattr(msm.h5msm, "read_layers", record)
    catalogue = inspect_h5msm(raw, {})
    assert calls == []
    assert [(row["analysis"]["id"], row["nAtoms"]) for row in catalogue["analyses"]] == [
        ("a", 3),
        ("z", 5),
    ]
    ref = catalogue["analyses"][1]["analysis"]
    request = {"analysis": ref, "offset": 1, "limit": 1}
    window = inspect_h5msm(raw, request)["window"]
    assert calls == [{"layers": "interactions", "analysis_names": ["z"]}]
    assert window["structures"] == [
        {"index": 1, "sourceIndex": 1, "coverage": "unevaluated", "occurrenceCount": 0}
    ]
    assert window["nextOffset"] is None
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, request | {"analysis": ref | {"id": "absent"}})
    with pytest.raises(ArgumentError):
        inspect_h5msm(raw, request | {"offset": 2})
    assert len(calls) == 1


def test_request_and_stale_generation_fail_before_provider_access(monkeypatch):
    monkeypatch.setattr(system_inventory, "check_dependency", lambda *a, **kw: pytest.fail())
    ref = {"owner": "MolSysMT", "id": "test", "generation": "a" * 64}
    request = {"analysis": ref, "offset": 0, "limit": 1}
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(b"replaced", request)
    for patch in ({"limit": 65}, {"limit": 0}, {"offset": False}, {"extra": 1}, {"analysis": {}}):
        with pytest.raises(ArgumentError):
            inspect_h5msm(b"test", request | patch)
    for data in (b"", b"a" * (H5MSM_FILE_LIMIT + 1), "source.h5msm"):
        with pytest.raises(ArgumentError):
            inspect_h5msm(data, {})


def test_malformed_file_and_missing_reader_have_different_diagnostics(monkeypatch):
    with pytest.raises(ProviderError):
        inspect_h5msm(b"unreadable", {})

    def missing(*args, **kwargs):
        raise kwargs["exception_class"]()

    monkeypatch.setattr(system_inventory, "check_dependency", missing)
    with pytest.raises(MissingProviderError):
        inspect_h5msm(b"source", {})


def test_cli_refuses_same_analysis_after_file_replacement(tmp_path):
    path = tmp_path / "original.h5msm"
    _named_file(path, saved=_empty(3, 2))
    cli = [sys.executable, "-m", system_inventory.__name__, str(path)]
    output = subprocess.check_output(cli)
    (entry,) = json.loads(output)["analyses"]
    select = [*cli, "--analysis", "saved", "--sha256", entry["analysis"]["generation"]]
    first = json.loads(subprocess.check_output([*select, "--limit", "1"]))
    assert first["window"]["nextOffset"] == 1
    path.write_bytes(_named_file(tmp_path / "other.h5msm", saved=_empty(4, 2)))
    stale = subprocess.run(select, capture_output=True)
    assert stale.returncode == 1 and stale.stdout == b""
    assert b"Inventory refused" in stale.stderr and b"Traceback" not in stale.stderr


@pytest.mark.parametrize(
    "case, atoms, counts, source_indices, measures",
    [
        ("temporal-presence", 3, [2, 0, None], [4, 9, 18], 1),
        ("1iep-cation-pi", 4481, [0], [0], 7),
        ("1brs-ionic", 19, [1], [0], 3),
        ("4g0c-water-bridge", 35, [1], [0], 10),
    ],
)
def test_named_references_retain_coverage_and_source_axes(
    references, case, atoms, counts, source_indices, measures
):
    raw = references[case + ".h5msm"]
    name = bindingmt_references.ANALYSES.get(case, deposited_water.ANALYSIS)
    generation = sha256(raw).hexdigest()
    ref = {"owner": "MolSysMT", "id": name, "generation": generation}
    inventory = inspect_h5msm(raw, {})
    assert inventory["fileSha256"] == generation and inventory["interactionLayer"] == "named"
    assert inventory["analyses"] == [{"analysis": ref, "nAtoms": atoms, "nStructures": len(counts)}]
    rows = []
    offset = 0
    for expected_offset in range(0, len(counts), 2):
        assert offset == expected_offset
        request = {"analysis": ref, "offset": offset, "limit": 2}
        window = inspect_h5msm(raw, request)["window"]
        assert window["analysis"] == ref
        assert len(window["measureUnits"]) == measures
        assert len(window["structures"]) <= 2
        rows.extend(window["structures"])
        offset = window["nextOffset"]
    assert offset is None
    assert [row["index"] for row in rows] == list(range(len(counts)))
    assert [row["sourceIndex"] for row in rows] == source_indices
    assert [row["occurrenceCount"] for row in rows] == [c or 0 for c in counts]
    assert [row["coverage"] for row in rows] == [
        "unevaluated" if c is None else "evaluated-empty" if c == 0 else "evaluated" for c in counts
    ]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize(
    "case,atoms,sources,evidence",
    [
        ("temporal-presence", 3, [4, 9, 18], "implicit-single-state"),
        ("1iep-cation-pi", 4481, [0], "explicit"),
        ("1brs-ionic", 19, [0], "explicit"),
        ("4g0c-water-bridge", 35, [0], "implicit-single-state"),
    ],
)
def test_prepared_attachment_keeps_original_and_stored_axes_distinct(
    references, case, atoms, sources, evidence, units
):
    raw = references[case + ".h5msm"]
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = {"analysis": entry["analysis"], "offset": 0, "limit": 3, "resolve": True}
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        window = inspect_h5msm(raw, request)["window"]
    result = window["attachment"]
    assert result["status"] == "attached"
    assert result["stateEvidence"] == evidence
    assert result["frames"] == [
        {
            "analysisIndex": i,
            "sourceIndex": source,
            "structureIndex": i,
            "chemicalStateIndex": 0,
            "preparation": entry["analysis"] | {"id": "chemical_states/0"},
        }
        for i, source in enumerate(sources)
    ]
    axes = result["atoms"]
    for name in ("topologyIndices", "structureAtomIndices", "chemicalAtomIndices"):
        assert axes[name] == list(range(atoms))
    original = axes["sourceIndices"]
    if case == "temporal-presence":
        assert original == [7, 8, 12]
        assert window["structures"][-1]["coverage"] == "unevaluated"
    elif case == "4g0c-water-bridge":
        report = json.loads(references["4g0c-water-bridge-report.json"])
        assert original == report["atom_source_indices"]
        assert sha256(raw).hexdigest() == report["h5msm_sha256"]
    elif case == "1iep-cation-pi":
        report = json.loads(references[case + ".json"])
        receptor, ligand = report["source_to_output_atom_indices"]
        assert original == receptor + ligand
        assert window["parameters"] == report["parameters"]
        assert window["structures"][0]["coverage"] == "evaluated-empty"
    else:
        report = json.loads(references[case + ".json"])
        assert original == list(range(19))
        asp = report["fragments"][1]
        od1 = asp["source_atoms"][asp["output_atom_indices"].index(17)]
        assert (od1["atom_name"], od1["atom_index"]) == ("OD1", 2896)


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize(
    "case", ["temporal-presence", "1iep-cation-pi", "1brs-ionic", "4g0c-water-bridge"]
)
def test_structure_navigation_preserves_the_complete_owner_page(references, tmp_path, case, units):
    path = tmp_path / (case + ".h5msm")
    raw = references[path.name]
    path.write_bytes(raw)
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    ref = entry["analysis"]
    request = {"analysis": ref, "limit": 1, "resolve": True, "pageOffset": 0}
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        owner = msm.h5msm.read_layers(path, layers="interactions")["interactions"][ref["id"]]
        for index in [0, 1, 2, 0] if case == "temporal-presence" else [0]:
            window = inspect_h5msm(raw, request | {"offset": index})["window"]
            (frame,) = window["attachment"]["frames"]
            diagram = window["diagram"]
            page = diagram["page"]
            native = page["native"]
            check = window["coordinateCheck"]
            if case in ("1brs-ionic", "4g0c-water-bridge"):
                assert check["frame"] == frame
                assert check["measurements"] == native["page"]["measurements"]
                assert check["measureUnits"] == native["page"]["measure_units"]
                (observation,) = check["observations"]
                assert observation["occurrenceIndex"] == 0
                assert observation["relationIndex"] == 0
                if case == "1brs-ionic":
                    assert observation["minimumPair"] == [10, 17]
                    assert observation["roles"]["negative"] == [16, 17, 18]
                else:
                    assert observation["roles"]["leg_1_hydrogen"] == [34]
                    assert observation["roles"]["leg_2_hydrogen"] == [31]
            else:
                assert check is None
            assert "coordinateCheck" not in diagram
            assert puw.has_unit(puw.standardize(puw.quantity(1, "nm")), units[0])
            expected = owner.query(structure_indices=[index]).to_page(
                offset=0, limit=8, max_participant_atoms=2048
            )
            assert native["page"] == _json(expected, np)
            verify_request({key: native[key] for key in ("page", "quantityRecordsText")})
            assert page["analysis"] == ref and page["structureIndex"] == index
            assert frame["sourceIndex"] == int(owner.structure_source_indices[index])
            for parent, context in zip(
                diagram["parents"], page["document"]["parents"], strict=True
            ):
                assert parent["summary"]["provenance"]["frame"] == frame
                assert context["preparation"] == frame["preparation"]
                assert context["chemicalState"] == frame["preparation"]["id"]
            for atom in page["correspondence"]["atoms"]:
                assert atom["sourceIndex"] == int(owner.atom_source_indices[atom["index"]])
            sources = [p["summary"]["provenance"] for p in diagram["parents"]]
            atoms = {a["index"]: a for p in sources for a in p["h5msmAtoms"]}
            if case == "4g0c-water-bridge":
                assert [
                    (
                        atoms[i]["sourceIndex"],
                        atoms[i]["name"],
                        atoms[i]["element"],
                        atoms[i]["isotope"],
                    )
                    for i in (34, 31)
                ] == [(4394, "D2", "H", 2), (4076, "DN4", "H", 2)]
            elif case == "1brs-ionic":
                assert [atoms[i]["depositedIndex"] for i in (16, 17, 18)] == [2895, 2896, 2897]
                assert atoms[17]["name"] == "OD1"
            elif case == "1iep-cation-pi":
                assert all(
                    "receptor +37" in p["preparationNote"] and "STI +1" in p["preparationNote"]
                    for p in sources
                )
            else:
                assert all(
                    a["depositedIndex"] is None and a["isotope"] is None for a in atoms.values()
                )


def _geometry_page(path):
    raw = path.read_bytes()
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = dict(analysis=entry["analysis"], offset=0, limit=1, resolve=True, pageOffset=0)
    return inspect_h5msm(raw, request)["window"]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize(
    "case,edit,error",
    [
        ("1brs-ionic", "unchanged", None),
        ("1brs-ionic", "small", IonicDistanceError),
        ("1brs-ionic", "equal", None),
        ("1brs-ionic", "one-step", None),
        ("1brs-ionic", "two-steps", IonicDistanceError),
        ("1brs-ionic", "unit", CriteriaError),
        ("4g0c-water-bridge", "unchanged", None),
        ("4g0c-water-bridge", "distance", HydrogenDistanceError),
        ("4g0c-water-bridge", "angle", HydrogenAngleError),
        ("4g0c-water-bridge", "equal", HydrogenAngleError),
        ("4g0c-water-bridge", "reference", CriteriaError),
        ("4g0c-water-bridge", "inclusive", CriteriaError),
    ],
)
def test_saved_limits_match_for_native_and_sealed_pages(
    references, tmp_path, case, edit, error, units
):
    """Replay the twelve original controls without changing coordinates or resealing values."""
    source, changed = tmp_path / "original.h5msm", tmp_path / "copy.h5msm"
    source.write_bytes(references[case + ".h5msm"])
    layers = msm.h5msm.read_layers(
        source, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    (analysis,) = layers["interactions"].values()
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        original = _geometry_page(source)["diagram"]["page"]["native"]
        values = original["page"]["measurements"]
        parameters = analysis.parameters
        if case == "1brs-ionic":
            threshold = parameters["distance_threshold"]
            if edit == "small":
                threshold["value"] = 0.20
            elif edit == "unit":
                threshold["unit"] = "ps"
            elif edit != "unchanged":
                steps = {"equal": 0, "one-step": 1, "two-steps": 2}[edit]
                value = values["distance"][0]
                for _ in range(steps):
                    value = nextafter(value, 0.0)
                threshold["value"] = value
        else:
            leg = parameters["hbond_parameters"]
            if edit == "distance":
                leg["distance_threshold"]["value"] = 0.2499
            elif edit in ("equal", "angle"):
                leg["angle_threshold"]["value"] = (
                    values["leg_2_dha_angle"][0] if edit == "equal" else 2.61
                )
            elif edit == "reference":
                leg["angle_reference"] = "hydrogen_donor_acceptor"
            elif edit == "inclusive":
                leg["comparisons"] = "inclusive"
        msm.h5msm.write_layers(changed, **layers, format_version="1.0")
        (copy,) = msm.h5msm.read_layers(changed, layers="interactions")["interactions"].values()
        saved = _json(copy.to_page(), np)
        assert saved["measurements"] == values
        assert saved["parameters"] == parameters
        request = {
            "page": original["page"] | {"parameters": saved["parameters"]},
            "quantityRecordsText": original["quantityRecordsText"],
        }
        with pytest.raises(error) if error else nullcontext():
            verify_request(request)
        with pytest.raises(error) if error else nullcontext():
            assert _geometry_page(changed)["coordinateCheck"]


@pytest.mark.parametrize("case,atom", [("4g0c-water-bridge", 34), ("1brs-ionic", 17)])
@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_coordinate_layer_change_refuses_unchanged_measurements(
    references, tmp_path, case, atom, units
):
    from devtools.system_catalogue_inputs import _displaced

    source, changed = tmp_path / "input.h5msm", tmp_path / "moved.h5msm"
    source.write_bytes(references[case + ".h5msm"])
    _displaced(source, changed, atom)
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        with pytest.raises(GeometryMismatchError):
            _geometry_page(changed)
        assert puw.has_unit(puw.standardize(puw.quantity(1, "nm")), units[0])
        assert _geometry_page(source)["coordinateCheck"]


@pytest.mark.parametrize(
    "case,change",
    [
        ("4g0c-water-bridge", "control"),
        ("4g0c-water-bridge", "exchange-hydrogens"),
        ("4g0c-water-bridge", "leg_1_dha_angle"),
        ("4g0c-water-bridge", "leg_2_hda_angle"),
        ("4g0c-water-bridge", "element"),
        ("1brs-ionic", "control"),
        ("1brs-ionic", "distance"),
        ("1brs-ionic", "positive_charge"),
        ("1brs-ionic", "cut-center"),
    ],
)
def test_rewritten_reference_checks_participants_and_values(references, tmp_path, case, change):
    source, copy = tmp_path / "original.h5msm", tmp_path / "copy.h5msm"
    source.write_bytes(references[case + ".h5msm"])
    layers = msm.h5msm.read_layers(
        source, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    ((name, analysis),) = layers["interactions"].items()
    record = analysis.relation(0)
    record["structure_index"] = 0
    fields = {k: float(v[0]) for k, v in analysis.measurements.items()}
    record["measurements"] = fields
    parts = record["participants"]
    if change == "exchange-hydrogens":
        parts[1]["atom_indices"], parts[4]["atom_indices"] = (
            parts[4]["atom_indices"],
            parts[1]["atom_indices"],
        )
    elif change == "cut-center":
        # OD1 still defines the minimum. Losing CG must invalidate the whole-center match.
        parts[1]["atom_indices"] = [17, 18]
    elif change == "element":
        layers["topology"].atoms.loc[34, "atom_type"] = "C"
    elif change != "control":
        fields[change] += 0.01
    layers["interactions"][name] = msm.Interactions.from_records(
        [record],
        n_atoms=analysis.n_atoms,
        n_structures=1,
        evaluated_structure_indices=[0],
        method=analysis.method,
        parameters=analysis.parameters,
        measure_units=analysis.measure_units,
        software=analysis.software,
        source_id=analysis.source_id,
        atom_source_indices=analysis.atom_source_indices,
        source_n_atoms=analysis.source_n_atoms,
    )
    msm.h5msm.write_layers(copy, **layers, format_version="1.0")
    if change == "control":
        assert _geometry_page(copy)["coordinateCheck"]
    else:
        with pytest.raises(GeometryMismatchError):
            _geometry_page(copy)


def test_summary_identity_follows_the_atoms_while_the_diagram_identifies_the_frame(references):
    raw = references["temporal-presence.h5msm"]
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = {"analysis": entry["analysis"], "limit": 1, "resolve": True, "pageOffset": 0}
    diagrams = [inspect_h5msm(raw, request | {"offset": i})["window"]["diagram"] for i in range(3)]
    assert len({d["id"] for d in diagrams}) == 3
    pages = [d["page"] for d in diagrams]
    assert [p["native"]["page"]["occurrence_indices"] for p in pages] == [[0, 1], [], []]
    atoms = pages[0]["correspondence"]["atoms"]
    assert atoms and all(p["correspondence"]["atoms"] == atoms for p in pages)
    for parents in zip(*(p["document"]["parents"] for p in pages), strict=True):
        assert all(parent["molecule"] == parents[0]["molecule"] for parent in parents)
        assert len({parent["structure"] for parent in parents}) == 3


def test_structure_pages_require_one_resolved_frame_and_a_valid_page(references):
    raw = references["temporal-presence.h5msm"]
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = {
        "analysis": entry["analysis"],
        "offset": 0,
        "limit": 1,
        "resolve": True,
        "pageOffset": 0,
    }
    for patch in ({"resolve": False}, {"limit": 2}, {"pageOffset": True}, {"pageOffset": -1}):
        with pytest.raises(ArgumentError):
            inspect_h5msm(raw, request | patch)
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, request | {"pageOffset": 2})


def test_cli_resolves_only_an_explicit_generation_and_window(references, tmp_path):
    path = tmp_path / "temporal-presence.h5msm"
    raw = references[path.name]
    path.write_bytes(raw)
    cli = [sys.executable, "-m", system_inventory.__name__, str(path), "--resolve"]
    missing = subprocess.run(cli, capture_output=True)
    assert missing.returncode == 2 and missing.stdout == b""
    name = bindingmt_references.ANALYSES["temporal-presence"]
    output = subprocess.check_output(
        [
            *cli,
            "--analysis",
            name,
            "--sha256",
            sha256(raw).hexdigest(),
            "--offset",
            "1",
            "--limit",
            "1",
        ]
    )
    window = json.loads(output)["window"]
    assert window["nextOffset"] == 2
    (frame,) = window["attachment"]["frames"]
    assert (frame["sourceIndex"], frame["structureIndex"], frame["chemicalStateIndex"]) == (9, 1, 0)


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_temporal_presence_and_pages_match_owner_report(references, tmp_path, units):
    report = json.loads(references["temporal-presence.json"])
    path = tmp_path / "temporal-presence.h5msm"
    path.write_bytes(references[path.name])
    (entry,) = inspect_h5msm(path.read_bytes(), {})["analyses"]
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        native = msm.h5msm.read_layers(path, layers="interactions")["interactions"][
            report["analysis"]
        ]
        control = bindingmt_references._temporal(report, native, entry["analysis"])
        assert control["summary"] == json.loads(
            (ROOT / "tests/data/temporal-presence.json").read_text()
        )
        for diagram in control["frames"]:
            page = diagram["page"]["native"]
            verify_request({key: page[key] for key in ("page", "quantityRecordsText")})
        (relation,) = report["relations"]
        rows = report["structures"]
        by_index = {row["structure_index"]: row["weight"] for row in rows}
        weights = [by_index[i] for i in range(native.n_structures)]
        for mode, vector in (("uniform", None), ("weighted", weights)):
            result = native.temporal_presence(report["requested_structure_indices"], weights=vector)
            assert result["structure_indices"].tolist() == [2, 0, 1]
            assert result["structure_source_indices"].tolist() == [18, 4, 9]
            assert result["evaluated_structure_indices"].tolist() == [0, 1]
            assert result["weights"].tolist() == ([50, 2, 1] if vector else [1, 1, 1])
            (observed,) = result["rows"]
            assert observed["n_present"] == 1 and observed["relation_indices"] == [0]
            assert relation[mode] == {
                "numerator": observed["numerator"],
                "denominator": result["denominator"],
                "fraction": observed["fraction"],
            }


def _presence(raw, indices, weights=None):
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    return inspect_h5msm(
        raw, {"analysis": entry["analysis"], "presence": {"indices": indices, "weights": weights}}
    )["window"]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_live_presence_preserves_the_entire_report_and_occurrence_links(references, units):
    raw = references["temporal-presence.h5msm"]
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        window = _presence(raw, [2, 0, 1, 0], [2, 1, 50])
        expected = json.loads((ROOT / "tests/data/temporal-presence.json").read_text())
        assert window["presence"] == {
            "summary": expected,
            "uniformDenominator": 2,
            "weightedDenominator": 3,
        }
        assert [row["sourceIndex"] for row in window["attachment"]["frames"]] == [18, 4, 9]
        assert window["structures"][1]["relationIndices"] == [0, 0]
        assert window["structures"][1]["occurrenceIndices"] == [0, 1]
        alternate = _presence(raw, [1, 2, 0], [2, 1, 50])["presence"]["summary"]["report"]
        assert alternate["evaluated_structure_indices"] == [1, 0]
        assert [s["weight"] for s in alternate["structures"]] == [1, 50, 2]
        assert alternate["relations"] == expected["report"]["relations"]


def test_live_presence_distinguishes_empty_unevaluated_and_zero_weight(references):
    raw = references["temporal-presence.h5msm"]
    for i, denominator in ((1, 1), (2, 0)):
        result = _presence(raw, [i, i])["presence"]
        assert result["uniformDenominator"] == result["weightedDenominator"] == denominator
        assert result["summary"]["report"]["relations"] == []
    weighted = _presence(raw, [2, 0, 1], [0, 0, 50])["presence"]
    assert (weighted["uniformDenominator"], weighted["weightedDenominator"]) == (2, 0)
    (relation,) = weighted["summary"]["report"]["relations"]
    assert relation["weighted"]["fraction"] is None and relation["uniform"]["fraction"] == 0.5
    zero = _presence(raw, [0, 1], [0, 1, 50])["presence"]
    (relation,) = zero["summary"]["report"]["relations"]
    assert relation["weighted"] == {"numerator": 0, "denominator": 1, "fraction": 0}
    assert relation["presence_structure_indices"] == [0]
    fraction = _presence(raw, [0, 1, 0], [0.1, 0.2, 2])["presence"]
    assert fraction["weightedDenominator"] == 0.1 + 0.2
    assert fraction["summary"]["report"]["relations"][0]["weighted"]["numerator"] == 0.1


def test_live_presence_checks_all_axes_and_accepts_only_complete_owner_rows(
    references, monkeypatch
):
    raw = references["temporal-presence.h5msm"]
    for indices in ([], [3], [-1], [True], [0.5], [0] * 129, list(range(65))):
        with pytest.raises(ArgumentError):
            _presence(raw, indices)
    for weights in (
        [],
        [1],
        [2, 1],
        [False, 0, 0],
        [0, -1, 2],
        [1, float("nan"), 0],
        [float("inf"), 0, 1],
        [1e308, 1e308, 1],
    ):
        with pytest.raises(ArgumentError):
            _presence(raw, [0, 1], weights)
    with pytest.raises(UnsupportedProfileError):
        _presence(references["1brs-ionic.h5msm"], [0])
    original = msm.Interactions.temporal_presence

    def bad_axis(self, *args, **kwargs):
        result = original(self, *args, **kwargs)
        result["structure_source_indices"] = result["structure_source_indices"][::-1]
        return result

    monkeypatch.setattr(msm.Interactions, "temporal_presence", bad_axis)
    with pytest.raises(CorrespondenceError):
        _presence(raw, [2, 0, 1])
    monkeypatch.setattr(
        msm.Interactions,
        "temporal_presence",
        lambda *a, **kw: original(*a, **kw) | {"next_offset": 1},
    )
    with pytest.raises(UnsupportedProfileError):
        _presence(raw, [0])


def test_live_presence_never_truncates_a_structure_or_pools_preparations(monkeypatch, tmp_path):
    from devtools.system_catalogue_inputs import _synthetic_pages

    path = tmp_path / "pages.h5msm"
    _synthetic_pages(path)
    raw = path.read_bytes()
    result = _presence(raw, [0, 2])
    assert result["structures"][0]["occurrenceIndices"] == list(range(9))
    (relation,) = result["presence"]["summary"]["report"]["relations"]
    assert relation["uniform"]["fraction"] == 1
    with pytest.raises(UnsupportedProfileError):
        _presence(raw, [0, 1])
    monkeypatch.setattr(system_inventory, "OCCURRENCE_LIMIT", 8)
    with pytest.raises(UnsupportedProfileError):
        _presence(raw, [0])


def test_presence_checks_limits_in_the_sample_even_without_opening_the_bad_frame(tmp_path):
    from devtools.system_catalogue_inputs import _synthetic_pages

    path = tmp_path / "source.h5msm"
    _synthetic_pages(path, relations=True)
    layers = msm.h5msm.read_layers(
        path, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    cases = json.loads((ROOT / "tests/data/molsysmt-interactions.json").read_text())["cases"]
    page = next(c["projection"]["native"]["page"] for c in cases if c["id"] == "observed")
    # The declared state applies to the full axis, including the unevaluated frame.
    link = next(item for item in layers["associations"] if item["axis"] == "structure_state")
    link["indices"] = [0, 0, 0]
    # Only the second observation exceeds 0.4 nm.
    layers["interactions"]["synthetic"] = msm.Interactions.from_records(
        [
            dict(
                structure_index=i,
                interaction_type="ionic_contact",
                participants=[
                    dict(role="positive", atom_indices=[0]),
                    dict(role="negative", atom_indices=[1]),
                ],
                measurements=dict(distance=d, positive_charge=1.0, negative_charge=-1.0),
            )
            for i, d in enumerate((0.3, 0.5))
        ],
        n_atoms=3,
        n_structures=3,
        evaluated_structure_indices=[0, 1],
        method=page["method"],
        parameters=page["parameters"],
        measure_units=page["measure_units"],
        source_id="synthetic_cutoffs",
        evaluation_mode="internal",
        evaluation_atom_indices=[0, 1, 2],
    )
    dest = tmp_path / "sample.h5msm"
    msm.h5msm.write_layers(dest, **layers, format_version="1.0")
    raw = dest.read_bytes()
    assert _presence(raw, [0])["presence"]["uniformDenominator"] == 1
    with pytest.raises(IonicDistanceError):
        _presence(raw, [0, 1], [1, 0, 0])


def test_presence_subset_keeps_native_relation_indices_and_directed_roles(tmp_path):
    from devtools.system_catalogue_inputs import _synthetic_pages

    path = tmp_path / "directed.h5msm"
    _synthetic_pages(path, relations=True)
    raw = path.read_bytes()
    both = _presence(raw, [1, 0, 1], [2, 3, 5])
    forward, reverse = both["presence"]["summary"]["report"]["relations"]
    assert [r["weighted"]["fraction"] for r in (forward, reverse)] == [2 / 5, 1]
    assert [r["participants"][0]["source_atom_indices"] for r in (forward, reverse)] == [[7], [12]]
    subset = _presence(raw, [1], [2, 3, 5])
    (relation,) = subset["presence"]["summary"]["report"]["relations"]
    assert relation["relation_index"] == 1
    assert relation["participants"] == reverse["participants"]
    assert subset["structures"][0]["occurrenceIndices"] == [2]


def _browse(raw):
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = {"analysis": entry["analysis"], "offset": 0, "limit": 1, "resolve": True}
    result = inspect_h5msm(raw, request | {"targets": True})["window"]
    frame = result["attachment"]["frames"][0]
    return result["targets"], request | {"preparation": frame["preparation"]}


def _draw(raw, request, kind, index):
    return inspect_h5msm(raw, request | {"target": {"kind": kind, "index": index}})["window"][
        "selection"
    ]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_viewer_matches_the_exact_preparation_and_angstrom_coordinates(references, units, tmp_path):
    msv = pytest.importorskip("molsysviewer")
    raw = references["1brs-ionic.h5msm"]
    path = tmp_path / "source.h5msm"
    path.write_bytes(raw)
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        _, request = _browse(raw)
        result = inspect_h5msm(raw, request | {"viewer": True})["window"]
        model = result["viewer"]
        original = puw.get_value(
            msm.get(msm.h5msm.read(path), coordinates=True), to_unit="angstroms"
        )
    assert (model["atomCount"], model["structureCount"]) == (19, 1)
    assert (
        model["runtimeSha256"]
        == sha256(Path(msv.__file__).with_name("viewer.js").read_bytes()).hexdigest()
    )
    assert result["attachment"]["frames"][0]["preparation"] == request["preparation"]
    np.testing.assert_allclose(
        [s["coordinates"] for s in model["payload"]["structures"]],
        original,
        rtol=4 * np.finfo(float).eps,
        atol=0,
    )
    assert "messages" not in model and "diagram" not in result


@pytest.mark.parametrize(
    "field",
    ["coordinates", "atom_name", "atom_id", "element_symbol", "residue_index", "chain_index"],
)
def test_viewer_rejects_an_inconsistent_owner_export(references, monkeypatch, field):
    pytest.importorskip("molsysviewer")
    raw = references["1brs-ionic.h5msm"]
    _, request = _browse(raw)

    def altered_export(text):
        export = json.loads(text)
        load = next(row for row in export["messages"] if row["op"] == "load_molsys_payload")
        payload = load["payload"]
        if field == "coordinates":
            payload["structures"][0]["coordinates"][17][0] += 1e-7
        else:
            # Keep coordinates and counts unchanged. Exchange the two
            # aspartate oxygens, or swap with an atom in ARG A83.
            values = payload["atoms"][field]
            j = 18 if field in ("atom_name", "atom_id") else 0
            assert values[17] != values[j]
            values[17], values[j] = values[j], values[17]
        return export

    monkeypatch.setattr(system_viewer, "read_owner_json", altered_export)
    with pytest.raises(CorrespondenceError):
        inspect_h5msm(raw, request | {"viewer": True})


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_viewer_preserves_missing_labels_on_all_three_structures(references, units):
    pytest.importorskip("molsysviewer")
    raw = references["temporal-presence.h5msm"]
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        (entry,) = inspect_h5msm(raw, {})["analyses"]
        request = dict(analysis=entry["analysis"], offset=0, limit=1, resolve=True)
        frame = inspect_h5msm(raw, request)["window"]["attachment"]["frames"][0]
        request.update(viewer=True, preparation=frame["preparation"])
        model = inspect_h5msm(raw, request)["window"]["viewer"]
        assert (model["structureCount"], model["atomCount"]) == (3, 3)
        for column in ("atom_name", "element_symbol"):
            assert model["payload"]["atoms"][column] == [None] * 3


def test_viewer_defaults_do_not_create_membership_or_rewrite_atom_ids():
    table = MolSys(n_atoms=2).topology.atoms
    table["atom_id"] = ["1", "2"]
    atoms = {
        "atom_id": [1, 2],
        "atom_name": [None, None],
        "element_symbol": [None, None],
        "residue_index": [0, 0],
        "chain_index": [0, 0],
        "unassigned_scope_atoms": {"group": "all", "chain": "all"},
    }
    system_viewer._verify_atom_rows(table, atoms)
    assert table["atom_name"].isna().all() and table["atom_type"].isna().all()
    for key in ("atom_name", "element_symbol"):
        for value in ("nan", "", "A1", "X", False):
            with pytest.raises(CorrespondenceError):
                system_viewer._verify_atom_rows(table, atoms | {key: [value, None]})
    table["atom_name"] = ["nan", ""]
    with pytest.raises(CorrespondenceError):
        system_viewer._verify_atom_rows(table, atoms)
    atoms["atom_name"] = ["nan", ""]
    system_viewer._verify_atom_rows(table, atoms)
    with pytest.raises(CorrespondenceError):
        system_viewer._verify_atom_rows(table, atoms | {"atom_id": [True, 2]})
    with pytest.raises(CorrespondenceError):
        system_viewer._verify_atom_rows(
            table, atoms | {"unassigned_scope_atoms": {"group": [], "chain": "all"}}
        )
    table["atom_id"] = ["001", "2"]
    with pytest.raises(CorrespondenceError):
        system_viewer._verify_atom_rows(table, atoms)


def test_missing_viewer_does_not_prevent_reading_the_original_page(references, monkeypatch):
    raw = references["1brs-ionic.h5msm"]

    def missing(name, **kwargs):
        assert name == "molsysviewer"
        raise kwargs["exception_class"]()

    monkeypatch.setattr(system_viewer, "check_dependency", missing)
    _, request = _browse(raw)
    with pytest.raises(MissingProviderError):
        inspect_h5msm(raw, request | {"viewer": True})
    original = inspect_h5msm(raw, request | {"pageOffset": 0})["window"]
    assert "viewer" not in original and original["diagram"]["page"]["structureIndex"] == 0


def test_viewer_needs_a_single_resolved_request_and_current_generation(references):
    raw = references["1brs-ionic.h5msm"]
    _, request = _browse(raw)
    request["viewer"] = True
    for patch in (
        {"viewer": False},
        {"viewer": 1},
        {"resolve": False},
        {"pageOffset": 0},
        {"limit": 2},
        {"targets": True},
        {"target": {"kind": "group", "index": 0}},
    ):
        with pytest.raises(ArgumentError):
            inspect_h5msm(raw, request | patch)
    with pytest.raises(ArgumentError):
        inspect_h5msm(raw, {k: v for k, v in request.items() if k != "preparation"})
    for key in ("analysis", "preparation"):
        with pytest.raises(CorrespondenceError):
            inspect_h5msm(raw, request | {key: request[key] | {"generation": "a" * 64}})


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_whole_ligand_draws_without_a_group_and_retains_the_original_axis(references, units):
    raw = references["1iep-cation-pi.h5msm"]
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        targets, request = _browse(raw)
        ligand = _draw(raw, request, "molecule", 1)
    report = json.loads(references["1iep-cation-pi.json"])
    indices = report["source_to_output_atom_indices"][1]
    assert ligand["target"] == {
        "kind": "molecule",
        "index": 1,
        "name": "STI",
        "topologyIndices": indices,
    }
    assert all(
        set(indices).isdisjoint(row["topologyIndices"]) for row in targets if row["kind"] == "group"
    )
    assert len([t for t in targets if t["name"].startswith("ASP ")]) == 12
    doc = ligand["document"]
    assert (len(doc["atoms"]), len(doc["bonds"])) == (69, 73)
    assert sum(a["formalCharge"] for a in doc["atoms"]) == 1
    assert "V3000" in doc["original"]["data"]
    assert "covalentContinuations" not in doc["depiction"]
    origin = doc["provider"]["options"]["h5msm"]
    assert origin["analysis"] == request["analysis"]
    assert origin["frame"]["preparation"] == doc["context"]["preparation"] == request["preparation"]
    assert origin["atoms"] == [
        dict(
            atomId=f"atom:{j}",
            analysisIndex=i,
            sourceIndex=i,
            topologyIndex=i,
            structureAtomIndex=i,
            chemicalAtomIndex=i,
        )
        for j, i in enumerate(indices)
    ]


@pytest.mark.parametrize("units", [["nm", "ps"], ["pm", "fs"]])
def test_ionic_fragments_retain_all_deposited_atoms_and_four_cut_bonds(references, units):
    raw = references["1brs-ionic.h5msm"]
    report = json.loads(references["1brs-ionic.json"])
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        rows, request = _browse(raw)
        assert [(t["kind"], t["name"]) for t in rows] == [
            ("molecule", "BARNASE"),
            ("molecule", "BARSTAR"),
            ("chain", "A"),
            ("chain", "D"),
            ("group", "ARG A83"),
            ("group", "ASP D39"),
        ]
        for index, fragment in enumerate(report["fragments"]):
            selected = _draw(raw, request, "group", index)
            assert selected["target"]["topologyIndices"] == fragment["output_atom_indices"]
            doc = selected["document"]
            assert sum(a["formalCharge"] for a in doc["atoms"]) == [1, -1][index]
            links = doc["depiction"]["covalentContinuations"]
            assert links["target"]["context"] == doc["context"]
            assert [cut["sourceBondIndex"] for cut in links["cuts"]] == [[621, 633], [2947, 2963]][
                index
            ]
            assert [(row["atomId"], row["sourceIndex"]) for row in links["retainedAtoms"]] == [
                (atom["atom_name"], atom["atom_index"]) for atom in fragment["source_atoms"]
            ]
            assert [
                row["topologyIndex"] for row in doc["provider"]["options"]["h5msm"]["atoms"]
            ] == fragment["output_atom_indices"]
        chain = _draw(raw, request, "chain", 1)["document"]
        assert chain["atoms"] == doc["atoms"] and chain["context"] != doc["context"]


def test_missing_or_unverified_chemistry_has_no_implicit_drawing(references, monkeypatch):
    from devtools.rdkit_adapter import preparation

    raw = references["4g0c-water-bridge.h5msm"]
    _, request = _browse(raw)
    assert _draw(raw, request, "group", 1)["reason"] == "incomplete-chemistry"
    raw = references["1iep-cation-pi.h5msm"]
    _, request = _browse(raw)
    assert _draw(raw, request, "group", 2)["reason"] == "open-boundary"
    assert _draw(raw, request, "chain", 0)["reason"] == "atom-limit"

    def missing(_caller):
        raise preparation.MissingEngineError()

    monkeypatch.setattr(preparation, "_require_rdkit", missing)
    response = _draw(raw, request, "molecule", 1)
    assert response["reason"] == "missing-rdkit" and "document" not in response


def test_selection_requires_exact_axis_and_preparation(references):
    raw = references["1brs-ionic.h5msm"]
    _, request = _browse(raw)
    request["target"] = {"kind": "group", "index": 0}
    for patch in [
        {"targets": True},
        {"pageOffset": 0},
        {"resolve": False},
        {"limit": 2},
        {"target": {"kind": "group", "index": True}},
        {"target": {"kind": "name", "index": 0}},
        {"target": {"kind": "group", "index": 0, "name": "ARG A83"}},
    ]:
        with pytest.raises(ArgumentError):
            inspect_h5msm(raw, request | patch)
    with pytest.raises(ArgumentError):
        inspect_h5msm(raw, {k: v for k, v in request.items() if k != "preparation"})
    for patch in [
        {"target": {"kind": "group", "index": 2}},
        {"preparation": request["preparation"] | {"id": "chemical_states/1"}},
        {"analysis": request["analysis"] | {"generation": "a" * 64}},
    ]:
        with pytest.raises(CorrespondenceError):
            inspect_h5msm(raw, request | patch)


def test_owner_geometry_preserves_strict_residual_limit(references, tmp_path, monkeypatch):
    """A sub-micro-nm change is consistent for the provider but too large for the badge."""
    source = tmp_path / "source.h5msm"
    changed = tmp_path / "moved.h5msm"
    source.write_bytes(references["1brs-ionic.h5msm"])
    layers = msm.h5msm.read_layers(
        source, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    structures = layers["structures"]
    xyz = puw.get_value(structures.get_coordinates(), to_unit="nm").copy()
    xyz[0, 17] += 1e-7 * (xyz[0, 17] - xyz[0, 10])
    structures.set_coordinates(value=puw.quantity(xyz, "nm", form="pint"))
    msm.h5msm.write_layers(changed, **layers, format_version="1.0")
    check = msm.interactions.check_stored_geometry
    calls = []

    def inspect(model, page, **options):
        report = check(model, page, **options)
        calls.append((options, report))
        return report

    monkeypatch.setattr(msm.interactions, "check_stored_geometry", inspect)
    with pytest.raises(GeometryMismatchError):
        _geometry_page(changed)
    ((options, report),) = calls
    assert options["atom_map"][17] == 17 and options["structure_map"] == {0: 0}
    assert options["chemical_state_index"] == 0
    assert report["status"] == "consistent"
    assert 1e-12 < abs(report["rows"][0]["residuals"]["distance"]) < 1e-6


@pytest.mark.parametrize("change", ["residual", "charge", "frame", "participant", "version"])
def test_truncated_or_wrong_geometry_report_cannot_authorize_badge(
    references, tmp_path, monkeypatch, change
):
    from devtools.molsysmt_adapter._private.smonitor import GeometryUnavailableError

    path = tmp_path / "source.h5msm"
    path.write_bytes(references["1brs-ionic.h5msm"])
    check = msm.interactions.check_stored_geometry

    def altered(*args, **kwargs):
        report = check(*args, **kwargs)
        row = report["rows"][0]
        if change == "residual":
            del row["residuals"]["negative_charge"]
        elif change == "charge":
            row["residuals"]["positive_charge"] = 1e-14
        elif change == "frame":
            row["source_structure_index"] += 1
        elif change == "participant":
            report["participants"][0]["negative"]["model_atom_indices"].reverse()
        else:
            report["schema"] = "future"
        return report

    monkeypatch.setattr(msm.interactions, "check_stored_geometry", altered)
    with pytest.raises(GeometryUnavailableError if change == "version" else GeometryMismatchError):
        _geometry_page(path)


def test_recorda_geometry_keeps_the_two_deuterium_axes_separate(references, tmp_path):
    recorda = pytest.importorskip("recorda")
    path = tmp_path / "bridge.h5msm"
    path.write_bytes(references["4g0c-water-bridge.h5msm"])
    expected = _geometry_page(path)
    policy = recorda.CapturePolicy(profiles=["stored_geometry"])
    with recorda.session("bridge", path=tmp_path / "record", capture_policy=policy) as session:
        assert _geometry_page(path) == expected
    (op,) = session.record.operations
    reopened = recorda.inspect_operation(session.path, op["id"])
    (check,) = reopened.operations
    assert check["name"] == "molsysmt.interactions.check_stored_geometry"
    outputs = check["outputs"]
    facts = outputs["stored_geometry"]
    assert facts["method"] == expected["method"]
    assert facts["status"] == "consistent" and facts["n_rows"] == 1
    assert facts["chemical_state_index"] == 0 and "participants" not in facts
    source = outputs["participants_source_atom_indices"]["source_atom_indices"]
    model = outputs["participants_model_atom_indices"]["model_atom_indices"]
    assert len(model) == len(source) == 6
    assert (source[1], model[1]) == (4394, 34)
    assert (source[4], model[4]) == (4076, 31)
    assert outputs["page_indices"]["occurrence_indices"] == [0]
    assert "coordinates" not in outputs
