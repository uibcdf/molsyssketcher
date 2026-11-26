"""Keep the Python JSON representation of records that carry provider seals."""

import json


def owner_json_text(record):
    """Encode finite owner records before JavaScript normalizes numeric tokens."""
    return json.dumps(record, separators=(",", ":"), allow_nan=False)
