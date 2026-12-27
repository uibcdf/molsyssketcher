"""Prepare the two S16 review sessions with their exact sources for a local browser or Qt."""

import argparse
import json
import os
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {"temporal.json": "temporal-presence.h5msm", "ionic.json": "1brs-ionic.h5msm"}


def prepare(destination, shared):
    manifest = (ROOT / "devguide/shared-development-inputs.sha256").read_text()
    pins = {name: digest for digest, name in (line.split() for line in manifest.splitlines())}

    def checked(name):
        raw = (shared / name).read_bytes()
        if sha256(raw).hexdigest() != pins[name]:
            raise ValueError(f"Input changed. Check {name}.")
        return raw

    archive = checked("native/structures-20261212/three-references.zip")
    data = {}
    with ZipFile(BytesIO(archive)) as bundle:
        for document, source in SOURCES.items():
            raw = checked("benchmark/system-session-20261226/" + document)
            native = bundle.read(source)
            identity = {"name": source, "sha256": sha256(native).hexdigest()}
            if json.loads(raw)["source"] != identity:
                raise ValueError(f"The session in {document} refers to a different source.")
            data[document] = raw
            data[source] = native
    # Create only the two intended pairs. No worker, failed input or test log travels.
    buffer = BytesIO()
    with ZipFile(buffer, "w") as out:
        for name, raw in data.items():
            out.writestr(ZipInfo(name), raw, compress_type=ZIP_DEFLATED)
    with destination.open("xb") as f:
        f.write(buffer.getvalue())
    return sha256(buffer.getvalue()).hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New ZIP path")
    args = parser.parse_args()
    root = Path(os.environ.get("MOLI_DEV_DATA_ROOT", "/fast_data_2/MolI"))
    digest = prepare(args.destination, root / "molsyssketcher/local_data")
    print(digest, args.destination, sep="  ")
