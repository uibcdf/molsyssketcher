"""Admit the bundled site before giving its read-only bytes to Qt."""

import json
import re
from hashlib import sha256
from pathlib import Path

from smonitor.integrations import ensure_configured

from ._smonitor import WorkspaceInstallationError

SITE = Path(__file__).with_name("site")
DIST = "assets/share/molsyssketcher/dist/"
MODULE = DIST + "index.js"
DRAFT_EDITOR = "draft-editor.mjs"
DRAFT_WORKER = SITE.with_name("draft-preparer.pyz")
SYSTEM_CATALOGUE = "system-catalogue.mjs"
SYSTEM_WORKER = SITE.with_name("system-inventory.pyz")
VERIFY_WORKER = SITE.with_name("verify-page.pyz")
VERIFY_META = b'name="verify-quantities"'
VIEWER_FILES = {"structure.html", "structure.mjs", "system-viewer.mjs", "viewer.js"}
ENTRY_MIME_TYPES = {
    "index.html": b"text/html",
    "app.mjs": b"application/javascript",
    "deposited-boundaries.mjs": b"application/javascript",
    "workspace-comparison.mjs": b"application/javascript",
    "workspace-annotations.mjs": b"application/javascript",
    "workspace-notes.mjs": b"application/javascript",
    "workspace-contact.mjs": b"application/javascript",
    "workspace-detail.mjs": b"application/javascript",
    "workspace-exports.mjs": b"application/javascript",
    "workspace-figure.mjs": b"application/javascript",
    "samples.json": b"application/json",
}


def read_workspace_site():
    ensure_configured(SITE.parent)
    try:
        return _read_site(SITE)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise WorkspaceInstallationError() from error


def _read_site(root):
    manifest = root / "handoff-manifest.json"
    if manifest.stat().st_size > 65_536:
        raise ValueError("Workspace manifest exceeds its size limit.")
    contents = json.loads(manifest.read_bytes())
    entries = contents["files"]
    if (
        contents["schemaVersion"] != 1
        or contents["kind"] != "workspace-example"
        or contents["module"] != MODULE
        or not isinstance(entries, list)
        or len(entries) > 144
    ):
        raise ValueError("Unexpected workspace asset manifest.")
    site = {}
    seen = set()
    for entry in entries:
        name = entry["path"]
        asset = root / name
        if (
            name in seen
            or not re.fullmatch(
                r"(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*", name
            )
            or not asset.resolve().is_relative_to(root.resolve())
            or not asset.is_file()
            or asset.stat().st_size
            > {"samples.json": 1_000_000, "viewer.js": 12 * 1024**2}.get(name, 262_144)
        ):
            raise ValueError("Unexpected workspace asset path or size.")
        seen.add(name)
        data = asset.read_bytes()
        if sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError("Workspace asset digest mismatch.")
        mime = ENTRY_MIME_TYPES.get(name)
        if name in VIEWER_FILES:
            mime = b"text/html" if name == "structure.html" else b"application/javascript"
        if name in (
            DRAFT_EDITOR,
            SYSTEM_CATALOGUE,
            "system-molecules.mjs",
            "system-links.mjs",
            "system-presence.mjs",
            "system-session.mjs",
            "workspace-provider.mjs",
        ):
            mime = b"application/javascript"
        if name.startswith(DIST) and name.endswith(".js"):
            mime = b"application/javascript"
        if mime:
            site[name] = (mime, data)
    if not (ENTRY_MIME_TYPES.keys() | {MODULE}) <= site.keys():
        raise ValueError("The workspace entry points are missing.")
    if (
        DRAFT_EDITOR in site or SYSTEM_CATALOGUE in site or VERIFY_META in site["index.html"][1]
    ) and "workspace-provider.mjs" not in site:
        raise ValueError("The workspace provider bridge is missing.")
    if (b'name="system-inventory"' in site["index.html"][1]) != (SYSTEM_CATALOGUE in site):
        raise ValueError("The workspace catalogue configuration is incomplete.")
    if VIEWER_FILES & site.keys() or b'name="system-viewer"' in site["index.html"][1]:
        if SYSTEM_CATALOGUE not in site or not VIEWER_FILES <= site.keys():
            raise ValueError("The workspace 3D tools are incomplete.")
        digest = sha256(site["viewer.js"][1]).hexdigest()
        if f'name="system-viewer" content="{digest}"'.encode() not in site["index.html"][1]:
            raise ValueError("The staged MolSysViewer revision has changed.")
    for module in (
        "system-molecules.mjs",
        "system-links.mjs",
        "system-presence.mjs",
        "system-session.mjs",
    ):
        if (SYSTEM_CATALOGUE in site) != (module in site):
            raise ValueError("The workspace system tools are incomplete.")
    return site
