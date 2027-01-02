"""Receive the private worker outside the source checkout using its stdio CLI."""

import base64
import json
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
BUILDER = ROOT / "devtools/stage-rdkit-worker.py"


def test_relocated_worker_is_reproducible_and_receives_exact_native_bts(tmp_path):
    staged, relocated = (tmp_path / name for name in ("source.pyz", "relocated.pyz"))
    command = [sys.executable, str(BUILDER)]
    first = subprocess.run([*command, str(staged)], check=True, capture_output=True)
    second = subprocess.run([*command, str(relocated)], check=True, capture_output=True)
    duplicate = subprocess.run([*command, str(relocated)], capture_output=True)
    assert duplicate.returncode != 0
    assert first.stdout == second.stdout and staged.read_bytes() == relocated.read_bytes()
    manifest = json.loads(first.stdout)
    assert manifest["archiveSha256"] == sha256(relocated.read_bytes()).hexdigest()
    with ZipFile(relocated) as worker:
        assert {
            item.filename: sha256(worker.read(item)).hexdigest()
            for item in worker.infolist()
            if not item.is_dir()
        } == manifest["files"]

    request = json.loads((ROOT / "examples/data/bts-request.json").read_text())
    payload = {
        "schemaVersion": 1,
        "kind": "molecular-preparation-request",
        "documentId": request["documentId"],
        "context": request["context"],
        "original": {"format": "smiles", "data": request["smiles"], "source": request["source"]},
    }
    body = json.dumps(payload).encode()
    source = subprocess.run(
        [sys.executable, "-m", "devtools.rdkit_adapter", "--stdio"],
        cwd=ROOT,
        input=body,
        capture_output=True,
        check=True,
    )
    worker_command = [sys.executable, "-I", "-B", str(relocated), "--stdio"]
    result = subprocess.run(
        worker_command, cwd=tmp_path, input=body, capture_output=True, check=True
    )
    assert result.stdout == source.stdout
    prepared = json.loads(result.stdout)["document"]
    assert (len(prepared["atoms"]), len(prepared["bonds"])) == (17, 18)
    assert prepared["original"] == payload["original"] and prepared["context"] == payload["context"]

    oversized_integer = (
        b'{"schemaVersion":' + b"9" * (sys.int_info.default_max_str_digits + 1) + b"}"
    )
    for invocation, received, code in (
        (worker_command, b"{", "MSS-RDKIT-ARGUMENT"),
        (worker_command, oversized_integer, "MSS-RDKIT-ARGUMENT"),
        ([sys.executable, "-I", "-B", "-S", str(relocated), "--stdio"], body, "MSS-RDKIT-MISSING"),
    ):
        failure = subprocess.run(invocation, cwd=tmp_path, input=received, capture_output=True)
        assert failure.returncode == 2
        assert json.loads(failure.stdout) == {"status": "failed", "code": code}

    invalid_request = tmp_path / "invalid.json"
    invalid_request.write_bytes(oversized_integer)
    output = tmp_path / "accepted.json"
    output.write_bytes(result.stdout)
    failure = subprocess.run(
        [sys.executable, "-I", "-B", str(relocated), str(invalid_request), str(output)],
        cwd=tmp_path,
        capture_output=True,
    )
    assert failure.returncode == 2
    assert json.loads(failure.stderr)["code"] == "MSS-RDKIT-ARGUMENT"
    assert output.read_bytes() == result.stdout


def test_worker_rejects_ambiguous_or_invalid_json_before_writing_output(tmp_path):
    archive = tmp_path / "worker.pyz"
    subprocess.run([sys.executable, str(BUILDER), str(archive)], check=True, capture_output=True)
    run = [sys.executable, "-I", "-B", str(archive)]
    specimen = json.loads((ROOT / "examples/data/bts-request.json").read_bytes())
    payload = {
        "schemaVersion": 1,
        "kind": "molecular-preparation-request",
        "documentId": specimen["documentId"],
        "context": specimen["context"],
        "original": {"format": "smiles", "data": specimen["smiles"], "source": specimen["source"]},
    }
    payload["context"]["structure"] = "copia λ 🧪"
    text = json.dumps(payload, ensure_ascii=False)
    valid = subprocess.run(
        [*run, "--stdio"],
        cwd=tmp_path,
        input=text.encode("utf-8-sig"),
        check=True,
        capture_output=True,
    )
    prepared = json.loads(valid.stdout)["document"]
    assert prepared["original"] == payload["original"] and prepared["context"] == payload["context"]
    payload["context"]["structure"] = "\ud800"
    invalid_inputs = (
        ('{"documentId":"ambiguous",' + text[1:]).encode(),
        text.replace('"data":', '"d\\u0061ta":"CC","data":', 1).encode(),
        text.encode("utf-16"),
        text.encode("utf-32"),
        json.dumps(payload).encode(),
    )
    for index, content in enumerate(invalid_inputs):
        stdio = subprocess.run([*run, "--stdio"], cwd=tmp_path, input=content, capture_output=True)
        assert stdio.returncode == 2
        assert json.loads(stdio.stdout) == {"status": "failed", "code": "MSS-RDKIT-ARGUMENT"}
        request = tmp_path / f"request-{index}.json"
        output = tmp_path / f"result-{index}.json"
        request.write_bytes(content)
        file = subprocess.run([*run, str(request), str(output)], cwd=tmp_path, capture_output=True)
        assert file.returncode == 2 and not output.exists()
        assert json.loads(file.stderr.splitlines()[-1])["code"] == "MSS-RDKIT-ARGUMENT"


def test_draft_stream_reuses_only_the_process(tmp_path):
    """Compare unrelated, malformed and repeated drafts with fresh native workers."""
    archive = tmp_path / "draft.pyz"
    subprocess.run(
        [sys.executable, str(BUILDER), "--draft", str(archive)], check=True, capture_output=True
    )
    command = [sys.executable, "-I", "-B", str(archive)]
    source = json.loads((ROOT / "tests/data/editor-experiment.json").read_text())["source"]
    request = {
        "schemaVersion": 1,
        "kind": "molecular-draft-request",
        "revision": "first",
        "source": {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": source["id"],
            "original": source["original"],
            "context": source["context"],
        },
        "graph": None,
    }

    def run(mode, data):
        return subprocess.run(
            [*command, mode], cwd=tmp_path, input=data, capture_output=True, timeout=15
        )

    first = json.dumps(request, indent=2).encode()
    opened = json.loads(run("--draft-stdio", first).stdout)
    request["graph"] = opened["graph"]
    request["revision"] = "validated"
    edit = json.dumps(request).encode()
    request["source"]["original"]["data"] = "CCN"
    request["revision"] = "unrelated"
    request["graph"] = None
    other = json.dumps(request).encode()
    invalid = [b'{"revision":"a","revision":"b"}', b"\xff", b"{"]
    payloads = [first, edit, *invalid, other, edit]
    batch = b"".join(base64.b64encode(item) + b"\n" for item in payloads)
    received = run("--draft-stream", batch)
    assert received.returncode == 0
    assert received.stdout.splitlines() == [
        run("--draft-stdio", data).stdout.rstrip(b"\n") for data in payloads
    ]
    assert all(
        json.loads(row)["code"] == "MSS-RDKIT-ARGUMENT" for row in received.stdout.splitlines()[2:5]
    )
    assert run("--draft-stream", b"AA==\n" * 17).stdout.count(b"\n") == 16
    assert run("--draft-stream", b"AA==").returncode == 2
    assert run("--draft-stream", b"A" * 1_333_337 + b"\n").returncode == 2
    oversized = base64.b64encode(b" " * 1_000_001) + b"\n"
    assert json.loads(run("--draft-stream", oversized).stdout)["code"] == "MSS-RDKIT-ARGUMENT"
