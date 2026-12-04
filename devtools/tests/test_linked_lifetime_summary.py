"""Exercise the connected lifetime replay through its command line."""

import json
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

import pytest

SELECTOR = Path(__file__).resolve().parents[1] / "frame-latency/summarize-linked-lifetime.py"
ENDPOINT = "Trusted click to primary reading view reference commit"


def write_run(root, mode, *, bound=True, change=lambda host, timing: None):
    root.mkdir(exist_ok=True)
    prepared = mode == "prepared"
    checks = {
        "actual_native_capture": True,
        "linked_preview_retires_after_each_source_return": True,
    }
    if prepared:
        checks["independent_model_survives_every_linked_close"] = True
    host = {
        "format": "sabueso.deck_explorer_journey@1",
        "state": "passed",
        "displayProfile": "existing-wayland-desktop",
        "checks": checks,
        "errors": [],
        "input_sha256": "a" * 64,
    }
    timing = {
        "schemaVersion": 1,
        "mode": mode,
        "networkRecording": False,
        "independentModel": prepared,
        "measuredCycles": 24,
        "warmupCycles": 2,
        "unitLimits": {"memoryMax": "500"},
        "samples": [],
        "timingsMs": [],
    }
    for count in (0, 6, 12, 18, 24):
        unit = {"anonymousBytes": 100 + count, "peakMemoryBytes": 280, "peakTasks": 20}
        timing["samples"].append(
            {
                "completedCycles": count,
                "afterCollection": {"documents": 1 + prepared, "nodes": 10, "jsEventListeners": 4},
                "unitBeforeCollection": {**unit, "peakMemoryBytes": 300},
                "unitAfterCollection": unit,
            }
        )
    for count in range(1, 25):
        timing["timingsMs"].append(
            {"openToReadyMs": count, "sourceBackMs": 100 + count, "closeMs": 5}
        )
    change(host, timing)
    raw = json.dumps(timing).encode()
    if bound:
        host["linkedLifetimeSha256"] = sha256(raw).hexdigest()
        host["linkedBindingSha256"] = "b" * 64
    (root / "installed-linked-memory.json").write_bytes(raw)
    (root / "receipt.json").write_text(json.dumps(host))
    return root


def write_proposal(path, *, dock, source_limit=123):
    data = {
        "schemaVersion": 1,
        "status": "diagnostic-proposal-before-repeat",
        "warmupCycles": 2,
        "measuredCycles": 24,
        "independentDock": dock,
        "networkRecording": False,
        "metrics": {
            "openToReadyMs": {"proposedP95Ms": 23},
            "sourceBackMs": {"proposedP95Ms": source_limit},
            "closeMs": {"proposedP95Ms": 5},
        },
    }
    path.write_text(json.dumps(data))
    return path


def cli(*args):
    return subprocess.run(
        [sys.executable, str(SELECTOR), *map(str, args)],
        capture_output=True,
        text=True,
        check=False,
        timeout=10,
    )


def test_connected_runs_replay_timing_proposals_and_memory_checkpoints(tmp_path):
    def leave_dom_residue(host, timing):
        timing["samples"][-1]["afterCollection"]["nodes"] = 11
        timing["samples"][-1]["unitAfterCollection"]["memoryHighEvents"] = 1

    complete = write_run(tmp_path / "complete", "complete")
    prepared = write_run(tmp_path / "prepared", "prepared", change=leave_dom_residue)
    first = write_proposal(tmp_path / "first.json", dock=False)
    second = write_proposal(tmp_path / "second.json", dock=True, source_limit=122.999999)
    result = cli(complete, prepared, "--require-bound-receipts", "--proposals", first, second)
    assert result.returncode == 1, result.stderr
    runs = json.loads(result.stdout)["runs"]
    assert runs["complete"]["timingsMs"]["openToReadyMs"]["p95"] == 23
    assert runs["complete"]["timingReceiptBound"]
    assert runs["complete"]["timingProposal"]["metrics"]["sourceBackMs"]["withinProposal"]
    assert not runs["prepared"]["timingProposal"]["metrics"]["sourceBackMs"]["withinProposal"]
    resources = runs["prepared"]["resources"]
    assert resources["anonymousChangeBytes"] == 24
    assert resources["anonymousChangeLast12CyclesBytes"] == 12
    assert resources["peakMemoryBytes"] == 300
    assert resources["unitEvents"] == {"memoryHighEvents": 1}
    assert not resources["postCollectionDomRestored"]
    reset = runs["complete"]["resources"]
    assert reset["postCollectionDomRestored"]
    assert reset["unitEvents"] == {}


def test_legacy_receipts_replay_and_bound_receipts_reject_substituted_bytes(tmp_path):
    complete = write_run(tmp_path / "complete", "complete", bound=False)
    prepared = write_run(tmp_path / "prepared", "prepared", bound=False)
    legacy = cli(complete, prepared)
    assert legacy.returncode == 0, legacy.stderr
    assert not json.loads(legacy.stdout)["runs"]["complete"]["timingReceiptBound"]
    assert (
        "does not identify its timing file"
        in cli(complete, prepared, "--require-bound-receipts").stderr
    )

    write_run(complete, "complete")
    write_run(prepared, "prepared")
    timing = prepared / "installed-linked-memory.json"
    timing.write_bytes(timing.read_bytes() + b"\n")
    replay = cli(complete, prepared)
    assert replay.returncode == 2
    assert "timing file digest differs" in replay.stderr


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        (lambda host, timing: host.update(displayProfile="headless-chromium"), "connected Qt"),
        (lambda host, timing: host.update(input_sha256="f" * 64), "different Deck"),
        (lambda host, timing: timing["timingsMs"].pop(), "Incomplete prepared lifetime"),
        (lambda host, timing: timing["samples"].pop(0), "from baseline to the final cycle"),
    ],
)
def test_mismatched_runs_are_refused(tmp_path, change, expected):
    complete = write_run(tmp_path / "complete", "complete")
    prepared = write_run(tmp_path / "prepared", "prepared", change=change)
    replay = cli(complete, prepared)
    assert replay.returncode == 2
    assert expected in replay.stderr


def test_linked_dom_timings_keep_both_commits_and_exact_view_references(tmp_path):
    def add_traces(host, timing, changed=False):
        timing["sourceNavigationEndpoint"] = ENDPOINT
        for cycle in timing["timingsMs"]:
            cycle["sourceNavigation"] = [
                {
                    "button": "Open retained 1BRS reference",
                    "from": "card",
                    "to": "source",
                    "clickToCommitMs": 8,
                },
                {"button": "Back", "from": "source", "to": "card", "clickToCommitMs": 12},
            ]
        if changed:
            timing["timingsMs"][-1]["sourceNavigation"][1]["to"] = "unrelated-card"

    complete = write_run(tmp_path / "complete", "complete", change=add_traces)
    prepared = write_run(tmp_path / "prepared", "prepared", change=add_traces)
    result = cli(complete, prepared)
    assert result.returncode == 0, result.stderr
    timings = json.loads(result.stdout)["runs"]["prepared"]["timingsMs"]
    assert timings["openSourceClickToCommitMs"]["p95"] == 8
    assert timings["backClickToCommitMs"]["p95"] == 12
    assert timings["sourceBackCommitsMs"]["p95"] == 20

    write_run(prepared, "prepared", change=lambda host, data: add_traces(host, data, True))
    refused = cli(complete, prepared)
    assert refused.returncode == 2
    assert "do not restore the exact Card" in refused.stderr
