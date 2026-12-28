"""Request a bounded owner model for the exact preparation behind a live page."""

from hashlib import sha256
from pathlib import Path

from depdigest import check_dependency

from devtools._owner_json import read_owner_json

from .arguments import NATIVE_ATOM_LIMIT
from .smonitor import CorrespondenceError, MissingProviderError, UnsupportedProfileError
from .system_attachment import CHEMISTRY, STRUCTURES, TOPOLOGY


def _verify_atom_rows(table, atoms):
    """Check the ordered export against declared rows, including atoms outside this page."""
    if not isinstance(atoms, dict) or not isinstance(atoms.get("unassigned_scope_atoms"), dict):
        raise CorrespondenceError()
    for key, column in (
        ("atom_id", "atom_id"),
        ("atom_name", "atom_name"),
        ("element_symbol", "atom_type"),
        ("residue_index", "group_index"),
        ("chain_index", "chain_index"),
    ):
        values = atoms.get(key)
        if not isinstance(values, list) or len(values) != len(table):
            raise CorrespondenceError()
        source = table[column]
        absent = source.isna()
        if column in ("group_index", "chain_index"):
            scope = column.removesuffix("_index")
            indices = [i for i, flag in enumerate(absent) if flag]
            expected = "all" if len(indices) == len(table) else indices
            unassigned = atoms["unassigned_scope_atoms"].get(scope)
            if unassigned != expected or (
                isinstance(unassigned, list) and any(type(i) is not int for i in unassigned)
            ):
                raise CorrespondenceError()
        # A rendering default cannot supply a missing name, element or source ID.
        for value, original, missing in zip(values, source, absent, strict=True):
            if key == "atom_id":
                # The portable viewer represents these IDs as JS integers. Never
                # equate a padded or opaque identifier with its numeric coercion.
                if type(value) is not int or abs(value) >= 2**53:
                    raise CorrespondenceError()
                value = str(value)
            elif key in ("residue_index", "chain_index"):
                if type(value) is not int:
                    raise CorrespondenceError()
            elif missing:
                # MolSysViewer #423 preserves absent text as JSON null. A blank
                # or a literal "nan" must be backed by that exact source text.
                if value is not None:
                    raise CorrespondenceError()
                continue
            elif not isinstance(value, str):
                raise CorrespondenceError()
            if not missing and value != original:
                raise CorrespondenceError()


def prepare_viewer(msm, path, sizes, window):
    """Use only a MolSys with one exact shared atom axis and one chemical state."""
    attachment = window["attachment"]
    axes = attachment["atoms"]
    (frame,) = attachment["frames"]
    n = sizes[*TOPOLOGY, "atom"]
    frames = sizes[*STRUCTURES, "structure"]
    if (
        n * frames > NATIVE_ATOM_LIMIT
        or sizes[*CHEMISTRY, "state"] != 1
        or frame["chemicalStateIndex"] != 0
        or any(sizes[*layer, "atom"] != n for layer in (CHEMISTRY, STRUCTURES))
        or any(
            axes[key] != axes["topologyIndices"]
            for key in ("structureAtomIndices", "chemicalAtomIndices")
        )
    ):
        raise UnsupportedProfileError(reason="one shared atom axis and chemical state for 3D")
    # MolSysMT rejects independent layers even when their extents agree.
    try:
        model = msm.h5msm.read(path)
    except ValueError as error:
        raise UnsupportedProfileError(reason="no single aligned MolSys for 3D") from error
    check_dependency(
        "molsysviewer",
        caller="molsyssketcher.molsysmt.inspect_h5msm",
        conda_name="molsysviewer",
        conda_channel="uibcdf",
        exception_class=MissingProviderError,
    )
    import molsysviewer as msv
    import numpy as np
    import pyunitwizard as puw

    table = model.topology.atoms.copy()
    if len(table) != n:
        raise CorrespondenceError()
    # Operate in the inventory worker's private directory. Only the owner
    # model payload crosses the boundary, never the exported HTML or actions.
    dest = path.with_name("model.html")
    with msv.new_view(model) as view:
        view.export.html(
            str(dest),
            shared_runtime=["./viewer.js"],
            inline_messages=False,
            include_controls=False,
            include_popout=False,
        )
    export = read_owner_json(dest.with_name("model.html.messages.json").read_text())
    loads = [row for row in export["messages"] if row["op"] == "load_molsys_payload"]
    if export["format"] != "molsysviewer-messages" or len(loads) != 1:
        raise UnsupportedProfileError(reason="portable MolSysViewer model")
    payload = loads[0]["payload"]
    _verify_atom_rows(table, payload.get("atoms"))
    coordinates = np.asarray([s["coordinates"] for s in payload["structures"]])
    original = puw.get_value(msm.get(model, coordinates=True), to_unit="angstroms")
    if (
        coordinates.shape != (frames, n, 3)
        # PyUnitWizard may convert through pm instead of nm. Allow only
        # floating point roundoff in angstroms, with exact zeros.
        or not np.allclose(coordinates, original, rtol=4 * np.finfo(float).eps, atol=0)
        or not np.isfinite(coordinates).all()
    ):
        raise CorrespondenceError()
    runtime = Path(msv.__file__).with_name("viewer.js")
    return {
        "runtimeSha256": sha256(runtime.read_bytes()).hexdigest(),
        "atomCount": n,
        "structureCount": frames,
        "payload": payload,
    }
