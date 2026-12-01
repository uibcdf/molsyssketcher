"""Receive actual browser SVG bond geometry with native RDKit (source tooling).

This is a finite corpus oracle, not a production chemical image interpreter.
Atom identities/attributes and endpoint membership are supplied; bond orders and
wedge polarity/origin come from DOM primitives, never depiction style/from tags.
RDKit alone interprets the reconstructed graph and its nonphysical 2D geometry.
"""

import argparse
import copy
import json
import math
from pathlib import Path

from rdkit import Chem, rdBase
from rdkit.Geometry import Point3D


def distance(a, b):
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def midpoint(a, b):
    return {key: (a[key] + b[key]) / 2 for key in ("x", "y")}


def directed_arrow(shapes, first, second, positions):
    """Resolve a dative arrow from shaft and open tip in the painted geometry."""
    shaft, head = (
        next(shape for shape in shapes if shape["tag"] == tag) for tag in ("line", "polyline")
    )
    base, end = shaft["points"]
    a, tip, b = head["points"]
    length = distance(base, end)
    assert length > 0 and distance(end, tip) < 0.001
    ux, uy = (end["x"] - base["x"]) / length, (end["y"] - base["y"]) / length

    def coordinates(point):
        x, y = point["x"] - base["x"], point["y"] - base["y"]
        return x * ux + y * uy, x * -uy + y * ux

    ax, ay = coordinates(a)
    bx, by = coordinates(b)
    assert 0 < ax < length and abs(ax - bx) < 0.001
    assert ay * by < 0 and abs(ay + by) < 0.001
    start, finish = coordinates(positions[first]), coordinates(positions[second])
    if start[0] > finish[0]:
        first, second = second, first
        start, finish = finish, start
    assert start[0] <= 0 < length <= finish[0]
    assert abs(start[1]) < 0.001 and abs(finish[1]) < 0.001
    return first, second


def reconstruct_molecule(item):
    document = item["document"]
    molecule = Chem.RWMol()
    radicals = {}
    for mark in item.get("radicalMarks", []):
        assert mark["width"] > 0 and mark["atomId"] not in radicals
        radicals[mark["atomId"]] = mark["count"]
    assert radicals == {
        atom["id"]: atom["radicalElectrons"]
        for atom in document["atoms"]
        if "radicalElectrons" in atom
    }
    indices = {}
    for atom in document["atoms"]:
        native = Chem.Atom(atom["element"])
        native.SetFormalCharge(atom["formalCharge"])
        native.SetIsotope(atom["isotope"] or 0)
        if "atomMapNumber" in atom:
            native.SetAtomMapNum(atom["atomMapNumber"], strict=False)
        if atom["id"] in radicals:
            native.SetNoImplicit(True)
            native.SetNumExplicitHs(atom["hydrogenCount"])
            native.SetNumRadicalElectrons(radicals[atom["id"]])
        indices[atom["id"]] = molecule.AddAtom(native)
    positions = {atom["semanticId"]: atom["position"] for atom in item["sceneAtoms"]}
    drawings = {bond["semanticId"]: bond["shapes"] for bond in item["bonds"]}
    assert len(drawings) == len(document["bonds"])
    for bond in document["bonds"]:
        shapes = drawings[bond["id"]]
        first, second = bond["atoms"]
        if sorted(shape["tag"] for shape in shapes) == ["line", "polyline"]:
            donor, acceptor = directed_arrow(shapes, first, second, positions)
            molecule.AddBond(indices[donor], indices[acceptor], Chem.BondType.DATIVE)
            continue
        direction = None
        order = 1
        if len(shapes) == 1 and shapes[0]["tag"] == "polygon":
            points = shapes[0]["points"]
            assert len(points) == 3

            def angle(index):
                a, b, c = points[index], points[(index + 1) % 3], points[(index + 2) % 3]
                return math.acos(
                    max(
                        -1,
                        min(
                            1,
                            sum((b[k] - a[k]) * (c[k] - a[k]) for k in ("x", "y"))
                            / (distance(a, b) * distance(a, c)),
                        ),
                    )
                )

            apex = min(range(3), key=angle)
            narrow = points[apex]
            wide = midpoint(points[(apex + 1) % 3], points[(apex + 2) % 3])
            direction = Chem.BondDir.BEGINWEDGE
        elif len(shapes) == 8 and all(shape["tag"] == "line" for shape in shapes):
            bars = sorted(shapes, key=lambda s: distance(*s["points"]))
            start, end = bars[0]["points"], bars[-1]["points"]
            a, b = midpoint(*start), midpoint(*end)
            small, large = distance(*start), distance(*end)
            assert 0 < small < large
            # Extrapolate the actual hatch width gradient to zero width.
            narrow = {k: a[k] - (b[k] - a[k]) * small / (large - small) for k in ("x", "y")}
            wide = b
            direction = Chem.BondDir.BEGINDASH
        elif len(shapes) == 1 and shapes[0]["tag"] == "polyline":
            points = shapes[0]["points"]
            narrow, wide = points[0], points[-1]
            dx, dy = wide["x"] - narrow["x"], wide["y"] - narrow["y"]
            length = math.hypot(dx, dy)
            assert length > 0
            deviations = [
                (dx * (p["y"] - narrow["y"]) - dy * (p["x"] - narrow["x"])) / length for p in points
            ]
            assert min(deviations) < -0.1 and max(deviations) > 0.1
            direction = Chem.BondDir.UNKNOWN
        else:
            assert len(shapes) in (1, 2, 3)
            assert all(shape["tag"] == "line" for shape in shapes)
            order = len(shapes)
            narrow, wide = [
                {k: sum(shape["points"][i][k] for shape in shapes) / order for k in ("x", "y")}
                for i in (0, 1)
            ]
            if order == 2:
                # Offset a stroke from the common bond axis at each end.
                dx, dy = wide["x"] - narrow["x"], wide["y"] - narrow["y"]
                length = math.hypot(dx, dy)
                assert length > 0

                def side(point, center):
                    return (
                        dx * (point["y"] - center["y"]) - dy * (point["x"] - center["x"])
                    ) / length

                a, b = [
                    side(point, center)
                    for point, center in zip(shapes[0]["points"], (narrow, wide), strict=True)
                ]
                assert abs(a) > 0.1 and abs(b) > 0.1
                if a * b < 0:
                    direction = Chem.BondDir.EITHERDOUBLE
        if distance(narrow, positions[second]) < distance(narrow, positions[first]):
            first, second = second, first
        assert distance(narrow, positions[first]) < 0.001
        # Final hatch is intentionally inset; all other centers meet endpoints.
        inset = distance(positions[first], positions[second]) / 16 if len(shapes) == 8 else 0
        assert distance(wide, positions[second]) < inset + 0.001
        molecule.AddBond(
            indices[first],
            indices[second],
            (None, Chem.BondType.SINGLE, Chem.BondType.DOUBLE, Chem.BondType.TRIPLE)[order],
        )
        if direction is not None:
            native_bond = molecule.GetBondBetweenAtoms(indices[first], indices[second])
            native_bond.SetBondDir(direction)
            if direction == Chem.BondDir.EITHERDOUBLE:
                native_bond.SetStereo(Chem.BondStereo.STEREOANY)
    native = molecule.GetMol()
    Chem.SanitizeMol(native)
    conformer = Chem.Conformer(native.GetNumAtoms())
    conformer.Set3D(False)
    for atom_id, index in indices.items():
        point = positions[atom_id]
        conformer.SetAtomPosition(index, Point3D(point["x"], -point["y"], 0))
    native.AddConformer(conformer)
    Chem.AssignChiralTypesFromBondDirs(native)
    # Native coordinate receiving used by RDKit's own MOL parser; the pinned
    # Python binding labels this function deprecated but still exposes it.
    Chem.DetectBondStereochemistry(native)
    Chem.AssignStereochemistry(native, cleanIt=True, force=True)
    block = Chem.MolToMolBlock(
        native, forceV3000=any(atom.GetAtomMapNum() > 999 for atom in native.GetAtoms())
    )
    received = Chem.MolFromMolBlock(block, removeHs=False)
    assert received is not None
    assert all(
        received.GetAtomWithIdx(indices[atom_id]).GetNumRadicalElectrons() == count
        for atom_id, count in radicals.items()
    )
    return received


def reconstruct(item):
    return Chem.MolToSmiles(reconstruct_molecule(item), isomericSmiles=True)


def verify(path):
    drawings = json.loads(Path(path).read_text())
    assert len(drawings) == 12, "Receive every declared native control"
    results = {}
    for item in drawings:
        result = reconstruct(item)
        assert result == item["referenceSmiles"], (item["id"], result, item["referenceSmiles"])
        results[item["id"]] = result

    # Meaningful adverse controls: mirroring actual geometry must invert the
    # tetrahedron, while mirroring an alkene keeps its relative E/Z relationship.
    for case_id in ("tetra-a", "tetra-b", "alkene-a", "alkene-b"):
        mirrored = copy.deepcopy(next(item for item in drawings if item["id"] == case_id))
        for atom in mirrored["sceneAtoms"]:
            atom["position"]["x"] *= -1
        for bond in mirrored["bonds"]:
            for shape in bond["shapes"]:
                for point in shape["points"]:
                    point["x"] *= -1
        comparison = reconstruct(mirrored) == results[case_id]
        assert comparison == case_id.startswith("alkene"), case_id
    assert results["tetra-a"] != results["tetra-b"]
    assert results["alkene-a"] != results["alkene-b"]
    print(
        json.dumps(
            {"rdkit": rdBase.rdkitVersion, "received": results, "mirrorControls": 4}, indent=2
        )
    )


def verify_reading(path):
    expected = {"charged-branches", "polyphosphate", "hydroxy-ring", "wedge"}
    verify_selection(path, expected)


def verify_import(path):
    from devtools.rdkit_adapter.import_controls import (
        ASSIGNED_ALKENES,
        ASSIGNED_TETRAHEDRAL,
        CASES,
        UNKNOWN_ALKENES,
        UNKNOWN_TETRAHEDRAL,
    )

    verify_selection(
        path,
        {case_id for case_id, _, _ in CASES},
        UNKNOWN_ALKENES,
        UNKNOWN_TETRAHEDRAL,
        ASSIGNED_ALKENES,
        ASSIGNED_TETRAHEDRAL,
    )


def verify_selection(
    path,
    expected,
    unknown_alkenes=None,
    unknown_tetrahedral=None,
    assigned_alkenes=None,
    assigned_tetrahedral=None,
):
    drawings = json.loads(Path(path).read_text())
    assert len(drawings) == len(expected) and {item["id"] for item in drawings} == expected
    results = []
    for item in drawings:
        molecule = reconstruct_molecule(item)
        result = Chem.MolToSmiles(molecule, isomericSmiles=True)
        assert result == item["referenceSmiles"], (item["id"], result, item["referenceSmiles"])
        chemistry = {"id": item["id"], "bonds": len(item["bonds"]), "isomericSmiles": result}
        if assigned_alkenes is not None:
            assigned = assigned_alkenes.get(item["id"], {})
            verify_assigned_double_stereo(molecule, item["document"], assigned)
            if assigned:
                chemistry["assignedDoubleStereo"] = assigned
        if assigned_tetrahedral is not None:
            assigned = assigned_tetrahedral.get(item["id"], {})
            verify_assigned_tetrahedral_stereo(molecule, item["document"], assigned)
            if assigned:
                chemistry["assignedTetrahedralStereo"] = assigned
        if unknown_alkenes is not None:
            unknown = [
                sorted((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()))
                for bond in molecule.GetBonds()
                if bond.GetStereo() == Chem.BondStereo.STEREOANY
            ]
            expected_unknown = unknown_alkenes.get(item["id"])
            assert unknown == ([sorted(expected_unknown)] if expected_unknown else []), item["id"]
            if unknown:
                chemistry["unknownDoubleEndpoints"] = unknown
        if unknown_tetrahedral is not None:
            marker = unknown_tetrahedral.get(item["id"])
            received = verify_tetrahedral_marker(molecule, marker)
            if received:
                chemistry["unknownTetrahedral"] = received
        results.append(chemistry)
    print(json.dumps({"rdkit": rdBase.rdkitVersion, "received": results}, indent=2))


def verify_assigned_tetrahedral_stereo(molecule, document, expected):
    from rdkit.Chem import rdCIPLabeler

    assert {
        atom["providerIndex"]: atom["assignedTetrahedralStereo"]
        for atom in document["atoms"]
        if "assignedTetrahedralStereo" in atom
    } == expected
    for atom in molecule.GetAtoms():
        atom.ClearProp("_CIPCode")
    rdCIPLabeler.AssignCIPLabels(molecule, bondsToLabel=[], maxRecursiveIterations=100_000)
    observed = {
        atom.GetIdx(): atom.GetProp("_CIPCode")
        for atom in molecule.GetAtoms()
        if atom.HasProp("_CIPCode") and atom.GetIdx() in expected
    }
    assert observed == expected, (document["id"], observed, expected)


def verify_assigned_double_stereo(molecule, document, expected):
    from rdkit.Chem import rdCIPLabeler

    assert {
        bond["providerIndex"]: bond["assignedDoubleStereo"]
        for bond in document["bonds"]
        if "assignedDoubleStereo" in bond
    } == expected
    candidates = [
        bond.GetIdx() for bond in molecule.GetBonds() if bond.GetBondType() == Chem.BondType.DOUBLE
    ]
    for index in candidates:
        molecule.GetBondWithIdx(index).ClearProp("_CIPCode")
    if candidates:
        rdCIPLabeler.AssignCIPLabels(molecule, atomsToLabel=[], bondsToLabel=candidates)
    indices = {atom["id"]: atom["providerIndex"] for atom in document["atoms"]}
    relative_centers = {
        indices[atom]
        for group in document.get("stereoGroups", [])
        if group["kind"] != "absolute"
        for atom in group["atomIds"]
    }
    relative_atoms = (
        {
            index
            for fragment in Chem.GetMolFrags(molecule)
            if relative_centers.intersection(fragment)
            for index in fragment
        }
        if relative_centers
        else set()
    )
    expected_endpoints = {
        frozenset(indices[atom] for atom in bond["atoms"]): expected[bond["providerIndex"]]
        for bond in document["bonds"]
        if bond["providerIndex"] in expected
    }
    assert {
        frozenset((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx())): bond.GetProp("_CIPCode")
        for bond in molecule.GetBonds()
        if bond.GetIdx() in candidates
        and bond.GetBeginAtomIdx() not in relative_atoms
        and bond.HasProp("_CIPCode")
        and bond.GetProp("_CIPCode") in ("E", "Z", "e", "z")
    } == expected_endpoints


def verify_tetrahedral_marker(molecule, marker):
    centers = sorted(
        center.centeredOn
        for center in Chem.FindPotentialStereo(molecule)
        if center.type == Chem.StereoType.Atom_Tetrahedral
        and center.specified == Chem.StereoSpecified.Unknown
    )
    Chem.ReapplyMolBlockWedging(molecule)
    endpoints = [
        sorted((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()))
        for bond in molecule.GetBonds()
        if bond.GetBondDir() == Chem.BondDir.UNKNOWN
    ]
    assert centers == (sorted(marker["centers"]) if marker else [])
    assert endpoints == ([sorted(marker["endpoints"])] if marker else [])
    return {"centers": centers, "endpoints": endpoints[0]} if centers else None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("drawings", type=Path)
    profile = parser.add_mutually_exclusive_group()
    profile.add_argument(
        "--reading", action="store_true", help="receive the molecular reading corpus"
    )
    profile.add_argument(
        "--import",
        dest="import_controls",
        action="store_true",
        help="receive the molecular import corpus",
    )
    profile.add_argument(
        "--figure", action="store_true", help="receive complete scientific SVG figures"
    )
    profile.add_argument(
        "--ligand-contact", action="store_true", help="receive the 1IEP contact ligand fragment"
    )
    profile.add_argument(
        "--reference-hypothesis", action="store_true", help="receive the 1IEP reference hypothesis"
    )
    profile.add_argument(
        "--native-hydrogen-bonds",
        action="store_true",
        help="receive the explicit-hydrogen 1IEP figure",
    )
    args = parser.parse_args()
    if args.figure:
        verify_selection(args.drawings, {"bts-complete-figure", "sdf-complete-figure"})
    elif args.ligand_contact or args.reference_hypothesis or args.native_hydrogen_bonds:
        chemistry = {"1iep-evaluated-empty", "1iep-reopened", "1iep-complete-figure"}
        if args.reference_hypothesis:
            chemistry.update(("1iep-reopened-hypothesis", "1iep-complete-hypothesis-figure"))
        if args.native_hydrogen_bonds:
            chemistry.add("1iep-complete-classified-figure")
        verify_selection(
            args.drawings,
            {f"1iep-page-{offset}" for offset in (0, 3, 6, 9)} | chemistry,
        )
    else:
        verifier = (
            verify_import if args.import_controls else verify_reading if args.reading else verify
        )
        verifier(args.drawings)
