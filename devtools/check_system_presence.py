"""Repeat the live summary queries from the exact inputs under two unit policies."""

import argparse
import csv
import json
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree

import molsysmt as msm
import numpy as np
import pyunitwizard as puw

from .check_owner_exports import SVG, _page, _read
from .check_system_structures import _verify_page
from .molsysmt_adapter.projection import _json

SAMPLES = {
    "all": ("temporal-presence", [0, 1, 2], None),
    "reference": ("temporal-presence", [2, 0, 1, 0], [2, 1, 50]),
    "alternate": ("temporal-presence", [1, 2, 0], [2, 1, 50]),
    "zero": ("temporal-presence", [0, 1, 2], [0, 0, 50]),
    "excluded": ("temporal-presence", [2], [2, 1, 50]),
    "empty": ("temporal-presence", [1], [2, 1, 50]),
    "paged": ("synthetic-pages", [0], None),
    "directed": ("synthetic-relations", [1, 0], [2, 3, 5]),
    "sparse": ("synthetic-relations", [1], [2, 3, 5]),
    "permuted": ("synthetic-linked", [1, 0], [4, 3, 2]),
}

PAGES = {
    "parallel_first": ("temporal-presence", 0, 0),
    "parallel_second": ("temporal-presence", 0, 0),
    "evaluated_empty": ("temporal-presence", 1, 0),
    "not_evaluated": ("temporal-presence", 2, 0),
    "zero_weight_source": ("temporal-presence", 0, 0),
    "sixth_index": ("synthetic-pages", 0, 0),
    "already_visible": ("synthetic-pages", 0, 0),
    "ninth": ("synthetic-pages", 0, 8),
    "second_relation": ("synthetic-relations", 0, 0),
    "sparse": ("synthetic-relations", 1, 0),
    "permuted": ("synthetic-linked", 1, 0),
    "permuted_after_retry": ("synthetic-linked", 1, 0),
}


def _check_summary(window, native, requested, vector):
    summary = window["presence"]["summary"]
    report = summary["report"]
    assert summary["source"] == window["analysis"]
    assert report["analysis"] == window["analysis"]["id"]
    assert report["source_id"] == native.source_id and report["method"] == native.method
    assert report["parameters"] == _json(native.parameters, np)
    assert report["software"] == native.software and report["units"] == native.measure_units
    assert report["requested_structure_indices"] == requested
    assert window["evaluationScope"] == _json(native.evaluation_scope, np)
    rows = report["structures"]
    for name, weights in (("uniform", None), ("weighted", vector)):
        original = native.temporal_presence(requested, weights=weights)
        assert window["presence"][name + "Denominator"] == original["denominator"]
        assert [row["structure_index"] for row in rows] == original["structure_indices"].tolist()
        assert [row["source_structure_index"] for row in rows] == original[
            "structure_source_indices"
        ].tolist()
        assert (
            report["evaluated_structure_indices"]
            == original["evaluated_structure_indices"].tolist()
        )
        if name == "weighted":
            assert [row["weight"] for row in rows] == original["weights"].tolist()
        assert len(report["relations"]) == original["total"]
        for row, observed in zip(report["relations"], original["rows"], strict=True):
            assert [row["relation_index"]] == observed["relation_indices"]
            assert len(row["presence_structure_indices"]) == observed["n_present"]
            assert row[name] == {
                "numerator": observed["numerator"],
                "denominator": original["denominator"],
                "fraction": observed["fraction"],
            }
    present = {}
    for frame, row in zip(window["structures"], rows, strict=True):
        page = native.query(structure_indices=[row["structure_index"]]).to_page(limit=256)
        assert row["occurrence_indices"] == page["occurrence_indices"].tolist()
        assert frame["occurrenceCount"] == page["total_count"] == len(row["occurrence_indices"])
        assert frame["relationIndices"] == page["relation_indices"].tolist()
        for index in page["relation_catalog_indices"].tolist():
            present.setdefault(index, []).append(row["structure_index"])
    for row in report["relations"]:
        index = row["relation_index"]
        assert row["presence_structure_indices"] == present[index]
        original = native.relation(index)
        assert row["interaction_type"] == original["interaction_type"]
        for part, supplied in zip(original["participants"], row["participants"], strict=True):
            assert supplied == {
                "role": part["role"],
                "atom_indices": part["atom_indices"].tolist(),
                "source_atom_indices": native.atom_source_indices[part["atom_indices"]].tolist(),
            }


def _tables(output, label, window, requested, vector):
    """Compare every exported row with the separately checked native result."""
    presence = window["presence"]
    report = presence["summary"]["report"]
    source = window["analysis"]
    for table, records in (("coverage", report["structures"]), ("relations", report["relations"])):
        path = output / f"{label}-{table}.csv"
        if not records:
            assert not path.exists()
            continue
        with path.open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        for i, (row, record) in enumerate(zip(rows, records, strict=True)):
            assert row["owner"] == source["owner"]
            assert row["analysis"] == source["id"]
            assert row["generation"] == source["generation"]
            for key in ("source_id", "method", "evaluation_mode"):
                assert row[key] == report[key]
            assert json.loads(row["requested_structure_indices"]) == requested
            assert json.loads(row["weights_by_local_index"]) == vector
            for name in ("uniform", "weighted"):
                assert float(row[name + "_denominator"]) == presence[name + "Denominator"]
            if table == "coverage":
                frame = window["attachment"]["frames"][i]
                assert int(row["stored_structure_index"]) == frame["structureIndex"]
                assert int(row["chemical_state_index"]) == frame["chemicalStateIndex"]
                assert row["status"] == record["status"]
                for key in (
                    "structure_index",
                    "source_structure_index",
                    "weight",
                    "occurrence_indices",
                ):
                    assert json.loads(row[key]) == record[key]
                assert (
                    json.loads(row["relation_indices"])
                    == window["structures"][i]["relationIndices"]
                )
            else:
                assert row["interaction_type"] == record["interaction_type"]
                for key in ("relation_index", "participants", "presence_structure_indices"):
                    assert json.loads(row[key]) == record[key]
                for name in ("uniform", "weighted"):
                    assert float(row[name + "_numerator"]) == record[name]["numerator"]
                    value = row[name + "_fraction"]
                    assert (float(value) if value else None) == record[name]["fraction"]
        other = {"reference": "filtered-sample", "alternate": "after-refusal", "empty": "reopened"}
        if label in other:
            assert path.read_bytes() == (output / f"{other[label]}-{table}.csv").read_bytes()


def _figure(path, window, requested, weights):
    assert _read(path) == {
        "schemaVersion": 1,
        "kind": "temporal-presence-figure",
        "request": {"indices": requested, "weights": weights},
        "presence": window["presence"],
        "frames": window["attachment"]["frames"],
        "evaluationScope": window["evaluationScope"],
        "relationIndices": [row["relationIndices"] for row in window["structures"]],
    }
    root = ElementTree.parse(path).getroot()
    assert root.tag == SVG + "svg"
    assert all(
        child.tag in {SVG + tag for tag in ("title", "desc", "metadata", "text", "rect")}
        for child in root
    )
    lines = [node.text for node in root.iter(SVG + "text")]
    assert window["analysis"]["generation"] in lines
    report = window["presence"]["summary"]["report"]
    assert lines[lines.index("Requested order") + 1] == ", ".join(map(str, requested))
    assert lines[lines.index("Weights in local order") + 1] == (
        ", ".join(map(str, weights)) if weights is not None else "Equal weights for every structure"
    )
    start = lines.index("Evaluation") + 1
    for row, frame in zip(report["structures"], window["attachment"]["frames"], strict=True):
        ids = row["occurrence_indices"]
        status = {
            "unevaluated": "Not evaluated · excluded",
            "evaluated_empty": "Evaluated · empty",
            "with_occurrences": f"Evaluated · {len(ids)} occurrence"
            + ("s" if len(ids) != 1 else ""),
        }
        assert lines[start : start + 6] == [
            str(row["structure_index"]),
            str(row["source_structure_index"]),
            str(frame["structureIndex"]),
            str(frame["chemicalStateIndex"]),
            str(row["weight"]),
            status[row["status"]],
        ]
        start += 6
        if ids:
            assert lines[start] == "Occurrence indices · " + ", ".join(map(str, ids))
            start += 1
    if not window["presence"]["uniformDenominator"]:
        assert "No evaluated structures. Both frequencies are undefined." in lines
    ratios = []
    bars = []
    for row in report["relations"]:
        assert f"Relation {row['relation_index']} · {row['interaction_type']}" in lines
        for kind in ("uniform", "weighted"):
            ratio = row[kind]
            label = (
                "undefined"
                if ratio["fraction"] is None
                else f"{ratio['numerator']} / {ratio['denominator']}"
            )
            ratios.append((kind.title(), label))
            bars.append(160)
            if ratio["fraction"] is not None:
                bars.append(160 * ratio["fraction"])
    assert [
        (v, lines[i + 1]) for i, v in enumerate(lines) if v in ("Uniform", "Weighted")
    ] == ratios
    assert [
        float(r.get("width")) for r in root.iter(SVG + "rect") if r.get("height") == "12"
    ] == bars


def verify(inputs, outputs):
    for local in (
        "presence.json",
        "interaction.json",
        "outside-sample.json",
        "linked-outside.json",
    ):
        original = (outputs[0] / local).read_bytes()
        assert all((path / local).read_bytes() == original for path in outputs)
    tables = {path.name: path.read_bytes() for path in outputs[0].glob("*.csv")}
    assert all(
        {p.name: p.read_bytes() for p in output.glob("*.csv")} == tables for output in outputs
    )
    received = _read(outputs[0] / "presence.json")
    assert received["summaries"].keys() == SAMPLES.keys()
    assert received["pages"].keys() == PAGES.keys()
    analyses = {}
    for label, (name, requested, vector) in SAMPLES.items():
        path = inputs / (name + ".h5msm")
        if name not in analyses:
            (analyses[name],) = msm.h5msm.read_layers(path, layers="interactions")[
                "interactions"
            ].values()
        window = received["summaries"][label]
        assert window["analysis"]["generation"] == sha256(path.read_bytes()).hexdigest()
        _check_summary(window, analyses[name], requested, vector)
        for output in outputs:
            figure = output / (label + ".svg")
            _figure(figure, window, requested, vector)
            _tables(output, label, window, requested, vector)
            assert figure.read_bytes() == (outputs[0] / figure.name).read_bytes()
            if label == "reference":
                assert figure.read_bytes() == (output / "filtered-sample.svg").read_bytes()
            if label == "alternate":
                assert figure.read_bytes() == (output / "after-refusal.svg").read_bytes()
            if label == "empty":
                assert figure.read_bytes() == (output / "reopened.svg").read_bytes()
    expected = _read(Path(__file__).resolve().parents[1] / "tests/data/temporal-presence.json")
    assert received["summaries"]["reference"]["presence"]["summary"] == expected
    session = _read(outputs[0] / "outside-sample.json")
    assert session["source"]["sha256"] == expected["source"]["generation"]
    assert session["interaction"]["document"]["page"]["analysis"] == expected["source"]
    assert session["frame"]["analysisIndex"] == 0
    assert session["summary"] == {"indices": [1], "weights": [2, 1, 50]}
    assert session["presentation"]["summaryOpen"] is False
    assert (
        session["interaction"]["document"]["page"]["native"]
        == received["pages"]["zero_weight_source"]
    )
    linked = _read(outputs[0] / "linked-outside.json")
    source = received["summaries"]["permuted"]["analysis"]
    assert linked["source"]["sha256"] == source["generation"]
    assert linked["frame"]["analysisIndex"] == 2
    assert linked["summary"] == {"indices": [1, 0], "weights": [4, 3, 2]}
    page = linked["interaction"]["document"]["page"]
    assert page["analysis"] == source
    _verify_page(page["native"], analyses["synthetic-linked"], 2, 0)
    assert received["pages"]["permuted"] == received["pages"]["permuted_after_retry"]
    for label, (name, frame, offset) in PAGES.items():
        _verify_page(received["pages"][label], analyses[name], frame, offset)
    for path in outputs:
        saved = _read(path / "interaction.json")
        document = saved["document"]
        assert document["page"]["analysis"] == expected["source"]
        assert document["page"]["native"] == received["pages"]["parallel_second"]
        assert saved["filter"]["occurrenceIndices"] == [1]
        _page(saved, document)
        assert (path / "interaction.json").read_bytes() == (path / "located.json").read_bytes()
        figure = _read(path / "interaction.svg")
        _page(figure, document)
        assert figure == _read(path / "located.svg")
        assert figure["inspection"]["display"]["visibleOccurrenceIndices"] == [1]
        assert figure["inspection"]["display"]["retainedCount"] == 2


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.outputs)
            print(
                f"Verified {len(SAMPLES)} summaries, {len(PAGES)} visits and exports under {'/'.join(units)}."
            )
