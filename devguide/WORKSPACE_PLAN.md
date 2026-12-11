# Scientific workspace plan for 0.3.0

Proposed development scope, 2026-12-11 · [Forgejo #66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66) · [Design and walkthrough](WORKSPACE_DESIGN.md)

**14 steps: 3 done, 0 partial, 0 active, 0 blocked and 11 todo**.
W01 establishes a reproducible comparison, W02 labels the sources and
W04 protects modified drafts. The [completed 0.2.0 ledger](IMPLEMENTATION_PLAN.md) retains its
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
| W03 | todo | W02 | Give both drawings space, support split, single and stacked layouts and a compact active inspector. Verify legibility, preserved cameras, keyboard focus and scroll with the navigation lock closed. |
| W04 | done | W02 | Separate source and draft saves. Chromium, Sabueso Qt and standalone Qt preserve ethanol–water edits on cancellation, failed save and refusal. Retry, explicit discard, Undo and reopen pass. [Receipt](evidence/workspace_draft_protection_20261211.json) |
| W05 | todo | W04 | Pin BTS, temporarily inspect an exact prepared parent and return to BTS with the original camera, selection, layer and annotations. Preserve the right pane, filter and pins. Retire the return target on a new accepted workspace. |
| W06 | todo | W05 | Show STI from the acceptors of 1IEP occurrences 3 and 4 and select the correct N and O with keyboard and pointer. Explain both receptor summaries without replacing the molecule. |
| W07 | todo | W05 | Show both ionic 1BRS groups with every member. Inspect OD1 as 17 and 2896 in their own axes. Retain four continuations, the measured distance and the distinct legacy preparation. |
| W08 | todo | W06, W07 | Follow molecular picks back to roles. Exercise zero, one, multiple and filtered matches, Clear, delayed events and replacement. Verify one action per user choice with no selection loop. |
| W09 | todo | W04 | Import SMILES, MOL and single-record SDF through the existing preparation route. Exercise unavailable provider, malformed input, multiple records and late replies. Keep the accepted diagram and refuse unsupported editing. |
| W10 | todo | W02 | Display the actual page verification scope. With a configured verifier accept the valid owner page and reject an altered seal or incompatible unit before either pane changes. A schema-only reopen cannot inherit the verified state. |
| W11 | todo | W08, W09, W10 | Reopen saved source pairs and drafts in a fresh session. Compare owner records and memberships with the original inputs and read back both SVGs including units, source, historical status and missing values. |
| W12 | todo | W03, W11 | Run the integrated browser walk with local and forwarded access. Exercise failed replacement, repeated swaps and disposal. Record the browser, staged assets, client file handling and any lost selections. |
| W13 | todo | W03, W11 | Repeat in the local Qt app with native file dialogs, fresh-process reopen and normal close. Check the existing embedded Sabueso journeys independently for regressions. Record the exact host and source. |
| W14 | todo | W12, W13 | On a physical screen, have the maintainer identify the independent reference, follow both cases, return, recover a modified draft and interpret the exported figures. Record observations, outstanding defects and the scope accepted. |

## Work order

Continue with a temporary visit to a prepared parent and return to BTS in W05.
Then take one 1IEP role through W06 before generalizing to groups. W03, W09
and W10 can proceed independently.
No new provider data or installed package is needed for the
first slice. Use the [comparison gallery](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
as a control. A preassembled workspace cannot prove live navigation.

Retain the [local Linux profile](RESUMING.md), [test selectors](reporting_protocol.md)
and independent acceptance of both primary views. Changes to data ownership,
editor chemistry or the portable file format require their own evidence.
A source tag, public distribution and wider platforms are separate decisions.
