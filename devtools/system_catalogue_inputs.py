"""Prepare owner and synthetic files for the catalogue and structure receivers."""

import argparse
import os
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


def _synthetic_pages(path, *, relations=False, invalid_last=False, empty_pair=False):
    """Exercise paging or sparse native relation IDs on analytical controls."""
    # The second frame sees only the second directed relation. Selecting it
    # alone must preserve that catalogue index and original occurrence.
    cases = [(0, 0, 2), (0, 2, 0), (1, 2, 0)] if relations else [(0, 0, 2)] * 9
    # Two evaluated empty frames still share the full analysis axis.
    if empty_pair:
        cases = [(2, 0, 2)]
    observations = [
        dict(
            structure_index=frame,
            interaction_type="hbond",
            participants=[
                {"role": role, "atom_indices": [i]}
                for role, i in (("donor", donor), ("hydrogen", 1), ("acceptor", acceptor))
            ],
            measurements={"hydrogen_acceptor_distance": -0.19 if invalid_last and i == 8 else 0.19},
            evidence=f"synthetic_{i}",
        )
        for i, (frame, donor, acceptor) in enumerate(cases)
    ]
    analysis = msm.Interactions.from_records(
        observations,
        n_atoms=3,
        n_structures=3,
        evaluated_structure_indices=[0, 1, 2] if empty_pair else [0, 1],
        method="three_structure_synthetic_reference",
        parameters={"pbc": False},
        measure_units={"hydrogen_acceptor_distance": "nm"},
        software={"molsysmt": msm.__version__},
        source_id="synthetic_empty_pair"
        if empty_pair
        else "synthetic_relations"
        if relations
        else "synthetic_pages",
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
            link(
                "structure_state",
                "structures",
                "chemical_states",
                [0, 1, 0] if relations or empty_pair else [1, 0, 0],
            ),
        ],
        format_version="1.0",
    )


def _linked_frames(path):
    """Synthetic role tracking with permuted axes and a change of preparation."""
    from rdkit import Chem

    options = Chem.SmilesParserParams()
    options.removeHs = False
    model = msm.convert(Chem.MolFromSmiles("[OH][H].[OH2]", options), to_form="molsysmt.MolSys")
    model.chemical_states.append_state()
    observations = [
        dict(
            structure_index=i,
            interaction_type="hbond",
            participants=[
                {"role": role, "atom_indices": [j]}
                for role, j in (("donor", 1), ("hydrogen", 2), ("acceptor", 0))
            ],
            measurements={"hydrogen_acceptor_distance": distance},
            evidence=f"synthetic_{n}",
        )
        for n, (i, distance) in enumerate(((0, 0.19), (0, 0.20), (1, 0.21), (2, 0.22)))
    ]
    analysis = msm.Interactions.from_records(
        observations,
        n_atoms=3,
        n_structures=3,
        evaluated_structure_indices=[0, 1, 2],
        method="three_structure_synthetic_reference",
        parameters={"pbc": False},
        measure_units={"hydrogen_acceptor_distance": "nm"},
        software={"molsysmt": msm.__version__},
        source_id="synthetic_linked_frames",
        atom_source_indices=[12, 7, 8],
        source_n_atoms=13,
        structure_source_indices=[4, 9, 18],
        source_n_structures=19,
    )

    def link(axis, source, target, indices):
        return dict(
            axis=axis,
            source=source,
            target=target,
            indices=indices,
            source_name="linked" if source == "interactions" else None,
            target_name=None,
        )

    msm.h5msm.write_layers(
        path,
        topology=model.topology,
        chemical_states=model.chemical_states,
        structures=Structures(coordinates=puw.quantity(np.zeros((3, 3, 3)), "nm")),
        interactions={"linked": analysis},
        associations=[
            link("atom", "interactions", "topology", [2, 0, 1]),
            link("atom", "structures", "topology", [1, 2, 0]),
            link("atom", "chemical_states", "topology", [0, 1, 2]),
            link("structure", "interactions", "structures", [2, 0, 1]),
            link("structure_state", "structures", "chemical_states", [0, 1, 0]),
        ],
        format_version="1.0",
    )


def _displaced(source, destination, atom):
    """Move one stored atom by 0.02 nm while retaining the original interaction table."""
    layers = msm.h5msm.read_layers(
        source, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    structures = layers["structures"]
    xyz = puw.get_value(structures.get_coordinates(), to_unit="nm").copy()
    xyz[0, atom, 0] += 0.02
    structures.set_coordinates(value=puw.quantity(xyz, "nm", form="pint"))
    msm.h5msm.write_layers(destination, **layers, format_version="1.0")


def _tighter_bridge(source, destination):
    """Change only the H–A limit. The second leg is just over 0.2499 nm."""
    layers = msm.h5msm.read_layers(
        source, layers=["structures", "topology", "chemical_states", "associations", "interactions"]
    )
    (analysis,) = layers["interactions"].values()
    limit = analysis.parameters["hbond_parameters"]["distance_threshold"]
    assert limit == {"value": 0.25, "unit": "nm"}
    limit["value"] = 0.2499
    msm.h5msm.write_layers(destination, **layers, format_version="1.0")


def _interface(path, source):
    """Store the declared historical control separately from the ionic reference."""
    from .molsysmt_adapter.complex_corpus import _prepare_control
    from .molsysmt_adapter.projection import _json

    model, analysis, declaration, coordinates = _prepare_control(source)
    name = declaration["profile"]
    history = dict(
        schema="molsysmt.preparation_record@1",
        index_scope="operation",
        output=dict(n_atoms=3159, n_bonds=3193, chemical_state_index=0),
        report=dict(schema="molsyssketcher.interface_control@1", **declaration),
    )
    model.chemical_states.append_preparation_history([history])
    np.testing.assert_array_equal(analysis.atom_source_indices, np.arange(3159))

    def link(axis, start, end):
        return dict(
            axis=axis,
            source=start,
            target=end,
            indices="identity",
            source_name=name if start == "interactions" else None,
            target_name=None,
        )

    msm.h5msm.write_layers(
        path,
        topology=model.topology,
        chemical_states=model.chemical_states,
        structures=model.structures,
        interactions={name: analysis},
        associations=[
            *(
                link("atom", layer, "topology")
                for layer in ("structures", "chemical_states", "interactions")
            ),
            link("structure", "interactions", "structures"),
            link("structure_state", "structures", "chemical_states"),
        ],
        format_version="1.0",
    )
    restored = msm.h5msm.read(path)
    assert restored.chemical_states.get_preparation_history()[-1] == history
    np.testing.assert_array_equal(
        puw.get_value(msm.get(restored, coordinates=True), to_unit="nm"),
        puw.get_value(coordinates, to_unit="nm"),
    )
    for field in ("bonded_atom_pairs", "bond_type"):
        np.testing.assert_array_equal(
            msm.get(restored, element="bond", **{field: True}),
            msm.get(model, element="bond", **{field: True}),
        )
    saved = msm.h5msm.read_layers(path, layers="interactions")["interactions"][name]

    def page(layer, offset):
        return _json(layer.query(structure_indices=[0]).to_page(offset=offset, limit=8), np)

    for offset in (0, 8):
        assert page(saved, offset) == page(analysis, offset)


def stage(destination, *, linked=False, interface=False):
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

    if interface:
        _displaced(destination / "4g0c-water-bridge.h5msm", destination / "4g0c-moved.h5msm", 34)
        _tighter_bridge(
            destination / "4g0c-water-bridge.h5msm", destination / "4g0c-threshold.h5msm"
        )
        _interface(
            destination / "1brs-historical.h5msm",
            shared / "molsyssketcher/local_data/native/d49-20261203/barnase_barstar.h5msm",
        )
    _synthetic_pages(destination / "synthetic-pages.h5msm")
    _synthetic_pages(destination / "negative-distance.h5msm", invalid_last=True)
    if linked:
        _linked_frames(destination / "synthetic-linked.h5msm")
        _synthetic_pages(destination / "synthetic-relations.h5msm", relations=True)
        _synthetic_pages(destination / "synthetic-empty-pair.h5msm", empty_pair=True)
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument(
        "--linked",
        action="store_true",
        help="Include RDKit role tracking and sparse relation controls",
    )
    parser.add_argument(
        "--interface", action="store_true", help="Include the historical 1BRS control"
    )
    args = parser.parse_args()
    stage(args.destination, linked=args.linked, interface=args.interface)
