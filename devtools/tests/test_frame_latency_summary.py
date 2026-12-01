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
summary_module = run_path(str(TOOLS / "summarize.py"))
summarize = summary_module["summarize"]
compare_layouts = summary_module["compare_layouts"]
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


def write_layout_site(site, layout, source="original"):
    site.mkdir()
    payload = {"interaction": {"profile": "native-1brs-dense", "layout": layout, "source": source}}
    raw = json.dumps(payload).encode()
    (site / "inputs.json").write_bytes(raw)
    manifest = {
        "kind": "frame-latency-example",
        "files": [{"path": "inputs.json", "sha256": sha256(raw).hexdigest()}],
    }
    path = site / "handoff-manifest.json"
    path.write_text(json.dumps(manifest))
    return sha256(path.read_bytes()).hexdigest()


@pytest.fixture
def layout_pair(tmp_path):
    sites = [tmp_path / f"site-{layout}" for layout in ("rail", "column")]
    manifests = {
        layout: write_layout_site(site, layout)
        for layout, site in zip(("rail", "column"), sites, strict=True)
    }
    sessions = []
    for index, layout in enumerate(("rail", "column", "column", "rail")):
        session = write_session(tmp_path / f"{layout}-{index}", 10 + index)
        receipt_path, timing_path = session / "receipt.json", session / "frame-latency.json"
        receipt = json.loads(receipt_path.read_bytes())
        measurement = json.loads(timing_path.read_bytes())
        measurement["interactionLayout"] = layout
        measurement["layoutLifetime"] = "fresh-view-per-trial"
        measurement["workloads"][0]["operation"] = "replace"
        raw = json.dumps(measurement).encode()
        timing_path.write_bytes(raw)
        receipt["manifestSha256"] = manifests[layout]
        receipt["frameLatencySha256"] = sha256(raw).hexdigest()
        receipt_path.write_text(json.dumps(receipt))
        sessions.append(session)
    return sessions, sites


def test_matched_layouts_preserve_their_independent_timing_samples(layout_pair):
    sessions, sites = layout_pair
    result = compare_layouts(sessions, sites, 100, require_bound_receipts=True)
    assert result["layoutOrder"] == ["rail", "column", "column", "rail"]
    assert result["layouts"]["rail"]["workloads"][0]["inputToFrameMs"]["p95"] == 13
    assert result["layouts"]["column"]["workloads"][0]["inputToFrameMs"]["p95"] == 12
    with pytest.raises(ValueError, match="exact staged site"):
        compare_layouts([sessions[i] for i in (1, 0, 3, 2)], sites, 100)


def test_different_native_inputs_are_refused_for_the_other_layout(layout_pair, tmp_path):
    sessions, sites = layout_pair
    altered = tmp_path / "site-other-source"
    write_layout_site(altered, "column", source="changed")
    with pytest.raises(ValueError, match="outside the selected presentation"):
        compare_layouts(sessions, [sites[0], altered], 100)


def test_layouts_with_distinct_viewports_are_refused_even_if_each_pair_agrees(layout_pair):
    sessions, sites = layout_pair
    for session in sessions[1:3]:
        path = session / "frame-latency.json"
        measurement = json.loads(path.read_bytes())
        measurement["workloads"][0]["viewport"]["width"] = 1200
        raw = json.dumps(measurement).encode()
        path.write_bytes(raw)
        receipt_path = session / "receipt.json"
        receipt = json.loads(receipt_path.read_bytes())
        receipt["frameLatencySha256"] = sha256(raw).hexdigest()
        receipt_path.write_text(json.dumps(receipt))
    with pytest.raises(ValueError, match="different host, capture context, viewport or target"):
        compare_layouts(sessions, sites, 100, require_bound_receipts=True)


@pytest.mark.parametrize(("other_workstation", "other_display"), [("spika", ":0"), ("nauta", ":1")])
def test_desktop_layouts_require_the_same_workstation_and_display(
    layout_pair, other_workstation, other_display
):
    sessions, sites = layout_pair
    options = {"require_bound_receipts": True, "require_desktop_context": True}
    with pytest.raises(ValueError, match="need a recorded workstation and display"):
        compare_layouts(sessions, sites, 100, **options)

    for session in sessions:
        path = session / "receipt.json"
        receipt = json.loads(path.read_bytes())
        receipt["desktopContext"].update(
            workstation="nauta", displayEndpoints={"x11": ":0", "wayland": None}
        )
        path.write_text(json.dumps(receipt))
    result = compare_layouts(sessions, sites, 100, **options)
    assert result["layouts"]["rail"]["runtime"]["desktopContext"]["workstation"] == "nauta"

    for session in sessions[1:3]:
        path = session / "receipt.json"
        receipt = json.loads(path.read_bytes())
        receipt["desktopContext"].update(
            workstation=other_workstation, displayEndpoints={"x11": other_display, "wayland": None}
        )
        path.write_text(json.dumps(receipt))
    with pytest.raises(ValueError, match="different host, capture context, viewport or target"):
        compare_layouts(sessions, sites, 100, **options)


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


@pytest.mark.parametrize("change", ["missing-workload", "different-warmups", "different-measured"])
def test_budget_comparison_requires_the_same_workload_and_sample_design(tmp_path, change):
    first = write_session(tmp_path / "first", 10)
    second = write_session(tmp_path / "second", 20)
    path = second / "frame-latency.json"
    measurement = json.loads(path.read_bytes())
    if change == "missing-workload":
        measurement["workloads"][0]["operation"] = "hover"
    elif change == "different-warmups":
        measurement["warmups"] += 1
    else:
        measurement["measured"] += 1
        measurement["workloads"][0]["samples"] *= 2
    path.write_text(json.dumps(measurement))
    assert summarize([first, second], 100)["workloads"]
    with pytest.raises(ValueError, match="Different workload order or sample counts"):
        summarize(
            [first, second],
            100,
            p95_budget=("interaction", "pointer-select", "frame-timestamp", 30),
        )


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
