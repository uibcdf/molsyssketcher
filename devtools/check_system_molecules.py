"""Compare downloaded molecular documents and SVG provenance with fresh H5MSM reads."""

import argparse
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree

import pyunitwizard as puw

from .check_owner_exports import SVG, _read
from .molsysmt_adapter.system_inventory import inspect_h5msm

SELECTIONS = (
    ("sti", "1iep-cation-pi", "molecule", 1, "STI", list(range(4412, 4481)), []),
    ("arg", "1brs-ionic", "group", 0, "ARG A83", list(range(11)), [621, 633]),
    ("asp", "1brs-ionic", "group", 1, "ASP D39", list(range(11, 19)), [2947, 2963]),
    ("chain", "1brs-ionic", "chain", 1, "D", list(range(11, 19)), [2947, 2963]),
)


def verify(inputs, outputs):
    for stem, name, kind, index, label, indices, cuts in SELECTIONS:
        raw = (inputs / (name + ".h5msm")).read_bytes()
        (entry,) = inspect_h5msm(raw, {})["analyses"]
        analysis = entry["analysis"]
        assert analysis["generation"] == sha256(raw).hexdigest()
        request = dict(
            analysis=analysis,
            offset=0,
            limit=1,
            resolve=True,
            target=dict(kind=kind, index=index),
            preparation=analysis | {"id": "chemical_states/0"},
        )
        selection = inspect_h5msm(raw, request)["window"]["selection"]
        assert selection["target"] == dict(
            kind=kind, index=index, name=label, topologyIndices=indices
        )
        original = selection["document"]
        links = original["depiction"].get("covalentContinuations")
        for output in outputs:
            saved = _read(output / (stem + ".json"))
            assert saved["document"] == original
            svg = output / (stem + ".svg")
            metadata = _read(svg)
            assert metadata["context"] == original["context"]
            assert metadata["provider"] == original["provider"]
            assert metadata["source"] == original["original"]["source"]
            assert metadata.get("covalentContinuations") == links
            root = ElementTree.parse(svg)
            assert (
                root.find(SVG + "title").text
                == "Molecule · " + original["context"]["molecule"]["id"]
            )
            assert [
                int(node.attrib["data-source-bond-index"])
                for node in root.findall(".//*[@data-source-bond-index]")
            ] == cuts
            legend = root.find(".//*[@data-layer='figure-legend']")
            text = " ".join(legend.itertext())
            assert "H5MSM" in text and "chemical state 0" in text


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.outputs)
            print(
                f"Verified {len(SELECTIONS)} molecular JSON/SVG pairs from {len(args.outputs)} hosts under {'/'.join(units)}."
            )
