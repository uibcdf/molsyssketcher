"""Prepare bounded requests through an explicit file or structured stdio route."""

import argparse
import base64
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


INPUT_BYTES = 1_000_000
OUTPUT_BYTES = 2_000_000
DRAFT_BATCH = 16
FRAME_BYTES = 4 * ((INPUT_BYTES + 2) // 3)


def _decode(raw):
    if len(raw) > INPUT_BYTES:
        raise ArgumentError(reason="request-file byte limit exceeded")
    try:
        return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_unique_members)
    except (ValueError, RecursionError) as error:
        raise ArgumentError(reason="malformed request JSON") from error


def _draft_stream():
    """One private worker, one independent draft per bounded line.

    Base64 preserves original bytes, including repeated fields and embedded
    whitespace. The host sends the next request only after the previous reply.
    """
    from .draft import prepare_draft

    for _ in range(DRAFT_BATCH):
        frame = sys.stdin.buffer.readline(FRAME_BYTES + 2)
        if not frame:
            return 0
        if len(frame) > FRAME_BYTES + 1 or not frame.endswith(b"\n"):
            return 2
        try:
            raw = base64.b64decode(frame[:-1], validate=True)
            result = prepare_draft(_decode(raw))
            reply = json.dumps(result, ensure_ascii=True, allow_nan=False).encode("ascii")
        except (ValueError, AdapterError, RecursionError) as error:
            code = getattr(error, "code", "MSS-RDKIT-ARGUMENT")
            reply = json.dumps({"status": "failed", "code": code}).encode("ascii")
        if len(reply) >= OUTPUT_BYTES:
            return 2
        sys.stdout.buffer.write(reply + b"\n")
        sys.stdout.buffer.flush()
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("request", type=Path, nargs="?")
    parser.add_argument("output", type=Path, nargs="?")
    route = parser.add_mutually_exclusive_group()
    route.add_argument("--stdio", action="store_true", help="receive one source request from stdin")
    route.add_argument(
        "--draft-stdio", action="store_true", help="receive one molecular draft request from stdin"
    )
    route.add_argument("--draft-stream", action="store_true", help="receive a bounded draft batch")
    options = parser.parse_args()
    stdio = options.stdio or options.draft_stdio or options.draft_stream
    if (stdio and (options.request or options.output)) or (
        not stdio and (not options.request or not options.output)
    ):
        parser.error("supply a stdio route or both file paths")
    if options.draft_stream:
        return _draft_stream()
    try:
        if stdio:
            raw = sys.stdin.buffer.read(INPUT_BYTES + 1)
        else:
            with options.request.open("rb") as stream:
                raw = stream.read(INPUT_BYTES + 1)
        request = _decode(raw)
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
