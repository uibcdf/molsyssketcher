"""Check the ionic workspace and its figures against H5MSM before and after 3D use."""

import argparse
from pathlib import Path

import pyunitwizard as puw

from .check_owner_exports import _read
from .check_system_session import _svg_metadata, _verify_drawing
from .check_system_structures import _verify_ionic, _verify_system_figure
from .molsysmt_adapter.system_inventory import inspect_h5msm


def verify(inputs, outputs):
    source = inputs / "1brs-ionic.h5msm"
    first = outputs[0] / "ionic.json"
    saved = _read(first)
    _verify_ionic(source, saved)
    raw = source.read_bytes()
    (entry,) = inspect_h5msm(raw, {})["analyses"]
    request = dict(
        analysis=entry["analysis"],
        offset=0,
        limit=1,
        resolve=True,
        target=dict(kind="group", index=1),
        preparation=entry["analysis"] | {"id": "chemical_states/0"},
    )
    original = inspect_h5msm(raw, request)["window"]["selection"]["document"]
    assert saved["molecular"]["document"] == original
    links = original["depiction"]["covalentContinuations"]
    assert [
        (atom["atomId"], atom["sourceIndex"], atom["sourceAtomId"])
        for atom in links["retainedAtoms"]
        if atom["atomId"] in ("O", "OD1")
    ] == [("O", 2893, "2896"), ("OD1", 2896, "2899")]

    for output in outputs:
        assert (output / first.name).read_bytes() == first.read_bytes()
        for step in ("before", "after"):
            drawing = output / f"molecular-{step}.svg"
            diagram = output / f"interaction-{step}.svg"
            meta = _verify_drawing(source, original, drawing)
            assert meta["source"] == original["original"]["source"]
            assert meta["covalentContinuations"] == links
            frame, _ = _verify_system_figure(source, saved["interaction"], diagram)
            assert frame == meta["provider"]["options"]["h5msm"]["frame"]
            for figure in (drawing, diagram):
                assert _svg_metadata(figure) == _svg_metadata(outputs[0] / figure.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.outputs)
            print(
                f"Verified 1BRS and both figure pairs from {len(args.outputs)} hosts under {'/'.join(units)}."
            )
