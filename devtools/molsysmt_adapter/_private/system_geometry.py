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
from .smonitor import GeometryMismatchError, GeometryUnavailableError, ReaderError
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


def _contacts(msm, puw, path, frame, rows, page):
    """Geometric contacts use the public pair API outside the three saved methods."""
    structures = msm.h5msm.read_layers(path, layers="structures")["structures"]
    if structures.get_coordinates() is None:
        raise GeometryUnavailableError()
    pairs = []
    for row in rows:
        roles = row["roles"]
        if len(roles) != 2:
            raise GeometryMismatchError()
        pairs.append(_singletons(roles, list(roles)))
    lengths = msm.structure.get_distances(
        structures,
        selection=[left for left, _ in pairs],
        selection_2=[right for _, right in pairs],
        pairs=True,
        structure_indices=[frame["structureIndex"]],
        pbc=False,
        use_gpu=False,
    )
    observed = puw.get_value(lengths, to_unit="nm")[0]
    saved = puw.quantity(
        page["measurements"]["distance"],
        page["measure_units"]["distance"],
        form="pint",
        parser="pint",
    )
    expected = puw.get_value(saved, to_unit="nm")
    if len(observed) != len(expected) or any(
        not isclose(a, b, rel_tol=0, abs_tol=1e-12) for a, b in zip(observed, expected, strict=True)
    ):
        raise GeometryMismatchError()


def _stored(msm, path, frame, axes, rows, original):
    """Map source indices explicitly. The public report uses one stored atom space."""
    check = getattr(msm.interactions, "check_stored_geometry", None)
    stored = axes["structureAtomIndices"]
    if not callable(check):
        raise ReaderError()
    if stored != axes["chemicalAtomIndices"] or stored != axes["topologyIndices"]:
        raise GeometryUnavailableError()
    atom_map = {}
    for source, atom in zip(axes["sourceIndices"], stored, strict=True):
        if source < 0:
            continue
        if source in atom_map:
            raise GeometryMismatchError()
        atom_map[int(source)] = int(atom)
    try:
        model = msm.h5msm.read(path)
    except ValueError as error:
        raise GeometryUnavailableError() from error
    report = check(
        model,
        original,
        atom_map=atom_map,
        structure_map={int(frame["sourceIndex"]): int(frame["structureIndex"])},
        chemical_state_index=int(frame["chemicalStateIndex"]),
    )
    if report.get("schema") != "molsysmt.interactions.stored_geometry@1":
        raise GeometryUnavailableError()
    if report["status"] in ("unavailable", "unsupported") and report.get("reason") not in (
        "participant_elements",
        "charge_center_membership",
        "water_oxygen",
        "chemical_state_index",
    ):
        raise GeometryUnavailableError()
    method = original["method"]
    fields = physical_fields(method, original["parameters"])
    if (
        report["status"] != "consistent"
        or report.get("method") != method
        or report.get("method_definition") != original["parameters"]["method_definition"]
        or report.get("n_mismatches") != 0
        or report.get("units") != fields
        or report.get("chemical_state_index") != frame["chemicalStateIndex"]
        or report.get("pbc") is not False
        or len(report["rows"]) != len(rows)
    ):
        raise GeometryMismatchError()
    for row, result in zip(rows, report["rows"], strict=True):
        roles = report["participants"][row["relationIndex"]]
        if (
            result["occurrence_index"] != row["occurrenceIndex"]
            or result["relation_index"] != row["relationIndex"]
            or result["structure_index"] != frame["analysisIndex"]
            or result["source_structure_index"] != frame["sourceIndex"]
            or result["model_structure_index"] != frame["structureIndex"]
            or {k: part["model_atom_indices"] for k, part in roles.items()} != row["roles"]
            or result["differences"]
            or result["residuals"].keys() != fields.keys()
        ):
            raise GeometryMismatchError()
        # The saved-file badge is stricter than the owner's general comparison.
        for name, residual in result["residuals"].items():
            tolerance = 0 if fields[name] == "e" else 1e-12
            if not isclose(residual, 0, rel_tol=0, abs_tol=tolerance):
                raise GeometryMismatchError()
        if method == IONIC_METHOD:
            row["minimumPair"] = result["minimum_pair"]["model_atom_indices"]


def check_coordinates(msm, path, sizes, native, window, original):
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
    with puw.context(
        default_form="pint", default_parser="pint", standard_units=["nm", "radians", "e"]
    ):
        if method in (CONTACT_METHOD, INTERFACE_METHOD):
            _contacts(msm, puw, path, frame, rows, page)
        else:
            _stored(msm, path, frame, axes, rows, original)

    # Live receipt, outside the portable diagram and its saved measurements.
    return dict(
        frame=frame,
        method=method,
        observations=rows,
        measurements=page["measurements"],
        measureUnits=page["measure_units"],
    )
