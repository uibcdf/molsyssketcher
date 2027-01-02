# Current checkpoint

Updated **2027-01-02** · Forgejo `main` · Linux `MolI_dev@3.14`

## Restart from here

The last implementation on `main` is `9457e75` with the evidence
in `5c33f6f`. The [0.3.0 development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0) pins `c0bdf4e`.
The [Linux checks #114](https://git.uibcdf.org/MolI/molsyssketcher/issues/114) apply to that tagged source. Follow the
[restart commands](RESUMING.md#recover-environment-and-evidence-locally)
and [shared data register](WORKSPACE.md#shared-development-data-on-ixtlilton)
to reproduce a check from a clean clone.

| Work | State | Next action |
| --- | --- | --- |
| [Foundations and editor](IMPLEMENTATION_PLAN.md) | 69/69 | Use the accepted 0.2.0 profiles as the baseline. |
| [Workspace](WORKSPACE_PLAN.md) | 13/14 | [W14 on Nauta](WORKSPACE_DESIGN.md#review-on-nauta) with `d1075f9`. Record the physical review in [#66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66). |
| [Prepared systems](SYSTEMS_PLAN.md) | 15/16 | [S16](RESUMING.md#laboratory-reviews) with `15262e9` and the original reader. Record the interpretation of both sessions in [#67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67). |
| [Reading](READING_PLAN.md) | 5/6 | Collect [R6 first answers](READING_PLAN.md#unguided-review) in [#80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80) before running the [audit #85](https://git.uibcdf.org/MolI/molsyssketcher/issues/85) on the then-current source. |

The maintainer deferred all three human reviews until the next laboratory
visit. The [verified kit](RESUMING.md#laboratory-reviews) preserves each
candidate independently. For development work use the [current selectors](reporting_protocol.md#verify-bounded-draft-worker-reuse)
and [issue ledger](ISSUE_TRACKING.md#draft-worker-lifetime).

**Draft worker.** The [bounded reuse checks](EDITOR_SCOPE.md#reusing-the-draft-worker)
cover #135 through #144 at `9457e75`. The [Linux receipt](evidence/draft_worker_20270102.json)
records matching fresh and streamed responses, retirement on failure,
the independent reader queue and the repeated editor timings.
Use the [procedure](reporting_protocol.md#verify-bounded-draft-worker-reuse)
for the current development profile. The first request and each new
batch still include startup. Physical reviews remain separate.

**Draft integrity.** The [editor follow-up](EDITOR_SCOPE.md#draft-integrity-and-response-time)
covers #125 through #134 at `91c8b81`. The [January receipt](evidence/draft_integrity_20270101.json)
records the source and archive comparison, explicit refusals and
the 12 cross-host H5MSM readbacks. The native worker checks draft
identities and both files. The editor retains the drawing on a failed
retry of an unchanged graph. The [technical procedure](reporting_protocol.md#verify-draft-integrity-and-measure-preparation)
keeps the measurements separate from the deferred human reviews.

**Contact navigation.** After the 0.3.0 tag the [navigation follow-up](READING_PLAN.md#returning-from-an-atom-to-a-contact)
reduced the 1IEP keyboard path from 18 to 7 presses. Use the
[walkthrough](WORKSPACE_DESIGN.md#read-a-contact) and
[technical receipt](evidence/contact_round_trip_20270101.json)
for the current workspace. The [issue ledger](ISSUE_TRACKING.md#contact-navigation-after-030)
covers #115 through #124.

**Technical audit.** The [January review](TECHNICAL_AUDIT_20270101.md)
led to the fixes in `2bd29dc`. The [annotation integrity receipt](evidence/annotation_integrity_20270101.json)
covers [#112](https://git.uibcdf.org/MolI/molsyssketcher/issues/112)
and [#113](https://git.uibcdf.org/MolI/molsyssketcher/issues/113).
Both hosts refused the exchanged 1IEP acceptors and retained the live
selection, filter and history. Affected saves stop for unfinished notes
or labels. The two hosts reopened each other's files. D61 separates
the 0.3.0 development tag from W14. The [workspace plan](WORKSPACE_PLAN.md) tracks the review.
The [reader audit](READING_PLAN.md#repeat-the-usability-audit) follows R6.

**Author notes.** The [contact note walkthrough](WORKSPACE_DESIGN.md#annotate-a-contact)
extends W06, W08 and W11. Open **1IEP · independent BTS**, choose a
role and expand **Filter and export** then **Author notes**.
[#109](https://git.uibcdf.org/MolI/molsyssketcher/issues/109) covers exact anchors and edit history. [#110](https://git.uibcdf.org/MolI/molsyssketcher/issues/110) covers the original development format
and the [filtered figure](evidence/1iep_notes_20270101.svg).
[#111](https://git.uibcdf.org/MolI/molsyssketcher/issues/111) records [development checks](reporting_protocol.md#verify-contact-notes)
and the [original Linux receipt](evidence/contact_notes_20270101.json).
Use [schema 7](INTERACTION_SNAPSHOT_PROFILE.md#author-notes-on-a-retained-page)
for notes. Recreate older notes only after reviewing the original page.

**Contact list and figures.** The [walkthrough](WORKSPACE_DESIGN.md#find-and-share-a-contact)
extends W06, W08, W11 and R3. In **1IEP · independent BTS**, open
**Filter and export**. Search for `atom:35` to find occurrence 4.
[#106](https://git.uibcdf.org/MolI/molsyssketcher/issues/106) covers the list, exact indices, linked selection and visibility.
[#107](https://git.uibcdf.org/MolI/molsyssketcher/issues/107) covers the printed role key. [#108](https://git.uibcdf.org/MolI/molsyssketcher/issues/108) covers the [technical checks](reporting_protocol.md#verify-the-contact-list-and-printed-roles)
and [Linux receipt](evidence/contact_list_20270101.json). The [ionic figure](evidence/ionic_roles_20270101.svg)
shows both charged groups with the prepared and deposited identities.
Run the full suite and packaging checks in a separate Ixtlilton turn.

**Molecular figures.** The [property and annotation walkthrough](WORKSPACE_DESIGN.md#annotate-a-molecular-figure)
extends W03–W06, W11 and R3/R5 on development sources. In
**1IEP · independent BTS**, open **Reference atomic mass**, select a
row, mark its atom and save either the molecule or both views.
[#102](https://git.uibcdf.org/MolI/molsyssketcher/issues/102) covers
the table, exact search, linked selection and listed CSV.
[#103](https://git.uibcdf.org/MolI/molsyssketcher/issues/103) covers
labels, arrows, regions and their separate history.
[#104](https://git.uibcdf.org/MolI/molsyssketcher/issues/104) covers
replacement protection and [cross-host reopening](reporting_protocol.md#verify-a-molecular-property-table-and-annotated-figure).
The [Linux receipt](evidence/molecular_figures_20261231.json) and
[exported BTS figure](evidence/annotated_bts_20261231.svg) include
the double-bond clearance check. During opening,
[#105](https://git.uibcdf.org/MolI/molsyssketcher/issues/105) also
exposed a late Qt reply after reload. The bridge now scopes callback
IDs to the current document. Keep the frozen laboratory inputs and
their review order unchanged.

**Two-structure comparisons.** [#99](https://git.uibcdf.org/MolI/molsyssketcher/issues/99),
[#100](https://git.uibcdf.org/MolI/molsyssketcher/issues/100) and
[#101](https://git.uibcdf.org/MolI/molsyssketcher/issues/101) extend S10.
Use the [participant controls](SYSTEMS_PROFILE.md#follow-a-participant-across-the-pair)
to reverse the reference, narrow a group and visit its original role.
[Export comparison](SYSTEMS_PROFILE.md#share-a-structure-comparison)
includes the listed groups on both pages, independently of the diagram
filter. The [technical checks](reporting_protocol.md#verify-a-structure-comparison)
and [Linux receipt](evidence/structure_pairs_20261231.json) cover staged
Chromium and Qt, the MolSysMT temporal reference and three synthetic
controls. The review kit and release gates are unchanged.

**Workspace recovery and sharing.** The [technical checks](reporting_protocol.md#protect-edits-reopen-a-source-and-share-a-sample)
cover ten changes across both hosts. [#96](https://git.uibcdf.org/MolI/molsyssketcher/issues/96)
covers strict conversion, read-only explanations, import choice,
protection on discard and keyboard history. [#97](https://git.uibcdf.org/MolI/molsyssketcher/issues/97)
covers exact open-file reuse and received digests on mismatch.
[#98](https://git.uibcdf.org/MolI/molsyssketcher/issues/98) covers the
local weight preview and [sample tables](SYSTEMS_PROFILE.md#export-a-temporal-summary).
The [Linux receipt](evidence/workspace_recovery_20261231.json) records
403 Chromium and 413 installed Qt checks, five sessions in both directions,
23 identical CSV pairs and eight H5MSM topologies. The
[audit preflight](READING_PLAN.md#repeat-the-usability-audit) covers recovery
and keyboard navigation. Human acceptance remains separate.

**Linux receiving.** [#94](https://git.uibcdf.org/MolI/molsyssketcher/issues/94)
covers [first pages and private installation](reporting_protocol.md#time-and-reopen-a-prepared-page).
The [receipt](evidence/receiving_20261231.json) separates the browser, the
installed Qt application and the pinned Sabueso handoffs. The
[timing table](TESTS_AND_VALIDATION.md#time-to-a-verified-first-page)
compares the same five systems with and without MolSysMT bytecode. Check the
[measurement readers](WORKSPACE.md#measurement-readers) before repeating
the current workspace. Preserve the earlier review kit and its providers.

**Editing development.** [Forgejo #92](https://git.uibcdf.org/MolI/molsyssketcher/issues/92)
covers [terminal replacement and neutral halogens](EDITOR_SCOPE.md).
The [Linux receipt](evidence/draft_profile_20261231.json) records both
hosts, schema compatibility and the native topology checks. The provisional
0.5.0 and 0.6.0 horizons have development evidence. W14 remains open.

**Session opening during editing.** [Forgejo #93](https://git.uibcdf.org/MolI/molsyssketcher/issues/93)
coordinates the Qt draft and session requests. The [audit preflight](READING_PLAN.md#repeat-the-usability-audit)
exercises an immediate opening after removing an atom.
[Qt #95](https://git.uibcdf.org/MolI/molsyssketcher/issues/95) covers
opening the catalogue during the same edit. Run the installed `systems`
journey and the [worker tests](../devtools/molsysmt_adapter/tests/test_system_worker.py)
for both request orders, cancellation, timeout and close.

**Next task.** R6 in the [reading plan](READING_PLAN.md) under
[Forgejo #80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80).
**5 of 6 steps done.** Run the [unguided comparison](READING_PLAN.md#unguided-review)
when readers are available. Use the fixed pair of files and the two
staged revisions. Record the first answers before offering help.
The [preflight](reporting_protocol.md#independent-views-and-scientific-output)
passed on both versions in Chromium and Qt. W14 and S16 remain separate.

**After R6.** [Repeat the usability audit](READING_PLAN.md#repeat-the-usability-audit)
on the then-current workspace. [Forgejo #85](https://git.uibcdf.org/MolI/molsyssketcher/issues/85)
tracks first opening, reading, editing, recovery after an error and sharing
a filtered result. Keep the two R6 builds and files fixed.

**Molecular editing.** [Forgejo #91](https://git.uibcdf.org/MolI/molsyssketcher/issues/91)
refreshes the drawing with RDKit after each edit. Try [two consecutive
edits](READING_PLAN.md#consecutive-edits-on-the-drawing) and check the
status above the drawing. Use **Validate with RDKit** after reopening.
[Forgejo #90](https://git.uibcdf.org/MolI/molsyssketcher/issues/90)
adds [actions on the draft drawing](READING_PLAN.md#editing-from-the-draft-drawing).
Pick an atom to attach a new atom or remove the target. Pick a bond
to change its order or remove it.
[Forgejo #89](https://git.uibcdf.org/MolI/molsyssketcher/issues/89)
opens the editor directly from **Edit ethanol**. On a supported source,
select an atom or bond and choose **Edit molecule** to [start at that
target](READING_PLAN.md#starting-a-molecular-draft). Compare the validated
drawing with the source using **Show original** and **Go to draft**.

**Saving and sharing.** [Forgejo #88](https://git.uibcdf.org/MolI/molsyssketcher/issues/88)
names the views that reopen with the draft. The [Export menu](READING_PLAN.md#choosing-a-file-to-save-or-share)
offers both visible CSV tables next to the interaction SVG. The filter
still offers the same downloads.

**Opening files.** [Forgejo #87](https://git.uibcdf.org/MolI/molsyssketcher/issues/87)
combines the JSON pickers in the [current workspace](READING_PLAN.md#one-picker-for-saved-json).
Use **Open JSON** for the file created by **Save draft**. The older
W14 candidate still has **Open draft**.

**Keyboard navigation.** [Forgejo #86](https://git.uibcdf.org/MolI/molsyssketcher/issues/86)
keeps the focused field and its results together in the current workspace.
The [technical checks](READING_PLAN.md#keyboard-navigation-before-the-audit)
cover both inspectors in Chromium and staged Qt. First answers from
readers are still outstanding.

**Session recovery.** [Forgejo #84](https://git.uibcdf.org/MolI/molsyssketcher/issues/84)
adds [Open as new session](SYSTEMS_PROFILE.md#when-software-versions-differ)
when only the MolSysMT reader or RDKit drawing versions differ.
The [host checks](TESTS_AND_VALIDATION.md#recovering-a-session-with-different-software)
use a different MolSysMT source and a controlled RDKit label change.
Use the original environment for S16.

**Sharing filtered observations.** [Export](SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations)
shows how many hidden observations the file retains. The exported
legend also identifies this case. The CSV tables contain just the visible
observations. [Host checks](TESTS_AND_VALIDATION.md#what-a-filtered-figure-contains)
and [Forgejo #83](https://git.uibcdf.org/MolI/molsyssketcher/issues/83)
cover the change after the two R6 builds were fixed.

**Scientific checks after R5.** [Integer lengths](TESTS_AND_VALIDATION.md#integer-lengths-and-the-exact-range-of-measurements)
now use PyUnitWizard 0.29.8 or newer directly. The browser and Python
refuse unsafe measurements in mixed numeric columns. The current host
delegates declared limits and stored geometry to MolSysMT. Review
[recording coverage](WORKSPACE.md#review-recorda-coverage) when a provider changes.
[Linux receipt](evidence/integer_lengths_20261228.json) ·
[Forgejo #81](https://git.uibcdf.org/MolI/molsyssketcher/issues/81).

[R5](READING_PLAN.md#r5-in-the-library-and-hosts) checked simultaneous
independent drawings, late replies, the current workspace with 3D and
the existing Sabueso Card. The source records survived a change of
layout, filtering and locating a selection. See the
[Linux receipt](evidence/embedding_20261228/receipt.json).

[R4](READING_PLAN.md#r4-in-the-live-workspace) compares the 16 historical
1BRS hydrogen bonds in two pages and follows both legs of one 4G0C
bridge. Chromium and staged Qt checked the 48 hydrogen-bond roles,
six bridge roles, ten readings, filtering, selection and return to
the original drawing. See the [Linux receipt](evidence/comparison_20261228/receipt.json).

[R3](READING_PLAN.md#r3-in-the-live-workspace) adds a local drawing
and properties for the selected atom. The BTS note clears the ring.
Occurrence buttons link STI to its visible acceptor roles. Chromium
and staged Qt checked both open fragments, dense molecules, repeated
maps and the fallback for notes without a free slot. See the
[Linux receipt](evidence/detail_20261228/receipt.json).

[R2](READING_PLAN.md#r2-in-the-live-workspace) groups examples, figure
exports and layout settings around the two drawings. The header keeps
source and draft files separate. Chromium and standalone Qt reopened
the same draft and preserved selections through rejected replacements.
See the [Linux receipt](evidence/controls_20261228/receipt.json) and
[repeatable checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace).

R1 puts the [selected contact](WORKSPACE_DESIGN.md#read-a-contact),
atom or summary, source, coverage, original reading and verification
state together. Chromium and staged standalone Qt exercised 1IEP,
independent BTS and ionic 1BRS. The [receipt](evidence/contact_20261228/receipt.json)
also covers deposited atom search in a gallery drawing without a
linked H5MSM file. The [offline study](evidence/reading_20261228/study.html)
remains a separate comparison. W14 and S16 still await human review.

## Prepared systems

The proposed [0.4.0 prepared systems plan](SYSTEMS_PLAN.md) records
**16 steps: 15 done, 0 partial, 0 active, 0 blocked and 1 todo**.
[Forgejo #67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67)
tracks this cycle. S01–S03 cover the [shared reference files](WORKSPACE.md#shared-development-data-on-ixtlilton),
the [local Python inventory](SYSTEMS_PROFILE.md) and the [native temporal comparison](evidence/system_inventory_20261212.json).
The inventory lists saved analyses and checks structure coverage.
S04–S05 add [draft protection on exit](EDITOR.md#protect-a-modified-draft)
and an [empty workspace with independent JSON entry points](SYSTEMS_PROFILE.md#start-with-one-view).
The [host receipt](evidence/workspace_start_20261212.json) covers Chromium,
standalone Qt and the strict verification profile in Sabueso Qt.
S06 adds [prepared atom and structure maps](SYSTEMS_PROFILE.md#resolve-a-prepared-system)
to the Python reader. The [receipt](evidence/system_attachment_20261214.json)
distinguishes explicit state links from single-state resolution by MolSysMT.
S07 adds [molecular selection](SYSTEMS_PROFILE.md#select-a-molecule-chain-or-residue)
by topology row. The [receipt](evidence/system_molecular_selection_20261226.json)
covers STI, ARG A83, ASP D39 and chain D in Chromium and staged Qt.
OD1 retains prepared index 17 and deposited index 2896. Both JSON and
SVG keep the exact selection and the four continuations across the two residues.
S08 opens a separate [H5MSM catalogue](SYSTEMS_PROFILE.md#open-h5msm-in-the-workspace)
in the browser and the installed Qt app with `--systems`. The
[receivers](evidence/system_catalogue_20261214.json) check both views,
selections and a modified draft during file replacement and recovery.
S09 connects the catalogue to [structure navigation](SYSTEMS_PROFILE.md#navigate-a-structure).
The [receiver](evidence/system_structure_navigation_20261226.json) checks six
original pages across four files in Chromium and staged standalone Qt.
Each H5MSM diagram requires fresh host verification. The molecule and
its draft stay independent of these indexed source summaries.
S10 connects [mapped roles](SYSTEMS_PROFILE.md#follow-roles-across-structures)
and [compares complete evaluated pages](SYSTEMS_PROFILE.md#compare-two-structures).
The [host checks](evidence/system_frame_comparison_20261226.json) follow
OD1 in both directions and retain two observations for one presence in
the temporal reference. A synthetic control exercises permuted atom and
frame axes, then disconnects the drawing at a change of chemical state.
S11 adds [live temporal presence](SYSTEMS_PROFILE.md#summarize-temporal-presence).
The [receipt](evidence/system_temporal_presence_20261226.json) checks ten
samples and eight source visits in Chromium and staged Qt. The MolSysMT
reference retains both observations, a uniform fraction of 1/2 and a
weighted fraction of 2/3. Reordered samples, undefined fractions and
the original relation indices are covered under both unit policies.
The [sample scope check](TESTS_AND_VALIDATION.md#visiting-structures-outside-the-sample)
covers navigation outside the accepted subset and a folded summary
after reopening. The heading explains the displayed structure's
contribution to the denominators. Edited inputs can be restored.
The [native record checks](TESTS_AND_VALIDATION.md#native-records-across-structures)
guard the same occurrence and relation indices across pages, pinned
comparisons, resampling and session replay. A warning identifies the
conflict and keeps the last accepted observations available.
The [measurement controls](TESTS_AND_VALIDATION.md#checking-the-physical-meaning-of-measurements)
cover physical ranges, signs, units and exact comparison in the Python
host. Each side of a comparison keeps its original measurements.
Select a role or occurrence and expand [Measurements](SYSTEMS_PROFILE.md#read-the-measurements-of-an-observation)
to see its native values, units and verification status.
The host uses MolSysMT measurements to [check the geometry of supported H5MSM pages](SYSTEMS_PROFILE.md#check-a-measurement-against-stored-coordinates).
The [coordinate controls](TESTS_AND_VALIDATION.md#matching-participants-to-stored-coordinates)
cover 4G0C, the two separate 1BRS preparations, perturbed inputs and
permuted structure and atom axes. Session replay repeats the check.
The [declared limit checks](TESTS_AND_VALIDATION.md#checking-the-limits-of-saved-observations)
compare ionic and Baker–Hubbard readings, including each water bridge leg,
with the original method parameters. The inspector and SVG show the limits.
The Python host checks sampled observations before requesting temporal presence.
The [provider follow-up](INTERACTION_INVESTIGATION_PROFILE.md#reusable-checks-proposed-to-the-providers)
records the two public MolSysMT checks and the PyUnitWizard minimum.
S12 adds [indexed participant details](SYSTEMS_PROFILE.md#find-a-participant-in-a-prepared-system)
and tests the four references plus a separate 3,159-atom historical
1BRS control. The [receipt](evidence/system_interface_20261226.json)
records six native pages, saved JSON and SVG metadata under both unit
policies, page recovery, elapsed time and memory in Chromium and staged Qt.
The [printed measurement checks](TESTS_AND_VALIDATION.md#printed-measurements-and-observation-filters)
cover isolating one occurrence, adding another, exporting their values
and restoring the whole page. The inspector search remains independent
of the [filter](SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations).
The [#79 follow-up](https://git.uibcdf.org/MolI/molsyssketcher/issues/79)
adds **Measurements CSV** and **Participants CSV** under **Filter and export**.
Revisiting a hidden occurrence on the same page keeps other visible rows.
The [temporal SVG](SYSTEMS_PROFILE.md#export-a-temporal-summary) uses the
accepted sample independently of page filters and pending edits.
The [readback checks](TESTS_AND_VALIDATION.md#temporal-figures-and-visible-tables)
compare the printed frequencies and the rows of both tables with MolSysMT.
S13 adds [optional 3D selection](SYSTEMS_PROFILE.md#inspect-a-role-in-3d)
for verified structures with a single chemical state and shared atom axes.
The [receipt](evidence/system_viewer_20261226.json) records 18 checks
in Chromium and 20 in staged Qt, including ambiguous roles and stale
models. Both hosts saved identical 1BRS workspaces with and without 3D.
S14 adds [versioned system sessions](SYSTEMS_PROFILE.md#resume-a-system-session).
Chromium and staged standalone Qt each saved five matching session files
and reopened the other host's copies. The [receipt](evidence/system_session_20261226.json)
covers fresh page and source checks, separate draft recovery, two SVGs,
incompatible chemical states and both Pint policies.
The [reordered JSON check](TESTS_AND_VALIDATION.md#reopening-sessions-with-reordered-json-keys)
covers the same two review sessions after sorting object keys, including
temporal navigation and the live 1BRS model. Array order and original
measurement records remain significant.
The [duplicate field checks](TESTS_AND_VALIDATION.md#opening-files-with-repeated-fields)
cover both file readers and original quantity text. Chromium and staged
Qt retain an unsaved draft and the live 1BRS model on refusal.
The [structure checks](TESTS_AND_VALIDATION.md#checking-the-saved-structure-in-a-figure)
bind H5MSM summaries to their native page and prepared contexts. In both hosts
the printed labels and metadata agree with the original structures, including
the two historical 1BRS pages. A coherent change to the stored row still
requires the original file to detect. S16 and W14 remain open.
S15 repeats session, interface and 3D checks in fresh processes.
The [lifetime receipt](evidence/system_lifetime_20261226.json)
includes a real reload during an outstanding read in Chromium, standalone
Qt and the Sabueso Qt window. All three dispose both previous views
and reopen the verified pair. The participant gallery also preserves
the interaction drawing's position across a visit and a refused file.

The [Ixtlilton display check](TESTS_AND_VALIDATION.md#embedded-3d-panels-on-ixtlilton)
uses automated input on the connected GPU display. Closing Studio or
Add-ons releases the extra horizontal space in the 3D frame. The viewer
now identifies a Python preparation timeout and offers the applicable
retry action. The [3D integration checks](TESTS_AND_VALIDATION.md#checking-3d-panels-and-atom-identity)
receive the fix for [MolSysViewer #415](https://git.uibcdf.org/MolI/molsysviewer/issues/415).
They cover keyboard and pointer input, atom identities, a rejected
oxygen label swap and both figures. [MolSysViewer #423](https://git.uibcdf.org/MolI/molsysviewer/issues/423)
preserves missing names and elements as JSON `null` in fresh exports.
The adapter checks the original text before the workspace opens a model.

The [integrity and usability review](evidence/workspace_integrity_20261226.json)
covers native scope and atom maps, weighted temporal presence, exact
analysis names and separate save recovery. The current gallery has an
automatic layout, expandable drawings and readable diagram captions.
The [strict Qt profile](../desktop/README.md#verify-interaction-measurements)
checks page measurements with PyUnitWizard. Default builds label unverified
measurements from ordinary JSON files in the workspace and complete figures.

Both workspace inspectors now offer [Locate selection](WORKSPACE_DESIGN.md#locate-a-selection)
and a return to the previous camera. The [automated checks](TESTS_AND_VALIDATION.md#locating-a-selection-in-either-view)
exercise repeated atom maps, the two hydrogens in 4G0C and crowded 1BRS
pages. The selected row and framing are temporary. The pinned W14 review
still uses the earlier candidate.
The [atom search checks](TESTS_AND_VALIDATION.md#searching-by-atom-index-or-id)
distinguish deposited ID from index in ASP D39, keep repeated atom maps
separate and bind all search terms to a single member of a role.

- S16 needs the maintainer's review of two reopened sessions. Prepare
  the [four review files](RESUMING.md#prepare-the-system-session-review)
  from the shared pins, record the [observations](reporting_protocol.md#executable-selectors)
  and agree the accepted scope in #67. The browser may run remotely.
- For W14 use the [Nauta walkthrough](WORKSPACE_DESIGN.md#review-on-nauta)
  and candidate `d1075f998e3ffa2b4daec2f7cd69a82553a7bdbb`. The human
  review on a physical display remains pending.

## Earlier milestones

The [0.2.0 implementation plan](IMPLEMENTATION_PLAN.md) records
**69 microsteps: 69 done, 0 partial and 0 todo**.
The [annotated source tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.2.0)
pins `e481cdfafa736b1ac73338589f8d84173c175b3c`.
The [archived checkpoint](archive/checkpoint_020_20261210.md) retains the
original progress notes, follow-ups and evidence.

The proposed [0.3.0 scientific workspace plan](WORKSPACE_PLAN.md) records
**14 steps: 13 done, 0 partial, 0 active, 0 blocked and 1 todo**.
[Forgejo #66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66) owns this work.

1. Read the [design](WORKSPACE_DESIGN.md) and [restart commands](RESUMING.md).
   Use the [current comparison gallery](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
   to compare the independent BTS reference with prepared STI, ARG and ASP.
2. [W01](evidence/workspace_participant_review_20261211.json) established the
   comparison. [W02](evidence/workspace_source_labels_20261211.json) added
   source labels to the shared workspace. Chromium and Sabueso Qt distinguish
   independent BTS, matching participants and conflicting records.
3. [W04](evidence/workspace_draft_protection_20261211.json) protects
   [modified drafts](EDITOR.md#protect-a-modified-draft) when opening files,
   examples or undoing an opening. Chromium, Sabueso Qt and the standalone
   Qt source stage produced identical workspace and draft files.
4. [W05](evidence/workspace_reference_visits_20261211.json) adds
   [temporary visits](INTERACTION_SNAPSHOT_PROFILE.md#visiting-a-prepared-participant).
   The reference returns with its camera, selection and overlays. The
   diagram stays mounted. Saving keeps the displayed pair.
5. [W06](evidence/workspace_role_atoms_20261211.json) follows the acceptors
   of 1IEP occurrences 3 and 4 to STI atoms `atom:4` (N) and `atom:35` (O)
   by pointer or keyboard. Both receptor summaries keep STI intact.
6. [W03 and W07–W13](evidence/workspace_integrated_20261211.json)
   cover layout, group membership in both directions, source import,
   host verification and fresh-process readback. Chromium used direct
   and locally forwarded connections on Ixtlilton. Standalone Qt ran
   from source and a private wheel. Sabueso Qt ran separate checks.
7. **W14 awaits Nauta.** Diego deferred the physical screen review
   while remote. Use the [combined walkthrough](WORKSPACE_DESIGN.md#review-on-nauta)
   to review 1IEP, 1BRS, draft recovery and exported figures. Record
   observations and acceptance in #66. The automated results cover
   local Linux only. A cross-machine tunnel was not tested.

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
  [current follow-ups](ISSUE_TRACKING.md#draft-worker-lifetime).
  Keep the three ledgers and their evidence separate.
