"""Verify native record seals in actual JSON and SVG downloads from the example receivers."""

import argparse
import csv
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree

import pyunitwizard as puw

from ._owner_json import read_owner_json
from .molsysmt_adapter import verify_quantity_records

SVG = "{http://www.w3.org/2000/svg}"


def _read(path):
    if path.suffix == ".svg":
        return read_owner_json(ElementTree.parse(path).find(f".//{SVG}metadata").text)
    return read_owner_json(path.read_text(encoding="utf-8"))


def _record(candidate, original, key):
    assert candidate[key] == original[key]
    return read_owner_json(candidate[key])


def _quantity(record, field, unit):
    return puw.QuantityRecord.from_dict(record).to_quantity(field=field, unit=unit, form="pint")


def _layer(candidate, original):
    actual, expected = candidate["quantity"], original["quantity"]
    record = _record(actual, expected, "recordText")
    assert record == actual["record"] == expected["record"]
    unit = {"nm²": "nm**2", "dalton": "dalton"}[expected["unit"]]
    value = _quantity(record, expected["field"], unit)
    assert list(puw.get_value(value, to_unit=unit)) == expected["record"]["values"]


def _page(artifact, original):
    original_native = original["page"]["native"]
    if "document" in artifact:
        native = artifact["document"]["page"]["native"]
        records = _record(native, original_native, "quantityRecordsText")
        assert native["page"] == original_native["page"]
        assert records == native["quantityRecords"]
    else:
        quantities = artifact["inspection"]["quantities"]
        assert quantities["recordsText"] == original_native["quantityRecordsText"]
        records = read_owner_json(quantities["recordsText"])
        assert records == quantities["records"]
    verify_quantity_records(original_native["page"], records)


def _surface(directory, inputs):
    from bindingmt import BindingInterface

    original = inputs["cases"][2]
    for name in ("binding-surface.interactions.json", "zero-area.svg"):
        artifact = _read(directory / name)
        exported, expected = artifact["atomLayers"], original["atomLayers"]
        record = _record(exported["surface"], expected["surface"], "recordText")
        restored = BindingInterface(record, experimental=True)
        assert restored.to_dict() == expected["surface"]["record"]
        assert record == exported["surface"]["record"]
        for atom_layer, original_layer in zip(exported["layers"], expected["layers"], strict=True):
            _layer(atom_layer["layer"], original_layer["layer"])
        _page(artifact, original["document"])
        projection = original["document"].get("cartesianProjection")
        if projection is not None:
            exported_projection = (
                artifact["document"]["cartesianProjection"]
                if "document" in artifact
                else artifact["cartesianProjection"]
            )
            assert exported_projection == projection
            records = read_owner_json(exported_projection["recordsText"])
            for field, unit in (
                ("source_coordinates", "nm"),
                ("origin", "nm"),
                ("rotation", "dimensionless"),
                ("angle", "degree"),
                ("projected_coordinates", "nm"),
            ):
                _quantity(records[field], field, unit)
        suffix = " and Cartesian transform" if projection is not None else ""
        print(f"{name}: BindingMT interface, both atom areas and MolSysMT page{suffix}")
    for name, mode in [
        ("nonbonded-standard.svg", "standard"),
        ("nonbonded-potential.svg", "excluded"),
        ("nonbonded-potential.interactions.json", "excluded"),
    ]:
        _page(_read(directory / name), original["energyDocuments"][mode])
        print(f"{name}: MolSysMT nonbonded quantity")


def _workspace(directory, inputs):
    expected = inputs["interface"]
    saved = _read(directory / "workspace.json")
    molecular = _read(directory / "molecular.svg")
    interaction = _read(directory / "interaction.svg")
    assert saved["kind"] == "sketcher-workspace-snapshot"
    assert saved["molecular"] == expected["molecular"]
    assert molecular["source"] == expected["molecular"]["document"]["original"]["source"]
    assert molecular["annotations"] == expected["molecular"]["annotations"]
    assert molecular["figure"]["scope"] == "complete-molecule"
    _layer(molecular["atomLayer"], expected["molecular"]["atomLayer"])
    received, original = saved["interaction"], expected["interaction"]
    assert received["document"] == original["document"]
    assert received["atomLayers"] == original["atomLayers"] == interaction["atomLayers"]
    assert received["pins"] == interaction["pins"]
    assert received["presentation"] == interaction["presentation"]
    inspection = interaction["inspection"]
    assert interaction["figure"]["scope"] == "complete-visible-diagram"
    assert inspection["display"]["filter"] == received["filter"]
    assert inspection["analysis"] == original["document"]["page"]["analysis"]
    for row, original_row in zip(
        received["atomLayers"]["layers"], original["atomLayers"]["layers"], strict=True
    ):
        _layer(row["layer"], original_row["layer"])
    for artifact in (received, interaction):
        _page(artifact, original["document"])
    print("Workspace and complete figures retain exact owner records, source, and presentation.")


def _notes(directory, inputs):
    from .check_system_interface import _printed_participants, _printed_readings

    def verify(snapshot, sample, expected, names):
        original = inputs[sample]
        assert snapshot["molecular"] == original["molecular"]
        diagram = original["interaction"]["document"]
        interaction = snapshot["interaction"]
        assert interaction["document"] == diagram and interaction["schemaVersion"] == 7
        _page(interaction, diagram)
        page = diagram["page"]
        native = page["native"]["page"]
        notes = interaction["notes"]
        assert notes["target"] == {
            "documentId": diagram["id"],
            "analysis": page["analysis"],
            "structureIndex": page["structureIndex"],
            "pageOffset": native["offset"],
            "occurrenceIndices": native["occurrence_indices"],
            "parents": page["document"]["parents"],
            "frames": page["correspondence"]["frames"],
            "query": page.get("query"),
        }
        atoms = {a["index"]: a for a in page["correspondence"]["atoms"]}
        visible = [3] if sample == "1iep-bts" else [0]
        entries, printed = [], []
        for occurrence, participant, text in expected:
            row = native["occurrence_indices"].index(occurrence)
            relation = native["relation_indices"][row]
            slot = native["relation_catalog_indices"].index(relation)
            start, stop = native["relation_participant_offsets"][slot : slot + 2]
            if participant is not None:
                assert start + participant < stop
                assert native["participant_roles"][start + participant] == "acceptor"
            bindings = []
            for pos in range(start, stop):
                if participant is not None and pos != start + participant:
                    continue
                lo, hi = native["participant_atom_offsets"][pos : pos + 2]
                image = (
                    None
                    if native["image_vectors"] is None
                    else native["image_vectors"][native["image_offsets"][row] + pos - start]
                )
                bindings.append(
                    dict(
                        role=native["participant_roles"][pos],
                        atoms=[atoms[i] for i in native["participant_atoms"][lo:hi]],
                        image=image,
                    )
                )
            entries.append(
                dict(
                    bindings=bindings,
                    occurrenceIndex=occurrence,
                    relationIndex=relation,
                    participantIndex=participant,
                    text=text,
                )
            )
            if occurrence in visible:
                printed.append(
                    (str(occurrence), None if participant is None else str(participant), text)
                )
        assert notes["notes"] == entries
        for name in names:
            path = directory / name
            figure = _read(path)
            _page(figure, diagram)
            assert figure["figure"]["authorNotes"] == notes
            assert figure["inspection"]["display"]["visibleOccurrenceIndices"] == visible
            legend = ElementTree.parse(path).find(".//*[@data-layer='figure-legend']")
            captions = [
                (n.get("data-author-note"), n.get("data-note-participant"), "".join(n.itertext()))
                for n in legend.findall("./*[@data-author-note]")
            ]
            assert captions == printed
            _printed_participants(path, diagram, visible)
            _printed_readings(path, native, visible, verified=False)
            if sample == "ethanol-water":
                assert figure["figure"]["draftContext"] == "historical"

    snapshot = _read(directory / "workspace.json")
    assert _read(directory / "interaction.json") == snapshot["interaction"]
    verify(
        snapshot,
        "1iep-bts",
        [(3, None, "Contact <3> & α"), (4, 2, "O accepts"), (3, 2, "N accepts · checked")],
        ["interaction.svg", "reopened.svg"],
    )
    draft = _read(directory / "marked-draft.json")
    assert all(a["id"] != "atom:0" for a in draft["draft"]["graph"]["atoms"])
    verify(
        draft["workspace"],
        "ethanol-water",
        [(0, None, "Original hydrogen bond")],
        ["historical.svg"],
    )
    print("1IEP and historical draft notes, printed scope, roles and original quantities verified.")


def _contacts(directory, inputs):
    from .check_system_interface import _printed_participants, _printed_readings

    original = inputs["1iep-bts"]
    saved = _read(directory / "contacts.json")
    assert saved["molecular"] == original["molecular"]
    diagram = original["interaction"]["document"]
    interaction = saved["interaction"]
    assert interaction["document"] == diagram
    assert interaction["filter"] == {"occurrenceIndices": [3]}
    native = diagram["page"]["native"]["page"]
    assert native["occurrence_indices"] == [3, 4]
    _page(interaction, diagram)
    for name in ("contacts.svg", "reopened.svg"):
        path = directory / name
        figure = _read(path)
        _page(figure, diagram)
        assert figure["inspection"]["display"]["visibleOccurrenceIndices"] == [3]
        assert figure["inspection"]["display"]["hiddenOccurrenceIndices"] == [4]
        _printed_readings(path, native, [3], verified=False)
        _printed_participants(path, diagram, [3])

    def rows(name):
        with (directory / name).open(encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                assert row["occurrence_index"] == "3"
                assert row["relation_index"] == str(native["relation_indices"][0])
                assert row["retained"] == "2" and row["visible"] == "1"
                assert row["page_quantities"] == "unverified"
                yield row

    for row, (field, values) in zip(
        rows("measurements.csv"), native["measurements"].items(), strict=True
    ):
        assert row["field"] == field and row["unit"] == native["measure_units"][field]
        assert float(row["value"]) == values[0]
    bindings = {a["index"]: a for a in diagram["page"]["correspondence"]["atoms"]}
    catalog = native["relation_catalog_indices"].index(native["relation_indices"][0])
    start, stop = native["relation_participant_offsets"][catalog : catalog + 2]
    for row, slot in zip(rows("participants.csv"), range(start, stop), strict=True):
        assert row["participant_index"] == str(slot - start)
        assert row["role"] == native["participant_roles"][slot]
        offset = native["participant_atom_offsets"][slot]
        assert native["participant_atom_offsets"][slot + 1] == offset + 1
        atom = bindings[native["participant_atoms"][offset]]
        assert row["atom_id"] == atom["atomId"]
        assert row["parent_index"] == str(atom["parentIndex"])
        assert row["source_atom_index"] == str(atom["sourceIndex"])
        assert row["atom_index"] == str(atom["index"])
    print(
        "1IEP occurrence 3, 5 measurements and 3 participants verified across both figures and tables."
    )


def _annotations(directory, inputs):
    """Read the exported BTS tables against the independent, staged reference."""
    reference = inputs["1iep-bts"]
    original = reference["molecular"]
    layer = original["atomLayer"]
    saved = _read(directory / "workspace.json")
    molecule = _read(directory / "molecular.json")
    assert molecule == saved["molecular"]
    assert molecule["document"] == original["document"]
    assert saved["interaction"] == reference["interaction"]
    _page(saved["interaction"], reference["interaction"]["document"])
    notes = molecule["annotations"]
    assert notes == {
        **original["annotations"],
        "marks": [
            *original["annotations"]["marks"],
            {"kind": "label", "id": "mark-1", "atomId": "atom:1", "text": "C <1> & α"},
            {"kind": "arrow", "id": "mark-2", "from": "atom:2", "to": "atom:3"},
            {"kind": "region", "id": "mark-3", "atomIds": ["atom:4", "atom:5", "atom:6"]},
        ],
    }
    for name in ("molecular.json", "molecular.svg", "reopened.svg"):
        received = _read(directory / name)
        assert received["annotations"] == notes
        assert received["atomLayer"] == layer
        _layer(received["atomLayer"], layer)
        if name.endswith(".svg"):
            assert received["figure"]["scope"] == "complete-molecule"
            assert received["source"] == original["document"]["original"]["source"]

    masses = layer["quantity"]["record"]["values"]
    atoms = {atom["id"]: atom for atom in original["document"]["atoms"]}
    for name in ("all", "atom1", "missing", "reopened"):
        expected = inputs["missing-mass"]["molecular"]["atomLayer"] if name == "missing" else layer
        selection = [
            row for row in expected["atoms"] if name != "atom1" or row["atomId"] == "atom:1"
        ]
        with (directory / f"{name}.csv").open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        assert len(rows) == len(selection) == (1 if name == "atom1" else 17)
        for actual, row in zip(rows, selection, strict=True):
            assert actual["field"] == "atomic_mass" and actual["unit"] == "dalton"
            assert actual["depicted_count"] == "17" and actual["listed_count"] == str(len(rows))
            target = expected["target"]
            assert actual["document_id"] == target["documentId"]
            assert actual["depiction_generation"] == target["depictionGeneration"]
            assert actual["chemical_state"] == target["context"]["chemicalState"]
            assert actual["structure"] == target["context"]["structure"]
            assert actual["layer_id"] == expected["id"]
            for key in ("result", "molecule", "preparation"):
                ref = expected[key] if key == "result" else target["context"][key]
                for field in ("owner", "id", "generation"):
                    assert actual[f"{key}_{field}"] == ref[field]
            assert actual["atom_id"] == row["atomId"]
            assert actual["element"] == atoms[row["atomId"]]["element"]
            assert actual["provider_index"] == str(row["providerIndex"])
            assert actual["display_id"] == row["displayId"]
            assert actual["status"] == row["status"]
            if name == "missing":
                assert (
                    actual["record_index"]
                    == actual["formatted_value"]
                    == actual["scale_fraction"]
                    == ""
                )
                assert actual["missing_reason"] == row["reason"]
            else:
                assert actual["missing_reason"] == ""
                assert actual["record_index"] == str(row["recordIndex"])
                assert actual["formatted_value"] == row["formattedValue"]
                assert float(actual["formatted_value"]) == masses[row["recordIndex"]]
                assert float(actual["scale_fraction"]) == row["fraction"]
    print("BTS marks, 17 atomic masses, filtered and missing rows, both figures and 1IEP verified.")


def _molecular(directory, inputs):
    original = inputs["molecular"]["atomLayer"]
    for name in ("scientific-view.json", "complete.svg"):
        _layer(_read(directory / name)["atomLayer"], original)
        print(f"{name}: RDKit atomic masses")


def _ligand(directory, inputs):
    original = inputs["cases"][0]["pages"][0]["input"]
    original_angle = inputs["pharmacophoreHypothesis"]["directionTolerance"]
    for name in ("1iep-hypothesis.interactions.json", "1iep-hypothesis.svg"):
        artifact = _read(directory / name)
        _page(artifact, original)
        angle = artifact["pharmacophore"]["hypothesis"]["directionTolerance"]
        record = _record(angle, original_angle, "recordText")
        assert record == angle["record"] == original_angle["record"]
        quantity = _quantity(record, "direction_tolerance", "degree")
        assert puw.get_value(quantity, to_unit="degree") == angle["value"] == 25
        print(f"{name}: MolSysMT distances and PharmacophoreMT angle")


def _classified(directory, inputs):
    original = inputs["classifiedCases"][0]["pages"][1]["input"]
    for name in ("1iep-hydrogen-bonds.interactions.json", "1iep-hydrogen-bonds.svg"):
        artifact = _read(directory / name)
        _page(artifact, original)
        print(f"{name}: native Baker–Hubbard distances and angles")


def _aromatic_contact(directory, inputs):
    from rdkit import Chem

    from .check_svg_chemistry import reconstruct_molecule

    original = inputs["aromaticCase"]["pages"][0]["input"]
    for name in ("1iep-aromatic-ring-contact.interactions.json", "1iep-aromatic-ring-contact.svg"):
        artifact = _read(directory / name)
        _page(artifact, original)
        if "document" in artifact:
            assert artifact["document"]["page"]["analysis"] == original["page"]["analysis"]
            assert (
                artifact["document"]["page"]["correspondence"] == original["page"]["correspondence"]
            )
            assert (
                artifact["document"]["page"]["native"]["evaluationScope"]
                == original["page"]["native"]["evaluationScope"]
            )
        else:
            assert artifact["inspection"]["analysis"] == original["page"]["analysis"]
        print(
            f"{name}: exact aromatic analysis, native distance, plane angle, offsets and deviations"
        )
    matches = [
        item
        for item in _read(directory / "drawings.json")
        if item["id"] == "1iep-aromatic-ring-contact-figure"
    ]
    (drawing,) = matches
    assert (
        Chem.MolToSmiles(reconstruct_molecule(drawing), isomericSmiles=True)
        == (inputs["aromaticCase"]["ligandSmiles"])
    )


def _peptides(directory, inputs):
    from .check_svg_chemistry import verify_selection

    for case in inputs["cases"]:
        key = case["id"]
        original = case["windows"][1 if key == "modeled" else 0]
        for name in (f"{key}.interactions.json", f"{key}.svg"):
            artifact = _read(directory / name)
            _page(artifact, original)
            retained = artifact.get("document", artifact.get("inspection"))
            assert retained["peptideDetails"] == original["peptideDetails"]
            print(f"{name}: exact peptide report and sealed MolSysMT distances")

    verify_selection(
        directory / "painted-drawings.json",
        {
            "modeled-left",
            "modeled-right",
            "pinned-left",
            "figure-left",
            "figure-right",
            "legacy-right",
            "pinned-right",
        },
    )


def _open_fragments(directory, inputs):
    diagram = inputs["document"]
    documents = [parent["molecule"] for parent in diagram["parents"]]
    expected = [document["depiction"]["covalentContinuations"] for document in documents]
    molecule = _read(directory / "1brs-molecule.json")
    assert molecule["document"] == documents[0]
    assert _read(directory / "1brs-molecule.svg")["covalentContinuations"] == expected[0]
    for suffix in ("json", "svg"):
        path = directory / f"1brs-interface.{suffix}"
        received = _read(path)
        _page(received, diagram)
        if suffix == "json":
            assert received["document"] == diagram
        else:
            assert [
                item["covalentContinuations"] for item in received["inspection"]["depictions"]
            ] == expected
    for kind, indices in (("molecule", [297, 305]), ("interface", [297, 305, 2984, 2990])):
        figure = ElementTree.parse(directory / f"1brs-{kind}.svg")
        marks = figure.findall(".//*[@data-source-bond-index]")
        assert [int(mark.get("data-source-bond-index")) for mark in marks] == indices
        assert all(len(mark.findall(f"{SVG}line")) == 2 for mark in marks)
        assert len(figure.findall(".//*[@data-bond-id]")) == len(indices) * 3 // 2
    print("Exact deposited source maps, cut strokes and native distance record verified.")


def _stereo_interface(directory, inputs):
    from rdkit import Chem

    from .check_svg_chemistry import (
        reconstruct_molecule,
        verify_assigned_double_stereo,
        verify_assigned_tetrahedral_stereo,
        verify_tetrahedral_marker,
    )

    for case, filename, control_id, key, value in (
        (
            "stereoInterface",
            "unknown-stereo.json",
            "mol-v2000-unknown-alkene",
            "unknownDoubleStereoBonds",
            ["bond:1"],
        ),
        (
            "tetrahedralInterface",
            "unknown-tetrahedral-stereo.json",
            "mol-v3000-shared-wavy-centers",
            "unknownTetrahedralStereoBonds",
            [{"bondId": "bond:2", "atomIds": ["atom:1", "atom:3"]}],
        ),
        (
            "assignedStereoInterface",
            "assigned-double-stereo.json",
            "mol-v3000-fumaric-acid",
            "assignedDoubleStereoBonds",
            [{"bondId": "bond:3", "assignment": "E"}],
        ),
        (
            "pseudoasymmetricStereoInterface",
            "pseudoasymmetric-double-stereo.json",
            "sdf-v3000-pseudoasymmetric-z",
            "assignedDoubleStereoBonds",
            [{"bondId": "bond:2", "assignment": "z"}],
        ),
    ):
        if case not in inputs:
            continue
        original = inputs[case]
        expected_molecule = original["parents"][0]["molecule"]
        received = _read(directory / filename)
        assert received["snapshot"]["document"] == expected_molecule
        assert received["interfaceSnapshot"]["document"] == original
        _page(received["interfaceSnapshot"], original)
        for figure in ("molecularSvg", "interfaceSvg"):
            root = ElementTree.fromstring(received[figure])
            metadata = [read_owner_json(item.text) for item in root.iter(f"{SVG}metadata")]
            (marker,) = [item for item in metadata if key in item]
            assert marker[key] == value
            assert marker["source"] == expected_molecule["original"]["source"]
            if figure == "interfaceSvg":
                _page(next(item for item in metadata if "inspection" in item), original)
        control = next(item for item in inputs["controls"] if item["id"] == control_id)
        for molecule in (
            Chem.MolFromMolBlock(received["mol"], removeHs=False, strictParsing=True),
            reconstruct_molecule(received["nested"]),
        ):
            assert Chem.MolToSmiles(molecule, isomericSmiles=True) == control["referenceSmiles"]
            if key == "assignedDoubleStereoBonds":
                verify_assigned_double_stereo(
                    molecule,
                    expected_molecule,
                    {int(index): label for index, label in control["assignedDoubleStereo"].items()},
                )
            elif case == "tetrahedralInterface":
                verify_tetrahedral_marker(molecule, control["unknownTetrahedral"])
            else:
                (bond,) = [
                    bond
                    for bond in molecule.GetBonds()
                    if bond.GetStereo() == Chem.BondStereo.STEREOANY
                ]
                assert {bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()} == {1, 2}
        print(
            f"{filename}: exact stereo declaration, saved scopes and sealed MolSysMT distance verified."
        )
    if "assignedTetrahedralInterface" in inputs:
        original = inputs["assignedTetrahedralInterface"]
        molecule = original["parents"][0]["molecule"]
        molecular = _read(directory / "assigned-tetrahedral-molecule.json")
        diagram = _read(directory / "assigned-tetrahedral-interface.json")
        assert molecular["snapshot"]["document"] == molecule
        assert diagram["snapshot"]["document"] == original
        _page(diagram["snapshot"], original)
        for received in (molecular, diagram):
            figure = ElementTree.fromstring(received["figure"])
            metadata = [read_owner_json(item.text) for item in figure.iter(f"{SVG}metadata")]
            (marker,) = [item for item in metadata if "assignedTetrahedralAtoms" in item]
            assert marker["source"] == molecule["original"]["source"]
            assert marker["assignedTetrahedralAtoms"] == [{"atomId": "atom:1", "assignment": "R"}]
            assert "Tetrahedral CIP descriptors" in " ".join(figure.itertext())
            if received is diagram:
                _page(next(item for item in metadata if "inspection" in item), original)
        for native in (
            Chem.MolFromMolBlock(molecular["mol"], removeHs=False, strictParsing=True),
            reconstruct_molecule(diagram["nested"]),
        ):
            verify_assigned_tetrahedral_stereo(native, molecule, {1: "R"})
        print(
            "Exact isotope-dependent CIP descriptor, saved files and sealed native distance verified."
        )
    if "radicalInterface" in inputs:
        original = inputs["radicalInterface"]
        received = _read(directory / "radical-interface.json")
        assert received["snapshot"]["document"] == original
        _page(received["snapshot"], original)
        figure = ElementTree.fromstring(received["figure"])
        metadata = [read_owner_json(item.text) for item in figure.iter(f"{SVG}metadata")]
        _page(next(item for item in metadata if "inspection" in item), original)
        (marker,) = [item for item in metadata if "radicalAtoms" in item]
        assert marker["radicalAtoms"] == [{"atomId": "atom:0", "radicalElectrons": 1}]
        assert marker["source"] == original["parents"][0]["molecule"]["original"]["source"]
        labels = figure.findall(f'.//{SVG}text[@data-atom-id="atom:0"]')
        assert sum((node.text or "").count("•") for node in labels) == 1
        assert "unpaired electrons" in " ".join(figure.itertext())
        print(
            "radical-interface.json: exact atom mark, source and sealed geometrical distance verified."
        )
    if "atomMapInterface" in inputs:
        _atom_map_exports(directory, inputs, Chem)
    if "enhancedStereoInterface" in inputs:
        _enhanced_stereo_exports(directory, inputs, Chem)


def _enhanced_stereo_exports(directory, inputs, Chem):
    def figure_groups(svg, expected):
        figure = ElementTree.fromstring(svg)
        metadata = [read_owner_json(node.text) for node in figure.iter(f"{SVG}metadata")]
        (molecule,) = [
            entry
            for entry in metadata
            if entry.get("kind") == "molsyssketcher-figure-context" and "stereoGroups" in entry
        ]
        assert molecule["stereoGroups"] == expected
        expected_marks = {}
        for group in expected:
            label = (
                "ABS"
                if group["kind"] == "absolute"
                else f"{group['kind'].upper()}{group['number']}"
            )
            expected_marks.update((atom, label) for atom in group["atomIds"])
        marks = [node for node in figure.iter(f"{SVG}text") if "data-stereo-group" in node.attrib]
        assert len(marks) == len(expected_marks)
        assert {mark.get("data-atom-id"): mark.text for mark in marks} == expected_marks
        assert "unspecified absolute configuration" in " ".join(figure.itertext())
        return metadata

    for control in inputs["controls"]:
        if "stereoGroups" not in control:
            continue
        received = _read(directory / f"{control['id']}.json")
        document = received["snapshot"]["document"]
        expected = control["stereoGroups"]
        assert document["original"] == control["request"]["original"]
        assert document["stereoGroups"] == expected
        restored = Chem.MolFromMolBlock(received["mol"], removeHs=False, strictParsing=True)
        assert Chem.MolToSmiles(restored, isomericSmiles=True) == control["referenceSmiles"]
        assert sorted(
            (
                str(group.GetGroupType()),
                group.GetReadId(),
                sorted(atom.GetIdx() for atom in group.GetAtoms()),
            )
            for group in restored.GetStereoGroups()
        ) == sorted(
            (
                f"STEREO_{group['kind'].upper()}",
                group.get("number", 0),
                sorted(int(atom.rsplit(":", 1)[1]) for atom in group["atomIds"]),
            )
            for group in expected
        )
        figure_groups(received["figure"], expected)
        print(f"{control['id']}: V3000 group identity, original source and figure marks verified.")

    original = inputs["enhancedStereoInterface"]
    received = _read(directory / "enhanced-stereo-interface.json")
    assert received["snapshot"]["document"] == original
    _page(received["snapshot"], original)
    metadata = figure_groups(received["figure"], original["parents"][0]["molecule"]["stereoGroups"])
    _page(next(item for item in metadata if "inspection" in item), original)
    print("Enhanced stereo interface: exact group marks and native sealed distance verified.")


def _atom_map_exports(directory, inputs, Chem):
    def figure_maps(svg):
        metadata = [
            read_owner_json(node.text)
            for node in ElementTree.fromstring(svg).iter(f"{SVG}metadata")
        ]
        (mapped,) = [item for item in metadata if "atomMapNumbers" in item]
        return mapped, metadata

    for control in inputs["controls"]:
        if "atomMapNumbers" not in control:
            continue
        received = _read(directory / f"{control['id']}.json")
        original = control["request"]["original"]
        assert received["exports"]["original"] == original["data"]
        assert received["snapshot"]["document"]["original"] == original
        expected = {int(index): value for index, value in control["atomMapNumbers"].items()}
        mol = Chem.MolFromMolBlock(received["exports"]["mol"], removeHs=False, strictParsing=True)
        assert {
            a.GetIdx(): a.GetAtomMapNum() for a in mol.GetAtoms() if a.GetAtomMapNum()
        } == expected
        smiles = Chem.MolFromSmiles(received["exports"]["smiles"])
        for molecule in (mol, smiles):
            assert Chem.MolToSmiles(molecule, isomericSmiles=True) == control["referenceSmiles"]
        expected_metadata = [
            {"atomId": f"atom:{index}", "atomMapNumber": number}
            for index, number in expected.items()
        ]
        figure, _ = figure_maps(received["figure"])
        assert figure["atomMapNumbers"] == expected_metadata
        assert figure["source"] == original["source"]
        print(
            f"{control['id']}: exact source, owner exports and atom-map figure metadata verified."
        )

    original = inputs["atomMapInterface"]
    received = _read(directory / "atom-map-interface.json")
    assert received["snapshot"]["document"] == original
    _page(received["snapshot"], original)
    marker, metadata = figure_maps(received["figure"])
    molecule = original["parents"][0]["molecule"]
    assert marker["atomMapNumbers"] == [
        {"atomId": atom["id"], "atomMapNumber": atom["atomMapNumber"]}
        for atom in molecule["atoms"]
        if "atomMapNumber" in atom
    ]
    assert marker["source"] == molecule["original"]["source"]
    _page(next(item for item in metadata if "inspection" in item), original)
    print("atom-map-interface.json: exact nested atom maps, source and sealed distance verified.")


def _topology(directory, inputs):
    from rdkit import Chem

    from .check_svg_chemistry import reconstruct_molecule

    cases = inputs["cases"]
    received = _read(directory / "topology.json")
    assert [item["id"] for item in received] == [case["id"] for case in cases]
    fragments = observations = roles = translated = 0
    for item, case in zip(received, cases, strict=True):
        original = case["input"]
        assert item["snapshot"]["document"] == original
        figure = ElementTree.fromstring(item["figure"])
        metadata = read_owner_json(figure.find(f"./{SVG}metadata").text)
        assert metadata["composition"] == original["composition"]
        _page(item["snapshot"], original)
        _page(metadata, original)
        inspection = metadata["inspection"]
        raw = original["page"]["native"]["page"]
        bindings = {atom["index"]: atom for atom in original["page"]["correspondence"]["atoms"]}
        assert [entry["occurrenceIndex"] for entry in inspection["observations"]] == raw[
            "occurrence_indices"
        ]
        assert item["observationCards"] == len(raw["occurrence_indices"])
        painted = Counter()
        for row, entry in enumerate(inspection["observations"]):
            relation = raw["relation_indices"][row]
            index = raw["relation_catalog_indices"].index(relation)
            assert (
                entry["relationIndex"] == relation
                and entry["interactionType"] == raw["relation_types"][index]
            )
            assert {
                value["field"]: (value["value"], value["unit"]) for value in entry["measurements"]
            } == {
                field: (column[row], raw["measure_units"][field])
                for field, column in raw["measurements"].items()
            }
            start, end = raw["relation_participant_offsets"][index : index + 2]
            for local, (position, member) in enumerate(
                zip(range(start, end), entry["participants"], strict=True)
            ):
                a, b = raw["participant_atom_offsets"][position : position + 2]
                image = (
                    None
                    if raw["image_vectors"] is None
                    else raw["image_vectors"][raw["image_offsets"][row] + local]
                )
                assert member == {
                    "occurrenceIndex": entry["occurrenceIndex"],
                    "relationIndex": relation,
                    "participantIndex": local,
                    "role": raw["participant_roles"][position],
                    "atoms": [bindings[i] for i in raw["participant_atoms"][a:b]],
                    "image": image,
                }
                painted[(member["role"], len(member["atoms"]))] += 1
                translated += int(image is not None and any(image))
        assert Counter(tuple(role) for role in item["paintedRoles"]) == painted
        for drawing, reference in zip(item["drawings"], case["references"], strict=True):
            parent_index = reference["parentIndex"]
            assert drawing["id"] == f"{case['id']}/parent-{parent_index}"
            assert drawing["document"] == original["parents"][parent_index]["molecule"]
            molecule = reconstruct_molecule(drawing)
            for atom, declared, source_index in zip(
                molecule.GetAtoms(),
                drawing["document"]["atoms"],
                reference["sourceAtoms"],
                strict=True,
            ):
                expected_map = source_index + 1 if "atomMapNumber" in declared else 0
                assert atom.GetAtomMapNum() == expected_map
                atom.SetAtomMapNum(0)
            assert Chem.MolToSmiles(molecule, isomericSmiles=True) == reference["referenceSmiles"]
            fragments += 1
        roles += sum(painted.values())
        observations += item["observationCards"]
    assert translated > 0
    print(
        json.dumps(
            {
                "cases": len(cases),
                "observations": observations,
                "roles": roles,
                "translatedRoles": translated,
                "nativeChemicalDrawings": fragments,
            }
        )
    )


def _real_interface(directory, inputs):
    saved = _read(directory / "exports.json")
    count = 0
    for captured, case in zip(saved, inputs["cases"], strict=True):
        original = case["input"]
        page = original["page"]
        snapshot = captured["snapshot"]
        assert snapshot["document"] == original
        _page(snapshot, original)
        figure = ElementTree.fromstring(captured["figure"])
        context = read_owner_json(figure.find(f".//{SVG}metadata").text)
        _page(context, original)
        inspection = context["inspection"]
        assert inspection["analysis"] == page["analysis"]
        assert inspection["evaluationScope"] == page["native"]["evaluationScope"]
        assert inspection["composition"] == original["composition"]
        assert (
            inspection["display"]["visibleOccurrenceIndices"]
            == snapshot["filter"]["occurrenceIndices"]
        )
        assert len(figure.findall(".//*[@data-constituents]")) == 3
        native = page["native"]["page"]
        roles = [member for row in inspection["observations"] for member in row["participants"]]
        assert [member["role"] for member in roles] == native["participant_roles"]
        assert [atom["sourceIndex"] for member in roles for atom in member["atoms"]] == case[
            "reference"
        ]["sourceAtomIndices"]
        count += len(roles)
    print(
        f"Verified {len(saved)} native windows, {count} retained roles and exact figure/snapshot records."
    )
    saved_lanes = directory / "saved-lanes.json"
    if saved_lanes.is_file():
        original = inputs["cases"][0]["input"]
        snapshot = _read(saved_lanes)
        assert snapshot["document"] == original
        assert snapshot["presentation"]["observationLayout"] == "between-source-summaries"
        assert snapshot["filter"]["occurrenceIndices"] is None
        _page(snapshot, original)
        print("Verified the opened source-summary column file and its exact native quantities.")


def _owner_references(directory, inputs):
    references = inputs["references"]
    received = _read(directory / "owner-references.json")
    temporal = references["temporal-presence"]
    assert received["summary"] == temporal["summary"]
    pages = {f"temporal-{page['page']['structureIndex']}": page for page in temporal["frames"]}
    pages["1iep-cation-pi"] = references["1iep-cation-pi"]
    pages["1brs-ionic"] = references["1brs-ionic"]
    assert set(received["pages"]) == set(pages)
    for key, original in pages.items():
        entry = received["pages"][key]
        snapshot = entry["snapshot"]
        assert snapshot["document"] == original and "pageVerifiedByHost" not in snapshot
        _page(snapshot, original)
        svg = ElementTree.fromstring(entry["svg"])
        metadata = read_owner_json(svg.find(f".//{SVG}metadata").text)
        assert metadata["analysis"] == original["page"]["analysis"]
        _page(metadata, original)
        if key == "1brs-ionic":
            if "covalentSourceMap" not in original:
                sides = [parent["summary"]["provenance"] for parent in original["parents"]]
                assert [depiction["provenance"] for depiction in metadata["depictions"]] == sides
                assert [len(side["cut_bonds"]) for side in sides] == [2, 2]
                continue
            molecules = [parent["molecule"] for parent in original["parents"]]
            sides = [molecule["depiction"]["covalentContinuations"] for molecule in molecules]
            assert metadata["inspection"]["covalentSourceMap"] == original["covalentSourceMap"]
            for molecule in molecules:
                report = molecule["original"]
                assert sha256(report["data"].encode()).hexdigest() == report["source"]["generation"]
                assert (
                    read_owner_json(report["data"])["source_sha256"]
                    == original["covalentSourceMap"]["source"]["generation"]
                )
            assert [
                depiction["covalentContinuations"] for depiction in metadata["depictions"]
            ] == sides
            assert [len(side["cuts"]) for side in sides] == [2, 2]
            marks = svg.findall(".//*[@data-source-bond-index]")
            assert [int(mark.get("data-source-bond-index")) for mark in marks] == [
                cut["sourceBondIndex"] for side in sides for cut in side["cuts"]
            ]
            assert all(len(mark.findall(f"{SVG}line")) == 2 for mark in marks)
            fragments = svg.findall(f'.//*[@data-layer="molecular-fragments"]/{SVG}svg')
            for fragment, molecule in zip(fragments, molecules, strict=True):
                bonds = {
                    bond.get("data-bond-id"): len(bond.findall(f"{SVG}line"))
                    for bond in fragment.findall(".//*[@data-bond-id]")
                }
                assert bonds == {
                    bond["bondId"]: {"single": 1, "double": 2}[bond["style"]]
                    for bond in molecule["depiction"]["bonds"]
                }
    print(
        "Verified the exact aggregate, five native snapshots and figures, sealed quantities and four 1BRS boundaries."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "profile",
        choices=[
            "surface",
            "molecular",
            "ligand",
            "classified",
            "aromatic-contact",
            "peptide",
            "open-fragments",
            "workspace",
            "annotations",
            "contacts",
            "notes",
            "stereo-interface",
            "topology",
            "real-interface",
            "owner-references",
        ],
    )
    parser.add_argument("inputs", type=Path)
    parser.add_argument("exports", type=Path)
    opts = parser.parse_args()
    handler = {
        "surface": _surface,
        "molecular": _molecular,
        "ligand": _ligand,
        "classified": _classified,
        "aromatic-contact": _aromatic_contact,
        "peptide": _peptides,
        "open-fragments": _open_fragments,
        "workspace": _workspace,
        "annotations": _annotations,
        "contacts": _contacts,
        "notes": _notes,
        "stereo-interface": _stereo_interface,
        "topology": _topology,
        "real-interface": _real_interface,
        "owner-references": _owner_references,
    }[opts.profile]
    handler(opts.exports, _read(opts.inputs))


if __name__ == "__main__":
    main()
