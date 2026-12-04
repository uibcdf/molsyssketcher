"""Generate the native ethanol and water control for the internal editor."""

import argparse
import json
from pathlib import Path

from devtools.molsysmt_adapter import project_interactions
from devtools.molsysmt_adapter.participant_corpus import ethanol_water_hydrogen_bond
from devtools.rdkit_adapter import prepare_smiles

from .corpus import request

OUTPUT = Path(__file__).resolve().parents[2] / "tests/data/editor-native-interactions.json"


def generate():
    molecular_request = request("CCO\n", "original")
    molecular_request["context"]["structure"] = "frame-0"
    prepared = prepare_smiles(molecular_request)["document"]
    analysis, page_request = ethanol_water_hydrogen_bond()
    document = page_request["document"]
    document["parents"][0] = prepared["context"]
    document["analyses"][0]["parents"][0] = prepared["context"]
    return {
        "schemaVersion": 1,
        "scope": "Native ethanol-to-water hydrogen bond in a declared test geometry.",
        "source": prepared,
        "page": project_interactions(analysis, page_request),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    serialized = json.dumps(generate(), allow_nan=False, indent=2) + "\n"
    if options.check:
        if OUTPUT.read_text() != serialized:
            raise SystemExit("The editor native interaction control differs.")
        print("The editor native interaction control matches the stored fixture.")
    else:
        OUTPUT.write_text(serialized)


if __name__ == "__main__":
    main()
