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
    file = "molsysmt-interactions" if name == "observed" else "molsysmt-participants"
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


@pytest.mark.parametrize("policy", [["nm", "ps"], ["pm", "fs"]])
def test_picometers_use_one_conversion_path_without_tolerating_changes(policy):
    with puw.context(default_form="pint", default_parser="pint", standard_units=policy):
        request = _request("observed", "distance", [1.0, 900.0], "pm")
        verify_request(request)
        verify_request(_request("observed", "distance", [1.0, 900.0], "pm", "nm", [0.001, 0.9]))
        request["page"]["measurements"]["distance"][0] = nextafter(1.0, 2.0)
        with pytest.raises(QuantityError):
            verify_request(request)


def test_endpoints_converted_records_empty_pages_and_signed_energy_remain_intact():
    with puw.context(default_form="pint", default_parser="pint", standard_units=["pm", "fs"]):
        for request in [
            _request("observed", "distance", [3.0, 3.0], "angstrom"),
            _request("hydrogen-bonds", "dha_angle", [0, 180], "degrees", "rad", [0.0, pi]),
            _request("rings-edge", "plane_angle", [pi / 2], "radians", "degree", [90.0]),
            _request("rings-empty", "plane_angle", [], "deg"),
            _request("energy", "potential_energy", [-2.5], "kJ/mol"),
        ]:
            original = deepcopy(request)
            verify_request(request)
            assert request == original
