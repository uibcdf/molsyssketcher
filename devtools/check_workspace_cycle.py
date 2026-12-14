"""Generate a sealed wrong-unit control and read back real workspace downloads."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree

import pyunitwizard as puw

from ._owner_json import owner_json_text
from .check_owner_exports import _page, _read


def incompatible(samples, destination):
    native = samples["1brs-bts"]["interaction"]["document"]["page"]["native"]
    values = native["page"]["measurements"]["distance"]
    wrong = puw.QuantityRecord.from_quantity(
        puw.quantity(values, "ps", form="pint", parser="pint"), field="distance"
    ).to_dict()
    records = json.loads(native["quantityRecordsText"]) | {"distance": wrong}
    with destination.open("x", encoding="utf-8") as output:
        output.write(owner_json_text(records))


def read_cycle(samples, root):
    saved, reopened = root / "write", root / "reopen"
    pair = _read(saved / "workspace.json")
    missing = _read(saved / "missing.json")
    draft = _read(saved / "molecular-draft.json")
    assert pair == samples["1brs-asp"]
    assert missing == samples["missing-mass"]
    assert draft["workspace"] == samples["ethanol-water"]
    assert draft == _read(reopened / "molecular-draft.json")
    for name, source in (("asp", pair), ("missing", missing)):
        image = reopened / f"{name}.svg"
        metadata = _read(image)
        view = source["molecular"]
        molecule = view["document"]
        assert metadata["context"] == molecule["context"]
        assert metadata["source"] == molecule["original"]["source"]
        assert metadata.get("annotations") == view["annotations"]
        if name == "missing":
            assert metadata["atomLayer"] == view["atomLayer"]
            svg = ElementTree.parse(image)
            assert "No values available for the depicted atoms" in "".join(svg.getroot().itertext())
            absent = svg.findall(".//*[@data-layer-display-id]")
            assert len(absent) == len(molecule["atoms"])
            assert all(row.get("data-status") == "missing" for row in absent)
        else:
            assert (
                metadata["covalentContinuations"] == molecule["depiction"]["covalentContinuations"]
            )

    for name, source in (("ionic", pair), ("historical", draft["workspace"])):
        image = reopened / f"{name}.svg"
        metadata = _read(image)
        document = source["interaction"]["document"]
        page = document["page"]
        _page(source["interaction"], document)
        _page(metadata, document)
        inspection = metadata["inspection"]
        assert inspection["parents"] == page["document"]["parents"]
        assert inspection["analysis"] == page["analysis"]
        native = page["native"]["page"]
        assert metadata["measureUnits"] == native["measure_units"]
        if name == "historical":
            assert metadata["figure"]["draftContext"] == "historical"
            assert "Historical interactions" in "".join(
                ElementTree.parse(image).getroot().itertext()
            )
        else:
            assert inspection["covalentSourceMap"] == document["covalentSourceMap"]
        rows = inspection["observations"]
        assert [row["occurrenceIndex"] for row in rows] == native["occurrence_indices"]
        bindings = {atom["index"]: atom for atom in page["correspondence"]["atoms"]}
        members = [member for row in rows for member in row["participants"]]
        assert [member["role"] for member in members] == native["participant_roles"]
        offsets = native["participant_atom_offsets"]
        for i, member in enumerate(members):
            indices = native["participant_atoms"][offsets[i] : offsets[i + 1]]
            assert member["atoms"] == [bindings[index] for index in indices]
    print("Source pairs, draft, memberships, two verified pages and four SVG figures passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("samples", type=Path)
    parser.add_argument("path", type=Path)
    parser.add_argument("--incompatible", action="store_true")
    args = parser.parse_args()
    source = _read(args.samples)
    if args.incompatible:
        incompatible(source, args.path)
    else:
        read_cycle(source, args.path)
