from devtools.molsysmt_adapter import verify_quantity_records
from devtools.molsysmt_adapter.investigation import generate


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
