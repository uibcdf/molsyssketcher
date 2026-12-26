"""Compare the structure receivers with the named owner pages and exported records."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

import molsysmt as msm
import numpy as np
import pyunitwizard as puw

from .check_owner_exports import _page, _read
from .molsysmt_adapter.projection import _json
from .molsysmt_adapter.verify_page import verify_request
from .system_catalogue_inputs import REFERENCES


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
                native = received[key]
                original = analysis.query(structure_indices=[i]).to_page(
                    offset=0, limit=8, max_participant_atoms=2048
                )
                assert native["page"] == _json(original, np)
                assert native["evaluationScope"] == _json(analysis.evaluation_scope, np)
                assert json.loads(native["quantityRecordsText"]) == native["quantityRecords"]
                verify_request({key: native[key] for key in ("page", "quantityRecordsText")})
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
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            count = verify(args.inputs, args.outputs)
            print(
                f"Verified {count} native pages and JSON/SVG exports from {len(args.outputs)} hosts under {'/'.join(units)}."
            )
