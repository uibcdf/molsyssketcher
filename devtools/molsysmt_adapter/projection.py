"""Receive an existing native result; never classify or calculate an interaction."""

import json
from functools import cache

from argdigest import arg_digest
from depdigest import check_dependency
from smonitor import METADATA_ONLY, signal

from devtools._owner_json import owner_json_text

from ._private.arguments import NATIVE_ATOM_LIMIT
from ._private.profiles import check_declared_limits, check_measurement_domain, physical_fields
from ._private.smonitor import (
    CorrespondenceError,
    MissingProviderError,
    ProviderError,
    QuantityError,
    UnsupportedProfileError,
)

INTEGER_LIMIT = 2**53


def _json(value, np):
    if isinstance(value, np.ndarray):
        return _json(value.tolist(), np)
    if isinstance(value, np.generic):
        return _json(value.item(), np)
    if type(value) is dict:
        return {key: _json(item, np) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json(item, np) for item in value]
    if value is None or type(value) in (str, bool, int, float):
        if type(value) is int and abs(value) >= INTEGER_LIMIT:
            raise UnsupportedProfileError(reason="integers outside exact JavaScript range")
        return value
    raise UnsupportedProfileError(reason="non-JSON native metadata")


@cache
def _integer_lengths_round_once():
    """Check PyUnitWizard #95 once, including editable installs with older version metadata."""
    import pyunitwizard as puw

    probe = puw.quantity([250], "pm", form="pint", parser="pint")
    return puw.get_value(probe, to_unit="nm")[0] == 0.25


def _numeric_column(quantity, values, unit):
    """Keep the original magnitude when the provider supports its numeric type."""
    import numpy as np
    import pyunitwizard as puw

    array = np.asarray(values)
    if array.dtype.kind not in "iuf" or array.ndim != 1:
        raise ValueError("physical column type")
    if ((array <= -INTEGER_LIMIT) | (array >= INTEGER_LIMIT)).any():
        raise ValueError("physical column outside exact integer range")
    if array.dtype == np.float64 or (
        unit == "nm" and array.dtype.kind in "iu" and _integer_lengths_round_once()
    ):
        return quantity
    # Older Pint readers need a binary64 column for the same cutoff decision.
    return puw.change_value(quantity, array.astype(np.float64, copy=False))


@signal(tags=["molsyssketcher", "molsysmt", "quantities"], capture_policy=METADATA_ONLY)
@arg_digest(config="devtools.molsysmt_adapter._argdigest", capture_policy=METADATA_ONLY)
def verify_quantity_records(page, records):
    """Check each sealed scalar, its physical domain and supported declared limits."""
    import numpy as np
    import pyunitwizard as puw

    try:
        units = physical_fields(page["method"], page["parameters"])
        if (
            set(page["measurements"]) != set(units)
            or set(page["measure_units"]) != set(units)
            or set(records) != set(units)
        ):
            raise ValueError("physical column contract")
        columns = {}
        for name, unit in units.items():
            values = page["measurements"][name]
            # A mixed JSON list can lose an integer during the first NumPy conversion.
            if isinstance(values, (list, tuple)) and any(
                type(v) not in (int, float) or abs(v) >= INTEGER_LIMIT for v in values
            ):
                raise ValueError("physical column type or range")
            record = puw.QuantityRecord.from_dict(records[name])
            dimensionality = puw.get_dimensionality(puw.unit(unit, form="pint", parser="pint"))
            # Verify field and dimension in the sealed unit. Convert both
            # columns through the same PyUnitWizard path: converting only
            # the record via Pint can round 1 pm differently from the page.
            verified = record.to_quantity(field=name, dimensionality=dimensionality, form="pint")
            native = puw.quantity(values, page["measure_units"][name], form="pint", parser="pint")
            if puw.has_unit(native, record.unit) and not np.array_equal(values, record.values):
                raise ValueError("original physical column correspondence")
            native = _numeric_column(native, values, unit)
            verified = _numeric_column(verified, record.values, unit)
            expected = np.asarray(puw.get_value(native, to_unit=unit))
            observed = np.asarray(puw.get_value(verified, to_unit=unit))
            if (
                expected.shape != (len(page["occurrence_indices"]),)
                or expected.shape != observed.shape
                or expected.dtype.kind not in "iuf"
                or observed.dtype.kind not in "iuf"
                or not np.array_equal(expected, observed)
                or not np.all(np.isfinite(observed))
            ):
                raise ValueError("physical column correspondence")
            check_measurement_domain(name, unit, observed, native, verified)
            columns[name] = (observed, native, verified)
        check_declared_limits(page["method"], page["parameters"], columns)
    except QuantityError:
        raise
    except Exception as error:
        raise QuantityError() from error


def _page_records(page, units):
    """Apply the same record and limit checks to native pages and sampled occurrences."""
    import pyunitwizard as puw

    records = {}
    try:
        if set(page["measurements"]) != set(units) or set(page["measure_units"]) != set(units):
            raise ValueError("physical columns")
        for name, values in page["measurements"].items():
            records[name] = puw.QuantityRecord.from_quantity(
                puw.quantity(values, page["measure_units"][name], form="pint"), field=name
            ).to_dict()
        verify_quantity_records(page, records)
    except QuantityError:
        raise
    except Exception as error:
        raise QuantityError() from error
    return records


@signal(tags=["molsyssketcher", "molsysmt", "inspection"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.molsysmt_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"request": {"kind": "molsyssketcher_molsysmt", "rules": ["request"]}},
)
def project_interactions(analysis, request):
    """Project one frame/page with caller-declared exact parent and source bindings.

    MolSysMT owns calculation/query/page semantics. The caller owns correspondence
    authority and analysis identity. Native source maps do not authenticate origin.
    Quantity seals and explicit physical-unit handshakes are received in Python;
    browser retention is opaque until a supported reader profile is received.
    """
    check_dependency(
        "molsysmt",
        caller="molsyssketcher.molsysmt.project_interactions",
        conda_name="molsysmt",
        conda_channel="uibcdf",
        exception_class=MissingProviderError,
    )
    import molsysmt as msm
    import numpy as np

    if not isinstance(analysis, msm.Interactions) or not callable(
        getattr(analysis, "to_page", None)
    ):
        raise UnsupportedProfileError(reason="the selected native result/page API")
    if (
        not 0 < analysis.n_atoms <= NATIVE_ATOM_LIMIT
        or not 0 < analysis.n_structures <= 4096
        or request["structureIndex"] >= analysis.n_structures
    ):
        raise UnsupportedProfileError(reason="native axis extent")
    query = request.get("query")
    if query is not None and any(i >= analysis.n_atoms for i in query["atomIndices"]):
        raise CorrespondenceError()
    units = physical_fields(analysis.method, analysis.parameters)
    options = {} if query is None else {"atom_indices": query["atomIndices"], "mode": query["mode"]}
    try:
        page = analysis.query(structure_indices=[request["structureIndex"]], **options).to_page(
            offset=request["offset"], limit=request["limit"], max_participant_atoms=2048
        )
    except Exception as error:
        raise ProviderError() from error
    if page.get("schema") != "molsysmt.interactions.page@1":
        raise UnsupportedProfileError(reason="native page schema")
    atoms = request["correspondence"]["atoms"]
    if len({a["index"] for a in atoms}) != len(atoms) or len(
        {(a["parentIndex"], a["atomId"]) for a in atoms}
    ) != len(atoms):
        raise CorrespondenceError()
    by_index = {a["index"]: a for a in atoms}
    for atom in atoms:
        if atom["index"] >= page["n_atoms"] or atom["sourceIndex"] != int(
            page["atom_source_indices"][atom["index"]]
        ):
            raise CorrespondenceError()
    if any(int(index) not in by_index for index in page["participant_atoms"]):
        raise CorrespondenceError()
    frames = request["correspondence"]["frames"]
    if len({f["parentIndex"] for f in frames}) != len(request["document"]["parents"]):
        raise CorrespondenceError()
    if any(f["sourceIndex"] != int(page["structure_source_indices"][f["index"]]) for f in frames):
        raise CorrespondenceError()
    records = _page_records(page, units)
    result = _json(
        {
            "schemaVersion": 1,
            "kind": "interaction-page",
            "document": request["document"],
            "analysis": request["analysis"],
            "structureIndex": request["structureIndex"],
            **({"query": query} if query is not None else {}),
            "correspondence": request["correspondence"],
            "native": {
                "page": page,
                "evaluationScope": analysis.evaluation_scope,
                "quantityRecords": records,
                "quantityRecordsText": owner_json_text(records),
            },
            "reader": {
                "name": "MolSysMT",
                "version": msm.__version__,
                "quantityVerification": "python-only",
            },
        },
        np,
    )
    encoded = json.dumps(result, allow_nan=False)
    if len(encoded) > 1_000_000:
        raise UnsupportedProfileError(reason="serialized inspection payload extent")
    return result


def project_pair_diagram(
    analysis, ref, identifier, frame, parents, contexts, bindings, *, limit, offset=0
):
    """Compose one bounded interface window from an existing owner-native analysis."""
    projected = project_interactions(
        analysis,
        {
            "analysis": ref,
            "structureIndex": frame,
            "limit": limit,
            "offset": offset,
            "document": {
                "schemaVersion": 1,
                "kind": "interaction-document",
                "id": identifier,
                "mode": "interface-centered",
                "parents": contexts,
                "analyses": [{"result": ref, "parents": contexts}],
            },
            "correspondence": {
                "authority": "caller-declared@1",
                "atoms": bindings,
                "frames": [
                    {
                        "parentIndex": i,
                        "index": frame,
                        "sourceIndex": int(analysis.structure_source_indices[frame]),
                        "structure": context["structure"],
                    }
                    for i, context in enumerate(contexts)
                ],
            },
        },
    )
    return {
        "schemaVersion": 2 if any("summary" in parent for parent in parents) else 1,
        "kind": "interaction-diagram",
        "id": identifier,
        "page": projected,
        "parents": parents,
        "composition": {
            "mode": "interface-centered",
            "left": [0],
            "right": [1],
            "mediators": [],
        },
        "groups": [],
    }
