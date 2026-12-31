"""Extract a verified review kit into a fresh private directory for a lab session."""

import argparse
import hashlib
import json
import os
import shutil
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
KIT = "benchmark/lab-review-20261230.zip"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def prepare(destination, shared):
    manifest = (ROOT / "devguide/shared-development-inputs.sha256").read_text()
    pins = {name: value for value, name in (line.split() for line in manifest.splitlines())}
    data = (shared / KIT).read_bytes()
    if digest(data) != pins[KIT]:
        raise ValueError("The review kit has changed.")
    record = json.loads((ROOT / "devguide/evidence/lab_review_20261230.json").read_text())
    with ZipFile(BytesIO(data)) as bundle:
        files = {}
        for name, review in record["sites"].items():
            key = f"{name}/handoff-manifest.json"
            raw = bundle.read(key)
            if digest(raw) != review["manifestSha256"]:
                raise ValueError(f"Unexpected manifest for {name}.")
            files[key] = raw
            for entry in json.loads(raw)["files"]:
                key = f"{name}/{entry['path']}"
                raw = bundle.read(key)
                if digest(raw) != entry["sha256"]:
                    raise ValueError(f"Unexpected site asset {key}.")
                files[key] = raw
        for name, expected in record["reviewInputs"].items():
            raw = bundle.read(name)
            if digest(raw) != expected:
                raise ValueError(f"Unexpected review input {name}.")
            files[name] = raw
        if sorted(bundle.namelist()) != sorted(files):
            raise ValueError("Unexpected or duplicate review files.")
    destination.mkdir(mode=0o700)
    try:
        for name, raw in files.items():
            path = destination / name
            if not path.resolve().is_relative_to(destination.resolve()):
                raise ValueError("File outside the review directory.")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
    except BaseException:
        shutil.rmtree(destination)
        raise
    return len(files)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New private directory for this session")
    args = parser.parse_args()
    root = Path(os.environ.get("MOLI_DEV_DATA_ROOT", "/fast_data_2/MolI"))
    count = prepare(args.output, root / "molsyssketcher/local_data")
    print(f"Verified {count} files in {args.output}")


if __name__ == "__main__":
    main()
