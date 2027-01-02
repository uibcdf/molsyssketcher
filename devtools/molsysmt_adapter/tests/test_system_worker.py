"""Check the isolated inventory worker and its Qt supervisor."""

import base64
import json
import subprocess
import sys
import tempfile
import time
from hashlib import sha256
from io import BytesIO
from pathlib import Path

import pytest

from desktop.build import build_inventory_worker
from desktop.molsyssketcher_desktop import _site
from devtools.molsysmt_adapter._private.arguments import H5MSM_FILE_LIMIT
from devtools.system_inventory_worker import _structure_request


def test_structure_header_is_bounded_and_preserves_binary_input():
    request = {"analysis": {"id": "salt  bridge\n𝛼"}, "offset": 1, "pageOffset": 0}
    raw = b"\x89HDF\r\n\x1a\n"
    data = BytesIO(json.dumps(request).encode() + b"\n" + raw)
    assert _structure_request(data) == request | {"limit": 1, "resolve": True}
    assert data.read() == raw
    sample = {
        "analysis": request["analysis"],
        "presence": {"indices": [2, 0, 1, 0], "weights": [2, 1, 50]},
    }
    data = BytesIO(json.dumps(sample).encode() + b"\n" + raw)
    assert _structure_request(data) == sample and data.read() == raw
    model = {"analysis": request["analysis"], "offset": 1, "preparation": {}, "viewer": True}
    data = BytesIO(json.dumps(model).encode() + b"\n" + raw)
    assert _structure_request(data) == model | {"limit": 1, "resolve": True}
    assert data.read() == raw
    for header in (
        b"{}",
        b"{}\n",
        b"[]\n",
        b" " * 4096 + b"\n",
        b"\xff\n",
        json.dumps(request | {"limit": 2}).encode() + b"\n",
        json.dumps(sample | {"offset": 0}).encode() + b"\n",
        json.dumps(model | {"pageOffset": 0}).encode() + b"\n",
    ):
        with pytest.raises(ValueError):
            _structure_request(BytesIO(header))


@pytest.mark.parametrize(
    "header",
    [
        b'{"analysis":{},"offset":1,"offset":2,"pageOffset":0}',
        rb'{"analysis":{},"presence":{"weights":[],"we\u0069ghts":[1]}}',
    ],
)
def test_structure_header_refuses_repeated_fields_before_reading_the_file(header):
    stream = BytesIO(header + b"\nH5MSM")
    with pytest.raises(ValueError, match="repeated JSON member"):
        _structure_request(stream)
    assert stream.read() == b"H5MSM"


def test_desktop_admits_the_optional_viewer_only_as_a_complete_matching_set(tmp_path):
    names = set(_site.ENTRY_MIME_TYPES) | {
        _site.MODULE,
        _site.SYSTEM_CATALOGUE,
        "workspace-provider.mjs",
        "system-molecules.mjs",
        "system-links.mjs",
        "system-presence.mjs",
        "system-session.mjs",
    }
    assets = {name: b"test" for name in names}
    assets["index.html"] = b'<meta name="system-inventory">'

    def admit():
        files = []
        for name, body in assets.items():
            path = tmp_path / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
            files.append({"path": name, "sha256": sha256(body).hexdigest()})
        manifest = {
            "schemaVersion": 1,
            "kind": "workspace-example",
            "module": _site.MODULE,
            "files": files,
        }
        (tmp_path / "handoff-manifest.json").write_text(json.dumps(manifest))
        return _site._read_site(tmp_path)

    assert not _site.VIEWER_FILES.intersection(admit())
    assets.update({name: b"test" for name in _site.VIEWER_FILES})
    digest = sha256(assets["viewer.js"]).hexdigest()
    assets["index.html"] += f'<meta name="system-viewer" content="{digest}">'.encode()
    assert admit()["structure.html"][0] == b"text/html"
    assets["viewer.js"] = b"different"
    with pytest.raises(ValueError, match="revision"):
        admit()
    del assets["structure.mjs"]
    with pytest.raises(ValueError, match="incomplete"):
        admit()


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


def test_staged_verifier_checks_each_json_layer_before_accepting_a_page(tmp_path):
    data = Path(__file__).resolve().parents[3] / "tests/data/molsysmt-interactions.json"
    native = next(
        row["projection"]["native"]
        for row in json.loads(data.read_text())["cases"]
        if row["id"] == "observed"
    )
    archive = tmp_path / "verify-page.pyz"
    build_inventory_worker(archive, verify=True)
    records = json.dumps(native["quantityRecords"])

    def request(text):
        return json.dumps({"page": native["page"], "quantityRecordsText": text})

    original = request(records)
    assert original.count('"distance_threshold":') == 1
    assert "distance" in native["quantityRecords"]
    for raw in (
        original,
        '{"page":null,' + original[1:],
        original.replace(
            '"distance_threshold":', r'"distance\u005fthreshold":{},"distance_threshold":', 1
        ),
        request('{"distance":null,' + records[1:]),
    ):
        result = subprocess.run(
            [sys.executable, "-I", "-B", archive],
            cwd=tmp_path,
            input=raw.encode(),
            capture_output=True,
            timeout=15,
        )
        if raw == original:
            assert result.returncode == 0
            assert json.loads(result.stdout) == {"kind": "interaction-page-verification"}
        else:
            assert result.returncode == 2
            assert json.loads(result.stdout) == {
                "status": "failed",
                "code": "quantity-verification-failed",
            }


def _retire(qt, bridge):
    # Drain process deletions while their parent and the event loop are alive.
    bridge.stop()
    qt.QCoreApplication.sendPostedEvents(None, qt.QEvent.Type.DeferredDelete)
    bridge.deleteLater()
    qt.QCoreApplication.sendPostedEvents(None, qt.QEvent.Type.DeferredDelete)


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
    _retire(qt, bridge)
    assert results == [("second", "provider-busy"), ("timeout", "provider-timeout")]


@pytest.mark.parametrize("stream", [False, True])
@pytest.mark.parametrize("draft_first", [True, False])
@pytest.mark.parametrize(
    "reader,action",
    [
        ("catalogue", "finish"),
        ("catalogue", "cancel-waiter"),
        ("catalogue", "stop"),
        ("catalogue", "cancel-active"),
        ("catalogue", "expire"),
        ("structure", "finish"),
        ("verify", "finish"),
    ],
)
def test_qt_reader_and_refresh_share_one_worker(
    tmp_path, monkeypatch, draft_first, reader, action, stream
):
    """A busy reader must not silently discard an independent draft or page."""
    qt = pytest.importorskip("PySide6.QtCore")
    from desktop.molsyssketcher_desktop import _draft_provider as provider

    app = qt.QCoreApplication.instance() or qt.QCoreApplication([])
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    worker = tmp_path / "worker.py"
    worker.write_text(
        "import json,sys,time\n"
        "from pathlib import Path\n"
        "import base64\n"
        "stream='--draft-stream' in sys.argv\n"
        "name=(base64.b64decode(sys.stdin.buffer.readline()) if stream else sys.stdin.buffer.read()).decode()\n"
        "root=Path(__file__).parent\n"
        "(root/name).touch()\n"
        "while not (root/'ready').exists(): time.sleep(0.01)\n"
        "if name=='draft': kind='molecular-draft-result'\n"
        "elif name=='verify': kind='interaction-page-verification'\n"
        "else:\n"
        "    assert (name=='structure') == ('--structure' in sys.argv)\n"
        "    kind='h5msm-analysis-inventory'\n"
        "print(json.dumps(dict(kind=kind,name=name,revision=name)),flush=True)\n"
        "if stream: sys.stdin.buffer.read()\n"
    )

    def wait(condition):
        until = time.monotonic() + 4
        while not condition() and time.monotonic() < until:
            app.processEvents()
            time.sleep(0.01)
        assert condition()

    bridge = provider.WorkspaceProvider(None, worker, worker, worker, draft_stream=stream)
    replies = []
    bridge.prepared.connect(lambda key, text: replies.append((key, json.loads(text))))

    def submit(name):
        if name == "draft":
            bridge.submit(name, name)
        elif name == "verify":
            bridge.verifyPage(name, name)
        else:
            inspect = bridge.inspectSystem if name == "catalogue" else bridge.inspectStructure
            inspect(name, base64.b64encode(name.encode()).decode())

    first, second = ("draft", reader) if draft_first else (reader, "draft")
    try:
        submit(first)
        wait(lambda: (tmp_path / first).exists())
        if action == "expire":
            monkeypatch.setattr(provider, "DEADLINE_MS", 20)
        submit(second)
        assert not replies and not (tmp_path / second).exists()
        bridge.inspectSystem("third", "QQ==")
        assert replies.pop() == ("third", {"status": "failed", "code": "provider-busy"})
        if action == "stop":
            bridge.stop()
        elif action == "cancel-waiter":
            bridge.cancel(second)
        elif action == "cancel-active":
            bridge.cancel(first)
        elif action == "expire":
            time.sleep(0.05)
        (tmp_path / "ready").touch()
        wait(lambda: bridge.process is None)
        successes = [(key, item.get("name")) for key, item in replies if item.get("kind")]
        expected = []
        if action not in ("cancel-active", "stop"):
            expected.append((first, first))
        if action in ("finish", "cancel-active"):
            expected.append((second, second))
        assert successes == expected
        assert (tmp_path / second).exists() == (action in ("finish", "cancel-active"))
        errors = [
            (key, item.get("code")) for key, item in replies if item.get("status") == "failed"
        ]
        assert errors == ([(second, "provider-timeout")] if action == "expire" else [])
        assert not list(tmp_path.glob("sketcher-h5msm-*"))
    finally:
        _retire(qt, bridge)


def test_qt_draft_stream_retirement_and_recovery(tmp_path, monkeypatch):
    qt = pytest.importorskip("PySide6.QtCore")
    from desktop.molsyssketcher_desktop import _draft_provider as provider

    app = qt.QCoreApplication.instance() or qt.QCoreApplication([])
    worker = tmp_path / "draft.py"
    worker.write_text(
        "import base64,json,os,sys,time\n"
        "for line in sys.stdin.buffer:\n"
        "    key=base64.b64decode(line).decode()\n"
        "    if key=='crash': sys.exit(1)\n"
        "    if key=='stall': time.sleep(30)\n"
        "    if key=='bad': print('{',flush=True); continue\n"
        "    if key=='large': print('a'*2000001,flush=True); continue\n"
        "    if key=='extra': print('{}\\n{}',flush=True); continue\n"
        "    if key=='failure': print(json.dumps(dict(status='failed',code='MSS-RDKIT-MALFORMED')),flush=True); continue\n"
        "    print(json.dumps(dict(kind='molecular-draft-result',revision='other' if key=='wrong' else key,pid=os.getpid())),flush=True)\n"
    )
    bridge = provider.WorkspaceProvider(None, worker, None, draft_stream=True)
    replies = []
    bridge.prepared.connect(lambda key, text: replies.append((key, json.loads(text))))

    def wait(condition):
        until = time.monotonic() + 4
        while not condition() and time.monotonic() < until:
            app.processEvents()
            time.sleep(0.005)
        assert condition()

    def submit(key):
        bridge.submit(key, key)
        wait(lambda: bool(replies))
        received, payload = replies.pop(0)
        assert received == key and not replies and bridge.process is None
        return payload

    try:
        first = submit("first")["pid"]
        assert submit("failure")["code"] == "MSS-RDKIT-MALFORMED"
        for i in range(2, provider.DRAFT_BATCH):
            assert submit(str(i))["pid"] == first
        assert bridge._draft is None
        assert submit("next")["pid"] != first
        for key in ("bad", "wrong", "extra", "large", "crash"):
            before = submit("before")["pid"]
            assert submit(key)["code"] == "provider-failed"
            assert bridge._draft is None and submit("after")["pid"] != before
        before = submit("retire")["pid"]
        bridge.submit("stall", "stall")
        bridge.cancel("stall")
        assert not replies and submit("recovered")["pid"] != before
        monkeypatch.setattr(provider, "DEADLINE_MS", 80)
        assert submit("stall")["code"] == "provider-timeout"
        monkeypatch.setattr(provider, "DEADLINE_MS", 10000)
        monkeypatch.setattr(provider, "DRAFT_IDLE_MS", 60)
        before = submit("idle")["pid"]
        wait(lambda: bridge._draft is None)
        assert submit("live")["pid"] != before
        bridge.stop()
        assert bridge._draft is None and bridge.process is None and not replies
    finally:
        _retire(qt, bridge)
