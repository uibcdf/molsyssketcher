"""Measure a finite draft through fresh workers and a separate in-process control."""

import argparse
import json
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from time import monotonic_ns


def _probe(start, entered):
    from devtools.rdkit_adapter.draft import prepare_draft

    imported = monotonic_ns()
    payload = sys.stdin.buffer.read()
    result = []
    for _ in range(4):
        before = monotonic_ns()
        request = json.loads(payload)
        decoded = monotonic_ns()
        prepared = prepare_draft(request)
        completed = monotonic_ns()
        data = json.dumps(prepared, ensure_ascii=True, allow_nan=False).encode()
        encoded = monotonic_ns()
        result.append(
            {
                "decodeNs": decoded - before,
                "prepareNs": completed - decoded,
                "encodeNs": encoded - completed,
                "sha256": sha256(data).hexdigest(),
            }
        )
    print(
        json.dumps({"startupNs": entered - start, "importsNs": imported - entered, "calls": result})
    )


def measure(owner, worker):
    snapshot = json.loads(owner.read_text())
    if snapshot["kind"] != "validated-molecular-draft":
        raise ValueError("Use a validated draft from the profile receiver.")
    request = {k: snapshot[k] for k in ("schemaVersion", "revision", "source", "graph")}
    request["kind"] = "molecular-draft-request"
    data = json.dumps(request, ensure_ascii=True, allow_nan=False).encode()
    source = [sys.executable, "-B", "-m", "devtools.rdkit_adapter", "--draft-stdio"]
    archive = [sys.executable, "-I", "-B", str(worker), "--draft-stdio"]
    runs = {}
    hashes = set()
    for label, args in (("source", source), ("archive", archive)):
        runs[label] = []
        for _ in range(3):
            start = monotonic_ns()
            reply = subprocess.run(args, input=data, capture_output=True, timeout=10, check=True)
            elapsed = monotonic_ns() - start
            result = json.loads(reply.stdout)
            if (
                result["graph"] != snapshot["graph"]
                or result["exports"] != snapshot["exports"]
                or result["revision"] != snapshot["revision"]
                or result["provider"] != snapshot["provider"]
            ):
                raise ValueError("The worker changed the validated request.")
            hashes.add(sha256(reply.stdout.rstrip(b"\n")).hexdigest())
            runs[label].append(elapsed)
    code = (
        "from time import monotonic_ns; entered=monotonic_ns(); import sys; "
        "from devtools.profile_draft_worker import _probe; _probe(int(sys.argv[1]), entered)"
    )
    probe = subprocess.run(
        [sys.executable, "-B", "-c", code, str(monotonic_ns())],
        input=data,
        capture_output=True,
        timeout=10,
        check=True,
    )
    phases = json.loads(probe.stdout)
    hashes.update(item["sha256"] for item in phases["calls"])
    if len(hashes) != 1:
        raise ValueError("The fresh and repeated preparations disagree.")
    return {
        "requestSha256": sha256(data).hexdigest(),
        "workerSha256": sha256(worker.read_bytes()).hexdigest(),
        "resultSha256": hashes.pop(),
        "freshProcessNs": runs,
        "inProcessControl": phases,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("owner", type=Path)
    parser.add_argument("worker", type=Path)
    args = parser.parse_args()
    print(json.dumps(measure(args.owner, args.worker), indent=2))
