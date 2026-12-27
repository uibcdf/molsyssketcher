import json
import math
from copy import deepcopy
from hashlib import sha256

from argdigest import register_pipeline

from .smonitor import ArgumentError, DraftSnapshotError

NATIVE_ATOM_LIMIT = 8192
NATIVE_STRUCTURE_LIMIT = 4096
H5MSM_FILE_LIMIT = 8 * 1024 * 1024
STRUCTURE_WINDOW_LIMIT = 64
VALIDATED_DRAFT_FILE_LIMIT = 256 * 1024


def identifier(value):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= 256


def integer(value, maximum=9007199254740991):
    return type(value) is int and 0 <= value <= maximum


def reference(value):
    return (
        type(value) is dict
        and set(value) == {"owner", "id", "generation"}
        and all(identifier(v) for v in value.values())
    )


@register_pipeline(kind="molsyssketcher_molsysmt", name="h5msm_file")
def validate_h5msm_file(value, ctx):
    if type(value) is not bytes or not 0 < len(value) <= H5MSM_FILE_LIMIT:
        raise ArgumentError(reason="expected a nonempty H5MSM file up to 8 MiB")
    return value


@register_pipeline(kind="molsyssketcher_molsysmt", name="structure_window")
def validate_structure_window(value, ctx):
    if type(value) is dict and not value:
        return {}
    if type(value) is dict and set(value) == {"analysis", "presence"}:
        sample = value["presence"]
        if (
            not reference(value["analysis"])
            or value["analysis"]["owner"] != "MolSysMT"
            or type(sample) is not dict
            or set(sample) != {"indices", "weights"}
            or type(sample["indices"]) is not list
            or not 1 <= len(sample["indices"]) <= 128
            or not all(integer(i, NATIVE_STRUCTURE_LIMIT - 1) for i in sample["indices"])
            or len(set(sample["indices"])) > STRUCTURE_WINDOW_LIMIT
        ):
            raise ArgumentError(reason="expected a bounded temporal sample")
        weights = sample["weights"]
        if weights is not None and (
            type(weights) is not list
            or not 1 <= len(weights) <= NATIVE_STRUCTURE_LIMIT
            or not all(
                integer(w) or (type(w) is float and math.isfinite(w) and w >= 0) for w in weights
            )
        ):
            raise ArgumentError(reason="expected finite nonnegative local weights")
        return deepcopy(value)
    if (
        type(value) is not dict
        or not {"analysis", "offset", "limit"}.issubset(value)
        or value.keys()
        - {
            "analysis",
            "offset",
            "limit",
            "resolve",
            "preparation",
            "pageOffset",
            "viewer",
            "targets",
            "target",
        }
        or not reference(value["analysis"])
        or value["analysis"]["owner"] != "MolSysMT"
        or not integer(value["offset"], NATIVE_STRUCTURE_LIMIT - 1)
        or not integer(value["limit"], STRUCTURE_WINDOW_LIMIT)
        or not value["limit"]
        or type(value.get("resolve", False)) is not bool
        or len(value.keys() & {"pageOffset", "targets", "target", "viewer"}) > 1
        or (
            "viewer" in value
            and (value["viewer"] is not True or value["limit"] != 1 or "preparation" not in value)
        )
        or (
            ("targets" in value or "target" in value)
            and (
                not value.get("resolve")
                or value["limit"] != 1
                or value.get("targets", True) is not True
            )
        )
        or (
            "target" in value
            and (
                "preparation" not in value
                or type(value["target"]) is not dict
                or set(value["target"]) != {"kind", "index"}
                or value["target"]["kind"] not in ("group", "chain", "molecule")
                or not integer(value["target"]["index"])
            )
        )
        or (
            "pageOffset" in value
            and (
                not value.get("resolve") or value["limit"] != 1 or not integer(value["pageOffset"])
            )
        )
        or (
            "preparation" in value
            and (
                not value.get("resolve")
                or not reference(value["preparation"])
                or value["preparation"]["owner"] != "MolSysMT"
            )
        )
    ):
        raise ArgumentError(reason="expected a MolSysMT analysis and a bounded structure window")
    return deepcopy(value)


def context(value):
    return (
        type(value) is dict
        and set(value) == {"molecule", "chemicalState", "structure", "preparation"}
        and reference(value["molecule"])
        and reference(value["preparation"])
        and identifier(value["chemicalState"])
        and identifier(value["structure"])
    )


def _unique_json_members(pairs):
    members = dict(pairs)
    if len(members) != len(pairs):
        raise ValueError("repeated JSON member")
    return members


@register_pipeline(kind="molsyssketcher_molsysmt", name="validated_draft_file")
def validate_draft_file(value, ctx):
    if type(value) is not bytes or not 0 < len(value) <= VALIDATED_DRAFT_FILE_LIMIT:
        raise DraftSnapshotError(reason="expected a bounded UTF-8 file")
    try:
        snapshot = json.loads(value.decode("utf-8"), object_pairs_hook=_unique_json_members)
    except (ValueError, RecursionError) as error:
        raise DraftSnapshotError(reason="malformed draft JSON") from error
    if (
        type(snapshot) is not dict
        or set(snapshot)
        != {"schemaVersion", "kind", "revision", "source", "graph", "provider", "exports"}
        or type(snapshot["schemaVersion"]) is not int
        or snapshot["schemaVersion"] != 1
        or snapshot["kind"] != "validated-molecular-draft"
        or type(snapshot["graph"]) is not dict
    ):
        raise DraftSnapshotError(reason="expected a version 1 validated molecular draft")
    provider = snapshot["provider"]
    if (
        type(provider) is not dict
        or set(provider) != {"name", "version"}
        or provider["name"] != "RDKit"
        or not identifier(provider["version"])
    ):
        raise DraftSnapshotError(reason="expected a named RDKit validation")
    exports = snapshot["exports"]
    if type(exports) is not dict or set(exports) != {"smiles", "mol"}:
        raise DraftSnapshotError(reason="expected both native chemical exports")
    from devtools.rdkit_adapter._private.arguments import MAX_BLOCK_LENGTH, MAX_SMILES_LENGTH

    for field, limit in (("smiles", MAX_SMILES_LENGTH), ("mol", MAX_BLOCK_LENGTH)):
        text = exports[field]
        if not isinstance(text, str) or not text.strip() or len(text) > limit or "\0" in text:
            raise DraftSnapshotError(reason="invalid native chemical export text")
        try:
            text.encode("utf-8")
        except UnicodeEncodeError as error:
            raise DraftSnapshotError(reason="invalid native chemical export text") from error
    return snapshot, sha256(value).hexdigest()


@register_pipeline(kind="molsyssketcher_molsysmt", name="request")
def validate_request(value, ctx):
    def invalid():
        raise ArgumentError(
            reason="expected exact attributed document, native analysis, one frame, bounded page and explicit correspondences"
        )

    if type(value) is not dict or set(value) - {"query"} != {
        "document",
        "analysis",
        "structureIndex",
        "correspondence",
        "offset",
        "limit",
    }:
        invalid()
    if "query" in value:
        query = value["query"]
        if type(query) is not dict or set(query) != {"mode", "atomIndices"}:
            invalid()
        if query["mode"] not in (
            "involving_selection",
            "within_selection",
            "across_selection_boundary",
        ):
            invalid()
        atoms = query["atomIndices"]
        if (
            type(atoms) is not list
            or len(atoms) > 4096
            or not all(integer(i, NATIVE_ATOM_LIMIT - 1) for i in atoms)
            or len(set(atoms)) != len(atoms)
        ):
            invalid()
    document = value["document"]
    if type(document) is not dict or set(document) != {
        "schemaVersion",
        "kind",
        "id",
        "mode",
        "parents",
        "analyses",
    }:
        invalid()
    if (
        document["schemaVersion"] != 1
        or document["kind"] != "interaction-document"
        or not identifier(document["id"])
        or document["mode"] not in {"ligand-centered", "interface-centered"}
    ):
        invalid()
    parents = document["parents"]
    if (
        type(parents) is not list
        or not 1 <= len(parents) <= 8
        or not all(context(parent) for parent in parents)
    ):
        invalid()
    if (
        not reference(value["analysis"])
        or type(document["analyses"]) is not list
        or not any(
            type(a) is dict
            and set(a) == {"result", "parents"}
            and a["result"] == value["analysis"]
            and a["parents"] == parents
            for a in document["analyses"]
        )
    ):
        invalid()
    if (
        not integer(value["structureIndex"], 4095)
        or not integer(value["offset"])
        or not integer(value["limit"], 256)
    ):
        invalid()
    bindings = value["correspondence"]
    if (
        type(bindings) is not dict
        or set(bindings) != {"authority", "atoms", "frames"}
        or bindings["authority"] != "caller-declared@1"
    ):
        invalid()
    if (
        type(bindings["atoms"]) is not list
        or len(bindings["atoms"]) > 4096
        or type(bindings["frames"]) is not list
        or len(bindings["frames"]) != len(parents)
    ):
        invalid()
    for atom in bindings["atoms"]:
        if (
            type(atom) is not dict
            or set(atom) != {"index", "sourceIndex", "parentIndex", "atomId"}
            or not integer(atom["index"], NATIVE_ATOM_LIMIT - 1)
            or not integer(atom["sourceIndex"])
            or not integer(atom["parentIndex"], len(parents) - 1)
            or not identifier(atom["atomId"])
        ):
            invalid()
    for frame in bindings["frames"]:
        if (
            type(frame) is not dict
            or set(frame) != {"parentIndex", "index", "sourceIndex", "structure"}
            or not integer(frame["parentIndex"], len(parents) - 1)
            or frame["index"] != value["structureIndex"]
            or not integer(frame["sourceIndex"])
            or frame["structure"] != parents[frame["parentIndex"]]["structure"]
        ):
            invalid()
    return deepcopy(value)
