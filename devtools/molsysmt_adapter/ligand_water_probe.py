"""Measure candidate 4G0C legs on the exact deposited atom axis."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

SOURCE_SHA256 = "23e36ed2d63c8b1155a3ee77751a01812ae2c5a45caf821ae46544a25ea8d4b7"
SITES = (
    ("AZM", "302", "N4", "4067"),
    ("AZM", "302", "DN4", "4077"),
    ("DOD", "1106", "O", "4393"),
    ("DOD", "1106", "D1", "4394"),
    ("DOD", "1106", "D2", "4395"),
    ("PRO", "201", "O", "3051"),
)


def measure(source):
    import molsysmt as msm
    import pyunitwizard as puw
    from pandas import isna

    if (
        source.stat().st_size > 1_500_000
        or sha256(source.read_bytes()).hexdigest() != SOURCE_SHA256
    ):
        raise ValueError("Supply the checksum-pinned public 4G0C mmCIF.")
    options = {"to_form": "molsysmt.MolSys"}
    system = msm.convert(str(source), get_missing_bonds=False, **options)
    sites = []
    for group, group_id, name, source_id in SITES:
        selected = msm.select(
            system,
            selection=f'group_name == "{group}" and group_id == "{group_id}" and atom_name == "{name}"',
        )
        if len(selected) != 1:
            raise ValueError(f"Expected one deposited {group} {group_id} {name}.")
        (index,) = map(int, selected)
        atom = system.topology.atoms.loc[index]
        if str(atom["atom_id"]) != source_id:
            raise ValueError(f"The native axis did not retain deposited atom ID {source_id}.")
        sites.append(
            {
                "index": index,
                "atomSiteId": source_id,
                "group": group,
                "authorGroupId": group_id,
                "name": name,
                "nativeElement": atom["atom_type"],
                "nativeIsotope": None if isna(atom["isotope"]) else int(atom["isotope"]),
            }
        )
    donor, hydrogen, water, first, second, acceptor = (site["index"] for site in sites)
    triplets = [[donor, hydrogen, water], [water, first, acceptor], [water, second, acceptor]]
    frame = {"structure_indices": [0], "pbc": False}
    geometry = {**frame, "use_gpu": False}
    angles = msm.structure.get_angles(system, triplets, **geometry)
    distances = []
    for column in (0, 1):
        measured = msm.structure.get_distances(
            system,
            selection=[triplet[column] for triplet in triplets],
            selection_2=[triplet[-1] for triplet in triplets],
            pairs=True,
            parallel=False,
            num_threads=1,
            **geometry,
        )
        distances.append(puw.get_value(measured, to_unit="nm")[0].tolist())
    candidates = [
        {
            "donorHydrogenAcceptor": triplet,
            "donorAcceptorNm": da,
            "hydrogenAcceptorNm": ha,
            "angleRadians": angle,
            "angleDegrees": degrees,
        }
        for triplet, da, ha, angle, degrees in zip(
            triplets,
            *distances,
            puw.get_value(angles, to_unit="radians")[0].tolist(),
            puw.get_value(angles, to_unit="degrees")[0].tolist(),
            strict=True,
        )
    ]
    detection = []
    for infer_bonds in (False, True):
        candidate = (
            msm.convert(str(source), get_missing_bonds=True, **options) if infer_bonds else system
        )
        try:
            result = msm.interactions.water_bridges.get_water_bridges(
                candidate,
                selection='group_name == "AZM" and group_id == "302"',
                selection_mode="incident",
                hbond_method="baker_hubbard",
                heavy_mode="off",
                **frame,
            )
        except msm.StructuralInconsistencyError as error:
            detection.append(
                {
                    "getMissingBonds": infer_bonds,
                    "error": type(error).__name__,
                    "message": str(error),
                }
            )
        else:
            detection.append({"getMissingBonds": infer_bonds, "occurrences": result.n_interactions})
    return {
        "schemaVersion": 1,
        "source": "4G0C",
        "sourceSha256": SOURCE_SHA256,
        "molsysmt": msm.__version__,
        "pyunitwizard": puw.__version__,
        "structureIndex": 0,
        "pbc": False,
        "atomCount": len(system.topology.atoms),
        "sites": sites,
        "geometricCandidates": candidates,
        "nativeWaterDetection": detection,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    report = measure(options.source)
    with options.output.open("x", encoding="utf-8") as handle:
        json.dump(report, handle, allow_nan=False, indent=2)
        handle.write("\n")


if __name__ == "__main__":
    main()
