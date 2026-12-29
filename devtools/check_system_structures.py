"""Compare the structure receivers with the named owner pages and exported records."""

import argparse
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree

import molsysmt as msm
import numpy as np
import pyunitwizard as puw

from ._owner_json import read_owner_json
from .check_owner_exports import SVG, _page, _read
from .molsysmt_adapter.projection import _json
from .molsysmt_adapter.system_inventory import inspect_h5msm
from .molsysmt_adapter.verify_page import verify_request
from .system_catalogue_inputs import REFERENCES


def _verify_page(native, analysis, index, offset=0):
    original = analysis.query(structure_indices=[index]).to_page(
        offset=offset, limit=8, max_participant_atoms=2048
    )
    assert native["page"] == _json(original, np)
    assert native["evaluationScope"] == _json(analysis.evaluation_scope, np)
    assert read_owner_json(native["quantityRecordsText"]) == native["quantityRecords"]
    verify_request({key: native[key] for key in ("page", "quantityRecordsText")})


def _legend_lines(path):
    """Inspect printed lines separately from the metadata and SVG description."""
    (legend,) = ElementTree.parse(path).findall(".//*[@data-layer='figure-legend']")
    return ["".join(node.itertext()) for node in legend.findall(SVG + "text")]


def _structure_window(source, analysis, index):
    request = dict(analysis=analysis, offset=index, limit=1, resolve=True)
    return inspect_h5msm(source.read_bytes(), request)["window"]


def _verify_system_figure(source, interaction, path):
    """Check both the visible scope and the embedded records against the original file."""
    diagram = interaction["document"]
    page = diagram["page"]
    native = page["native"]["page"]
    index = page["structureIndex"]
    window = _structure_window(source, page["analysis"], index)
    (frame,) = window["attachment"]["frames"]
    (row,) = window["structures"]
    figure = _read(path)
    _page(figure, diagram)
    info = figure["inspection"]
    for record in (figure, info):
        assert record["analysis"] == page["analysis"]
        assert record["structureIndex"] == index == frame["analysisIndex"]
        assert record["sourceStructureIndex"] == row["sourceIndex"] == frame["sourceIndex"]
        assert record["systemFrame"] == frame
        assert record["coverage"] == row["coverage"]
        assert record["pagination"]["offset"] == native["offset"]
        assert record["pagination"]["total"] == native["total_count"]
    for depiction, parent in zip(info["depictions"], diagram["parents"], strict=True):
        origin = depiction["provenance"]
        assert origin == parent["summary"]["provenance"]
        assert origin["frame"] == frame
        assert origin["stateEvidence"] == window["attachment"]["stateEvidence"]
    retained = native["occurrence_indices"]
    shown = interaction["filter"]["occurrenceIndices"]
    visible = retained if shown is None else [i for i in retained if i in shown]
    assert info["display"]["visibleOccurrenceIndices"] == visible
    hidden = [i for i in retained if i not in visible]
    assert info["display"]["hiddenOccurrenceIndices"] == hidden
    assert [o["occurrenceIndex"] for o in info["observations"]] == retained
    assert [o["occurrenceIndex"] for o in info["observations"] if o["visible"]] == visible
    # The visible table cannot reveal a change to a hidden observation.
    for position, observation in enumerate(info["observations"]):
        readings = observation["measurements"]
        assert len(readings) == len(native["measurements"])
        assert {m["field"]: (m["value"], m["unit"]) for m in readings} == {
            field: (values[position], native["measure_units"][field])
            for field, values in native["measurements"].items()
        }
    lines = _legend_lines(path)
    notice = "SVG metadata includes observations hidden by the filter."
    assert (notice in lines) == bool(hidden)
    expected = (
        f"Structure {index} · Source {row['sourceIndex']} · "
        f"Stored structure {frame['structureIndex']} · Chemical state {frame['chemicalStateIndex']}"
    )
    assert [line for line in lines if line.startswith("Structure ")] == [expected]
    assert expected in info["legend"]
    assert [line for line in lines if line.startswith("Analysis · ")] == [
        "Analysis · " + page["analysis"]["id"]
    ]
    assert [line for line in lines if " in native query · " in line] == [
        f"{len(visible)} shown of {len(retained)} retained · "
        f"{native['total_count']} in native query · frame {index} · {row['coverage']}"
    ]
    ranges = [line for line in lines if line.startswith("Retained query rows")]
    if len(retained) < native["total_count"]:
        start = native["offset"] + 1
        end = native["offset"] + len(retained)
        assert ranges == [f"Retained query rows {start}–{end} of {native['total_count']}"]
    else:
        assert not ranges
    return frame, lines


def verify_links(inputs, outputs):
    first = outputs[0]
    for local in ("ionic.json", "pages.json"):
        assert all((path / local).read_bytes() == (first / local).read_bytes() for path in outputs)
    received = _read(first / "pages.json")
    assert len(received) == 4
    for name in ("temporal-presence", "synthetic-linked"):
        path = inputs / (name + ".h5msm")
        (analysis,) = msm.h5msm.read_layers(path, layers="interactions")["interactions"].values()
        for i in (0, 1):
            _verify_page(received[name + str(i)], analysis, i)

    _verify_ionic(inputs / "1brs-ionic.h5msm", _read(first / "ionic.json"))
    return len(received) + 1


def _verify_ionic(path, saved):
    molecule = saved["molecular"]["document"]
    origin = molecule["provider"]["options"]["h5msm"]
    page = saved["interaction"]["document"]["page"]
    assert page["analysis"] == origin["analysis"]
    assert page["analysis"]["generation"] == sha256(path.read_bytes()).hexdigest()
    analysis = msm.h5msm.read_layers(path, layers="interactions")["interactions"][
        page["analysis"]["id"]
    ]
    _verify_page(page["native"], analysis, 0)
    links = molecule["depiction"]["covalentContinuations"]
    deposited = {r["atomId"]: r["sourceIndex"] for r in links["retainedAtoms"]}
    atoms = {r["analysisIndex"]: r for r in origin["atoms"]}
    native = page["native"]["page"]
    i = native["participant_roles"].index("negative")
    start, stop = native["participant_atom_offsets"][i : i + 2]
    assert [
        (atoms[j]["atomId"], j, deposited[atoms[j]["atomId"]])
        for j in native["participant_atoms"][start:stop]
    ] == [("CG", 16, 2895), ("OD1", 17, 2896), ("OD2", 18, 2897)]


def verify(inputs, outputs):
    first = outputs[0]
    for local in ("interaction.json", "pages.json"):
        assert all((path / local).read_bytes() == (first / local).read_bytes() for path in outputs)
    received = _read(first / "pages.json")
    expected = set()
    for cases in REFERENCES.values():
        for case in cases:
            path = inputs / (case + ".h5msm")
            (analysis,) = msm.h5msm.read_layers(path, layers="interactions")[
                "interactions"
            ].values()
            for i in range(analysis.n_structures):
                key = case + str(i)
                expected.add(key)
                _verify_page(received[key], analysis, i)
    assert set(received) == expected
    generation = sha256((inputs / "temporal-presence.h5msm").read_bytes()).hexdigest()
    for output in outputs:
        saved = _read(output / "interaction.json")
        document = saved["document"]
        assert document["page"]["analysis"]["generation"] == generation
        assert document["page"]["native"] == received["temporal-presence0"]
        _page(saved, document)
        _page(_read(output / "interaction.svg"), document)
    return len(expected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    parser.add_argument(
        "--links", action="store_true", help="Check the frame comparisons and saved ionic pair"
    )
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            count = (verify_links if args.links else verify)(args.inputs, args.outputs)
            exports = "ionic workspace" if args.links else "JSON/SVG exports"
            print(
                f"Verified {count} native pages and {exports} from {len(args.outputs)} hosts under {'/'.join(units)}."
            )
