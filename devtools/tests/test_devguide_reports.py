"""Receive Forgejo ownership without rewriting historical issue identities."""

import importlib
from dataclasses import replace

from devtools.devguide_reports import ROOT, Report, validate_report


def archived_report(issue):
    return Report(
        path=ROOT / "devguide/archive/checkpoint_before_pause_20261115.md",
        fields={
            "summary": "Retained checkpoint",
            "issue": issue,
            "status": "superseded",
            "opened": "2026-11-15",
            "closed": "2026-11-20",
            "verification": "inspected",
            "area": ["continuity"],
            "normative": "devguide/CHECKPOINT.md",
        },
        kind="archive",
        archived=True,
    )


def test_report_receives_own_forgejo_and_historical_github_issues():
    for issue in (
        "https://git.uibcdf.org/MolI/molsyssketcher/issues/2",
        "uibcdf/molsyssketcher#8",
    ):
        assert validate_report(archived_report(issue)) == []
    for issue in (
        "https://git.uibcdf.org/MolI/other/issues/2",
        "https://git.uibcdf.org.evil.example/MolI/molsyssketcher/issues/2",
        "https://git.uibcdf.org/MolI/molsyssketcher/issues/0",
        "https://git.uibcdf.org/MolI/molsyssketcher/issues/2?other=1",
        "https://git.uibcdf.org/MolI/molsyssketcher/pulls/2",
    ):
        assert any(
            "issue must identify" in error for error in validate_report(archived_report(issue))
        )


def test_report_retains_exact_cross_repository_dependency_references():
    report = archived_report("https://git.uibcdf.org/MolI/molsyssketcher/issues/2")
    report = replace(
        report,
        fields={
            **report.fields,
            "blocked_by": [
                "https://git.uibcdf.org/MolI/MolSysSuite/issues/108",
                "uibcdf/molsyssuite#199",
            ],
        },
    )
    assert validate_report(report) == []
    invalid = replace(
        report, fields={**report.fields, "blocked_by": ["https://outside.example/issues/1"]}
    )
    assert any("invalid blocked_by" in error for error in validate_report(invalid))


def test_generated_index_preserves_the_destination_of_each_issue(monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT / "devtools"))
    index = importlib.import_module("devguide_index")
    forgejo = "https://git.uibcdf.org/MolI/molsyssketcher/issues/2"
    assert index._issue_link(forgejo) == f"[#2]({forgejo})"
    assert (
        index._issue_link("uibcdf/molsyssketcher#8")
        == "[#8](https://github.com/uibcdf/molsyssketcher/issues/8)"
    )
    rendered = index._render([archived_report(forgejo)], "archive", ROOT / "devguide/archive")
    assert f"[#2]({forgejo})" in rendered
    assert "github.com/MolI" not in rendered
