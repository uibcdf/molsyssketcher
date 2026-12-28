"""Keep the Python JSON representation of records that carry provider seals."""

import json


def owner_json_text(record):
    """Encode finite owner records before JavaScript normalizes numeric tokens."""
    return json.dumps(record, separators=(",", ":"), allow_nan=False)


def _unique_json_members(pairs):
    members = dict(pairs)
    if len(members) != len(pairs):
        raise ValueError("repeated JSON member")
    return members


def read_owner_json(text):
    """Read a bounded request or embedded record without discarding repeated fields."""
    return json.loads(text, object_pairs_hook=_unique_json_members)
