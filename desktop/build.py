"""Stage the desktop app or build its private wheel from the current workspace and reviewed data."""

import argparse
import json
import shutil
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
REVIEW_DIRECTORY = ROOT / "devguide" / "evidence"
REVIEW_ARCHIVE = REVIEW_DIRECTORY / "workspace_visual_review_guided_20261201.zip"
REVIEW_RECEIPT = REVIEW_DIRECTORY / "guided_workspace_review_20261201.json"
SAMPLES = "site/samples.json"


def build_inventory_worker(destination, *, verify=False):
    """Stage one isolated entry point for the catalogue or page verifier."""
    adapter = "devtools/molsysmt_adapter/"
    paths = [
        "LICENSE",
        "devtools/__init__.py",
        "devtools/_owner_json.py",
        "devtools/_quantity_provider.py",
        *(
            adapter + file
            for file in (
                "__init__.py",
                "_argdigest.py",
                "_depdigest.py",
                "_smonitor.py",
                "_private/arguments.py",
                "_private/profiles.py",
                "_private/smonitor/__init__.py",
                "_private/smonitor/catalog.py",
                "projection.py",
                *(
                    ("verify_page.py",)
                    if verify
                    else (
                        "_private/system_attachment.py",
                        "_private/system_diagram.py",
                        "_private/system_geometry.py",
                        "_private/system_molecules.py",
                        "_private/system_presence.py",
                        "_private/system_viewer.py",
                        "ionic_fragments.py",
                        "open_fragments.py",
                        "system_inventory.py",
                    )
                ),
            )
        ),
    ]
    if not verify:
        paths.extend(
            "devtools/rdkit_adapter/" + name
            for name in (
                "__init__.py",
                "preparation.py",
                "_argdigest.py",
                "_depdigest.py",
                "_smonitor.py",
                "_private/arguments.py",
                "_private/smonitor/__init__.py",
                "_private/smonitor/catalog.py",
            )
        )
    with ZipFile(destination, "x") as archive:
        entry = (
            b"from devtools.molsysmt_adapter.verify_page import main\nraise SystemExit(main())\n"
            if verify
            else (ROOT / "devtools/system_inventory_worker.py").read_bytes()
        )
        archive.writestr(ZipInfo("__main__.py"), entry)
        archive.writestr(ZipInfo(adapter + "_private/__init__.py"), b"")
        if not verify:
            archive.writestr(ZipInfo("devtools/rdkit_adapter/_private/__init__.py"), b"")
        for path in paths:
            archive.writestr(ZipInfo(path), (ROOT / path).read_bytes())


def stage_project(stage, *, editor=False, systems=False, verify=False, viewer=False):
    """Prepare the same application files for a source run and a private wheel."""
    receipt = json.loads(REVIEW_RECEIPT.read_bytes())["archive"]
    if sha256(REVIEW_ARCHIVE.read_bytes()).hexdigest() != receipt["sha256"]:
        raise ValueError("The reviewed workspace archive has changed.")
    with ZipFile(REVIEW_ARCHIVE) as archive:
        samples = archive.read(SAMPLES)
        if editor or verify:
            cases = stage / "cases"
            cases.mkdir()
            for name in ("1brs-ionic.workspace.json", "1iep-directed.workspace.json"):
                key = f"cases/{name}"
                data = archive.read(key)
                if sha256(data).hexdigest() != receipt["retainedScientificInputs"][key]:
                    raise ValueError("A reviewed participant source has changed.")
                (cases / name).write_bytes(data)
    if sha256(samples).hexdigest() != receipt["retainedScientificInputs"][SAMPLES]:
        raise ValueError("The reviewed workspace samples have changed.")

    project = stage / "project"
    package = project / "molsyssketcher_desktop"
    shutil.copytree(
        ROOT / "desktop" / package.name,
        package,
        ignore=shutil.ignore_patterns("__pycache__"),
    )
    shutil.copyfile(ROOT / "desktop" / "pyproject.toml", project / "pyproject.toml")
    shutil.copyfile(ROOT / "LICENSE", project / "LICENSE")
    samples_file = stage / "samples.json"
    samples_file.write_bytes(samples)
    subprocess.run(
        [
            "node",
            str(ROOT / "devtools" / "stage-workspace.mjs"),
            str(package / "site"),
            "--snapshots",
            str(samples_file),
            *(["--systems"] if systems else []),
            *(["--viewer"] if viewer else []),
            *(["--verify-quantities"] if verify else []),
            *(["--editor"] if editor else []),
            *(["--participant-review", str(cases)] if editor or verify else []),
        ],
        check=True,
    )
    if systems:
        build_inventory_worker(package / "system-inventory.pyz")
    if verify or systems:
        build_inventory_worker(package / "verify-page.pyz", verify=True)
    if editor:
        subprocess.run(
            [
                sys.executable,
                str(ROOT / "devtools" / "stage-rdkit-worker.py"),
                "--draft",
                str(package / "draft-preparer.pyz"),
            ],
            check=True,
        )
    return project


def stage_source(destination, **options):
    """Create a disposable app directory that Python can run without installation."""
    with TemporaryDirectory(prefix="molsyssketcher-desktop-source-") as temporary:
        project = stage_project(Path(temporary), **options)
        (project / "__main__.py").write_text(
            "from molsyssketcher_desktop import main\nraise SystemExit(main())\n",
            encoding="utf-8",
        )
        return shutil.copytree(project, destination)


def build_wheel(destination, **options):
    with TemporaryDirectory(prefix="molsyssketcher-desktop-build-") as temporary:
        stage = Path(temporary)
        project = stage_project(stage, **options)
        wheels = stage / "wheels"
        subprocess.run(
            [sys.executable, "-m", "build", "--no-isolation", "--wheel", "--outdir", str(wheels)],
            cwd=project,
            check=True,
        )
        (wheel,) = wheels.glob("*.whl")
        destination.mkdir(parents=True)
        return shutil.copyfile(wheel, destination / wheel.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New directory for the app or wheel.")
    parser.add_argument("--editor", action="store_true", help="include the optional RDKit editor")
    parser.add_argument(
        "--viewer", action="store_true", help="stage the local MolSysViewer runtime for --systems"
    )
    parser.add_argument(
        "--systems", action="store_true", help="include the optional H5MSM catalogue"
    )
    parser.add_argument(
        "--verify-quantities",
        action="store_true",
        help="require PyUnitWizard verification on every interaction page open",
    )
    parser.add_argument(
        "--stage-only",
        action="store_true",
        help="prepare a local source run without building a wheel",
    )
    options = parser.parse_args()
    if options.viewer and not options.systems:
        parser.error("Use --viewer with --systems.")
    if options.output.exists():
        parser.error("Supply a new output directory.")
    build = stage_source if options.stage_only else build_wheel
    print(
        build(
            options.output,
            editor=options.editor,
            systems=options.systems,
            viewer=options.viewer,
            verify=options.verify_quantities,
        )
    )
