"""Compare fresh and reused draft workers using the actual host profile files."""

import argparse
import base64
import json
import subprocess
import sys
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from time import monotonic_ns


def cases(directory):
    for name in ("nitrogen", "F", "Cl", "Br", "I", "source-halogen"):
        file = json.loads((directory / f"{name}.json").read_text())
        source = file.get("workspace", file)["molecular"]["document"]
        request = {
            "kind": "molecular-draft-request",
            "revision": f"control-{name}",
            "schemaVersion": file["schemaVersion"],
            "source": {
                "schemaVersion": 1,
                "kind": "molecular-preparation-request",
                "documentId": source["id"],
                "original": source["original"],
                "context": source["context"],
            },
            "graph": file["draft"]["graph"],
        }
        if name in {"nitrogen", "source-halogen"}:
            yield f"{name}-opening", {**request, "graph": None}, None
        yield name, request, None
        if name == "F":
            changed = deepcopy(request)
            changed["revision"] = "control-foreign-identity"
            changed["graph"]["atoms"][-1]["id"] = "atom:99"
            changed["graph"]["bonds"][-1]["atoms"][-1] = "atom:99"
            yield "foreign-identity", changed, "MSS-RDKIT-UNSUPPORTED"
        if name == "Cl":
            yield (
                "stereo",
                {
                    **request,
                    "schemaVersion": 1,
                    "revision": "control-stereo",
                    "graph": None,
                    "source": {
                        **request["source"],
                        "original": {**source["original"], "data": "C/C=C/C"},
                    },
                },
                "MSS-RDKIT-DRAFT-STEREO",
            )


def compare(directory, worker):
    command = [sys.executable, "-I", "-B", str(worker)]
    inputs = list(cases(directory))
    inputs.append(inputs[1])
    trace = []
    frames = []
    expected = []
    for name, request, failure in inputs:
        data = json.dumps(request, ensure_ascii=True).encode()
        start = monotonic_ns()
        run = subprocess.run(
            [*command, "--draft-stdio"], input=data, capture_output=True, timeout=10
        )
        elapsed = monotonic_ns() - start
        result = json.loads(run.stdout)
        if failure:
            if run.returncode != 2 or result != {"status": "failed", "code": failure}:
                raise ValueError(f"Unexpected refusal for {name}")
        elif (
            run.returncode
            or result["revision"] != request["revision"]
            or (request["graph"] is not None and result["graph"] != request["graph"])
            or (result["exports"] is None) != (request["graph"] is None)
        ):
            raise ValueError(f"Invalid fresh result for {name}")
        expected.append(run.stdout)
        frames.append(base64.b64encode(data) + b"\n")
        trace.append(
            {
                "case": name,
                "requestSha256": sha256(data).hexdigest(),
                "replySha256": sha256(run.stdout).hexdigest(),
                "freshNs": elapsed,
                "failure": failure,
            }
        )
    elapsed_ns = {}
    for route, args in (
        ("source", [sys.executable, "-B", "-m", "devtools.rdkit_adapter"]),
        ("archive", command),
    ):
        start = monotonic_ns()
        batch = subprocess.run(
            [*args, "--draft-stream"],
            input=b"".join(frames),
            capture_output=True,
            timeout=10,
            check=True,
        )
        duration = monotonic_ns() - start
        if batch.stdout != b"".join(expected):
            raise ValueError(f"The {route} stream diverged from the fresh worker")
        elapsed_ns[route] = duration
    return {
        "workerSha256": sha256(worker.read_bytes()).hexdigest(),
        "cases": trace,
        "sourceBatchNs": elapsed_ns["source"],
        "archiveBatchNs": elapsed_ns["archive"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("worker", type=Path)
    args = parser.parse_args()
    print(json.dumps(compare(args.directory, args.worker), indent=2))
