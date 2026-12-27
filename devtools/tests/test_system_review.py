"""Offline packaging controls with synthetic bytes and an isolated manifest."""

import json
from hashlib import sha256
from zipfile import ZipFile

import pytest

from devtools import system_review


def _inputs(root, monkeypatch, *, mismatch=False):
    monkeypatch.setattr(system_review, "ROOT", root)
    shared = root / "shared"
    archive = shared / "native/structures-20261212/three-references.zip"
    sessions = shared / "benchmark/system-session-20261226"
    archive.parent.mkdir(parents=True)
    sessions.mkdir(parents=True)
    expected = {}
    with ZipFile(archive, "w") as bundle:
        bundle.writestr("unused.py", b"unused")
        for document, name in system_review.SOURCES.items():
            raw = name.encode()
            bundle.writestr(name, raw)
            expected[name] = raw
            digest = sha256(b"other" if mismatch else raw).hexdigest()
            data = json.dumps({"source": {"name": name, "sha256": digest}}).encode()
            (sessions / document).write_bytes(data)
            expected[document] = data
    (root / "devguide").mkdir()
    (root / "devguide/shared-development-inputs.sha256").write_text(
        "".join(
            f"{sha256(path.read_bytes()).hexdigest()}  {path.relative_to(shared)}\n"
            for path in (archive, *sessions.iterdir())
        )
    )
    return shared, expected


def test_only_the_two_checked_pairs_travel(tmp_path, monkeypatch):
    shared, expected = _inputs(tmp_path, monkeypatch)
    first = tmp_path / "review.zip"
    digest = system_review.prepare(first, shared)
    with ZipFile(first) as bundle:
        assert len(bundle.namelist()) == 4
        assert {name: bundle.read(name) for name in bundle.namelist()} == expected
    assert system_review.prepare(tmp_path / "again.zip", shared) == digest
    with pytest.raises(FileExistsError):
        system_review.prepare(first, shared)
    assert sha256(first.read_bytes()).hexdigest() == digest


@pytest.mark.parametrize("reason", ["archive", "document", "identity"])
def test_refusal_publishes_nothing(tmp_path, monkeypatch, reason):
    shared, _ = _inputs(tmp_path, monkeypatch, mismatch=reason == "identity")
    if reason == "archive":
        (shared / "native/structures-20261212/three-references.zip").write_bytes(b"changed")
    if reason == "document":
        (shared / "benchmark/system-session-20261226/ionic.json").write_bytes(b"changed")
    target = tmp_path / "review.zip"
    with pytest.raises(
        ValueError, match="different source" if reason == "identity" else "Input changed"
    ):
        system_review.prepare(target, shared)
    assert not target.exists()
