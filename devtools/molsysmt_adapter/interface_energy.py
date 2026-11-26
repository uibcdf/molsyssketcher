"""Build the optional analytical OpenMM control for the exact four-ion source."""

import hashlib
import json

from depdigest import dep_digest
from smonitor import METADATA_ONLY, signal

from ._private.profiles import ENERGY_METHOD, ENERGY_PROFILE


@signal(tags=["molsyssketcher", "molsysmt", "nonbonded"], capture_policy=METADATA_ONLY)
@dep_digest("openmm")
def calculate_pair(system, frame, state, elements, charges, scope, *, excluded):
    """Receive a supplied, charge-only NonbondedForce using the public owner method."""
    import molsysmt as msm
    import openmm as mm
    import pyunitwizard as puw
    from openmm import unit

    source_id, source_sha, left, right = scope
    coordinates = msm.get(system, coordinates=True, structure_indices=[frame])[0]
    coordinates_nm = puw.get_value(coordinates, to_unit="nm")
    model = mm.System()
    force = mm.NonbondedForce()
    force.setNonbondedMethod(mm.NonbondedForce.NoCutoff)
    for element, charge in zip(elements, charges, strict=True):
        model.addParticle({"Na": 23.0, "Cl": 35.0}[element])
        force.addParticle(float(charge), 0.3, 0.0)
    if excluded:
        force.addException(left, right, 0.0, 0.3, 0.0)
    model.addForce(force)
    xml = mm.XmlSerializer.serialize(model)
    integrator = mm.VerletIntegrator(0.001)
    context = mm.Context(model, integrator, mm.Platform.getPlatformByName("Reference"))
    try:
        context.setPositions(coordinates_nm * unit.nanometers)
        quantity = msm.molecular_mechanics.get_non_bonded_potential_energy(
            context, selection=[left], selection_2=[right], platform="Reference"
        )
        platform = context.getPlatform().getName()
        assert mm.XmlSerializer.serialize(context.getSystem()) == xml
    finally:
        del context

    value = float(puw.get_value(quantity, to_unit="kJ/mol"))
    coordinate_record = puw.QuantityRecord.from_quantity(
        puw.quantity(coordinates_nm, "nm", form="pint"), field="nonbonded_coordinates"
    ).to_dict()
    energy_record = puw.QuantityRecord.from_quantity(
        puw.quantity([value], "kJ/mol", form="pint"), field="potential_energy"
    ).to_dict()
    method, profile, definition = ENERGY_PROFILE
    parameters = {
        "method": method,
        "profile": profile,
        "method_definition": definition,
        "source_revision": source_sha,
        "source_structure_index": frame,
        "chemical_state_index": state,
        "source_atom_indices": [left, right],
        "engine": "OpenMM",
        "platform": platform,
        "force": "NonbondedForce",
        "nonbonded_method": "NoCutoff",
        "model_parameters": "supplied-formal-charges-zero-epsilon",
        "cross_exception": "excluded" if excluded else "standard",
        "coordinate_record": coordinate_record,
        "owner_quantity_text": json.dumps(
            {"coordinates": coordinate_record, "energy": energy_record},
            allow_nan=False,
            separators=(",", ":"),
        ),
        "model": {
            "format": "openmm.System XML",
            "sha256": hashlib.sha256(xml.encode()).hexdigest(),
            "text": xml,
        },
    }
    software = {"molsysmt": msm.__version__, "openmm": mm.__version__}
    analysis = msm.Interactions.from_records(
        [
            {
                "structure_index": frame,
                "interaction_type": "nonbonded_potential",
                "participants": [
                    {"role": "region_atom", "atom_indices": [left]},
                    {"role": "partner_atom", "atom_indices": [right]},
                ],
                "measurements": {"potential_energy": value},
            }
        ],
        n_atoms=4,
        n_structures=3,
        evaluated_structure_indices=[frame],
        method=ENERGY_METHOD,
        source_id=source_id,
        measure_units={"potential_energy": "kJ/mol"},
        software=software,
        parameters=parameters,
        evaluation_mode="between",
        evaluation_atom_indices=[left],
        evaluation_atom_indices_b=[right],
    )
    hash_input = json.dumps(
        [source_id, parameters, software, value], sort_keys=True, allow_nan=False
    )
    return analysis, hashlib.sha256(hash_input.encode()).hexdigest()
