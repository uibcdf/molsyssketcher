"""Build a frame investigation from the existing native ionic truth control."""

import argparse
import json
from pathlib import Path

from devtools._owner_json import owner_json_text

from . import project_interactions
from .corpus import native_analysis, request_for


def generate():
    analysis = native_analysis()
    frames = []
    for frame in range(3):
        request = request_for(frame)
        page = project_interactions(analysis, request)
        parents = [
            {
                "parentIndex": index,
                "label": label,
                "summary": {
                    "kind": "source-summary",
                    "atomIds": [
                        binding["atomId"]
                        for binding in page["correspondence"]["atoms"]
                        if binding["parentIndex"] == index
                    ],
                    "reason": "Analytical ions with exact source identity.",
                    "provenance": {"parent": parent["molecule"]},
                },
            }
            for index, (parent, label) in enumerate(
                zip(page["document"]["parents"], ("Cations", "Anion"), strict=True)
            )
        ]
        frames.append(
            {
                "schemaVersion": 2,
                "kind": "interaction-diagram",
                "id": f"ionic-native-frame-{frame}",
                "page": page,
                "parents": parents,
                "composition": {
                    "mode": "interface-centered",
                    "left": [0],
                    "right": [1],
                    "mediators": [],
                },
                "groups": [],
            }
        )
    return {
        "frames": frames,
        "mapping": {
            "schemaVersion": 1,
            "authority": {
                "owner": "analytical-ion-fixture",
                "id": "same-native-atom-axis",
                "generation": "1",
            },
            "atoms": [{"left": index, "right": index} for index in (0, 1, 2)],
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--verification-controls", action="store_true")
    args = parser.parse_args()
    payload = generate()
    if args.verification_controls:
        import pyunitwizard as puw

        native = payload["frames"][0]["page"]["native"]
        values = native["page"]["measurements"]["distance"]
        invalid = puw.QuantityRecord.from_quantity(
            puw.quantity(values, "ps", form="pint", parser="pint"), field="distance"
        ).to_dict()
        records = json.loads(native["quantityRecordsText"])
        payload["incompatibleQuantityRecordsText"] = owner_json_text(
            records | {"distance": invalid}
        )
    with args.output.open("x", encoding="utf-8") as handle:
        handle.write(json.dumps(payload, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
