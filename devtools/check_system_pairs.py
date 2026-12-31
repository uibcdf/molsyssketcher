"""Check both comparison tables and the printed SVG against four H5MSM inputs."""

import argparse
import csv
import json
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

import molsysmt as msm
import numpy as np
import pyunitwizard as puw

from .check_owner_exports import SVG, _read
from .check_system_structures import _structure_window, _verify_page
from .molsysmt_adapter.projection import _json

# Explicit expected native IDs keep this check independent of the JS grouping.
# Group numbers are one-based positions in the original unfiltered comparison.
CASES = {
    "directed": ("synthetic-relations", [(1, [0], []), (2, [1], [2])]),
    "sparse": ("synthetic-relations", [(2, [1], [2])]),
    "reversed": ("synthetic-relations", [(2, [], [0])]),
    "owner": ("temporal-presence", [(1, [0, 1], [])]),
    "filtered": ("temporal-presence", [(1, [0, 1], [])]),
    "linked": ("synthetic-linked", [(1, [0, 1], [2])]),
    "refused": ("synthetic-linked", [(1, [0, 1], [2])]),
    "empty": ("synthetic-empty-pair", []),
}


def _observations(layer, index):
    page = layer.query(structure_indices=[index]).to_page(limit=8)
    assert index in page["evaluated_structure_indices"]
    assert len(page["occurrence_indices"]) == page["total_count"]
    assert page["image_vectors"] is None
    result = {}
    for pos, occ in enumerate(page["occurrence_indices"]):
        relation_index = int(page["relation_indices"][pos])
        relation = layer.relation(relation_index)
        assert relation["interaction_type"] == "hbond"
        result[int(occ)] = dict(
            occurrenceIndex=int(occ),
            relationIndex=relation_index,
            evidence=page["evidence"][pos],
            participants=[
                dict(
                    participantIndex=i,
                    role=part["role"],
                    atomIndices=part["atom_indices"].tolist(),
                    sourceAtomIndices=layer.atom_source_indices[part["atom_indices"]].tolist(),
                    image=None,
                )
                for i, part in enumerate(relation["participants"])
            ],
            measurements=[
                dict(field=field, value=float(values[pos]), unit=layer.measure_units[field])
                for field, values in page["measurements"].items()
            ],
        )
    return result


def _original(path):
    ((name, layer),) = msm.h5msm.read_layers(path, layers="interactions")["interactions"].items()
    analysis = dict(owner="MolSysMT", id=name, generation=sha256(path.read_bytes()).hexdigest())
    frames, rows = [], []
    for index in (0, 1):
        records = _observations(layer, index)
        window = _structure_window(path, analysis, index)
        (frame,) = window["attachment"]["frames"]
        assert frame["sourceIndex"] == layer.structure_source_indices[index]
        frames.append(dict(frame, total=len(records)))
        rows.append(records)
    assert frames[0]["preparation"] == frames[1]["preparation"]
    return (
        layer,
        rows,
        dict(
            analysis=analysis,
            sourceId=layer.source_id,
            method=layer.method,
            parameters=_json(layer.parameters, np),
            software=layer.software,
            evaluationScope=_json(layer.evaluation_scope, np),
            frames=frames,
            molecularContext="original",
        ),
    )


def _expected(label, source, cases, rows, original):
    visible = []
    order = [1, 0] if label == "reversed" else [0, 1]
    for number, left, right in cases:
        sides = [
            [rows[i][key] for key in keys] for i, keys in zip(order, (left, right), strict=True)
        ]
        participants = (sides[0] or sides[1])[0]["participants"]
        assert all(o["participants"] == participants for side in sides for o in side)
        visible.append(
            dict(
                number=number,
                type="hbond",
                presence="both" if left and right else "left-only" if left else "right-only",
                roles=[
                    {k: part[k] for k in ("role", "sourceAtomIndices")} for part in participants
                ],
                observations=sides,
            )
        )
    scope = dict(presence="all", role=None, sourceAtomIndex=None)
    if label == "reversed":
        scope["presence"] = "right-only"
    if label == "sparse":
        scope.update(presence="both", role="donor", sourceAtomIndex=12)
    return {
        **original,
        "frames": [original["frames"][i] for i in order],
        "groups": visible,
        "totalGroups": 2 if source == "synthetic-relations" else len(cases),
        "filter": scope,
    }


def _figure(path, expected):
    assert _read(path) == dict(schemaVersion=1, kind="structure-comparison-figure", report=expected)
    root = ElementTree.parse(path).getroot()
    assert root.tag == SVG + "svg"
    assert all(
        child.tag in {SVG + tag for tag in ("metadata", "title", "desc", "text", "rect")}
        for child in root
    )
    lines = [node.text for node in root.iter(SVG + "text")]
    assert expected["analysis"]["generation"] in lines
    assert expected["method"] in lines
    assert f"Groups shown · {len(expected['groups'])} / {expected['totalGroups']}" in lines
    for f in expected["frames"]:
        label = (
            f"Structure {f['analysisIndex']} · Source {f['sourceIndex']} · Stored {f['structureIndex']}"
            f" · Chemical state {f['chemicalStateIndex']} · Evaluated · {f['total']} observation"
        )
        assert label + ("s" if f["total"] != 1 else "") in lines
    presence = {
        "all": "All groups",
        "both": "Present in both",
        "left-only": "Reference only",
        "right-only": "Other only",
    }
    selected = expected["filter"]
    source = selected["sourceAtomIndex"]
    atom = "any source atom" if source is None else f"source atom {source}"
    assert f"{presence[selected['presence']]} · {selected['role'] or 'any role'} · {atom}" in lines
    assert [s for s in lines if s.startswith("Hydrogen bond · ")] == [
        "Hydrogen bond · " + presence[g["presence"]] for g in expected["groups"]
    ]
    printed = []
    for group in expected["groups"]:
        for role in group["roles"]:
            printed.append(f"{role['role']} {role['sourceAtomIndices']}")
        for f, side in zip(expected["frames"], group["observations"], strict=True):
            if not side:
                printed.extend([f"Structure {f['analysisIndex']}", "Absent"])
            for item in side:
                printed.extend(
                    [
                        f"Structure {f['analysisIndex']}",
                        f"Occurrence {item['occurrenceIndex']} · Relation {item['relationIndex']}",
                    ]
                )
                for m in item["measurements"]:
                    printed.append(f"{m['field'].replace('_', ' ')} · {m['value']} {m['unit']}")
    assert [
        s
        for s in lines
        if s.startswith(
            ("donor [", "hydrogen [", "acceptor [", "Occurrence ", "hydrogen acceptor distance · ")
        )
        or (s.startswith("Structure ") and s[10:].isdigit())
        or s == "Absent"
    ] == printed
    if not expected["totalGroups"]:
        assert "Both structures were evaluated with no observations." in lines


def _tables(output, label, expected):
    """Join every row to its own side. Only the evidence table has absence rows."""
    analysis, frames = expected["analysis"], expected["frames"]
    for table in ("evidence", "measurements"):
        path = output / f"{label}-{table}.csv"
        if not expected["groups"]:
            assert not path.exists()
            continue
        with path.open(encoding="utf-8", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            actual = list(reader)
            assert len(set(reader.fieldnames)) == len(reader.fieldnames)
        rows = []
        for group in expected["groups"]:
            for i, items in enumerate(group["observations"]):
                f = frames[i]
                for o in items or [None]:
                    item = dict(
                        owner=analysis["owner"],
                        analysis=analysis["id"],
                        generation=analysis["generation"],
                        source_id=expected["sourceId"],
                        method=expected["method"],
                        molecular_context=expected["molecularContext"],
                        reference_structure_index=frames[0]["analysisIndex"],
                        other_structure_index=frames[1]["analysisIndex"],
                        frames=frames,
                        filter=expected["filter"],
                        total_groups=expected["totalGroups"],
                        listed_groups=len(expected["groups"]),
                        group_number=group["number"],
                        interaction_type=group["type"],
                        roles=group["roles"],
                        side="reference" if i == 0 else "other",
                        structure_index=f["analysisIndex"],
                        source_structure_index=f["sourceIndex"],
                        stored_structure_index=f["structureIndex"],
                        chemical_state_index=f["chemicalStateIndex"],
                        evaluated_total=f["total"],
                        status="present" if o else "absent",
                        occurrence_index=o["occurrenceIndex"] if o else "",
                        relation_index=o["relationIndex"] if o else "",
                        evidence=o["evidence"] if o else "",
                        participants=o["participants"] if o else "",
                    )
                    if table == "evidence":
                        rows.append(item)
                    elif o:
                        rows.extend({**item, **reading} for reading in o["measurements"])
        for record, row in zip(actual, rows, strict=True):
            assert record.keys() == row.keys()
            for key, value in row.items():
                assert (
                    record[key] if isinstance(value, str) else json.loads(record[key])
                ) == value, (label, table, key)


def _mutations(output, expected):
    """Change one fact per copy, leaving both host downloads untouched."""
    with TemporaryDirectory() as directory:
        scratch = Path(directory)
        for suffix in (".svg", "-measurements.csv", "-evidence.csv"):
            name = "owner" + suffix
            (scratch / name).write_bytes((output / name).read_bytes())
        changes = [
            (".svg", b"Occurrence 1 ", b"Occurrence 0 "),
            (".svg", b"0.19 nm</text>", b"0.19 pm</text>"),
            (".svg", b'"sourceAtomIndices":[7]', b'"sourceAtomIndices":[8]'),
            ("-evidence.csv", b'"absent"', b'"present"'),
            ("-measurements.csv", b',0.19,"nm"', b',0,"nm"'),
        ]
        for suffix, before, after in changes:
            path = scratch / ("owner" + suffix)
            data = path.read_bytes()
            assert before in data, before
            path.write_bytes(data.replace(before, after, 1))
            try:
                if suffix == ".svg":
                    _figure(path, expected)
                else:
                    _tables(scratch, "owner", expected)
            except AssertionError:
                pass
            else:
                raise AssertionError(f"Readback accepted a changed {before!r}")
            finally:
                path.write_bytes(data)


def verify(inputs, outputs):
    sources = {}
    for label, (source, cases) in CASES.items():
        if source not in sources:
            sources[source] = _original(inputs / f"{source}.h5msm")
        _, rows, original = sources[source]
        expected = _expected(label, source, cases, rows, original)
        for output in outputs:
            _figure(output / f"{label}.svg", expected)
            _tables(output, label, expected)
            for suffix in [".svg", "-evidence.csv", "-measurements.csv"] if cases else [".svg"]:
                payload = (output / (label + suffix)).read_bytes()
                assert payload == (outputs[0] / (label + suffix)).read_bytes()
                same = {"filtered": "owner", "refused": "linked"}.get(label)
                if same:
                    assert payload == (output / (same + suffix)).read_bytes()
        if label == "owner":
            _mutations(outputs[0], expected)
    for output in outputs:
        saved = _read(output / "filtered-diagram.json")
        layer, _, original = sources["temporal-presence"]
        assert saved["filter"]["occurrenceIndices"] == [0]
        page = saved["document"]["page"]
        assert page["analysis"] == original["analysis"]
        _verify_page(page["native"], layer, 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("outputs", type=Path, nargs="+")
    args = parser.parse_args()
    for units in (["nm", "ps"], ["pm", "fs"]):
        with puw.context(default_form="pint", default_parser="pint", standard_units=units):
            verify(args.inputs, args.outputs)
            print(
                f"Verified {len(CASES)} comparison figures, both CSV tables, the separate diagram and five refusals under {'/'.join(units)}."
            )
