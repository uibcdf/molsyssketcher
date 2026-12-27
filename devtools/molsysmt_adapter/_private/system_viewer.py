"""Request a bounded owner model for the exact preparation behind a live page."""

import json
from hashlib import sha256
from pathlib import Path

from depdigest import check_dependency

from .arguments import NATIVE_ATOM_LIMIT
from .smonitor import CorrespondenceError, MissingProviderError, UnsupportedProfileError
from .system_attachment import CHEMISTRY, STRUCTURES, TOPOLOGY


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
    export = json.loads(dest.with_name("model.html.messages.json").read_text())
    loads = [row for row in export["messages"] if row["op"] == "load_molsys_payload"]
    if export["format"] != "molsysviewer-messages" or len(loads) != 1:
        raise UnsupportedProfileError(reason="portable MolSysViewer model")
    payload = loads[0]["payload"]
    coordinates = np.asarray([s["coordinates"] for s in payload["structures"]])
    original = puw.get_value(msm.get(model, coordinates=True), to_unit="angstroms")
    if (
        coordinates.shape != (frames, n, 3)
        # PyUnitWizard may convert through pm instead of nm. Allow only
        # floating point roundoff in angstroms, with exact zeros.
        or not np.allclose(coordinates, original, rtol=4 * np.finfo(float).eps, atol=0)
        or not np.isfinite(coordinates).all()
        or len(payload["atoms"]["atom_id"]) != n
    ):
        raise CorrespondenceError()
    runtime = Path(msv.__file__).with_name("viewer.js")
    return {
        "runtimeSha256": sha256(runtime.read_bytes()).hexdigest(),
        "atomCount": n,
        "structureCount": frames,
        "payload": payload,
    }
