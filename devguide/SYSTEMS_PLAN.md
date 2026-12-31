# Prepared systems and multiple structures for 0.4.0

Proposed scope, 2026-12-12 · [Forgejo #67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67) · [Input and host profile](SYSTEMS_PROFILE.md)

**16 steps: 15 done, 0 partial, 0 active, 0 blocked and 1 todo**.

A researcher should be able to open a prepared system, choose an analysis,
follow a contact through the structures that were actually examined, and
send a collaborator a session that explains exactly what the figures show.
The [0.3.0 review on Nauta](WORKSPACE_DESIGN.md#review-on-nauta) remains a
separate decision about the workspace at `d1075f9`.

The [S12 and S14 follow-up](TESTS_AND_VALIDATION.md#checking-the-saved-structure-in-a-figure)
checks that opening a saved diagram and exporting it retain the same structure
and query range. [Forgejo #74](https://git.uibcdf.org/MolI/molsyssketcher/issues/74)
covers the automated checks. S16 still needs a reader to interpret the files.
The [S07 and S12 search follow-up](TESTS_AND_VALIDATION.md#searching-by-atom-index-or-id)
checks the difference between the deposited index and ID on a reopened
residue and the exact atom behind a role match.
The [S10–S13 follow-up](https://git.uibcdf.org/MolI/molsyssketcher/issues/79)
adds [accepted sample figures](SYSTEMS_PROFILE.md#export-a-temporal-summary),
visible CSV tables and direct visits to filtered occurrences. The optional
viewer now accepts original missing labels from MolSysViewer #423.
The [S12–S15 Linux follow-up](TESTS_AND_VALIDATION.md#first-pages-and-the-installed-workspace)
uses the public MolSysMT checks for declared limits and stored geometry.
It measures first pages, reopens files in the other host and exercises
catalogue opening during a draft refresh. S16 remains a human review.

## What counts as done

Each row has an observable result and a check that can disprove it. Record
the implementation, host, inputs and outcomes in #67 and a linked receipt.
Use `active` for current work, `partial` for a supported subset and
`blocked` for a named external dependency. Mark a step `done` only after
its dependencies and controls pass. Keep this ledger and the
[checkpoint](CHECKPOINT.md) aligned. The version and scope are proposals.

| ID | State | Requires | Result and control |
| --- | --- | --- | --- |
| S01 | done | — | Recover both MolSysMT deliveries offline from shared storage. Check both archive hashes, all 14 member digests and the named analysis, atom and structure counts in all four H5MSM files. [Receipt](evidence/system_inventory_20261212.json) |
| S02 | done | S01 | Use a local Python inventory to discover names and request structure windows from one analysis. Distinguish absent and empty layers. Check separate axes, pagination, changed bytes under the same name, invalid requests and missing provider. [Receipt](evidence/system_inventory_20261212.json) |
| S03 | done | S02 | Compare the saved temporal report and original pages with MolSysMT's current presence query in two unit policies. Verify 1/2, 2/3, both parallel occurrences and the excluded unevaluated structure. [Receipt](evidence/system_inventory_20261212.json) |
| S04 | done | — | Protect a modified draft on normal close and reload. In Qt test cancel, failed write, retry and explicit discard. In Chromium exercise the native navigation prompt after user interaction, clean reload and recovery from a saved file. Record [browser limits](EDITOR.md#protect-a-modified-draft). [Receipt](evidence/workspace_start_20261212.json) |
| S05 | done | S04 | Start without an example. Open one molecule or one analysis before the other pane exists. Keep import, refusal and export usable for the populated view. A missing pane has no invented snapshot. Reopen older two-view files unchanged. [Single views](SYSTEMS_PROFILE.md#start-with-one-view) · [Receipt](evidence/workspace_start_20261212.json) |
| S06 | done | S02 | Resolve explicit layer associations, atom maps, structural frames and chemical states with MolSysMT. Refuse incompatible equal-sized axes, stale preparation and incomplete maps. Keep an unattached analysis inspectable with its own identity. [Profile](SYSTEMS_PROFILE.md#resolve-a-prepared-system) · [Receipt](evidence/system_attachment_20261214.json) |
| S07 | done | S06 | Select a molecule, chain or residue by its exact source identity. Prepare available drawings through the existing provider routes. Check STI, ARG A83 and ASP D39, including repeated names and unavailable chemistry. Preserve the four 1BRS continuations. [Profile](SYSTEMS_PROFILE.md#select-a-molecule-chain-or-residue) · [Receipt](evidence/system_molecular_selection_20261226.json) |
| S08 | done | S02, S05 | Open a trusted H5MSM through the browser client or local Qt picker. Use a bounded Python job, show the analysis catalogue, and preserve the accepted session on unreadable input, cancellation, timeout or a late result. Check cleanup and absence of a host. [Profile](SYSTEMS_PROFILE.md#open-h5msm-in-the-workspace) · [Receipt](evidence/system_catalogue_20261214.json) |
| S09 | done | S06, S08 | Navigate by structure, showing local and source indices, coverage, observations and the active chemical state. Test 0 → 1 → 2 → 0, an out-of-order response and a stale pick. Verify the original native page and units before swapping views. [Profile](SYSTEMS_PROFILE.md#navigate-a-structure) · [Receipt](evidence/system_structure_navigation_20261226.json) |
| S10 | done | S07, S09 | Combine molecular selection and frame navigation. Rebind only with exact correspondence. Compare two evaluated pages and inspect both occurrences. Refuse a presence comparison on incomplete, unevaluated or differently prepared inputs. [Profile](SYSTEMS_PROFILE.md#compare-two-structures) · [Receipt](evidence/system_frame_comparison_20261226.json) |
| S11 | done | S03, S09 | Request the owner aggregate in the workspace. Expose the evaluated denominator, weights, excluded frames and source pages. Switch between the summary and its individual structures. Check zero denominator and different sampling orders. [Profile](SYSTEMS_PROFILE.md#summarize-temporal-presence) · [Receipt](evidence/system_temporal_presence_20261226.json) |
| S12 | done | S10 | Exercise all four sources through the UI. Preserve the 1IEP charge model, 1BRS map and 4G0C isotope identities. Inspect occurrences 0 and 15 of the separate 3,159-atom historical interface and recover from three failed page requests. Record time and memory. [Profile](SYSTEMS_PROFILE.md#find-a-participant-in-a-prepared-system) · [Receipt](evidence/system_interface_20261226.json) |
| S13 | done | S10 | Link a mapped target with MolSysViewer in both directions. Check whole groups, ambiguous roles, missing constituents, stale model and structure, and retirement on reload. Keep both 2D views usable without a 3D host. [Profile](SYSTEMS_PROFILE.md#inspect-a-role-in-3d) · [Receipt](evidence/system_viewer_20261226.json) |
| S14 | done | S10, S11 | Save and reopen a versioned session with the selected analysis, structure, query, summary scope and presentation. Check fresh verification, source relocation, missing or changed bytes, old files, separate draft recovery and both SVGs. [Profile](SYSTEMS_PROFILE.md#resume-a-system-session) · [Receipt](evidence/system_session_20261226.json) |
| S15 | done | S12, S13, S14 | Repeat in independent Chromium and standalone Qt processes, including file dialogs, failure recovery and disposal. Read the files and SVGs against the native inputs. Check the embedded Sabueso journeys separately. [Receipt](evidence/system_lifetime_20261226.json) |
| S16 | todo | S15 | Review the research workflow with the maintainer. Have the reviewer identify an evaluated absence, an unevaluated structure, a mapped participant and a weighted result from a reopened session. Record defects and the exact accepted scope. |

## Work order

The [2026-12-26 controls](evidence/workspace_integrity_20261226.json)
strengthen S03, S05 and S08. The page validator now checks native scope
and known source indices before display, including in the strict Qt
profile. [S09](evidence/system_structure_navigation_20261226.json) opens
verified pages using the selected file and indexed source summaries.

[S07](evidence/system_molecular_selection_20261226.json) prepares the
selected source independently of the active diagram.
[S10](evidence/system_frame_comparison_20261226.json) links complete
roles and compares two verified pages within the same analysis.
The [S10 follow-up](reporting_protocol.md#verify-a-structure-comparison)
covers ten changes across [frame controls](SYSTEMS_PROFILE.md#follow-a-participant-across-the-pair),
participant visits and [comparison exports](SYSTEMS_PROFILE.md#share-a-structure-comparison).
[Linux receipt](evidence/structure_pairs_20261231.json). S14 still saves
one active page and optional sample. S16 still needs a reader.
[S11](evidence/system_temporal_presence_20261226.json) requests the live
MolSysMT aggregate and preserves the original occurrence links.
The [sample scope check](TESTS_AND_VALIDATION.md#visiting-structures-outside-the-sample)
also checks the displayed structure against the accepted sample and
protects the common analysis axes when navigating or reopening a session.
The [record identity checks](TESTS_AND_VALIDATION.md#native-records-across-structures)
also cover shared occurrence and relation indices when comparing structures,
changing samples and reopening a session.
The [measurement checks](TESTS_AND_VALIDATION.md#checking-the-physical-meaning-of-measurements)
cover S09, S10 and S12. They distinguish a wrong physical value from an
invalid record and keep repeated observations separate in the inspector
and comparison.
The [stored coordinate checks](TESTS_AND_VALIDATION.md#matching-participants-to-stored-coordinates)
extend S09, S12 and S14. Each supported page is checked against its
linked frame and participants. Only a live check identifies the closest
pair in ionic 1BRS.
The [declared limit checks](TESTS_AND_VALIDATION.md#checking-the-limits-of-saved-observations)
cover S09, S11 and S12. They include strict and inclusive boundaries,
sampled structures, water bridge legs and the printed criteria.
The [integer length checks](TESTS_AND_VALIDATION.md#integer-lengths-and-the-exact-range-of-measurements)
cover both sides of a page and record comparison. The
[provider follow-up](INTERACTION_INVESTIGATION_PROFILE.md#reusable-checks-proposed-to-the-providers)
records the delivered MolSysMT checks for declared limits and stored
geometry. [Session reuse](SYSTEMS_PROFILE.md#resume-a-system-session)
extends S14. The [weight preview and CSV tables](SYSTEMS_PROFILE.md#export-a-temporal-summary)
extend S11. These technical checks are independent of S16.
[S12](evidence/system_interface_20261226.json) verifies indexed source
details and both pages of the historical interface in Chromium and Qt.
The [figure checks](TESTS_AND_VALIDATION.md#printed-measurements-and-observation-filters)
extend S12 to filtering and exporting native measurements on a partial
page. The stored observations and query counts survive a filter change.
The [export menu and legend](TESTS_AND_VALIDATION.md#what-a-filtered-figure-contains)
explain which hidden observations remain in the file.
[S13](evidence/system_viewer_20261226.json) connects a live MolSysViewer
model to an exact preparation while preserving the independent 2D workflows.
The [S13 follow-up](TESTS_AND_VALIDATION.md#checking-3d-panels-and-atom-identity)
compares exported atom identities with the prepared topology, exercises
native panel notifications and checks both 2D figures across a 3D visit.
[S14](evidence/system_session_20261226.json) reopens five versioned
sessions across Chromium and standalone Qt with fresh source checks.
The [JSON order regression](TESTS_AND_VALIDATION.md#reopening-sessions-with-reordered-json-keys)
also exercises the summary, native occurrence and 3D link after reformatting.
[Repeated names in one object](TESTS_AND_VALIDATION.md#opening-files-with-repeated-fields)
are refused before a source prompt or draft replacement in S05 and S14.
The [version check](TESTS_AND_VALIDATION.md#recovering-a-session-with-different-software)
adds an explicit option to start a new session when the fresh documents
match apart from the two permitted software labels. Exact replay and
the original S16 inputs stay fixed.
[S15](evidence/system_lifetime_20261226.json) checks independent runs,
native readback and disposal with a pending reply, including separate
Sabueso Qt checks. A separate [automated display check](TESTS_AND_VALIDATION.md#embedded-3d-panels-on-ixtlilton)
covers the embedded 3D panels, resizing and recovery after a host timeout.
Continue with [S16 maintainer review](RESUMING.md#prepare-the-system-session-review).
Keep the pending W14 candidate reproducible while these changes proceed.
The independent view, editor, file and provider tests remain regression controls.

Do not treat the synthetic three-structure case as a physical trajectory.
Before claiming support for time-dependent dynamics, receive a system
with an explicit physical time axis and a declared evaluation policy.
An aggregate describes the supplied sample and method. It cannot prove
simultaneous contacts, affinity or a binding probability.

## Boundaries

MolSysMT owns H5MSM decoding, selection, chemistry, interaction queries
and aggregation. RDKit prepares supported 2D drawings. PyUnitWizard
verifies physical records. MolSysViewer owns the live 3D model. The
workspace presents those results and checks their correspondence. The
local reader reports coverage and can resolve a prepared system on request.

Broader editor chemistry, new interaction detectors, package publication,
a source tag and a platform support matrix are separate decisions.
Existing scientific checks and [D53](DECISIONS.md) remain in force.
