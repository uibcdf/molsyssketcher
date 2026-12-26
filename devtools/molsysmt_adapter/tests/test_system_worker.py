"""Check the isolated inventory worker and its Qt supervisor."""

import base64
import json
import subprocess
import sys
import tempfile
import time

import pytest

from desktop.build import build_inventory_worker
from devtools.molsysmt_adapter._private.arguments import H5MSM_FILE_LIMIT


def test_worker_is_reproducible_and_handles_unavailable_dependencies(tmp_path):
    archives = [tmp_path / name for name in ("first.pyz", "second.pyz")]
    for path in archives:
        build_inventory_worker(path)
    assert archives[0].read_bytes() == archives[1].read_bytes()

    def refused(code, payload, *options):
        process = subprocess.run(
            [sys.executable, "-I", "-B", *options, archives[0]],
            cwd=tmp_path,
            input=payload,
            capture_output=True,
            timeout=15,
        )
        assert process.returncode == 2
        assert json.loads(process.stdout) == {"status": "failed", "code": code}

    refused("MSS-MSM-MISSING", b"data", "-S")
    refused("MSS-MSM-ARGUMENT", b"")
    refused("MSS-MSM-ARGUMENT", b"x" * (H5MSM_FILE_LIMIT + 1))
    refused("MSS-MSM-EXECUTION", b"invalid")
    assert set(tmp_path.iterdir()) == set(archives)


def test_staged_page_verifier_refuses_an_incomplete_request(tmp_path):
    archives = [tmp_path / name for name in ("first.pyz", "second.pyz")]
    for path in archives:
        build_inventory_worker(path, verify=True)
    assert archives[0].read_bytes() == archives[1].read_bytes()
    result = subprocess.run(
        [sys.executable, "-I", "-B", archives[0]],
        cwd=tmp_path,
        input=b"{}",
        capture_output=True,
        timeout=15,
    )
    assert result.returncode == 2
    assert json.loads(result.stdout) == {"status": "failed", "code": "quantity-verification-failed"}


def test_qt_parent_reclaims_private_staging_after_killing_worker(tmp_path, monkeypatch):
    qt = pytest.importorskip("PySide6.QtCore")
    from desktop.molsyssketcher_desktop import _draft_provider as provider

    app = qt.QCoreApplication.instance() or qt.QCoreApplication([])
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    worker = tmp_path / "slow.py"
    worker.write_text(
        "import os,sys,time\n"
        "from pathlib import Path\n"
        "path=Path(os.environ['TMPDIR'])/'source.h5msm'\n"
        "path.write_bytes(sys.stdin.buffer.read())\n"
        "time.sleep(30)\n"
    )
    bridge = provider.WorkspaceProvider(None, None, worker)
    results = []
    bridge.prepared.connect(lambda key, data: results.append((key, json.loads(data)["code"])))
    data = base64.b64encode(b"model").decode("ascii")
    bridge.inspectSystem("invalid", "?")
    bridge.submit("disabled", "{}")
    assert results == [("invalid", "invalid-request"), ("disabled", "provider-unavailable")]
    bridge.verifyPage("missing-verifier", "{}")
    assert results[-1] == ("missing-verifier", "provider-unavailable")
    results.clear()

    def wait(condition):
        deadline = time.monotonic() + 4
        while not condition() and time.monotonic() < deadline:
            app.processEvents()
            time.sleep(0.01)
        assert condition()

    for action in ("cancel", "stop", "timeout"):
        monkeypatch.setattr(provider, "DEADLINE_MS", 1000 if action == "timeout" else 10000)
        bridge.inspectSystem(action, data)
        wait(lambda: any(tmp_path.glob("sketcher-h5msm-*/source.h5msm")))
        if action == "cancel":
            bridge.inspectSystem("second", data)
            bridge.cancel("superseded")
            assert bridge.request_id == "cancel"
            bridge.cancel(action)
        if action == "stop":
            bridge.stop()
        wait(lambda: bridge.process is None)
        assert list(tmp_path.iterdir()) == [worker]
    assert results == [("second", "provider-busy"), ("timeout", "provider-timeout")]
