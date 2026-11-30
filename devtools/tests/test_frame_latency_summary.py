"""Guard comparisons made from the same staged scene and engine."""

import json
from base64 import b64encode
from io import BytesIO
from pathlib import Path
from runpy import run_path

import pytest
from PIL import Image

TOOLS = Path(__file__).resolve().parents[1] / "frame-latency"
summarize = run_path(str(TOOLS / "summarize.py"))["summarize"]
frame_pixels = run_path(str(TOOLS / "decode_frame.py"))["frame_pixels"]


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


def test_pointer_crop_ignores_drawing_changes_away_from_the_target():
    image = Image.new("RGB", (100, 80), "white")
    image.putpixel((10, 11), (64, 32, 16))

    def decode():
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        return frame_pixels(
            {
                "data": b64encode(buffer.getvalue()).decode(),
                "viewport": {"width": 200, "height": 160},
                "marker": {"x": 0, "y": 0, "width": 8, "height": 8},
                "views": [{"x": 10, "y": 10, "width": 180, "height": 140}],
                "pointer": {"x": 100, "y": 80},
            }
        )

    baseline = decode()
    image.putpixel((15, 20), (128, 64, 32))
    unrelated = decode()
    assert unrelated["views"] != baseline["views"]
    assert unrelated["pointerPixels"] == baseline["pointerPixels"]
    image.putpixel((50, 40), (128, 64, 32))
    assert decode()["pointerPixels"] != unrelated["pointerPixels"]


def test_pointer_capture_requires_local_evidence_and_keeps_legacy_sessions_separate(tmp_path):
    legacy = write_session(tmp_path / "legacy", 10)
    updated = write_session(tmp_path / "updated", 12)
    path = updated / "frame-latency.json"
    measurement = json.loads(path.read_bytes())
    measurement["captureEvidence"] = "changed-drawing-and-pointer-neighborhood@1"
    path.write_text(json.dumps(measurement))
    with pytest.raises(ValueError, match="Missing changed pointer pixels"):
        summarize([updated], 100)
    measurement["workloads"][0]["samples"][0]["pointerPixels"] = {
        "before": "2" * 64,
        "after": "3" * 64,
    }
    path.write_text(json.dumps(measurement))
    assert summarize([updated], 100)["workloads"][0]["sampleCount"] == 1
    with pytest.raises(ValueError, match="measurementProfile"):
        summarize([legacy, updated], 100)
