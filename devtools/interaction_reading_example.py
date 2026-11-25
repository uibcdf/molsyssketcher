"""Assemble native scope and calibrated-layer controls for the interaction gallery."""

import argparse
import json
from pathlib import Path

from devtools.molsysmt_adapter import project_interactions
from devtools.molsysmt_adapter.corpus import native_analysis, request_for
from devtools.molsysmt_adapter.investigation import generate
from devtools.scientific_layer_example import inputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    observed, empty, unseen = generate()["frames"]
    native = native_analysis()
    scope = {"mode": "within_selection", "atomIndices": [1, 2]}
    controls = [observed, empty, unseen]
    for label, request in (
        ("window-empty", request_for(limit=0)),
        ("native-atom-query", {**request_for(), "query": scope}),
    ):
        controls.append({**observed, "id": label, "page": project_interactions(native, request)})
    with args.output.open("x", encoding="utf-8") as handle:
        json.dump({"controls": controls, "layers": inputs()["diagrams"]}, handle, allow_nan=False)
        handle.write("\n")


if __name__ == "__main__":
    main()
