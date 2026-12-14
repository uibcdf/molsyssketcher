"""Read one trusted H5MSM from stdin. The host owns the deadline and temporary directory."""

import json
import os
import resource
import sys


def _bound(limit, value):
    soft, hard = resource.getrlimit(limit)
    cap = min(x for x in (soft, hard, value) if x != resource.RLIM_INFINITY)
    resource.setrlimit(limit, (cap, cap))


def _refuse(code):
    print(json.dumps({"status": "failed", "code": code}))
    return 2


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
        payload = sys.stdin.buffer.read(H5MSM_FILE_LIMIT + 1)
        catalogue = inspect_h5msm(payload, {})
    except AdapterError as error:
        return _refuse(error.code)
    except ImportError:
        return _refuse("MSS-MSM-MISSING")
    print(json.dumps(catalogue, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
