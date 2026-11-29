import json
from copy import deepcopy

import pytest
import pyunitwizard as puw

from devtools._owner_json import owner_json_text
from devtools.molsysmt_adapter import verify_quantity_records
from devtools.molsysmt_adapter._private.smonitor import QuantityError
from devtools.molsysmt_adapter.investigation import generate
from devtools.molsysmt_adapter.verify_page import verify_request


def test_native_ionic_investigation_preserves_frame_coverage_and_source_atoms():
    input_data = generate()
    projections = [diagram["page"] for diagram in input_data["frames"]]
    assert [page["structureIndex"] for page in projections] == [0, 1, 2]
    assert len({str(page["analysis"]) for page in projections}) == 1
    native = [page["native"]["page"] for page in projections]
    assert [page["evaluated_structure_indices"] for page in native] == [[0], [1], []]
    assert [page["total_count"] for page in native] == [2, 0, 0]
    for projection in projections:
        verify_quantity_records(
            projection["native"]["page"], projection["native"]["quantityRecords"]
        )
        assert [atom["sourceIndex"] for atom in projection["correspondence"]["atoms"]] == [0, 1, 2]
    assert input_data["mapping"]["atoms"] == [{"left": i, "right": i} for i in range(3)]


def test_host_verifies_original_record_field_unit_and_rows_under_nondefault_policy():
    native = generate()["frames"][0]["page"]["native"]
    request = {key: native[key] for key in ("page", "quantityRecordsText")}
    records = json.loads(request["quantityRecordsText"])
    digest = records["distance"]["digest"]
    records["distance"]["digest"] = digest[:-1] + ("1" if digest.endswith("0") else "0")
    altered = request | {"quantityRecordsText": owner_json_text(records)}
    wrong_columns = deepcopy(request)
    wrong_columns["page"]["measurements"]["distance"][0] += 0.01
    with puw.context(default_form="pint", default_parser="pint", standard_units=["pm", "fs"]):
        verify_request(request)
        for refused in (altered, wrong_columns):
            with pytest.raises(QuantityError):
                verify_request(refused)
        with pytest.raises(ValueError, match="original"):
            verify_request({"page": native["page"]})
        records["distance"] = puw.QuantityRecord.from_quantity(
            puw.quantity([0.1, 0.2], "ps", form="pint", parser="pint"), field="distance"
        ).to_dict()
        with pytest.raises(QuantityError):
            verify_request(request | {"quantityRecordsText": owner_json_text(records)})
