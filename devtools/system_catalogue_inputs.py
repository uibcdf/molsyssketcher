"""Prepare owner and synthetic files for the S08 host receivers."""

import os
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import molsysmt as msm
from molsysmt.native import Topology

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = "native/structures-20261212/three-references.zip"


def stage(destination):
    shared = Path(os.environ.get("MOLI_DEV_DATA_ROOT", "/fast_data_2/MolI"))
    archive = shared / "molsyssketcher/local_data" / REFERENCE
    manifest = (ROOT / "devguide/shared-development-inputs.sha256").read_text()
    pins = {name: digest for digest, name in (line.split() for line in manifest.splitlines())}
    raw = archive.read_bytes()
    if sha256(raw).hexdigest() != pins[REFERENCE]:
        raise ValueError("The shared MolSysMT delivery has changed.")
    destination.mkdir(mode=0o700)
    with ZipFile(BytesIO(raw)) as bundle:
        for name in ("temporal-presence.h5msm", "1iep-cation-pi.h5msm"):
            (destination / name).write_bytes(bundle.read(name))

    def analysis(atoms, frames):
        return msm.Interactions.from_records(
            [],
            n_atoms=atoms,
            n_structures=frames,
            evaluated_structure_indices=[0],
            method="example",
        )

    topology = Topology(n_atoms=3)
    for name, layer in (
        ("absent", None),
        ("empty", {}),
        ("independent", {"second": analysis(5, 2), "first": analysis(3, 1)}),
        (
            "names",
            {key: analysis(3, 1) for key in ("salt bridge", "salt  bridge", "f" + "𝛼" * 129)},
        ),
    ):
        msm.h5msm.write_layers(
            destination / f"{name}.h5msm",
            topology=topology,
            interactions=layer,
            format_version="1.0",
        )
    (destination / "broken.h5msm").write_bytes(b"not an H5MSM")
    with (destination / "oversize.h5msm").open("xb") as stream:
        stream.truncate(8 * 1024**2 + 1)


if __name__ == "__main__":
    stage(Path(sys.argv[1]))
