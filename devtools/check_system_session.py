"""Compare cross-host sessions, visible figure legends and metadata with H5MSM."""

import argparse
from hashlib import sha256
from pathlib import Path

import molsysmt as msm
import pyunitwizard as puw

from .check_owner_exports import _read
from .check_system_structures import (
    _legend_lines,
    _structure_window,
    _verify_ionic,
    _verify_page,
    _verify_system_figure,
)

SOURCES = {
    "temporal": ("temporal-presence", 0, 0),
    "empty": ("temporal-presence", 1, 0),
    "paged": ("synthetic-pages", 0, 8),
    "changed-state": ("synthetic-linked", 2, 0),
    "ionic": ("1brs-ionic", 0, 0),
}

VISITS = {"first": ("synthetic-pages", 0, 0), "unevaluated": ("temporal-presence", 2, 0)}


def _figure_name(key):
    return "interaction.svg" if key == "ionic" else key + ".svg"


def _verify_drawing(source, original, path):
    meta = _read(path)
    assert meta["context"] == original["context"] and meta["provider"] == original["provider"]
    selection = original["provider"]["options"]["h5msm"]
    index = selection["frame"]["analysisIndex"]
    window = _structure_window(source, selection["analysis"], index)
    (frame,) = window["attachment"]["frames"]
    assert frame == selection["frame"]
    assert [line for line in _legend_lines(path) if line.startswith("H5MSM · ")] == [
        f"H5MSM · structure {index} · source {frame['sourceIndex']} · "
        f"stored {frame['structureIndex']} · chemical state {frame['chemicalStateIndex']}"
    ]
    return meta


def verify(inputs, writer, reader):
    for key, (stem, index, offset) in (SOURCES | VISITS).items():
        path = inputs / (stem + ".h5msm")
        file = _read((writer if key in SOURCES else reader) / (key + ".json"))
        assert file["source"]["sha256"] == sha256(path.read_bytes()).hexdigest()
        if key in SOURCES:
            assert file["source"]["name"] == path.name
        page = file["interaction"]["document"]["page"]
        assert page["analysis"]["generation"] == file["source"]["sha256"]
        assert file["frame"]["analysisIndex"] == page["structureIndex"] == index
        assert (
            file["frame"]["sourceIndex"]
            == page["native"]["page"]["structure_source_indices"][index]
        )
        frame, _ = _verify_system_figure(path, file["interaction"], reader / _figure_name(key))
        assert frame == file["frame"]
        if key == "changed-state":
            original = file["molecular"]["document"]
            drawing = _verify_drawing(path, original, reader / "original-drawing.svg")
            earlier = drawing["provider"]["options"]["h5msm"]["frame"]
            assert (
                earlier["analysisIndex"] == 0
                and earlier["chemicalStateIndex"] != file["frame"]["chemicalStateIndex"]
            )
        if key == "ionic":
            _verify_ionic(path, file)
            continue
        native = msm.h5msm.read_layers(path, layers="interactions")["interactions"][
            page["analysis"]["id"]
        ]
        _verify_page(page["native"], native, index, offset)
        if stem == "temporal-presence":
            scope = file["summary"]
            assert scope == dict(indices=[2, 0, 1, 0], weights=[2, 1, 50])
            for weights, expected in ((None, (1, 2)), (scope["weights"], (2, 3))):
                result = native.temporal_presence(scope["indices"], weights=weights)
                assert (result["rows"][0]["numerator"], result["denominator"]) == expected
                assert result["evaluated_structure_indices"].tolist() == [0, 1]
    ionic = _read(writer / "ionic.json")
    saved = _read(reader / "ionic.json")
    assert (reader / "ionic.json").read_bytes() == (writer / "workspace.json").read_bytes()
    assert all(saved[name] == ionic[name] for name in ("interaction", "molecular"))
    drawing = saved["molecular"]["document"]
    meta = _verify_drawing(inputs / "1brs-ionic.h5msm", drawing, reader / "molecular.svg")
    assert meta["source"] == drawing["original"]["source"]
    assert meta["covalentContinuations"] == drawing["depiction"]["covalentContinuations"]
    original = _read(reader / "with-draft.json")
    draft = _read(reader / "molecular-draft.json")
    assert draft["molecular"] == original["molecular"]
    assert len(draft["draft"]["graph"]["atoms"]) == 2
    assert original["interaction"] == _read(writer / "temporal.json")["interaction"]


def _svg_metadata(path):
    """Keep scientific metadata and route status independent of the host's font metrics."""
    metadata = _read(path)
    del metadata["figure"]["bounds"]
    if "inspection" in metadata:
        assert metadata["routeQuality"] == metadata["inspection"]["routeQuality"]
        for item in (metadata, metadata["inspection"]):
            quality = item["routeQuality"]
            # The eight observations on the first synthetic page crowd the
            # same corridor. Different label widths change the routes chosen.
            if path.name == "first.svg":
                assert quality["status"] == "crowded"
                assert quality["received"]["score"] <= quality["baseline"]["score"]
                del quality["refinementsAccepted"]
            for stage in ("baseline", "coordinated", "received"):
                if path.name == "first.svg":
                    del quality[stage]
                else:
                    del quality[stage]["length"], quality[stage]["score"]
    return metadata


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("browser_write", type=Path)
    parser.add_argument("qt_write", type=Path)
    parser.add_argument("browser_open", type=Path)
    parser.add_argument("qt_open", type=Path)
    args = parser.parse_args()
    for key in (*SOURCES, "workspace"):
        name = key + ".json"
        assert (args.browser_write / name).read_bytes() == (args.qt_write / name).read_bytes()
    for name in ("molecular.svg", "original-drawing.svg", *map(_figure_name, SOURCES | VISITS)):
        assert _svg_metadata(args.browser_open / name) == _svg_metadata(args.qt_open / name)
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.browser_write, args.qt_open)
            verify(args.inputs, args.qt_write, args.browser_open)
            print(
                f"Verified {len(SOURCES)} sessions in both directions, temporal presence, "
                f"seven interaction figures, two molecular figures and independent draft under {'/'.join(units)}."
            )
