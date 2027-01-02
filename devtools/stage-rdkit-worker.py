"""Stage the existing RDKit preparation CLI as a private, relocatable zipapp."""

import argparse
import json
from hashlib import sha256
from os import link
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
ADAPTER = "devtools/rdkit_adapter"
PAYLOAD = (
    "LICENSE",
    "devtools/__init__.py",
    *(
        f"{ADAPTER}/{name}"
        for name in (
            "__init__.py",
            "__main__.py",
            "_argdigest.py",
            "_depdigest.py",
            "_smonitor.py",
            "preparation.py",
            "_private/arguments.py",
            "_private/smonitor/__init__.py",
            "_private/smonitor/catalog.py",
        )
    ),
)
ENTRY = """import sys

try:
    from devtools.rdkit_adapter.__main__ import main
except ModuleNotFoundError as error:
    if error.name not in {"argdigest", "depdigest", "smonitor"} or sys.argv[1:] not in (["--stdio"], ["--draft-stdio"], ["--draft-stream"]):
        raise
    print('{"status":"failed","code":"MSS-RDKIT-MISSING"}')
    raise SystemExit(2) from None

raise SystemExit(main())
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="New .pyz path")
    parser.add_argument("--draft", action="store_true", help="include the molecular draft route")
    args = parser.parse_args()
    payload = (*PAYLOAD, f"{ADAPTER}/draft.py") if args.draft else PAYLOAD
    files = {name: (ROOT / name).read_bytes() for name in payload}
    files["__main__.py"] = ENTRY.encode("utf-8")
    parents = {
        parent.as_posix() + "/"
        for name in files
        for parent in PurePosixPath(name).parents
        if parent.as_posix() != "."
    }
    with TemporaryDirectory(dir=args.archive.parent, prefix=".worker-") as directory:
        staged = Path(directory) / "worker.pyz"
        with ZipFile(staged, "x") as worker:
            for name in sorted(parents):
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = (0o40755 << 16) | 0x10
                worker.writestr(entry, b"")
            for name, data in sorted(files.items()):
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                worker.writestr(entry, data)
        archive_digest = sha256(staged.read_bytes()).hexdigest()
        link(staged, args.archive)
    print(
        json.dumps(
            {
                "schemaVersion": 1,
                "archiveSha256": archive_digest,
                "files": {name: sha256(data).hexdigest() for name, data in sorted(files.items())},
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
