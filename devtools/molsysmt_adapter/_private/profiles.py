"""Received method/definition and physical field contracts, not detection rules."""

from math import inf, isfinite, nextafter, pi
from operator import ge, gt, le

from .smonitor import (
    AngleRangeError,
    AngleUnitError,
    ChargeSignError,
    CriteriaError,
    HydrogenAngleError,
    HydrogenDistanceError,
    IonicDistanceError,
    NegativeLengthError,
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


def _threshold(parameters, field, unit):
    """Method parameters have fixed native units, independent of the display columns."""
    record = parameters.get(field)
    if not isinstance(record, dict) or record.get("unit") != unit:
        raise CriteriaError()
    value = record.get("value")
    if type(value) not in (int, float) or not isfinite(value):
        raise CriteriaError()
    if (unit == "nm" and value <= 0) or (unit == "radians" and not 0 <= value <= pi):
        raise CriteriaError()
    return value


def _outside(column, unit, limit, violates):
    """Do not admit a boundary solely because a unit conversion rounded inward."""
    import pyunitwizard as puw

    values, native, verified = column
    if violates(values, limit).any():
        return True
    for original in (native, verified):
        if not puw.has_unit(original, unit):
            target = puw.get_unit(original)
            bound = puw.quantity(limit, unit, form="pint", parser="pint")
            if violates(
                puw.get_value(original, to_unit=target), puw.get_value(bound, to_unit=target)
            ).any():
                return True
    return False


def check_declared_limits(method, parameters, columns):
    """Compare existing observations in nm and radians to their own recorded limits.

    The producer owns detection. No default cutoff, coordinate tolerance or
    inference about missing observations enters these comparisons.
    """
    if method not in LIMIT_METHODS:
        return
    if method == IONIC_METHOD:
        if (
            parameters.get("distance_comparison") != "less_than_or_equal"
            or parameters.get("cutoff_roundoff") != "one_float64_ulp"
        ):
            raise CriteriaError()
        maximum = _threshold(parameters, "distance_threshold", "nm")
        if _outside(columns["distance"], "nm", nextafter(maximum, inf), gt):
            raise IonicDistanceError()
        return

    prefixes = [""]
    if method == WATER_METHOD:
        if (parameters.get("hbond_method"), parameters.get("hbond_profile")) != PROFILES[
            HBOND_METHOD
        ][:2]:
            raise CriteriaError()
        prefixes = [f"leg_{i}_" for i in range(1, parameters["mediator_order"] + 2)]
        parameters = parameters["hbond_parameters"]
    if (
        parameters.get("geometry_rule_version") != "baker_hubbard_hbond@1"
        or parameters.get("comparisons") != "strict"
        or parameters.get("distance_reference") != "hydrogen_acceptor"
        or parameters.get("angle_reference") != "donor_hydrogen_acceptor"
    ):
        raise CriteriaError()
    length = _threshold(parameters, "distance_threshold", "nm")
    angle = _threshold(parameters, "angle_threshold", "radians")
    for prefix in prefixes:
        if _outside(columns[prefix + "hydrogen_acceptor_distance"], "nm", length, ge):
            raise HydrogenDistanceError()
        if _outside(columns[prefix + "dha_angle"], "radians", angle, le):
            raise HydrogenAngleError()
