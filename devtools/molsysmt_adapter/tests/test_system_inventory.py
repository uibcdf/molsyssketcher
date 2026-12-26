"""Exercise the local inventory against independent axes and the MolSysMT #662 inputs."""

import json
import os
import subprocess
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import molsysmt as msm
import numpy as np
import pytest
import pyunitwizard as puw
from molsysmt.native import MolSys

from devtools.molsysmt_adapter import bindingmt_references, deposited_water, system_inventory
from devtools.molsysmt_adapter._private.arguments import H5MSM_FILE_LIMIT
from devtools.molsysmt_adapter._private.smonitor import (
    ArgumentError,
    CorrespondenceError,
    MissingProviderError,
    ProviderError,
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
