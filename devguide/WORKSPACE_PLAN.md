# Scientific workspace plan for 0.3.0

Proposed development scope, 2026-12-11 · [Forgejo #66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66) · [Design and walkthrough](WORKSPACE_DESIGN.md)

**14 steps: 13 done, 0 partial, 0 active, 0 blocked and 1 todo**.
The [integrated checks](evidence/workspace_integrated_20261211.json)
cover both views in the browser and local Qt profiles. W14 awaits
the maintainer's physical screen review on Nauta.
The [2026-12-26 workspace controls](evidence/workspace_integrity_20261226.json)
cover later changes to layout, save recovery and verification. W14 remains
scoped to the [pinned candidate](WORKSPACE_DESIGN.md#review-on-nauta).
The [selection follow-up](TESTS_AND_VALIDATION.md#locating-a-selection-in-either-view)
to W06 and W08 checks both inspectors on current development sources.
The [keyboard follow-up](READING_PLAN.md#keyboard-navigation-before-the-audit)
to W03 and W06 covers the starting page, search results and contact
measurements. The W04 follow-ups combine [file opening](READING_PLAN.md#one-picker-for-saved-json)
and [identify which views are saved with edits](READING_PLAN.md#choosing-a-file-to-save-or-share).
The [import and draft checks](reporting_protocol.md#protect-edits-reopen-a-source-and-share-a-sample)
extend W03 and W04 with the active input, the draft history shortcuts,
and recovery from a canceled discard. The original W14 candidate stays fixed.

The [technical audit](TECHNICAL_AUDIT_20270101.md) adds regression
targets for W04, W06 and W11. The two findings concern changes after
the original W14 candidate. Keep its review inputs fixed.
The [annotation integrity receipt](evidence/annotation_integrity_20270101.json) records both corrections.
W06 and W11 retain the original ordered role bindings in schema 7.
W04 now protects unfinished notes and labels through replacement,
pinned visits and the respective save paths. Under D61 the [0.3.0 development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0)
pins `c0bdf4e` after the [Linux checks #114](https://git.uibcdf.org/MolI/molsyssketcher/issues/114). W14 still requires the
maintainer's physical screen review of `d1075f9`.

The [author note follow-up](WORKSPACE_DESIGN.md#annotate-a-contact)
extends W06 and W08 with contact and participant anchors. The
[reopening checks](reporting_protocol.md#verify-contact-notes) extend
W11 with a filtered figure, a saved draft and a verified H5MSM session.

The [contact list](WORKSPACE_DESIGN.md#find-and-share-a-contact) extends
W06 and W08 with search across retained observations, direct role selection
and reversible visibility. The [printed role check](reporting_protocol.md#verify-the-contact-list-and-printed-roles)
extends W11 with the ordered native participant and atom identities.

The [molecular figure follow-up](WORKSPACE_DESIGN.md#annotate-a-molecular-figure)
extends W03–W06 and W11 with atom property filters, keyboard selection,
annotations on the source and independent chemical history. The
[two-host checks](reporting_protocol.md#verify-a-molecular-property-table-and-annotated-figure)
cover the staged application and reopening on a host without the editor.
They leave W14 and its reviewed inputs unchanged.

The [editor follow-up](READING_PLAN.md#starting-a-molecular-draft)
to W03 and W04 covers the selected source target, the validation result
and the return to the original with edits intact.
The [drawing controls](READING_PLAN.md#editing-from-the-draft-drawing)
extend W03 and W04 with pointer and keyboard editing and a single Undo
for an atom attached by a new bond.
The [consecutive editing checks](READING_PLAN.md#consecutive-edits-on-the-drawing)
cover automatic redraw, correction after refusal and delayed replies.
These changes preserve the earlier review scope.
The [completed 0.2.0 ledger](IMPLEMENTATION_PLAN.md) retains its
own 69 steps. Neither ledger measures readiness for public distribution.

## What counts as done

Each step below names a prerequisite and an observable result. Use `active`
for work underway, `partial` for a delivered subset, `blocked` for a named
dependency and `done` for a demonstrated result. Record the change, inputs,
checks, outcome and limits here or in a linked receipt. Update the
[checkpoint](CHECKPOINT.md) at the same time. Keep implementation, automated
receiving and maintainer acceptance distinct. All rows belong to #66 until
a narrower issue is linked.

| ID | State | Requires | Result and control |
| --- | --- | --- | --- |
| W01 | done | — | Reproduce the five prepared pairs, preserve each interaction snapshot, reject foreign overlays, save ASP, undo to ARG and reopen ASP in Chromium and Sabueso Qt. [Receipt](evidence/workspace_participant_review_20261211.json) |
| W02 | done | W01 | Both views identify their sources on opening, replacement and Undo. Chromium and Sabueso Qt distinguish all five pairs, a different preparation and a conflicting document. [Receipt](evidence/workspace_source_labels_20261211.json) |
| W03 | done | W02 | Resize, stack or isolate drawings and focus one inspector without losing cameras, picks, keyboard focus or locked scrolling. Checked role controls at 1240, 760 and 390 CSS pixels. [Receipt](evidence/workspace_integrated_20261211.json) |
| W04 | done | W02 | Separate source and draft saves. Chromium, Sabueso Qt and standalone Qt preserve ethanol–water edits on cancellation, failed save and refusal. Retry, explicit discard, Undo and reopen pass. [Receipt](evidence/workspace_draft_protection_20261211.json) |
| W05 | done | W04 | Pin BTS, visit STI or both ionic 1BRS parents and recover the camera, selection, mass layer and annotations. Chromium and Sabueso Qt preserve the live diagram, filter and pin, then retire the return point on a new workspace. [Receipt](evidence/workspace_reference_visits_20261211.json) |
| W06 | done | W05 | In Chromium and Sabueso Qt, both pointer and keyboard select STI N `atom:4` and O `atom:35` from 1IEP acceptors 3 and 4. The MET and ASP source summaries leave STI selected. [Receipt](evidence/workspace_role_atoms_20261211.json) |
| W07 | done | W05 | Follow all seven members of the two ionic 1BRS groups. Check OD1 at carrier 17 and deposited 2896, four continuations, 0.24972515 nm and separate preparations. [Receipt](evidence/workspace_integrated_20261211.json) |
| W08 | done | W06, W07 | Follow molecular picks to zero, one, multiple and filtered roles. One choice sends one selection. Clear, replacement and delayed actions retain the correct targets. [Receipt](evidence/workspace_integrated_20261211.json) |
| W09 | done | W04 | Import SMILES, MOL and single-record SDF with RDKit. Preserve the diagram on malformed and multi-record input, unavailability and late replies. Keep unsupported stereo read-only. [Receipt](evidence/workspace_integrated_20261211.json) |
| W10 | done | W02 | Verify the current page with PyUnitWizard. Reject a changed seal, incompatible unit or absent original records before changing either pane. Schema-only reopen carries no verification claim. [Receipt](evidence/workspace_integrated_20261211.json) |
| W11 | done | W08, W09, W10 | Reopen the saved source pairs and draft in fresh processes. Check original records, memberships, units, continuations, missing values and historical status in four SVGs. [Receipt](evidence/workspace_integrated_20261211.json) |
| W12 | done | W03, W11 | Complete the direct and port-forwarded Chromium cycles on Ixtlilton. Inspect client downloads, three swaps, failed replacement and disposal. No unexpected selection loss. Forwarding used a local TCP relay. [Receipt](evidence/workspace_integrated_20261211.json) |
| W13 | done | W03, W11 | Repeat with native file dialogs and normal close in two standalone Qt processes using a private Linux wheel. Repeat the embedded Sabueso journeys separately. [Receipt](evidence/workspace_integrated_20261211.json) |
| W14 | todo | W12, W13 | On a physical screen, have the maintainer identify the independent reference, follow both cases, return, recover a modified draft and interpret the exported figures. Record observations, outstanding defects and the scope accepted. |

## Work order

Continue with the [Nauta review](WORKSPACE_DESIGN.md#review-on-nauta).
Use the current editor and comparison gallery together. The maintainer
deferred this review while working remotely on 2026-12-11.

Retain the [local Linux profile](RESUMING.md), [test selectors](reporting_protocol.md)
and independent acceptance of both primary views. Changes to data ownership,
editor chemistry or the portable file format require their own evidence.
A source tag, public distribution and wider platforms are separate decisions.
