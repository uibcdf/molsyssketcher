"""Receive the private worker outside the source checkout using its stdio CLI."""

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

    for invocation, received, code in (
        (worker_command, b"{", "MSS-RDKIT-ARGUMENT"),
        ([sys.executable, "-I", "-B", "-S", str(relocated), "--stdio"], body, "MSS-RDKIT-MISSING"),
    ):
        failure = subprocess.run(invocation, cwd=tmp_path, input=received, capture_output=True)
        assert failure.returncode == 2
        assert json.loads(failure.stdout) == {"status": "failed", "code": code}
