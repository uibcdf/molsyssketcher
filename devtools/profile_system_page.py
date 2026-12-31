"""Separate cold Python startup, reading and page checks for trusted S12 inputs."""

import json
import subprocess
import sys
from pathlib import Path
from time import monotonic_ns

CASES = (
    "temporal-presence",
    "1iep-cation-pi",
    "1brs-ionic",
    "4g0c-water-bridge",
    "1brs-historical",
)


def _profile(start):
    """Time a single fresh process. Lazy imports count toward their actual operation."""
    entered = monotonic_ns()
    from contextlib import ExitStack
    from unittest.mock import patch

    import molsysmt as msm

    from devtools.molsysmt_adapter import projection, system_inventory

    imported = monotonic_ns()
    request = json.loads(sys.stdin.buffer.readline())
    raw = sys.stdin.buffer.read()
    elapsed = {"read": 0, "measurements": 0, "coordinates": 0}

    # Classify nested intervals once. For instance, loading the coordinate
    # model is a read even when it happens inside the scientific check.
    def measure(module, name, phase):
        operation = getattr(module, name)

        def timed(*args, **kwargs):
            nested = sum(elapsed.values())
            before = monotonic_ns()
            try:
                return operation(*args, **kwargs)
            finally:
                elapsed[phase] += monotonic_ns() - before - (sum(elapsed.values()) - nested)

        return patch.object(module, name, timed)

    with ExitStack() as stack:
        for name in ("read_axis_sizes", "read_layers", "read"):
            stack.enter_context(measure(msm.h5msm, name, "read"))
        stack.enter_context(measure(projection, "verify_quantity_records", "measurements"))
        stack.enter_context(measure(system_inventory, "check_coordinates", "coordinates"))
        before = monotonic_ns()
        result = system_inventory.inspect_h5msm(raw, request)
        duration = monotonic_ns() - before
    window = result["window"]
    page = window["diagram"]["page"]["native"]["page"]
    elapsed.update(
        startup=entered - start,
        imports=imported - entered,
        otherInspection=duration - sum(elapsed.values()),
    )
    if min(elapsed.values()) < 0 or not elapsed["read"] or not elapsed["measurements"]:
        raise RuntimeError("Incomplete first-page timing.")
    return {
        "sha256": result["fileSha256"],
        "occurrences": page["occurrence_indices"],
        "coordinateCheck": window["coordinateCheck"] is not None,
        "reader": result["reader"],
        "ms": {k: round(v / 1e6, 1) for k, v in elapsed.items()},
    }


def profile(directory):
    from devtools.molsysmt_adapter.system_inventory import inspect_h5msm

    rows = []
    for case in CASES:
        raw = (directory / (case + ".h5msm")).read_bytes()
        inventory = inspect_h5msm(raw, {})
        ref = inventory["analyses"][0]["analysis"]
        request = dict(analysis=ref, offset=0, limit=1, pageOffset=0, resolve=True)
        data = json.dumps(request).encode() + b"\n" + raw
        response = subprocess.run(
            [
                sys.executable,
                "-B",
                "-m",
                "devtools.profile_system_page",
                "--child",
                str(monotonic_ns()),
            ],
            input=data,
            stdout=subprocess.PIPE,
            check=True,
            timeout=30,
        )
        result = json.loads(response.stdout)
        if result["sha256"] != inventory["fileSha256"]:
            raise RuntimeError("First-page source changed.")
        rows.append({"name": case, **result})
    return rows


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--child":
        print(json.dumps(_profile(int(sys.argv[2]))))
    elif len(sys.argv) == 2:
        print(json.dumps(profile(Path(sys.argv[1])), indent=2))
    else:
        raise SystemExit("Provide the S12 input directory.")
