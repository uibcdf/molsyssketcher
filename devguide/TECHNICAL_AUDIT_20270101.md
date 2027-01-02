# MolSysSketcher technical audit

2027-01-01 · [Development source 947ecf6](https://git.uibcdf.org/MolI/molsyssketcher/commit/947ecf64ab2314b67255ef20eebd9bbf7faa9ede)

**Follow-up, 2027-01-02.** The original findings below describe `947ecf6`.
The [annotation fixes](evidence/annotation_integrity_20270101.json)
closed #112 and #113. D61 separated the [0.3.0 development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0)
and its [Linux checks #114](https://git.uibcdf.org/MolI/molsyssketcher/issues/114) from W14. Subsequent changes addressed
[contact navigation](evidence/contact_round_trip_20270101.json),
[draft integrity](evidence/draft_integrity_20270101.json) and
[worker reuse](evidence/draft_worker_20270102.json). The
[checkpoint](CHECKPOINT.md#restart-from-here) gives the outstanding review order.

## Decision

Prioritize reliable saving and exact note identity before expanding the
editor or adding more analysis tools. The next milestone should be a
workspace that lets a researcher predict what a colleague will receive.
Test that prediction separately for the molecular drawing and the
interaction diagram. Keep the original review inputs fixed.

## Current position

| Scope | Evidence | Decision still needed |
| --- | --- | --- |
| [0.2.0](IMPLEMENTATION_PLAN.md) | 69 of 69 steps. Both primary views have bounded acceptance. | The tag records the December source, with its own qualification. |
| [0.3.0 workspace](WORKSPACE_PLAN.md) | 13 of 14 steps. Independent source visits, protected chemical drafts and complete figures have technical evidence. | W14 requires the maintainer on a physical display. |
| [0.4.0 prepared systems](SYSTEMS_PLAN.md) | 15 of 16 steps. H5MSM navigation, temporal presence, linked 3D and replay have technical evidence. | S16 requires interpretation of two reopened sessions. |
| [Reading](READING_PLAN.md) | 5 of 6 steps. The current tools put the selected role and its reading above the diagram. | R6 needs unaided answers from readers before the broader audit. |
| [Editing](EDITOR_SCOPE.md) | Terminal replacement and neutral halogens work on the bounded graph. | Keep charges, maps, isotopes, aromaticity and stereochemistry behind their own provider decisions. |

The current branch is 82 commits beyond 0.2.0. The change from the tag
adds 14,077 lines and removes 692 across source, examples and desktop.
Tests and development tools add 24,607 lines and remove 302. The figures
include fixtures and recorded data. They measure change volume. The
workspace page and controller now span 2,459 and 2,174 lines respectively.
The most consequential complexity lies in how opening, editing, filtering
and saving affect each other.

The recent [interaction note receipt](evidence/contact_notes_20270101.json)
records 134 Chromium and 143 Qt checks, including existing contact and
molecular annotation journeys. The [molecular figure](evidence/molecular_figures_20261231.json)
and [comparison](evidence/structure_pairs_20261231.json) checks have
separate scopes. The [December installation](evidence/receiving_20261231.json)
and [Sabueso integration](SABUESO_HANDOFF.md) identify their own revisions.
These results support development. The current source still needs its
full Linux suite and package checks, with the actual provider revisions
identified. The editable MolSysMT checkout has local changes.

## Findings to resolve first

### Role identity in a saved diagram

[Forgejo #112](https://git.uibcdf.org/MolI/molsyssketcher/issues/112)
tracks a deliberately altered 1IEP copy. In **1IEP · independent BTS**
select the acceptor of occurrence 3 and add an author note. Save the
workspace and work on a disposable copy of its interaction snapshot.
Exchange the two acceptors at positions 2 and 5 of the native
`participant_atoms` array. Leave the measurements and note unchanged.

Both `prepareInteractionDiagramSnapshot` and the staged browser view
accepted the copy. The note moved from `atom:4` to `atom:35`. The view
reported unverified quantities. A separate Python call to
`verify_request` accepted the unchanged quantity records. This control
tests a modified standalone file. It establishes neither a defect in
the quantity reader nor a failed H5MSM session replay.

The [page target](../src/interaction-page.ts) identifies the analysis,
document, structure, offset and retained occurrence indices.
[Note admission](../src/interaction-notes.ts) checks the relation and
participant position. The original role and ordered atom bindings are
absent from the note. Require those bindings and parent contexts for
role notes, and the full ordered participants for whole-contact notes.
Test the altered copy, repeated participants, groups and page changes.
An incompatible replacement must leave the old drawing, notes and
selection intact. Define how to present older schema 6 notes when the
original bindings cannot be established.

### Uncommitted text

[Forgejo #113](https://git.uibcdf.org/MolI/molsyssketcher/issues/113)
covers two ways to lose work.

- In the same 1IEP example select BTS `atom:0` and enter a new label.
  Open the 1BRS ASP example before pressing **Add label**. The field
  disappears without a warning. The [molecular editor](../examples/workspace-annotations.mjs)
  compares committed marks when checking for changes.
- Select the 1IEP acceptor and type a note. The [note editor](../examples/workspace-notes.mjs)
  disables its own **Save diagram** action. The [workspace save](../examples/workspace.mjs)
  remains enabled and the downloaded file omits the pending text.
  Committing the note first includes it.

Give all save and replacement actions the same view of pending input.
Let the researcher finish the text, explicitly discard it or cancel
the action. Keep source, draft and session scope legible. Verify both
hosts with canceled replacement, pinned visits and the separate saves.

## Interface measurements

The following observations use the staged application with the editor
and system reader enabled. The first reading is the top of the contact
panel in CSS pixels from the document origin. Controls count rendered
buttons, inputs, selects, text areas and summaries, including disabled
elements and items below the fold. The tab column counts enabled elements
with a nonnegative tab index. It gives an estimate of keyboard workload.
In view counts controls entirely inside the initial viewport. The expanded
1IEP case includes a selected acceptor, the property table, molecular
marks, the contact list and author notes.

| State | Viewport | Page height | Controls | Tab | In view | Contact y |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Empty workspace | 1366 × 768 | 768 | 13 | 12 | 13 | — |
| 1IEP with independent BTS | 1366 × 768 | 1341 | 100 | 66 | 24 | 231 |
| 1IEP with both annotation tools open | 1366 × 768 | 2365 | 103 | 73 | 25 | 231 |
| 1IEP with independent BTS | 390 × 768 | 3348 | 100 | 66 | 16 | 1764 |
| 1IEP with both annotation tools open | 390 × 768 | 6175 | 103 | 73 | 17 | 3014 |
| 1IEP with STI | 1366 × 768 | 1321 | 67 | 50 | 23 | 231 |
| 1BRS with ASP | 1366 × 768 | 1603 | 64 | 47 | 23 | 231 |

The desktop contact panel starts within the first screen in all three
guided cases. At 390 pixels the stacked view puts the 1IEP contact
below the first 1,764 pixels even with the tools closed. The expanded
case places it at 3,014 pixels. The measured pages had no horizontal
overflow. For the next audit, measure time and keyboard steps to reach
a selected role, return to its atom and save the intended scope. Try a
direct route to the selected contact on narrow screens, then compare
first answers with an equivalent unseen example.

## Work order

1. Resolve #112 and #113 with negative controls. Verify the independent
   molecular reference and the original quantity records after refusal.
2. Keep the [frozen review kit](RESUMING.md#laboratory-reviews) available.
   The kit and four shared review files matched their registered SHA-256
   values. Capture R6 first answers before the broader audit. Run W14
   and S16 separately under their existing acceptance procedures.
3. Use [#85](https://git.uibcdf.org/MolI/molsyssketcher/issues/85) to
   simplify the reading and sharing paths. Measure first answers,
   recovery, time and keyboard effort at 1366 and 390 pixels. Preserve
   the ability to inspect every participant and source.
4. Prepare a candidate with a recorded provider closure. Run
   `npm run check`, `npm run pack:check` and the affected native and
   host journeys during an authorized Ixtlilton turn. Reopen the
   candidate from a separate installation. Apply W14 and exact-source
   checks before the next 0.3.0 source tag.
5. Keep chemical expansion separate. For the present editor, measure
   preparation, transport and drawing time before optimizing refresh.
   The [terminal replacement study](EDITOR_SCOPE.md#timings-and-installation)
   gives the existing timing baseline.

## Audit scope

The clean checkout matched Forgejo main at the start of the audit.
The local build used Node 24.22.1, npm 11.19.1 and Python 3.14 in
MolI_dev@3.14. The staged desktop site used `--stage-only --editor --systems`.
The browser controls ran in headless Chromium 159.0.8154.112 on Ixtlilton.
The staged manifest SHA-256 was `e761d425e8249cf808aa46ebcd54ecb64a81994b0bfeff058116e6d3d0479cf4`.
The fresh build, document checks and report index checks passed.
The inspection used a single CPU quota and 2 GiB memory ceiling.
These are technical observations on the development source. Human
acceptance, full-suite execution and installed receiving remain separate.
