"""Check measured H5MSM rows against their linked coordinates using MolSysMT."""

from math import isclose

from .profiles import (
    CONTACT_METHOD,
    HBOND_METHOD,
    INTERFACE_METHOD,
    IONIC_METHOD,
    WATER_METHOD,
    physical_fields,
)
from .smonitor import GeometryMismatchError, GeometryUnavailableError
from .system_attachment import STRUCTURES

# read_layers materializes the structure layer. Bound it before reading it.
MAX_COORDINATE_ROWS = 262144
_KINDS = {
    CONTACT_METHOD: "geometric_contact",
    INTERFACE_METHOD: "geometric_contact",
    HBOND_METHOD: "hbond",
    WATER_METHOD: "water_bridge",
    IONIC_METHOD: "ionic_contact",
}


def _rows(native, page, axis):
    """Resolve the relation of each occurrence, including repeats and sparse catalogues."""
    rows = []
    for occurrence, index in zip(page["occurrence_indices"], page["relation_indices"], strict=True):
        relation = native.relation(int(index))
        roles = {
            part["role"]: [axis[i] for i in part["atom_indices"]]
            for part in relation["participants"]
        }
        if relation["interaction_type"] != _KINDS[native.method] or len(roles) != len(
            relation["participants"]
        ):
            raise GeometryMismatchError()
        rows.append(dict(occurrenceIndex=occurrence, relationIndex=index, roles=roles))
    return rows


def _singletons(roles, names):
    if any(len(roles.get(key, ())) != 1 for key in names):
        raise GeometryMismatchError()
    atoms = [roles[key][0] for key in names]
    if len(set(atoms)) != len(atoms):
        raise GeometryMismatchError()
    return atoms


def _legs(roles, prefixes, elements):
    """Read the declared nitrogen/oxygen legs and the shared water indices."""
    if len(roles) != 3 * len(prefixes):
        raise GeometryMismatchError()
    previous, shared, heavy = set(), set(), set()
    for prefix in prefixes:
        d, h, a = _singletons(roles, [prefix + k for k in ("donor", "hydrogen", "acceptor")])
        if not all(elements.get(i) for i in (d, h, a)):
            raise GeometryUnavailableError()
        if elements[h] != "H" or any(elements[i] not in ("N", "O") for i in (d, a)):
            raise GeometryMismatchError()
        if previous:
            overlap = previous & {d, a}
            if len(overlap) != 1:
                raise GeometryMismatchError()
            (oxygen,) = overlap
            if elements[oxygen] != "O" or oxygen in shared:
                raise GeometryMismatchError()
            shared.add(oxygen)
        previous = {d, a}
        heavy.update(previous)
        yield prefix, d, h, a
    if len(heavy) != len(prefixes) + 1:
        raise GeometryMismatchError()


def _geometry(msm, puw, structures, frame, rows, method, parameters, elements):
    # Each entry binds one output of the owner's batched operation to a
    # particular occurrence and field. A water oxygen can occur in both legs.
    distances, angles = [], []
    for i, row in enumerate(rows):
        roles = row["roles"]
        if method in (CONTACT_METHOD, INTERFACE_METHOD):
            if len(roles) != 2:
                raise GeometryMismatchError()
            left, right = _singletons(roles, list(roles))
            distances.append((i, "distance", (left, right)))
            continue
        prefixes = (
            [f"leg_{j}_" for j in range(1, parameters["mediator_order"] + 2)]
            if method == WATER_METHOD
            else [""]
        )
        for prefix, d, h, a in _legs(roles, prefixes, elements):
            distances.extend(
                [
                    (i, prefix + "donor_hydrogen_distance", (d, h)),
                    (i, prefix + "donor_acceptor_distance", (d, a)),
                    (i, prefix + "hydrogen_acceptor_distance", (h, a)),
                ]
            )
            # MolSysMT takes the middle atom as vertex.
            angles.extend(
                [
                    (i, prefix + "dha_angle", (d, h, a)),
                    (i, prefix + "hda_angle", (h, d, a)),
                ]
            )

    options = dict(structure_indices=[frame], pbc=False, use_gpu=False)
    lengths = msm.structure.get_distances(
        structures,
        selection=[pair[0] for _, _, pair in distances],
        selection_2=[pair[1] for _, _, pair in distances],
        pairs=True,
        **options,
    )
    for (i, key, _), value in zip(distances, puw.get_value(lengths, to_unit="nm")[0], strict=True):
        yield i, key, value
    if angles:
        bends = msm.structure.get_angles(structures, triplets=[t for _, _, t in angles], **options)
        values = puw.get_value(bends, to_unit="radians")[0]
        for (i, key, _), value in zip(angles, values, strict=True):
            yield i, key, value


def _centers(msm, puw, model, state, parameters):
    # Only MolSysMT decides which atoms form a center and which of those
    # atoms enter the minimum. A centroid or all constituent atoms would
    # change the definition for guanidinium and carboxylate.
    assumption = parameters.get("charge_evidence", {}).get("assume_complete_connectivity")
    if type(assumption) is not bool:
        raise GeometryUnavailableError()
    centers = msm.physchem.get_charge_centers(
        model, chemical_state=state, assume_complete_connectivity=assumption
    )
    if (
        centers["chemical_state_index"] != state
        or centers["charge_source"] != parameters.get("charge_source")
        or centers["definition"] != parameters.get("participant_definition")
        or centers["rule_version"] != parameters.get("recognition_rule_version")
    ):
        raise GeometryMismatchError()

    def members(i, prefix):
        start, end = centers[prefix + "atom_offsets"][i : i + 2]
        return centers[prefix + "atom_indices"][start:end].tolist()

    return {
        tuple(sorted(members(i, ""))): (charge, members(i, "geometry_"))
        for i, charge in enumerate(puw.get_value(centers["charges"], to_unit="e"))
    }


def _ionic(msm, puw, model, frame, rows, parameters):
    centers = _centers(msm, puw, model, frame["chemicalStateIndex"], parameters)
    for i, row in enumerate(rows):
        roles = row["roles"]
        if set(roles) != {"positive", "negative"}:
            raise GeometryMismatchError()
        endpoints = []
        for name in ("positive", "negative"):
            match = centers.get(tuple(sorted(roles[name])))
            if not match:
                raise GeometryMismatchError()
            charge, references = match
            yield i, name + "_charge", charge
            endpoints.append(references)
        first, second = endpoints
        indices, lengths = msm.structure.get_minimum_distances(
            model,
            selection=first,
            selection_2=second,
            structure_indices=[frame["structureIndex"]],
            pbc=False,
        )
        # The operation returns positions in its two input lists.
        left, right = indices[0]
        row["minimumPair"] = [first[left], second[right]]
        yield i, "distance", puw.get_value(lengths, to_unit="nm")[0]


def check_coordinates(msm, path, sizes, native, window):
    """Check one already verified diagram page. Never calculate from the 2D drawing."""
    import pyunitwizard as puw

    page = window["diagram"]["page"]["native"]["page"]
    parameters, method = page["parameters"], page["method"]
    if not page["occurrence_indices"] or method not in _KINDS or parameters.get("pbc") is not False:
        return None
    if page["image_vectors"] is not None and any(any(v) for v in page["image_vectors"]):
        raise GeometryMismatchError()
    if sizes[*STRUCTURES, "atom"] * sizes[*STRUCTURES, "structure"] > MAX_COORDINATE_ROWS:
        raise GeometryUnavailableError()
    (frame,) = window["attachment"]["frames"]
    axes = window["attachment"]["atoms"]
    stored = axes["structureAtomIndices"]
    if len(set(stored)) != len(stored):
        raise GeometryMismatchError()
    rows = _rows(native, page, stored)
    if method == WATER_METHOD:
        leg = parameters["hbond_parameters"]
        if (
            leg.get("pbc") is not False
            or leg.get("chemical_state_index") != frame["chemicalStateIndex"]
        ):
            raise GeometryMismatchError()

    # The owner operations return standardized quantities. Applications
    # specifying only length/time need an angular and charge standard here.
    with puw.context(
        default_form="pint", default_parser="pint", standard_units=["nm", "radians", "e"]
    ):
        if method == IONIC_METHOD:
            if stored != axes["chemicalAtomIndices"] or stored != axes["topologyIndices"]:
                raise GeometryUnavailableError()
            try:
                model = msm.h5msm.read(path)
            except ValueError as error:
                raise GeometryUnavailableError() from error
            if model.structures.get_coordinates() is None:
                raise GeometryUnavailableError()
            values = _ionic(msm, puw, model, frame, rows, parameters)
        else:
            structures = msm.h5msm.read_layers(path, layers="structures")["structures"]
            if structures.get_coordinates() is None:
                raise GeometryUnavailableError()
            elements = {
                stored[atom["index"]]: atom["element"]
                for parent in window["diagram"]["parents"]
                for atom in parent["summary"]["provenance"]["h5msmAtoms"]
            }
            values = _geometry(
                msm, puw, structures, frame["structureIndex"], rows, method, parameters, elements
            )
        fields = physical_fields(method, parameters)
        columns = {
            key: puw.get_value(
                puw.quantity(
                    page["measurements"][key],
                    page["measure_units"][key],
                    form="pint",
                    parser="pint",
                ),
                to_unit=unit,
            )
            for key, unit in fields.items()
        }
        pending = {(i, key) for i in range(len(rows)) for key in fields}
        for i, key, value in values:
            # A fresh geometric calculation can round differently. Original
            # quantity record verification remains exact and precedes this check.
            tolerance = 0 if fields[key] == "e" else 1e-12
            if (i, key) not in pending or not isclose(
                columns[key][i], value, rel_tol=0, abs_tol=tolerance
            ):
                raise GeometryMismatchError()
            pending.remove((i, key))
        if pending:
            raise GeometryMismatchError()

    # Live receipt, outside the portable diagram and its saved measurements.
    return dict(
        frame=frame,
        method=method,
        observations=rows,
        measurements=page["measurements"],
        measureUnits=page["measure_units"],
    )
