"""Prepare bounded requests through an explicit file or structured stdio route."""

import argparse
import json
import sys
from pathlib import Path

from . import prepare_smiles, prepare_source
from ._private.smonitor import AdapterError, ArgumentError


def _unique_members(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError("repeated JSON member")
    return fields


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("request", type=Path, nargs="?")
    parser.add_argument("output", type=Path, nargs="?")
    route = parser.add_mutually_exclusive_group()
    route.add_argument("--stdio", action="store_true", help="receive one source request from stdin")
    route.add_argument(
        "--draft-stdio", action="store_true", help="receive one molecular draft request from stdin"
    )
    options = parser.parse_args()
    stdio = options.stdio or options.draft_stdio
    if (stdio and (options.request or options.output)) or (
        not stdio and (not options.request or not options.output)
    ):
        parser.error("supply a stdio route or both file paths")
    try:
        if stdio:
            raw = sys.stdin.buffer.read(1_000_001)
        else:
            with options.request.open("rb") as stream:
                raw = stream.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ArgumentError(reason="request-file byte limit exceeded")
        try:
            request = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique_members)
        except (ValueError, RecursionError) as error:
            raise ArgumentError(reason="malformed request JSON") from error
        if options.draft_stdio:
            from .draft import prepare_draft

            result = prepare_draft(request)
        elif options.stdio or (
            isinstance(request, dict) and request.get("kind") == "molecular-preparation-request"
        ):
            result = prepare_source(request)
        else:
            result = prepare_smiles(request)
    except (AdapterError, RecursionError) as error:
        if stdio:
            print(
                json.dumps(
                    {"status": "failed", "code": getattr(error, "code", "MSS-RDKIT-ARGUMENT")}
                )
            )
            return 2
        print(
            json.dumps(
                {
                    "status": "failed",
                    "code": getattr(error, "code", "MSS-RDKIT-ARGUMENT"),
                    "message": str(error)
                    if isinstance(error, AdapterError)
                    else "Malformed request JSON.",
                }
            ),
            file=sys.stderr,
        )
        return 2
    if stdio:
        print(json.dumps(result, ensure_ascii=True, allow_nan=False))
        return 0
    # Exclusive creation preserves an existing artifact on failed/repeated work.
    with options.output.open("x", encoding="utf-8") as stream:
        json.dump(result, stream, ensure_ascii=False, allow_nan=False, indent=2)
        stream.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
