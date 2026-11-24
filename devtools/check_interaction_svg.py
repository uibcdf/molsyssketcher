"""Receive composed fragment DOM geometry through the existing native RDKit oracle."""

import json
import sys
from pathlib import Path

from devtools.check_svg_chemistry import reconstruct


def verify(path, profile=None):
    drawings = json.loads(Path(path).read_text())
    corpus = json.loads(
        (
            Path(__file__).resolve().parent.parent / "tests/data/interaction-diagrams.json"
        ).read_text()
    )
    assert profile in (None, "qt-navigation", "qt-filter"), "Unsupported explicit drawing profile"
    variants = (
        [profile]
        if profile in ("qt-navigation", "qt-filter")
        else {
            26: [None],
            52: ["baseline", "pinned"],
            78: ["baseline", "pinned", "restored"],
            104: ["baseline", "pinned", "restored", "reopened"],
            130: ["baseline", "pinned", "restored", "reopened", "filtered"],
        }.get(len(drawings))
    )
    assert variants is not None, "Unsupported or incomplete diagram drawing profile"
    expected = {
        f"{case['id']}/{variant + '/' if variant else ''}parent-{parent['parentIndex']}"
        for case in corpus["cases"]
        for parent in case["input"]["parents"]
        for variant in variants
    }
    assert len(drawings) == len(expected), "Receive every declared diagram parent and presentation"
    assert {item["id"] for item in drawings} == expected, "Missing/duplicate diagram presentation"
    results = {}
    for item in drawings:
        received = reconstruct(item)
        assert received == item["referenceSmiles"], (item["id"], received, item["referenceSmiles"])
        results[item["id"]] = received
    print(
        json.dumps(
            {
                "scope": "Composed DOM fragment bonds/coordinates received by native RDKit; no interaction detector revalidation",
                "receivedFragments": len(results),
                "presentations": variants if variants[0] else ["legacy baseline"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    verify(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
