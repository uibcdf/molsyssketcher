"""Check cross-host session replay and both SVGs against the original native inputs."""

import argparse
from hashlib import sha256
from pathlib import Path

import molsysmt as msm
import pyunitwizard as puw

from .check_owner_exports import _page, _read
from .check_system_structures import _verify_ionic, _verify_page

SOURCES = {
    "temporal": ("temporal-presence", 0, 0),
    "empty": ("temporal-presence", 1, 0),
    "paged": ("synthetic-pages", 0, 8),
    "changed-state": ("synthetic-linked", 2, 0),
    "ionic": ("1brs-ionic", 0, 0),
}


def verify(inputs, writer, reader):
    for key, (stem, index, offset) in SOURCES.items():
        path = inputs / (stem + ".h5msm")
        file = _read(writer / (key + ".json"))
        assert file["source"] == dict(name=path.name, sha256=sha256(path.read_bytes()).hexdigest())
        page = file["interaction"]["document"]["page"]
        assert page["analysis"]["generation"] == file["source"]["sha256"]
        assert file["frame"]["analysisIndex"] == page["structureIndex"] == index
        assert (
            file["frame"]["sourceIndex"]
            == page["native"]["page"]["structure_source_indices"][index]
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
    _page(_read(reader / "interaction.svg"), saved["interaction"]["document"])
    drawing = saved["molecular"]["document"]
    meta = _read(reader / "molecular.svg")
    assert meta["context"] == drawing["context"] and meta["provider"] == drawing["provider"]
    assert meta["source"] == drawing["original"]["source"]
    assert meta["covalentContinuations"] == drawing["depiction"]["covalentContinuations"]
    original = _read(reader / "with-draft.json")
    draft = _read(reader / "molecular-draft.json")
    assert draft["molecular"] == original["molecular"]
    assert len(draft["draft"]["graph"]["atoms"]) == 2
    assert original["interaction"] == _read(writer / "temporal.json")["interaction"]


def _svg_metadata(path):
    """Compare all metadata except host-dependent drawing dimensions and route costs."""
    metadata = _read(path)
    del metadata["figure"]["bounds"]
    if path.name == "interaction.svg":
        for item in (metadata, metadata["inspection"]):
            for stage in ("baseline", "coordinated", "received"):
                route = item["routeQuality"][stage]
                del route["length"], route["score"]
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
    for name in ("molecular.svg", "interaction.svg"):
        assert _svg_metadata(args.browser_open / name) == _svg_metadata(args.qt_open / name)
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.browser_write, args.qt_open)
            verify(args.inputs, args.qt_write, args.browser_open)
            print(
                f"Verified {len(SOURCES)} sessions in both directions, temporal presence, "
                f"both SVGs and independent draft under {'/'.join(units)}."
            )
