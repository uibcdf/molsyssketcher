"""Received method/definition and physical field contracts, not detection rules."""

from math import pi

from .smonitor import (
    AngleRangeError,
    AngleUnitError,
    ChargeSignError,
    CriteriaError,
    HydrogenAngleError,
    HydrogenDistanceError,
    IonicDistanceError,
    NegativeLengthError,
    ReaderError,
    UnsupportedProfileError,
)

ENERGY_METHOD = "molsysmt.molecular_mechanics.get_non_bonded_potential_energy"
ENERGY_PROFILE = (
    "masked_force_difference",
    "nonperiodic_standard_force",
    "molsyssketcher.openmm_nonbonded.partition@1",
)

HBOND_METHOD = "molsysmt.interactions.hbonds.get_hbonds"
WATER_METHOD = "molsysmt.interactions.water_bridges.get_water_bridges"
IONIC_METHOD = "molsysmt.interactions.ionic.get_ionic_interactions"
LIMIT_METHODS = (HBOND_METHOD, WATER_METHOD, IONIC_METHOD)
CONTACT_METHOD = "molsysmt.structure.get_contacts"
INTERFACE_METHOD = "bindingmt.calculate_interface_contacts"

HBOND_UNITS = {
    "donor_hydrogen_distance": "nm",
    "donor_acceptor_distance": "nm",
    "hydrogen_acceptor_distance": "nm",
    "dha_angle": "radians",
    "hda_angle": "radians",
}
PROFILES = {
    ENERGY_METHOD: (*ENERGY_PROFILE, {"potential_energy": "kJ/mol"}),
    INTERFACE_METHOD: (
        "distance_cutoff",
        "fixed_side_atoms",
        "bindingmt.cartesian_atomic_contacts@1",
        {"distance": "nm"},
    ),
    CONTACT_METHOD: (
        "distance_cutoff",
        "paired_heavy_atoms",
        "molsyssketcher.geometric_contact.paired_heavy_atoms@1",
        {"distance": "nm"},
    ),
    IONIC_METHOD: (
        "minimum_distance",
        "native",
        "molsysmt.ionic.minimum_distance.native@1",
        {"distance": "nm", "positive_charge": "e", "negative_charge": "e"},
    ),
    "molsysmt.interactions.pi_pi.get_pi_pi_interactions": (
        "centroid_angle_offset",
        "least_squares",
        "molsysmt.pi_pi.centroid_angle_offset.least_squares@1",
        {
            "distance": "nm",
            "plane_angle": "radians",
            "offset_a": "nm",
            "offset_b": "nm",
            "rms_deviation_a": "nm",
            "rms_deviation_b": "nm",
            "max_deviation_a": "nm",
            "max_deviation_b": "nm",
        },
    ),
    "molsysmt.interactions.cation_pi.get_cation_pi_interactions": (
        "centroid_angle_offset",
        "least_squares",
        "molsysmt.cation_pi.centroid_angle_offset.least_squares@1",
        {
            "distance": "nm",
            "normal_angle": "radians",
            "offset": "nm",
            "height": "nm",
            "ring_rms_deviation": "nm",
            "ring_max_deviation": "nm",
            "cation_charge": "e",
        },
    ),
    HBOND_METHOD: (
        "baker_hubbard",
        "nitrogen_oxygen",
        "molsysmt.hbonds.baker_hubbard.nitrogen_oxygen@1",
        HBOND_UNITS,
    ),
}


def physical_fields(method, parameters):
    if method == "three_structure_synthetic_reference" and parameters == {"pbc": False}:
        return {"hydrogen_acceptor_distance": "nm"}
    expected = PROFILES.get(method)
    if expected is None and method == WATER_METHOD:
        order = parameters.get("mediator_order")
        legs = parameters.get("hbond_parameters", {})
        if type(order) is not int or order not in (1, 2):
            raise UnsupportedProfileError(reason="exact mediator order one or two")
        if not isinstance(legs, dict) or any(
            legs.get(key) != value
            for key, value in zip(
                ("method", "profile", "method_definition"),
                PROFILES[HBOND_METHOD][:3],
            )
        ):
            raise UnsupportedProfileError(reason="the received Baker-Hubbard water-leg definition")
        expected = (
            "hbond_water_path",
            "indexed_water",
            "molsysmt.water_bridges.hbond_water_path.indexed_water@1",
            {
                f"leg_{leg}_{field}": unit
                for leg in range(1, order + 2)
                for field, unit in HBOND_UNITS.items()
            },
        )
    if expected is None or any(
        parameters.get(key) != value
        for key, value in zip(("method", "profile", "method_definition"), expected[:3])
    ):
        raise UnsupportedProfileError(
            reason="the received native method/profile/definition inventory"
        )
    return expected[3]


def check_measurement_domain(field, unit, values, native, verified):
    """Check the received profiles in their explicit target units after the handshake.

    Only geometric magnitudes use nm in these profiles. Signed energies have
    no sign restriction. No detection thresholds or geometry are recomputed.
    """
    if unit == "nm":
        if (values < 0).any():
            raise NegativeLengthError()
    elif unit == "e":
        if (field == "negative_charge" and (values >= 0).any()) or (
            field in ("positive_charge", "cation_charge") and (values <= 0).any()
        ):
            raise ChargeSignError()
    elif unit == "radians":
        import pyunitwizard as puw

        # Pint can convert percentages and bare ratios to radians. Inspect
        # both original units, even on an empty page, before accepting them.
        for source in (native, verified):
            if not (puw.has_unit(source, "radian") or puw.has_unit(source, "degree")):
                raise AngleUnitError()
        upper = pi / 2 if field in ("plane_angle", "normal_angle") else pi
        if ((values < 0) | (values > upper)).any():
            raise AngleRangeError()


def check_declared_limits(page, alternate_units):
    """Ask MolSysMT about both original unit representations, without re-detecting."""
    if page["method"] not in LIMIT_METHODS:
        return

    import numpy as np
    from depdigest import check_dependency

    check_dependency(
        "molsysmt",
        caller="molsyssketcher.molsysmt.verify_quantity_records",
        conda_name="molsysmt",
        conda_channel="uibcdf",
        exception_class=ReaderError,
    )
    import molsysmt as msm

    check = getattr(msm.interactions, "check_declared_limits", None)
    if not callable(check):
        raise ReaderError()
    # JSON loses the native array types. Restore the four index vectors used
    # by the owner without truncating fractional indices or accepting bools.
    native = dict(page)
    for key in (
        "occurrence_indices",
        "relation_indices",
        "structure_indices",
        "structure_source_indices",
    ):
        values = page[key]
        if isinstance(values, list):
            if any(type(v) is not int for v in values):
                raise CriteriaError()
            native[key] = np.asarray(values, dtype=np.int64)
    native["measurements"] = {k: np.asanyarray(v) for k, v in page["measurements"].items()}
    _require_limits(check(native), native)
    # Converted values can round onto a strict boundary. Check the sealed
    # representation too if its units differ. Never reconstruct the record.
    if alternate_units:
        sealed = native | {
            "measurements": native["measurements"]
            | {k: np.asarray(v.values) for k, v in alternate_units.items()},
            "measure_units": native["measure_units"]
            | {k: v.unit for k, v in alternate_units.items()},
        }
        _require_limits(check(sealed), sealed)


def _require_limits(report, page):
    if report.get("schema") != "molsysmt.interactions.declared_limits@1":
        raise CriteriaError()
    status = report.get("status")
    if status == "contradiction":
        for row in report["rows"]:
            for diff in row["differences"]:
                field = diff["field"]
                if field == "distance":
                    raise IonicDistanceError()
                if field.endswith("hydrogen_acceptor_distance"):
                    raise HydrogenDistanceError()
                if field.endswith("dha_angle"):
                    raise HydrogenAngleError()
        raise CriteriaError()
    size = len(page["occurrence_indices"])
    if (
        status != ("consistent" if size else "empty")
        or report.get("method") != page["method"]
        or report.get("method_definition") != page["parameters"]["method_definition"]
        or report.get("n_contradictions") != 0
        or len(report["rows"]) != size
    ):
        raise CriteriaError()
    for i, row in enumerate(report["rows"]):
        structure = page["structure_indices"][i]
        if (
            row["occurrence_index"] != page["occurrence_indices"][i]
            or row["relation_index"] != page["relation_indices"][i]
            or row["structure_index"] != structure
            or row["source_structure_index"] != page["structure_source_indices"][structure]
            or row["differences"]
        ):
            raise CriteriaError()
