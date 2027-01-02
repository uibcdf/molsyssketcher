"""Compare both hosts' indexed summaries with the original H5MSM axes and pages."""

import argparse
import csv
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


def _printed_participants(path, document, visible):
    """Resolve each printed role against native offsets, not the displayed row number."""
    page = document["page"]
    native = page["native"]["page"]
    bindings = {a["index"]: a for a in page["correspondence"]["atoms"]}
    parents = {p["parentIndex"]: p for p in document["parents"]}
    origins = {
        atom["index"]: atom
        for p in parents.values()
        for atom in p.get("summary", {}).get("provenance", {}).get("h5msmAtoms", [])
    }
    legend = ElementTree.parse(path).find(".//*[@data-layer='figure-legend']")
    printed = legend.findall("./*[@data-participant]")
    expected = []
    for occurrence in visible:
        position = native["occurrence_indices"].index(occurrence)
        relation = native["relation_indices"][position]
        index = native["relation_catalog_indices"].index(relation)
        start, stop = native["relation_participant_offsets"][index : index + 2]
        for participant, slot in enumerate(range(start, stop)):
            role = native["participant_roles"][slot].replace("_", " ")
            a, b = native["participant_atom_offsets"][slot : slot + 2]
            for offset, atom in enumerate(native["participant_atoms"][a:b]):
                expected.append((occurrence, participant, role, offset, b - a, atom))
    for node, (occurrence, participant, role, offset, count, index) in zip(
        printed, expected, strict=True
    ):
        assert node.get("data-occurrence") == str(occurrence)
        assert node.get("data-participant") == str(participant)
        assert node.get("data-atom-position") == str(offset)
        prefix = f"{participant} · {role} · "
        if count > 1:
            prefix += f"atom {offset + 1} of {count} · "
        text = " ".join("".join(node.itertext()).split())
        assert text.startswith(prefix)
        label = text[len(prefix) :]
        binding = bindings[index]
        parent = parents[binding["parentIndex"]]
        assert label.startswith(parent["label"] + " " + binding["atomId"])
        if index in origins:
            source = origins[index]
            assert f"prepared atom {source['topologyIndex']}" in label
            if source["isotope"] is not None:
                assert f"isotope {source['isotope']}" in label
            if source["depositedIndex"] is not None:
                assert f"deposited atom {source['depositedIndex']}" in label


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


def _tables(directory, name, document, ids):
    page = document["page"]
    original = page["native"]["page"]
    bindings = {a["index"]: a for a in page["correspondence"]["atoms"]}
    origins = [p["summary"]["provenance"] for p in document["parents"]]
    atoms = {a["index"]: a for source in origins for a in source["h5msmAtoms"]}
    frame = origins[0]["frame"]
    tables = {"measurements": [], "participants": []}
    for i in ids:
        pos = original["occurrence_indices"].index(i)
        relation = original["relation_indices"][pos]
        k = original["relation_catalog_indices"].index(relation)
        scope = dict(
            owner=page["analysis"]["owner"],
            analysis=page["analysis"]["id"],
            generation=page["analysis"]["generation"],
            method=original["method"],
            structure_index=page["structureIndex"],
            source_structure_index=frame["sourceIndex"],
            stored_structure_index=frame["structureIndex"],
            chemical_state_index=frame["chemicalStateIndex"],
            page_quantities="unverified" if name == "unverified" else "verified",
            draft_context="",
            query_offset=original["offset"],
            query_total=original["total_count"],
            retained=len(original["occurrence_indices"]),
            visible=len(ids),
            occurrence_index=i,
            relation_index=relation,
            interaction_type=original["relation_types"][k],
            evidence=original["evidence"][pos],
        )
        for field, values in original["measurements"].items():
            tables["measurements"].append(
                dict(scope, field=field, value=values[pos], unit=original["measure_units"][field])
            )
        start, end = original["relation_participant_offsets"][k : k + 2]
        for participant, role in enumerate(range(start, end)):
            lo, hi = original["participant_atom_offsets"][role : role + 2]
            for offset, index in enumerate(original["participant_atoms"][lo:hi]):
                atom = atoms[index]
                binding = bindings[index]
                tables["participants"].append(
                    dict(
                        scope,
                        participant_index=participant,
                        role=original["participant_roles"][role],
                        atom_position=offset,
                        atom_index=index,
                        source_atom_index=original["atom_source_indices"][index],
                        parent_index=binding["parentIndex"],
                        atom_id=binding["atomId"],
                        topology_index=atom["topologyIndex"],
                        deposited_index=atom["depositedIndex"],
                        deposited_id="",
                        name=atom["name"],
                        element=atom["element"],
                        isotope=atom["isotope"],
                        image="",
                    )
                )
    for table, expected in tables.items():
        path = directory / f"{name}-{table}.csv"
        with path.open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        for row, ref in zip(rows, expected, strict=True):
            if "value" in ref:
                assert float(row.pop("value")) == ref.pop("value")
            assert row == {key: "" if value is None else str(value) for key, value in ref.items()}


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
            _printed_participants(svg, document, native["occurrence_indices"])
            if case in ("ionic", "bridge"):
                _tables(output, case, document, native["occurrence_indices"])
            if case == "first":
                _tables(output, "unverified", document, native["occurrence_indices"])
                _printed_readings(
                    output / "unverified.svg", native, native["occurrence_indices"], verified=False
                )
            if case == "last":
                _tables(output, "filtered", document, [9, 15])
                filtered = _read(output / "filtered.json")
                column = _read(output / "column.json")
                assert filtered["presentation"] == {"collapsedParents": []}
                assert column == {
                    **filtered,
                    "presentation": {
                        "collapsedParents": [],
                        "observationLayout": "between-source-summaries",
                    },
                }
                for table in ("measurements", "participants"):
                    assert (output / f"column-{table}.csv").read_bytes() == (
                        output / f"filtered-{table}.csv"
                    ).read_bytes()
                for name, ids in (("filtered", [9, 15]), ("column", [9, 15]), ("hidden", [])):
                    subset = _read(output / (name + ".json"))
                    assert subset["document"] == document
                    assert subset["filter"]["occurrenceIndices"] == ids
                    figure = output / (name + ".svg")
                    _verify_system_figure(path, subset, figure)
                    _printed_readings(figure, native, ids)
                    _printed_participants(figure, document, ids)
                before, after = (_read(output / f"{name}.svg") for name in ("filtered", "column"))
                assert before["layout"] != after["layout"] == "between-source-summaries@1"
                assert before["inspection"]["observations"] == after["inspection"]["observations"]
                assert before["inspection"]["quantities"] == after["inspection"]["quantities"]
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
