"""Bind MolSysMT temporal presence to complete native occurrence and role identities."""

from .smonitor import ArgumentError, CorrespondenceError, UnsupportedProfileError

OCCURRENCE_LIMIT = 256
RELATION_LIMIT = 256


def _rows(result, window, weights):
    import numpy as np

    from ..projection import _json

    structures = window["structures"]
    expected = {
        "source_id": window["sourceId"],
        "method": window["method"],
        "parameters": window["parameters"],
        "software": window["software"],
        "measure_units": window["measureUnits"],
        "evaluation_scope": window["evaluationScope"],
        "structure_indices": [s["index"] for s in structures],
        "structure_source_indices": [s["sourceIndex"] for s in structures],
        "evaluated_structure_indices": [
            s["index"] for s in structures if s["coverage"] != "unevaluated"
        ],
        "weights": [1 if weights is None else weights[s["index"]] for s in structures],
        "offset": 0,
        "n_unprojectable_occurrences": 0,
    }
    if result["next_offset"] is not None or result["total"] > RELATION_LIMIT:
        raise UnsupportedProfileError(reason="incomplete temporal relation catalogue")
    if _json({k: result[k] for k in expected}, np) != _json(expected, np):
        raise CorrespondenceError()
    rows = {}
    for row in result["rows"]:
        (index,) = row["relation_indices"]
        rows[index] = row
    if len(rows) != result["total"] or len(rows) != len(result["rows"]):
        raise CorrespondenceError()
    return rows


def _fraction(row, result):
    return {key: row[key] for key in ("numerator", "fraction")} | {
        "denominator": result["denominator"]
    }


def read_presence(native, window, sample):
    """Present both owner reductions. Only the owner calculates presence fractions."""
    scope = window["evaluationScope"]
    if (
        scope["mode"] != "internal"
        or scope["atom_indices"] is None
        or len(scope["atom_indices"]) > 4096
        or not native.source_id
    ):
        raise UnsupportedProfileError(reason="temporal source or evaluation scope")
    frames = window["attachment"]["frames"]
    structures = window["structures"]
    states = {
        frame["chemicalStateIndex"]
        for frame, row in zip(frames, structures, strict=True)
        if row["coverage"] != "unevaluated"
    }
    if len(states) > 1:
        raise UnsupportedProfileError(reason="different evaluated chemical states")
    indices, weights = sample["indices"], sample["weights"]
    try:
        uniform = native.temporal_presence(indices, limit=RELATION_LIMIT)
        weighted = (
            uniform
            if weights is None
            else native.temporal_presence(indices, weights=weights, limit=RELATION_LIMIT)
        )
    except ValueError as error:
        raise ArgumentError(reason="invalid temporal sample or weight sum") from error
    counts = _rows(uniform, window, None)
    totals = _rows(weighted, window, weights)
    # Keep native catalogue indices, including non-contiguous ones. Parallel
    # occurrences remain separate links to the same relation and structure.
    observed = {}
    rows = []
    for row, weight in zip(structures, weighted["weights"], strict=True):
        if (
            not len(row["relationIndices"])
            == len(row["occurrenceIndices"])
            == row["occurrenceCount"]
        ):
            raise CorrespondenceError()
        for index in set(row["relationIndices"].tolist()):
            observed.setdefault(index, []).append(row["index"])
        rows.append(
            {
                "structure_index": row["index"],
                "source_structure_index": row["sourceIndex"],
                "status": {
                    "evaluated": "with_occurrences",
                    "evaluated-empty": "evaluated_empty",
                    "unevaluated": "unevaluated",
                }[row["coverage"]],
                "weight": weight,
                "occurrence_indices": row["occurrenceIndices"],
            }
        )
    if counts.keys() != totals.keys() or counts.keys() != observed.keys():
        raise CorrespondenceError()
    relations = []
    for index, count in counts.items():
        if (
            count["n_present"] != len(observed[index])
            or totals[index]["n_present"] != count["n_present"]
        ):
            raise CorrespondenceError()
        relation = native.relation(index)
        relations.append(
            {
                "relation_index": index,
                "interaction_type": relation["interaction_type"],
                "participants": [
                    {
                        "role": part["role"],
                        "atom_indices": part["atom_indices"],
                        "source_atom_indices": native.atom_source_indices[part["atom_indices"]],
                    }
                    for part in relation["participants"]
                ],
                "presence_structure_indices": observed[index],
                "uniform": _fraction(count, uniform),
                "weighted": _fraction(totals[index], weighted),
            }
        )
    report = {
        "analysis": window["analysis"]["id"],
        "source_id": uniform["source_id"],
        "method": uniform["method"],
        "parameters": uniform["parameters"],
        "software": uniform["software"],
        "units": uniform["measure_units"],
        "requested_structure_indices": indices,
        "evaluated_structure_indices": uniform["evaluated_structure_indices"],
        "evaluation_mode": scope["mode"],
        "evaluated_atom_indices": scope["atom_indices"],
        "structures": rows,
        "relations": relations,
    }
    # A sample with no observed relations still has two owner denominators.
    return {
        "uniformDenominator": uniform["denominator"],
        "weightedDenominator": weighted["denominator"],
        "summary": {
            "schemaVersion": 1,
            "kind": "interaction-temporal-summary",
            "source": window["analysis"],
            "report": report,
        },
    }
