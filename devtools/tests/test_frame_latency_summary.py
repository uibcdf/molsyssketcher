"""Guard comparisons made from the same staged scene and engine."""

import json
from pathlib import Path
from runpy import run_path

import pytest

summarize = run_path(str(Path(__file__).resolve().parents[1] / "frame-latency" / "summarize.py"))[
    "summarize"
]


def write_session(
    path, frame_ms, *, retained=False, screen_width=1440, role="donor", compositing="default"
):
    path.mkdir()
    receipt = {
        "state": "passed",
        "errors": [],
        "checks": {"trusted_input_and_changed_svg_pixels": True},
        "browser": "test-engine",
        "manifestSha256": "test-manifest",
        "displayProfile": "existing-desktop",
        "desktopContext": {"screenCssPixels": {"width": screen_width, "height": 900}},
        "chromiumCompositing": {"requested": compositing},
    }
    measurement = {
        "schemaVersion": 1,
        "interactionProfile": "native-1brs-dense",
        "interactionLayout": "column",
        "layoutLifetime": "retained-view",
        "warmups": 1,
        "measured": 1,
        "workloads": [
            {
                "scenario": "interaction",
                "operation": "pointer-select",
                "viewport": {"width": 1240, "height": 850},
                "samples": [
                    {
                        "target": {"kind": "participant", "role": role, "occurrenceIndex": 0},
                        "inputToFrameMs": frame_ms,
                        "inputToCommitMs": 1,
                        "baselinePixels": ["0" * 64],
                        "updatedPixels": ["1" * 64],
                    }
                ],
            }
        ],
    }
    if retained:
        measurement["pointerSceneLifetime"] = "retained"
    (path / "receipt.json").write_text(json.dumps(receipt))
    (path / "frame-latency.json").write_text(json.dumps(measurement))
    return path


def test_matching_runs_report_target_and_screen(tmp_path):
    first = write_session(tmp_path / "first", 10)
    second = write_session(tmp_path / "second", 12)
    summary = summarize([first, second], 100)
    (cell,) = summary["workloads"]
    assert cell["sampleCount"] == 2
    assert cell["inputToFrameMs"]["p95"] == 12
    assert cell["target"]["role"] == "donor"
    assert summary["runtime"]["desktopContext"]["screenCssPixels"]["width"] == 1440


@pytest.mark.parametrize(
    ("options", "message"),
    [
        ({"retained": True}, "measurementProfile"),
        ({"screen_width": 1280}, "desktopContext"),
        ({"role": "acceptor"}, "Target changed"),
        ({"compositing": "software"}, "chromiumCompositing"),
    ],
)
def test_mixed_runs_are_refused(tmp_path, options, message):
    first = write_session(tmp_path / "first", 10)
    second = write_session(tmp_path / "second", 12, **options)
    with pytest.raises(ValueError, match=message):
        summarize([first, second], 100)
