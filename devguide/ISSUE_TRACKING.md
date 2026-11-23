# Issue tracking

Use the [private Forgejo tracker](https://git.uibcdf.org/MolI/molsyssketcher/issues) for internal work.
GitHub continues to receive [public reports](https://github.com/uibcdf/molsyssketcher/issues) and holds
historical references. Cite internal work as `MolI/molsyssketcher#number` or use the
full Forgejo URL. Retain `uibcdf/molsyssketcher#number` in existing source records.
Numbers cited in the imported source text retain their GitHub meaning.

## GitHub to Forgejo

The 2026-11-19 export yielded **1 internal issue** (1
open and 0 closed) and **4 comments**
verified in Forgejo. The table records the state at import. Imported
threads include the original author, dates and links. The comment column
shows the number copied and the count reported by GitHub.

| GitHub | Forgejo | Imported state | Comments copied / reported |
| --- | --- | --- | ---: |
| [#8](https://github.com/uibcdf/molsyssketcher/issues/8) | [#1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1) | open | 4 / 4 |

## Historical references awaiting recovery

These references occur in versioned documents or commits and were absent
from the authenticated GitHub listing. The evidence identifies the reference.
Verify authorship and availability when the source becomes accessible.

| GitHub | Type | Evidence |
| --- | --- | --- |
| [#1](https://github.com/uibcdf/molsyssketcher/issues/1) | Issue | [molsyssketcher, CHECKPOINT.md:363](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L363) |
| [#2](https://github.com/uibcdf/molsyssketcher/issues/2) | Issue | [molsyssketcher, CHECKPOINT.md:127](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L127) |
| [#3](https://github.com/uibcdf/molsyssketcher/issues/3) | Issue | [molsyssketcher, CHECKPOINT.md:151](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L151) |
| [#4](https://github.com/uibcdf/molsyssketcher/issues/4) | Issue | [molsyssketcher, CHECKPOINT.md:183](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L183) |
| [#5](https://github.com/uibcdf/molsyssketcher/issues/5) | Issue | [molsyssketcher, CHECKPOINT.md:209](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L209) |
| [#6](https://github.com/uibcdf/molsyssketcher/issues/6) | Issue | [sabueso, CHECKPOINT.md:42](https://git.uibcdf.org/MolI/sabueso/src/commit/bf4fb0c25264b9269c0fbd6113923dec30779520/devguide/CHECKPOINT.md#L42) |
| [#7](https://github.com/uibcdf/molsyssketcher/issues/7) | Issue | [molsyssketcher, CHECKPOINT.md:238](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L238) |
| [#9](https://github.com/uibcdf/molsyssketcher/issues/9) | Issue | [molsyssketcher, CHECKPOINT.md:267](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L267) |
| [#10](https://github.com/uibcdf/molsyssketcher/issues/10) | Issue | [molsyssketcher, CHECKPOINT.md:297](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/e4342fed0a18b5ca6e64e8b21047ee36bf3c1422/devguide/CHECKPOINT.md#L297) |

At that import snapshot, 0 comments remained pending across 0 incomplete imported
threads. This count does not describe inaccessible threads or the later local seed.
Append recovered comments to the mapped thread using their original IDs and
provenance. Extend the table with the source ID and Forgejo number when a
missing issue is recovered.

## Forgejo-native continuation — 2026-11-20

[Internal #2](https://git.uibcdf.org/MolI/molsyssketcher/issues/2) owns integration
of three unpublished legacy commits with the newer suite policy/issue-migration
history and transfer of useful local development state. This is a new Forgejo
identity, not a recovered GitHub issue or a replacement for inaccessible #1–#10.
The original export/missing-record table remains unchanged. GitHub was not
queried during reconciliation; inaccessible LMMV issues/PRs/comments retain their
pending recovery until account access is restored. New work continues in Forgejo.

## Resumed implementation — 2026-11-23

[Internal #3](https://git.uibcdf.org/MolI/molsyssketcher/issues/3) owns the finite
I2.3 coordinated-routing/port separation, bounded fallback and complete native
inspection traces. It is a Forgejo-native implementation issue, separate from
the inaccessible historical GitHub #3. GitHub access remains paused.

## Verified offline seed and proposed recovery — 2026-11-23

The maintainer requested a study and plan for transitional recovery from existing
local evidence. The [plan](GITHUB_RECOVERY_PLAN.md) is coordinated in
[MolI-git #3](https://git.uibcdf.org/MolI/MolI-git/issues/3); the
[study receipt](evidence/github_recovery_study_20261123.json) records its finite
scope. No historical thread was imported by this study, and the original import
table above retains its 2026-11-19 meaning.

The private seed holds eight MolSysSketcher issue bodies (#1–#5, #7, #9, #10),
eighteen comment texts/IDs and eight closed-state snapshots. Fifteen of those
comments belong to the eight closed threads, matching their last returned counts;
the other three belong to GitHub #6. PyUnitWizard #159 adds one body/one comment;
MolSysSuite #199 adds four comments. This is selected content, not full account
or Discussion coverage. Global issue IDs and comment authors/server dates are
missing and must remain explicit.

Live Forgejo inspection confirms that
[internal #4](https://git.uibcdf.org/MolI/molsyssketcher/issues/4) explicitly
continues historical GitHub #6 and links Sabueso's current integration request.
Record that relationship as an operational continuation, distinct from the exact
GitHub #8 → Forgejo #1 import. Proposed recovery attaches #6 history without
replacing the live request; complete destination inspection and an idempotent
preview/pilot precede historical writes. The local seed is verified, while an
independent protected backup/restore remains pending.
