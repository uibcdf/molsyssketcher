"""Receive the physical XY coordinates of an explicitly transformed source frame."""

from devtools._owner_json import owner_json_text


def add_projection(system, diagram, revision, msm, puw):
    page = diagram["page"]
    native = page["native"]["page"]
    frame = page["structureIndex"]
    bindings = page["correspondence"]["atoms"]
    selection = [atom["sourceIndex"] for atom in bindings]
    origin = puw.quantity([0.2, 0.1, -0.3], "nm", form="pint")
    angle = puw.quantity(30.0, "degree", form="pint")
    rotation = msm.structure.get_rotation_matrix_from_axis_angle([0, 1, 0], angle)
    frame_coordinates = msm.get(
        system, coordinates=True, selection=selection, structure_indices=[frame]
    )
    translated = msm.structure.translate(frame_coordinates, translation=-origin)
    rotated = msm.structure.rotate(translated, rotation=rotation)
    coordinates = puw.get_value(rotated, to_unit="nm")[0]
    records = {}
    for field, value, unit in (
        ("source_coordinates", puw.get_value(frame_coordinates, to_unit="nm")[0], "nm"),
        ("origin", puw.get_value(origin, to_unit="nm"), "nm"),
        ("rotation", rotation, "dimensionless"),
        ("angle", puw.get_value(angle, to_unit="degree"), "degree"),
        ("projected_coordinates", coordinates, "nm"),
    ):
        records[field] = puw.QuantityRecord.from_quantity(
            puw.quantity(value, unit, form="pint"), field=field
        ).to_dict()
    diagram["cartesianProjection"] = {
        "schemaVersion": 1,
        "definition": "molsysmt.rigid-cartesian-xy@1",
        "target": {
            "documentId": diagram["id"],
            "analysis": page["analysis"],
            "structureIndex": frame,
            "pageOffset": native["offset"],
            "occurrenceIndices": native["occurrence_indices"],
        },
        "sourceId": native["source_id"],
        "sourceRevision": revision,
        "sourceFrame": native["structure_source_indices"][frame],
        "chemicalStateIndex": native["parameters"]["chemical_state_index"],
        "unit": "nm",
        "originNm": puw.get_value(origin, to_unit="nm").tolist(),
        "rotation": rotation.tolist(),
        "angleDegrees": float(puw.get_value(angle, to_unit="degree")),
        "points": [
            {key: binding[key] for key in ("parentIndex", "sourceIndex", "atomId")}
            | {"coordinatesNm": xyz.tolist()}
            for binding, xyz in zip(bindings, coordinates, strict=True)
        ],
        "recordsText": owner_json_text(records),
    }
