"""Guard comparisons made from the same staged scene and engine."""

import json
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from runpy import run_path

import pytest
from PIL import Image

TOOLS = Path(__file__).resolve().parents[1] / "frame-latency"
summarize = run_path(str(TOOLS / "summarize.py"))["summarize"]
frame_pixels = run_path(str(TOOLS / "decode_frame.py"))["frame_pixels"]


def write_session(
    path,
    frame_ms,
    *,
    retained=False,
    screen_width=1440,
    role="donor",
    compositing="default",
    delivery=None,
    bound=False,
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
    if delivery is not None:
        measurement["timingBreakdown"] = True
        measurement["workloads"][0]["samples"][0]["timingBreakdown"] = dict(
            commitToAnimationCallbackMs=2,
            frameTimestampToListenerMs=delivery,
            listenerToDecodedMs=3,
        )
    raw = json.dumps(measurement).encode("utf-8")
    if bound:
        receipt["frameLatencySha256"] = sha256(raw).hexdigest()
    (path / "receipt.json").write_text(json.dumps(receipt))
    (path / "frame-latency.json").write_bytes(raw)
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


def test_host_receipts_identify_exact_timing_files(tmp_path):
    first = write_session(tmp_path / "first", 10, bound=True)
    second = write_session(tmp_path / "second", 11, bound=True)
    legacy = write_session(tmp_path / "legacy", 12)
    summary = summarize([first, second], 100, require_bound_receipts=True)
    assert all(session["frameReceiptBound"] for session in summary["workloads"][0]["sessions"])
    summary = summarize([legacy], 100)
    assert not summary["workloads"][0]["sessions"][0]["frameReceiptBound"]
    with pytest.raises(ValueError, match="does not identify its timing file"):
        summarize([first, legacy], 100, require_bound_receipts=True)

    (first / "frame-latency.json").write_bytes((second / "frame-latency.json").read_bytes())
    with pytest.raises(ValueError, match="Timing file digest differs"):
        summarize([first], 100)


def test_capture_timestamp_receipt_and_decode_have_separate_percentiles(tmp_path):
    first = write_session(tmp_path / "first", 10, delivery=-2)
    second = write_session(tmp_path / "second", 5, delivery=25)
    summary = summarize(
        [first, second], 100, p95_budget=("interaction", "pointer-select", "frame-receipt", 20)
    )
    (cell,) = summary["workloads"]
    assert cell["inputToFrameMs"]["p95"] == 10
    assert cell["inputToFrameReceiptMs"] == {"median": 19, "p95": 30, "min": 8, "max": 30}
    assert cell["inputToDecodedFrameMs"]["p95"] == 33
    assert summary["p95Budget"] == {
        "scenario": "interaction",
        "operation": "pointer-select",
        "endpoint": "frame-receipt",
        "sampleCount": 2,
        "limitMs": 20,
        "observedP95Ms": 30,
        "withinLimit": False,
    }


def test_p95_budget_uses_unrounded_samples_and_requires_the_named_endpoint(tmp_path):
    session = write_session(tmp_path / "session", 10.00001)
    summary = summarize(
        [session], 100, p95_budget=("interaction", "pointer-select", "frame-timestamp", 10)
    )
    assert summary["workloads"][0]["inputToFrameMs"]["p95"] == 10
    assert not summary["p95Budget"]["withinLimit"]
    assert summary["p95Budget"]["observedP95Ms"] == 10.00001
    with pytest.raises(ValueError, match="requires timing-breakdown samples"):
        summarize([session], 100, p95_budget=("interaction", "pointer-select", "frame-receipt", 10))
    with pytest.raises(ValueError, match="No timing samples for budget workload"):
        summarize([session], 100, p95_budget=("molecular", "pointer-select", "frame-timestamp", 10))


def test_delivery_cannot_precede_the_input(tmp_path):
    session = write_session(tmp_path / "session", 10, delivery=-11)
    with pytest.raises(ValueError, match="Invalid capture delivery timing"):
        summarize([session], 100)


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
