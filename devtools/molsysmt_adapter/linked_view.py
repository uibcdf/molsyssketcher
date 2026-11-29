"""Prepare the 3D model through public MolSysMT and MolSysViewer operations."""

import argparse
import hashlib
import json
from pathlib import Path

from .complex_corpus import EXPECTED_SOURCE_SHA256
from .complex_corpus import OUTPUT as INTERFACE


def prepare(output, *, source=None):
    import molsysmt as msm
    import molsysviewer as msv
    import numpy as np

    if source is None:
        source = Path(msm.systems["Barnase-Barstar"]["barnase_barstar.h5msm"])
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if digest != EXPECTED_SOURCE_SHA256:
        raise ValueError("Pass the checksum-pinned prepared source model with --source.")
    fixture = json.loads(INTERFACE.read_text())
    diagram = fixture["cases"][0]["input"]
    projection = diagram["page"]
    selected = sorted({atom["sourceIndex"] for atom in projection["correspondence"]["atoms"]})
    original = msm.convert(str(source), to_form="molsysmt.MolSys")
    source_ids = msm.get(original, element="atom", atom_id=True)
    subset = msm.extract(original, selection=selected, structure_indices=[0])
    # Exercise an explicit nonidentity permutation. Model indices cannot be
    # substituted for the original MolSysMT indices or guessed from labels.
    order = list(reversed(range(len(selected))))
    permuted = msm.basic.permute_atoms(subset, order, return_report=True)
    model = permuted["molecular_system"]
    indices = [selected[i] for i in permuted["report"]["output_to_source_atom_indices"]]
    assert msm.get(model, element="atom", atom_id=True) == [source_ids[i] for i in indices]
    coordinates = msm.get(model, coordinates=True)
    expected = msm.pyunitwizard.get_value(msm.get(original, coordinates=True), to_unit="nm")
    np.testing.assert_array_equal(
        msm.pyunitwizard.get_value(coordinates, to_unit="nm"), expected[:, indices]
    )
    # The second viewer frame is a lifecycle control. It has no scientific
    # correspondence to another evaluated structure in the source analysis.
    model = msm.concatenate_structures([model, model])
    assert msm.get(model, n_structures=True) == 2

    output.mkdir(parents=True, exist_ok=False)
    with msv.new_view(model) as view:
        view.whole.set_representation("ball-and-stick")
        view.export.html(
            str(output / "viewer.html"),
            shared_runtime=["./viewer.js"],
            inline_messages=False,
            include_controls=False,
            include_popout=False,
        )
    sidecar = json.loads((output / "viewer.html.messages.json").read_text())
    assert sidecar["format"] == "molsysviewer-messages"
    asset = Path(msv.__file__).resolve().with_name("viewer.js")
    record = {
        "diagram": diagram,
        "messages": sidecar["messages"],
        "source": {"sha256": digest, "file": source.name, "frame": 0},
        "runtime": {
            "version": msv.__version__,
            "sha256": hashlib.sha256(asset.read_bytes()).hexdigest(),
        },
        "binding": {
            "analysis": projection["analysis"],
            "sourceStructureIndex": projection["native"]["page"]["structure_source_indices"][
                projection["structureIndex"]
            ],
            "target": {
                "model": {
                    "owner": "molsyssketcher-linked-example",
                    "id": "prepared-1BRS-residue-subset",
                    "generation": "1",
                },
                "structureIndex": 0,
                "atomCount": len(indices),
            },
            "atoms": [{"sourceIndex": atom, "viewerIndex": i} for i, atom in enumerate(indices)],
        },
    }
    (output / "linked.json").write_text(json.dumps(record, allow_nan=False) + "\n")
    print(f"Prepared {len(indices)} mapped viewer atoms and two viewer frames.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, help="Reviewed Barnase–Barstar H5MSM model")
    options = parser.parse_args()
    prepare(options.output, source=options.source)
