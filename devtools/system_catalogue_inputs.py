"""Prepare owner and synthetic files for the catalogue and structure receivers."""

import os
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import molsysmt as msm
import numpy as np
import pyunitwizard as puw
from molsysmt.native import Structures, Topology

ROOT = Path(__file__).resolve().parents[1]
REFERENCES = {
    "three-references.zip": ("temporal-presence", "1iep-cation-pi", "1brs-ionic"),
    "4g0c-water-bridge.zip": ("4g0c-water-bridge",),
}


def _synthetic_pages(path):
    """Exercise pagination and state changes without adding a scientific reference."""
    observations = [
        dict(
            structure_index=0,
            interaction_type="hbond",
            participants=[
                {"role": role, "atom_indices": [i]}
                for i, role in enumerate(("donor", "hydrogen", "acceptor"))
            ],
            measurements={"hydrogen_acceptor_distance": 0.19},
            evidence=f"synthetic_{i}",
        )
        for i in range(9)
    ]
    analysis = msm.Interactions.from_records(
        observations,
        n_atoms=3,
        n_structures=3,
        evaluated_structure_indices=[0, 1],
        method="three_structure_synthetic_reference",
        parameters={"pbc": False},
        measure_units={"hydrogen_acceptor_distance": "nm"},
        software={"molsysmt": msm.__version__},
        source_id="synthetic_pages",
        atom_source_indices=[7, 8, 12],
        source_n_atoms=13,
        structure_source_indices=[4, 9, 18],
        source_n_structures=19,
    )
    chemistry = msm.ChemicalStates(n_atoms=3)
    for _ in range(2):
        chemistry.append_state()

    def link(axis, source, target, indices):
        return dict(
            axis=axis,
            source=source,
            target=target,
            indices=indices,
            source_name="synthetic" if source == "interactions" else None,
            target_name=None,
        )

    msm.h5msm.write_layers(
        path,
        topology=Topology(n_atoms=3),
        chemical_states=chemistry,
        structures=Structures(coordinates=puw.quantity(np.zeros((3, 3, 3)), "nm")),
        interactions={"synthetic": analysis},
        associations=[
            *(
                link("atom", layer, "topology", [0, 1, 2])
                for layer in ("structures", "chemical_states", "interactions")
            ),
            link("structure", "interactions", "structures", [2, 0, 1]),
            link("structure_state", "structures", "chemical_states", [1, 0, 0]),
        ],
        format_version="1.0",
    )


def stage(destination):
    shared = Path(os.environ.get("MOLI_DEV_DATA_ROOT", "/fast_data_2/MolI"))
    manifest = (ROOT / "devguide/shared-development-inputs.sha256").read_text()
    pins = {name: digest for digest, name in (line.split() for line in manifest.splitlines())}
    destination.mkdir(mode=0o700)
    for archive, cases in REFERENCES.items():
        reference = f"native/structures-20261212/{archive}"
        raw = (shared / "molsyssketcher/local_data" / reference).read_bytes()
        if sha256(raw).hexdigest() != pins[reference]:
            raise ValueError("The shared MolSysMT delivery has changed.")
        with ZipFile(BytesIO(raw)) as bundle:
            for case in cases:
                name = case + ".h5msm"
                (destination / name).write_bytes(bundle.read(name))

    def analysis(atoms, frames):
        return msm.Interactions.from_records(
            [],
            n_atoms=atoms,
            n_structures=frames,
            evaluated_structure_indices=[0],
            method="example",
        )

    _synthetic_pages(destination / "synthetic-pages.h5msm")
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
