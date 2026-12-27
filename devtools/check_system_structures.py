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


def _verify_page(native, analysis, index, offset=0):
    original = analysis.query(structure_indices=[index]).to_page(
        offset=offset, limit=8, max_participant_atoms=2048
    )
    assert native["page"] == _json(original, np)
    assert native["evaluationScope"] == _json(analysis.evaluation_scope, np)
    assert json.loads(native["quantityRecordsText"]) == native["quantityRecords"]
    verify_request({key: native[key] for key in ("page", "quantityRecordsText")})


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
