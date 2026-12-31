"""A valid quantity record alone cannot establish the meaning of a measurement."""

import json
from copy import deepcopy
from math import nextafter, pi
from pathlib import Path

import pytest
import pyunitwizard as puw

from devtools._owner_json import owner_json_text
from devtools.molsysmt_adapter._private.profiles import ENERGY_METHOD, ENERGY_PROFILE
from devtools.molsysmt_adapter._private.smonitor import QuantityError
from devtools.molsysmt_adapter.verify_page import verify_request

DATA = Path(__file__).resolve().parents[3] / "tests/data"


def _source(name):
    if name == "energy":
        return {
            "page": {
                "method": ENERGY_METHOD,
                "parameters": dict(
                    zip(("method", "profile", "method_definition"), ENERGY_PROFILE, strict=True)
                ),
                "occurrence_indices": [42],
                "measurements": {},
                "measure_units": {},
            },
            "quantityRecords": {},
        }
    ionic = name in ("observed", "evaluated-empty", "unevaluated")
    file = "molsysmt-interactions" if ionic else "molsysmt-participants"
    cases = json.loads((DATA / (file + ".json")).read_text())["cases"]
    return next(c["projection"]["native"] for c in cases if c["id"] == name)


def _request(name, field, values, unit, record_unit=None, record_values=None):
    native = _source(name)
    page = native["page"]
    page["measurements"][field] = values
    page["measure_units"][field] = unit
    record = puw.QuantityRecord.from_quantity(
        puw.quantity(
            values if record_values is None else record_values,
            record_unit or unit,
            form="pint",
            parser="pint",
        ),
        field=field,
    )
    records = native["quantityRecords"] | {field: record.to_dict()}
    return {"page": page, "quantityRecordsText": owner_json_text(records)}


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize(
    "name,field,values,unit,record_unit,problem",
    [
        ("observed", "distance", [0.3, -0.3], "nm", None, "NEGATIVE-LENGTH"),
        ("observed", "negative_charge", [-1, 1], "e", None, "CHARGE-SIGN"),
        ("observed", "positive_charge", [0, 1], "e", None, "CHARGE-SIGN"),
        ("one-water", "leg_2_donor_acceptor_distance", [-3.0], "angstrom", None, "NEGATIVE-LENGTH"),
        ("rings-parallel", "offset_a", [-1.0], "pm", None, "NEGATIVE-LENGTH"),
        ("rings-edge", "plane_angle", [95], "deg", None, "ANGLE-RANGE"),
        ("hydrogen-bonds", "dha_angle", [180, 181], "degrees", None, "ANGLE-RANGE"),
        ("two-water", "leg_3_hda_angle", [-0.01], "rad", None, "ANGLE-RANGE"),
        ("hydrogen-bonds", "dha_angle", [50.0, 50.0], "percent", None, "ANGLE-UNIT"),
        ("hydrogen-bonds", "dha_angle", [1.0, 1.0], "dimensionless", "rad", "ANGLE-UNIT"),
        ("hydrogen-bonds", "dha_angle", [1.0, 1.0], "rad", "dimensionless", "ANGLE-UNIT"),
        ("rings-empty", "plane_angle", [], "radians", "percent", "ANGLE-UNIT"),
    ],
)
def test_matching_columns_and_fresh_records_can_still_be_invalid(
    policy, name, field, values, unit, record_unit, problem
):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        request = _request(name, field, values, unit, record_unit)
        with pytest.raises(QuantityError) as caught:
            verify_request(request)
        assert caught.value.code == "MSS-MSM-" + problem


@pytest.mark.parametrize("values", [[0.3], [[0.3], [0.3]], [0.3, 0.3, 0.3]])
def test_one_scalar_per_occurrence_even_when_the_record_matches(values):
    with pytest.raises(QuantityError):
        verify_request(_request("observed", "distance", values, "nm"))


def test_an_equal_boolean_is_not_a_numeric_measurement():
    request = _request("observed", "positive_charge", [1, 1], "e")
    request["page"]["measurements"]["positive_charge"][0] = True
    with pytest.raises(QuantityError):
        verify_request(request)


@pytest.mark.parametrize("sign,field", [(1, "positive_charge"), (-1, "negative_charge")])
def test_mixed_columns_keep_the_exact_integer_limit(sign, field):
    def column(first):
        return _request("observed", field, [sign * first, sign * 1.25], "e")

    verify_request(column(2**53 - 1))
    for outside in (2**53, 2**53 + 1):
        with pytest.raises(QuantityError):
            verify_request(column(outside))


def test_record_range_is_checked_before_converting_to_a_smaller_magnitude():
    def request(joules):
        return _request("energy", "potential_energy", [joules / 1000], "kJ/mol", "J/mol", [joules])

    verify_request(request(2.0**52))
    # The page magnitude fits either way. Only the sealed J/mol column is outside.
    with pytest.raises(QuantityError):
        verify_request(request(2.0**53))


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize("reverse", [False, True])
@pytest.mark.parametrize(
    "name,field,pm,nm,problem",
    [
        ("hydrogen-bonds", "hydrogen_acceptor_distance", 249, 0.249, None),
        ("hydrogen-bonds", "hydrogen_acceptor_distance", 250, 0.25, "HYDROGEN"),
        ("hydrogen-bonds", "hydrogen_acceptor_distance", 251, 0.251, "HYDROGEN"),
        ("observed", "distance", 400, 0.4, None),
        ("observed", "distance", 401, 0.401, "IONIC"),
    ],
)
def test_integer_lengths_on_either_side_of_the_record(
    policy, reverse, name, field, pm, nm, problem
):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        page, record = ("pm", [200, pm]), ("nm", [0.2, nm])
        if reverse:
            page, record = record, page
        request = _request(name, field, page[1], page[0], record[0], record[1])
        original = deepcopy(request)
        if problem:
            with pytest.raises(QuantityError) as caught:
                verify_request(request)
            assert caught.value.code == f"MSS-MSM-{problem}-DISTANCE"
        else:
            verify_request(request)
        assert request == original


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
def test_picometers_use_one_conversion_path_without_tolerating_changes(policy):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        request = _request("observed", "distance", [1.0, 900.0], "pm")
        # Both seals match, but the original ionic cutoff is only 0.4 nm.
        with pytest.raises(QuantityError) as caught:
            verify_request(request)
        assert caught.value.code == "MSS-MSM-IONIC-DISTANCE"
        request["page"]["parameters"]["distance_threshold"]["value"] = 0.9
        verify_request(request)
        converted = _request("observed", "distance", [1.0, 900.0], "pm", "nm", [0.001, 0.9])
        converted["page"]["parameters"]["distance_threshold"]["value"] = 0.9
        verify_request(converted)
        request["page"]["measurements"]["distance"][0] = nextafter(1.0, 2.0)
        with pytest.raises(QuantityError):
            verify_request(request)


def test_endpoints_converted_records_empty_pages_and_signed_energy_remain_intact():
    with puw.context(default_form="pint", default_parser="pint", standard_units=["pm", "fs"]):
        for request in [
            _request("observed", "distance", [3.0, 3.0], "angstrom"),
            _request("hydrogen-bonds", "hda_angle", [0, 180], "degrees", "rad", [0.0, pi]),
            _request("hydrogen-bonds", "dha_angle", [180, 180], "degrees", "rad", [pi, pi]),
            _request("rings-edge", "plane_angle", [pi / 2], "radians", "degree", [90.0]),
            _request("rings-empty", "plane_angle", [], "deg"),
            _request("energy", "potential_energy", [-2.5], "kJ/mol"),
        ]:
            original = deepcopy(request)
            verify_request(request)
            assert request == original


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
def test_ionic_limit_honors_only_the_declared_single_float64_step(policy):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        cutoff = 0.4
        near = nextafter(cutoff, 1)
        verify_request(_request("observed", "distance", [cutoff, near], "nm"))
        with pytest.raises(QuantityError) as caught:
            verify_request(_request("observed", "distance", [near, nextafter(near, 1)], "nm"))
        assert caught.value.code == "MSS-MSM-IONIC-DISTANCE"


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
@pytest.mark.parametrize(
    "case,field,values,unit,problem",
    [
        ("hydrogen-bonds", "hydrogen_acceptor_distance", [200, 250], "pm", "DISTANCE"),
        ("hydrogen-bonds", "hydrogen_acceptor_distance", [2e-10, 2.5e-10], "m", "DISTANCE"),
        ("hydrogen-bonds", "dha_angle", [0, 180], "degree", "ANGLE"),
        ("hydrogen-bonds", "dha_angle", [180, 120], "degree", "ANGLE"),
        ("one-water", "leg_2_hydrogen_acceptor_distance", [0.25], "nm", "DISTANCE"),
        ("two-water", "leg_3_dha_angle", [2.0943951023931953], "rad", "ANGLE"),
        ("two-water-reverse", "leg_2_dha_angle", [110], "degrees", "ANGLE"),
        ("two-water-periodic", "leg_1_hydrogen_acceptor_distance", [0.26], "nm", "DISTANCE"),
    ],
)
def test_each_baker_hubbard_leg_uses_strict_limits(policy, case, field, values, unit, problem):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        request = _request(case, field, values, unit)
        with pytest.raises(QuantityError) as caught:
            verify_request(request)
        assert caught.value.code == "MSS-MSM-HYDROGEN-" + problem


def test_strict_boundaries_use_the_original_columns_and_reference_atoms():
    near = nextafter(0.25, 0)
    angle = nextafter(2.0943951023931953, pi)
    verify_request(_request("hydrogen-bonds", "hydrogen_acceptor_distance", [near, near], "nm"))
    verify_request(_request("two-water", "leg_3_dha_angle", [angle], "radians"))
    verify_request(_request("one-water", "leg_2_donor_acceptor_distance", [0.35], "nm"))
    verify_request(_request("one-water", "leg_1_hda_angle", [30], "degrees"))


@pytest.mark.parametrize(
    "case,field,value",
    [
        ("evaluated-empty", "distance_threshold", None),
        ("unevaluated", "distance_threshold", {"value": 0.4, "unit": "ps"}),
        ("observed", "distance_threshold", {"value": True, "unit": "nm"}),
        ("observed", "distance_threshold", {"value": 0, "unit": "nm"}),
        ("observed", "distance_comparison", "strict"),
        ("observed", "cutoff_roundoff", "unbounded"),
        ("hydrogen-bonds", "angle_threshold", {"value": 2, "unit": "dimensionless"}),
        ("hydrogen-bonds", "angle_threshold", {"value": -0.1, "unit": "radians"}),
        ("hydrogen-bonds", "angle_threshold", {"value": pi + 0.1, "unit": "radians"}),
        ("one-water", "geometry_rule_version", "unknown"),
        ("one-water", "comparisons", "inclusive"),
        ("one-water", "distance_reference", "donor_acceptor"),
        ("one-water", "angle_reference", "hydrogen_donor_acceptor"),
        ("one-water", "hbond_method", "wernet_nilsson"),
    ],
)
def test_criteria_require_the_original_comparisons_and_explicit_units(case, field, value):
    source = _source(case)
    parameters = source["page"]["parameters"]
    if field != "hbond_method":
        parameters = parameters.get("hbond_parameters", parameters)
    parameters[field] = value
    request = {
        "page": source["page"],
        "quantityRecordsText": owner_json_text(source["quantityRecords"]),
    }
    with pytest.raises(QuantityError) as caught:
        verify_request(request)
    assert caught.value.code == "MSS-MSM-CRITERIA"


@pytest.mark.parametrize("version", ["0.29.5", "0.29.8rc1", "unknown"])
def test_incompatible_quantity_reader_refuses_original_records(monkeypatch, version):
    from devtools.molsysmt_adapter._private.smonitor import ReaderError

    request = _request("observed", "distance", [0.25, 0.25], "nm")
    monkeypatch.setattr(puw, "__version__", version)
    with pytest.raises(ReaderError):
        verify_request(request)


def test_limit_check_receives_both_original_columns_and_cannot_be_skipped(monkeypatch):
    import molsysmt as msm
    import numpy as np

    from devtools.molsysmt_adapter._private.smonitor import ReaderError

    check = msm.interactions.check_declared_limits
    calls = []

    def inspect(page):
        assert page["occurrence_indices"].dtype.kind in "iu"
        calls.append((page["measure_units"]["distance"], page["measurements"]["distance"].copy()))
        return check(page)

    monkeypatch.setattr(msm.interactions, "check_declared_limits", inspect)
    request = _request("observed", "distance", [250, 250], "pm", "nm", [0.25, 0.25])
    original = deepcopy(request)
    verify_request(request)
    assert len(calls) == 2
    assert np.array_equal(calls[0][1], [250, 250])
    assert np.array_equal(calls[1][1], [0.25, 0.25])
    assert calls[0][0] != calls[1][0]
    assert request == original
    monkeypatch.setattr(msm.interactions, "check_declared_limits", None)
    with pytest.raises(ReaderError):
        verify_request(request)
    verify_request(_request("energy", "potential_energy", [-1.0], "kJ/mol"))


@pytest.mark.parametrize("change", ["version", "truncated", "index", "source", "status"])
def test_limit_report_requires_the_exact_original_page(monkeypatch, change):
    import molsysmt as msm

    check = msm.interactions.check_declared_limits

    def altered(page):
        report = check(page)
        assert report["status"] == "consistent"
        if change == "version":
            report["schema"] = "molsysmt.interactions.declared_limits@2"
        elif change == "truncated":
            report["rows"].pop()
        elif change == "index":
            report["rows"][1]["occurrence_index"] = report["rows"][0]["occurrence_index"]
        elif change == "source":
            report["rows"][0]["source_structure_index"] += 1
        else:
            report["status"] = "empty"
        return report

    monkeypatch.setattr(msm.interactions, "check_declared_limits", altered)
    with pytest.raises(QuantityError) as caught:
        verify_request(_request("observed", "distance", [0.25, 0.25], "nm"))
    assert caught.value.code == "MSS-MSM-CRITERIA"


@pytest.mark.parametrize("replacement", [False, 0.5])
def test_json_axis_is_not_coerced_to_an_integer(replacement):
    request = _request("observed", "distance", [0.25, 0.25], "nm")
    request["page"]["structure_indices"][0] = replacement
    with pytest.raises(QuantityError):
        verify_request(request)


def test_recorda_captures_the_owner_decision_without_claiming_the_workspace(tmp_path):
    """A host-side Recorda session can see MolSysMT, including scientific refusals."""
    import molsysmt as msm

    recorda = pytest.importorskip("recorda")
    data = _request("observed", "distance", [0.25, 0.25], "nm")
    invalid = _request("observed", "distance", [0.25, 3.0], "nm")
    assert verify_request(data) is None
    with pytest.raises(QuantityError) as ordinary:
        verify_request(invalid)
    with recorda.session("owner", path=tmp_path / "session") as session:
        with recorda.call("test.before"):
            pass
        with recorda.call("test.receiver", return_recorda=True) as parent:
            assert verify_request(data) is None
            with pytest.raises(QuantityError) as recorded:
                verify_request(invalid)
            assert type(recorded.value) is type(ordinary.value)
        with recorda.call("test.after"):
            pass
    reopened = recorda.inspect_operation(session.path, parent.operation_id)
    assert reopened == parent.record
    outer, accepted, refused = reopened.operations
    for op, status in [(accepted, "consistent"), (refused, "contradiction")]:
        assert op["parent_id"] == outer["id"]
        assert op["name"] == "molsysmt.interactions.check_declared_limits"
        assert op["implementation"]["package"] == "molsysmt"
        assert op["implementation"]["version"] == msm.__version__
        facts = op["outputs"]["declared_limits"]
        assert facts["method"] == data["page"]["method"]
        assert facts["n_rows"] == 2 and facts["status"] == status
        assert "participants" not in facts
    assert (
        refused["outputs"]["declared_limits"]["discrepancies"][0]["differences"][0]["field"]
        == "distance"
    )


@pytest.mark.parametrize("excluded", [True, False])
def test_owner_recorda_policy_keeps_the_same_refusal(tmp_path, excluded):
    recorda = pytest.importorskip("recorda")
    invalid = _request("observed", "distance", [0.25, 3.0], "nm")
    policy = (
        recorda.CapturePolicy(profiles=["other"])
        if excluded
        else recorda.CapturePolicy(outputs=False)
    )
    with recorda.session("policy", path=tmp_path / "restricted", capture_policy=policy) as session:
        with pytest.raises(QuantityError) as failure:
            verify_request(invalid)
    assert failure.value.code == "MSS-MSM-IONIC-DISTANCE"
    if excluded:
        assert not session.record.operations
    else:
        (op,) = session.record.operations
        assert not op["outputs"] and op["capture"]["outputs"] == "omitted_by_policy"
    assert "discrepancies" not in session.path.read_text()
