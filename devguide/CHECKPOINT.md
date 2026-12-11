# Current checkpoint

Updated **2026-12-11** · Forgejo `main` · Linux `MolI_dev@3.14`

## Restart from here

The [0.2.0 implementation plan](IMPLEMENTATION_PLAN.md) records
**69 microsteps: 69 done, 0 partial and 0 todo**.
The [annotated source tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.2.0)
pins `e481cdfafa736b1ac73338589f8d84173c175b3c`.
The [archived checkpoint](archive/checkpoint_020_20261210.md) retains the
original progress notes, follow-ups and evidence.

The proposed [0.3.0 scientific workspace plan](WORKSPACE_PLAN.md) records
**14 steps: 1 done, 0 partial, 0 active, 0 blocked and 13 todo**.
[Forgejo #66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66) owns this work.

1. Read the [design](WORKSPACE_DESIGN.md) and [restart commands](RESUMING.md).
   Use the [current comparison gallery](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
   to compare the independent BTS reference with prepared STI, ARG and ASP.
2. W01 passed in Chromium and the Sabueso Qt development window.
   [Receipt and limits](evidence/workspace_participant_review_20261211.json).
   The gallery opens preassembled pairs. The default workspace is unchanged.
3. Implement W02 next. Identify the two sources on opening and Undo, including
   independent BTS. Verify exact prepared documents and refuse false matches.
   Then protect modified drafts in W04 before enabling live replacement.

## Accepted baseline and operating scope

- Both views remain usable independently. [D55](DECISIONS.md) accepts the
  [connected Sabueso 0.17.0 repeat](evidence/nauta_sabueso_0170_budget_repeat_20261205.json).
  D56 closes the [scoped editor review](evidence/workspace_draft_maintainer_review_20261205.json).
  D54 retains keyboard navigation and visible inspection.
- [D49](evidence/ixtlilton_candidate_qualification_20261203.json) applies to
  frozen source `baf92f53` and its private Linux artifact. It predates the
  final editor. D53 covers local Linux checks, editable Sabueso and Forgejo
  source tags. New Conda builds, publication, remote CI, GitHub access and
  mirroring remain paused.
- Use the [shared data register](WORKSPACE.md#shared-development-data-on-ixtlilton),
  [cleanup procedure](WORKSPACE.md#temporary-development-resources) and
  [current follow-ups](ISSUE_TRACKING.md#workspace-review--2026-12-11).
  Keep the two ledgers and their evidence separate.
