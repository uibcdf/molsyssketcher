"""Read one trusted H5MSM from stdin. The host owns the deadline and temporary directory."""

import json
import os
import resource
import sys

from devtools._owner_json import read_owner_json


def _bound(limit, value):
    soft, hard = resource.getrlimit(limit)
    cap = min(x for x in (soft, hard, value) if x != resource.RLIM_INFINITY)
    resource.setrlimit(limit, (cap, cap))


def _refuse(code):
    print(json.dumps({"status": "failed", "code": code}))
    return 2


def _structure_request(stream):
    # The request is separate from the unmodified H5MSM bytes and their digest.
    header = stream.readline(4096)
    if not header.endswith(b"\n"):
        raise ValueError("Missing bounded structure request")
    request = read_owner_json(header.decode("utf-8"))
    if type(request) is dict and set(request) == {"analysis", "presence"}:
        return request
    if type(request) is not dict or set(request) not in (
        {"analysis", "offset", "pageOffset"},
        {"analysis", "offset", "targets"},
        {"analysis", "offset", "target", "preparation"},
        {"analysis", "offset", "viewer", "preparation"},
    ):
        raise ValueError("Invalid structure request")
    return request | {"limit": 1, "resolve": True}


def main():
    # Limit native allocations as well as the encoded input. Never raise a host limit.
    _bound(resource.RLIMIT_AS, 1536 * 1024**2)
    _bound(resource.RLIMIT_CORE, 0)
    for key in (
        "OMP_NUM_THREADS",
        "OPENBLAS_NUM_THREADS",
        "MKL_NUM_THREADS",
        "NUMBA_NUM_THREADS",
        "NUMEXPR_NUM_THREADS",
    ):
        os.environ[key] = "1"
    try:
        from devtools.molsysmt_adapter._private.arguments import H5MSM_FILE_LIMIT
        from devtools.molsysmt_adapter._private.smonitor import AdapterError
        from devtools.molsysmt_adapter.system_inventory import inspect_h5msm
    except ImportError:
        return _refuse("MSS-MSM-MISSING")
    try:
        request = _structure_request(sys.stdin.buffer) if sys.argv[1:] == ["--structure"] else {}
    except (ValueError, RecursionError):
        return _refuse("MSS-MSM-ARGUMENT")
    try:
        payload = sys.stdin.buffer.read(H5MSM_FILE_LIMIT + 1)
        catalogue = inspect_h5msm(payload, request)
    except AdapterError as error:
        return _refuse(error.code)
    except ImportError:
        return _refuse("MSS-MSM-MISSING")
    print(json.dumps(catalogue, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
