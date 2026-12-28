"""Compare both hosts' indexed summaries with the original H5MSM axes and pages."""

import argparse
import re
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree

import molsysmt as msm
import pyunitwizard as puw
from pandas import isna

from .check_owner_exports import SVG, _page, _read
from .check_system_structures import _verify_page, _verify_system_figure
from .molsysmt_adapter.complex_corpus import EXPECTED_SOURCE_SHA256

CASES = (
    ("temporal", "temporal-presence", 0),
    ("charge", "1iep-cation-pi", 0),
    ("ionic", "1brs-ionic", 0),
    ("bridge", "4g0c-water-bridge", 0),
    ("first", "1brs-historical", 0),
    ("last", "1brs-historical", 8),
)


def _identities(document, layers, case):
    table = layers["topology"].atoms
    page = document["page"]
    atoms = {}
    for parent in document["parents"]:
        origin = parent["summary"]["provenance"]
        assert origin["frame"]["preparation"]["generation"] == page["analysis"]["generation"]
        for row in origin["h5msmAtoms"]:
            i = row["index"]
            # These five carriers use an identity analysis-to-topology map.
            assert i == row["topologyIndex"] and i not in atoms
            assert row["sourceIndex"] == page["native"]["page"]["atom_source_indices"][i]
            for column, key in (
                ("atom_name", "name"),
                ("atom_type", "element"),
                ("isotope", "isotope"),
            ):
                value = table.iloc[i][column]
                assert row[key] == (None if isna(value) else value)
            atoms[i] = row
    assert set(atoms) == {a["index"] for a in page["correspondence"]["atoms"]}
    if case == "bridge":
        assert [
            (i, atoms[i]["sourceIndex"], atoms[i]["element"], atoms[i]["isotope"]) for i in (34, 31)
        ] == [(34, 4394, "H", 2), (31, 4076, "H", 2)]
        assert len(page["native"]["quantityRecords"]) == 10
    if case == "temporal" or case == "bridge":
        return
    report = layers["chemical_states"].get_preparation_history()[-1]["report"]
    if case == "charge":
        assert [p["net_formal_charge"] for p in report["source_parts"]] == [37, 1]
        assert [p["chemistry"] for p in report["source_parts"]] == [
            "rdkit_pdb_perception",
            "sdf_declared",
        ]
        assert page["native"]["page"]["total_count"] == 0
    elif case == "ionic":
        deposited = {
            i: a["atom_index"]
            for f in report["fragments"]
            for i, a in zip(f["output_atom_indices"], f["source_atoms"], strict=True)
        }
        for parent in document["parents"]:
            assert (
                parent["summary"]["provenance"]["depositedSource"]["sha256"]
                == report["source_sha256"]
            )
        assert all(a["depositedIndex"] == deposited[i] for i, a in atoms.items())
        assert atoms[17]["name"] == "OD1" and deposited[17] == 2896
    else:
        assert report["source"]["sha256"] == EXPECTED_SOURCE_SHA256
        assert (
            report["profile"]
            == page["analysis"]["id"]
            == "barnase-barstar-legacy-covalent-control@1"
        )
        assert report["assumptions"]["completeConnectivity"] is True
        assert report["assignments"]["value"] == "covalent"
        assert [p["label"] for p in document["parents"]] == [
            "Selection A · BARNASE",
            "Selection B · BARSTAR",
        ]
        native = page["native"]["page"]
        assert native["total_count"] == 16
        if case == "first":
            assert native["participant_atoms"][:3] == [431, 432, 2400]
        else:
            assert native["participant_atoms"][-3:] == [2267, 2268, 896]


def _printed_readings(path, native, visible, *, verified=True):
    """Read the printed columns independently of tooltips and embedded records."""
    (legend,) = ElementTree.parse(path).findall(".//*[@data-layer='figure-legend']")
    lines = ["".join(node.itertext()) for node in legend.findall(SVG + "text")]
    blocks = legend.findall("./*[@data-layer='measurement-table']")
    assert bool(blocks) == bool(visible)
    hidden = not visible and bool(native["occurrence_indices"])
    assert ("The filter hides all retained observations." in lines) == hidden
    headings = [line for line in lines if line.startswith("Visible measurements")]
    if not visible:
        assert not headings
        return
    status = "verified by host" if verified else "unverified"
    assert headings == ["Visible measurements · Page quantities " + status]
    assert any("Unverified page measurements" in line for line in lines) != verified
    position = 0
    for block in blocks:
        cells = [node.text for node in block.findall(SVG + "text")]
        count = cells.index("Measurement (unit)")
        assert count > 0
        ids = visible[position : position + count]
        assert cells[:count] == [f"Occurrence {i}" for i in ids]
        indices = [native["occurrence_indices"].index(i) for i in ids]
        assert cells[count + 1 : 2 * count + 1] == [
            f"Relation {native['relation_indices'][i]}" for i in indices
        ]
        start = 2 * count + 1
        for field, values in native["measurements"].items():
            name = field.replace("_", " ")
            name = re.sub(r"\bdha angle$", "D–H–A angle", name)
            name = re.sub(r"\bhda angle$", "H–D–A angle", name)
            assert cells[start] == f"{name} ({native['measure_units'][field]})"
            assert [float(v) for v in cells[start + 1 : start + count + 1]] == [
                values[i] for i in indices
            ]
            start += count + 1
        assert start == len(cells)
        position += count
    assert position == len(visible)


def verify(inputs, outputs, locate=()):
    for case, name, offset in CASES:
        path = inputs / (name + ".h5msm")
        layers = msm.h5msm.read_layers(path, layers=["topology", "chemical_states", "interactions"])
        (identifier,) = layers["interactions"]
        first = outputs[0] / (case + ".json")
        document = _read(first)["document"]
        page = document["page"]
        assert page["analysis"] == {
            "id": identifier,
            "generation": sha256(path.read_bytes()).hexdigest(),
            "owner": "MolSysMT",
        }
        _verify_page(page["native"], layers["interactions"][identifier], 0, offset)
        _identities(document, layers, case)
        for output in outputs:
            saved = output / first.name
            assert saved.read_bytes() == first.read_bytes()
            svg = output / (case + ".svg")
            interaction = _read(saved)
            _page(interaction, document)
            _, lines = _verify_system_figure(path, interaction, svg)
            native = page["native"]["page"]
            _printed_readings(svg, native, native["occurrence_indices"])
            if case == "first":
                _printed_readings(
                    output / "unverified.svg", native, native["occurrence_indices"], verified=False
                )
            if case == "last":
                for name, ids in (("filtered", [9, 15]), ("hidden", [])):
                    subset = _read(output / (name + ".json"))
                    assert subset["document"] == document
                    assert subset["filter"]["occurrenceIndices"] == ids
                    figure = output / (name + ".svg")
                    _verify_system_figure(path, subset, figure)
                    _printed_readings(figure, native, ids)
            text = " ".join(" ".join(lines).split())
            if case == "ionic":
                assert "Minimum distance ≤ 0.35 nm" in text
                assert "One float64 step" in text
            if case in ("bridge", "first", "last"):
                assert "H–A < 0.25 nm" in text
                assert "D–H–A > 2.0943951023931953 rad" in text
                assert ("on each bridge leg" in text) == (case == "bridge")
            assert interaction["filter"]["occurrenceIndices"] is None
        if case == "first" and locate:
            # Compare both figures to the independently checked first page.
            # Two identical exports could carry the same wrong source.
            reference = _read(first)
            for directory in locate:
                for step in ("before", "located"):
                    _verify_system_figure(path, reference, directory / f"interaction-{step}.svg")
                    molecule = _read(directory / f"molecular-{step}.svg")
                    assert molecule["figure"]["scope"] == "complete-molecule"
                    assert molecule["atomMapNumbers"] == [
                        {"atomId": f"atom:{index}", "atomMapNumber": number}
                        for index, number in enumerate((1234, 999, 7, 7))
                    ]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    parser.add_argument("--locate", type=Path, nargs="+", help="Additional locator output folders")
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.outputs, args.locate)
            print(
                f"Verified {len(CASES)} native pages and JSON/SVG pairs from {len(args.outputs)} hosts under {'/'.join(units)}."
            )
            if args.locate:
                print(f"Verified locator figures from {len(args.locate)} hosts before and after.")
