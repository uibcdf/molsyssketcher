"""Verify one bounded interaction page in a trusted Python example host."""

import json
import sys

from ._private.smonitor import MeasurementError
from .projection import verify_quantity_records

MAX_BYTES = 1_000_000


def verify_request(request):
    """Verify against the original record text and the received native columns."""
    if type(request) is not dict or set(request) != {"page", "quantityRecordsText"}:
        raise ValueError("Supply a native page and its original quantity records.")
    text = request["quantityRecordsText"]
    if type(text) is not str or len(text) > MAX_BYTES:
        raise ValueError("Supply bounded original quantity record text.")
    records = json.loads(text)
    if type(records) is not dict:
        raise ValueError("Supply the named quantity records.")
    verify_quantity_records(request["page"], records)


def main():
    try:
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("Verification input exceeds its limit.")
        verify_request(json.loads(raw))
    except MeasurementError as error:
        print(json.dumps({"status": "failed", "code": error.code}))
        return 2
    except Exception:
        print(json.dumps({"status": "failed", "code": "quantity-verification-failed"}))
        return 2
    print(json.dumps({"kind": "interaction-page-verification"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
