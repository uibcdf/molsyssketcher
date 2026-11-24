# Partial offline GitHub recovery

Study and execution date: 2026-11-23. The first eleven dossiers and twenty-three
comment copies are retained. The maintainer then authorized a comprehensive
second offline pass; its current result and source-to-destination map are recorded
below. Later source history and canonical identity reconciliation remain pending.
The maintainer requested a useful transitional
state while LMMV's GitHub access is unavailable. GitHub access, probes and
mirroring remain paused. Product implementation and its 69-task ledger retain
their own scope.

MolI-git owns the shared recovery procedure and any reusable extractor/importer.
Coordination: [MolI-git #3](https://git.uibcdf.org/MolI/MolI-git/issues/3).
MolSysSketcher supplies a verified seed and a small consumer pilot. MolSysSuite,
PyUnitWizard and other repositories retain their own records and decisions.
This proposal supplements MolI-git's migration procedure with **existing local
evidence**; it does not resume acquisition from GitHub or amend that owner's
canonical instructions from this component.

## What the first study established

The private seed is in `test-results/github-recovery-20261123/`, ignored by Git.
Its README provides eleven readable thread fragments; normalized JSON retains
the exact issue/comment text and selected historical tool responses. Sixteen
payload files have verified sizes/SHA256, with a separate manifest. All forty
selected events were previously matched to original session records by line
and SHA256. Original conversations remain outside the repository payload.

| Source | Recovered content | Useful transitional disposition |
| --- | --- | --- |
| MolSysSketcher GitHub #1–#5, #7, #9, #10 | Eight creation bodies/titles, fifteen comments and eight returned closed-state snapshots | Historical reference records with exact text and dated last-known state |
| MolSysSketcher GitHub #6 | Three published comment texts/IDs; creation body missing | Separate partial historical dossier, Forgejo #6, linked from operational Forgejo #4 |
| PyUnitWizard GitHub #159 | Creation body/title, verified author LMMV and one published comment | Received in PyUnitWizard Forgejo #82 after complete destination inspection |
| MolSysSuite GitHub #199 | Four published comment texts/IDs; creation body missing | Received as a partial coordination dossier in MolSysSuite Forgejo #110 |
| MolSysSketcher GitHub #8 | Existing 2026-11-19 import, outside this seed | Preserve Forgejo #1 and its four imported comments |
| Discussions / PR reviews | No specific recoverable contribution established by this seed | Separate inventory with explicit unknown coverage |

For all eight closed issues, the recovered comment count matches the count
returned in that issue's last recorded update. This is useful snapshot evidence;
it does not establish later history, missing metadata or complete account coverage.
Nine issue-creation responses explicitly identify `LMMV`. The twenty-three
comment-write responses confirm publication and return comment IDs, but omit
authors and server creation dates. Their local event time remains a separate field.

Issue snapshots contain repository-local numbers and original URLs, **not global
GitHub issue IDs**. The returned user's ID is an account ID and must never be
used as an issue ID. Numeric comment IDs are available. No accepted total for all
LMMV contributions is known, so there is no recovery-completeness percentage.

Metadata-only inspection found 436 local session files, about 1.88 GiB, with a
largest file around 370 MiB. The seed came from a bounded project-associated
search of ten logs, about 35 MiB. Other session records, environments and
previously saved notifications remain potential sources, not established recovery.

## Preserve evidence, working records and current decisions separately

Keep the private evidence immutable: exact source text, server-returned metadata,
request/result, source event reference and hashes. Export only selected records;
exclude whole conversations, credentials, connector configuration and private
absolute workspace paths. A portable copy can identify a session by opaque ID,
line and event hash while the operator keeps its private path mapping.

Make the evidence searchable by original repository, record type, number/ID,
source URL and destination. Each record needs independent evidence fields:
`text_status`, `publication_status`, `author_status`, `date_status`,
`last_observed_state` and `coverage`. Unknown values remain null/explicit.
Distinguish a response-confirmed body, a submitted text plus successful ID,
an unconfirmed draft, and a reference-only trace. Do not publish drafts as past posts.

Use Forgejo for current work. Recovered text is a dated historical annex; new
work, conclusions and operator publication dates remain separate. An historical
closed snapshot does not close a current integration request or promote product
acceptance. Present original bodies literally, with separate readable summaries
and source links: bare issue numbers and mentions must not acquire a different
Forgejo meaning or generate unintended notifications. Any rendering conversion
keeps the original bytes/hash and declares its transformation.

## Identity and destination rules

The evidence key is original service + record type + original repository +
number or native ID, retaining the original URL. Record canonical numeric IDs
only when actually observed. MolI-git already uses
`<!-- moli-git:github-issue:<id> -->`,
`<!-- moli-git:github-pr:<id> -->` and
`<!-- moli-git:github-comment:<id> -->`.
Reuse known canonical IDs/markers. Receiving a URL-keyed provisional identity/
receipt contract for future reusable automation belongs to MolI-git where global
IDs are missing. The selected maintainer-directed operator session below uses visible
original URLs and verified receipts; it introduces no incompatible canonical
marker or installed recovery toolkit. Canonical source-ID reconciliation remains
pending, while the private archive and recovered dossiers are immediately usable.

Before deciding absence or a destination, receive a complete paginated Forgejo
snapshot of all relevant issue states and comments, including source markers,
original URLs and subsequent local work. Keyword searches used in this study
are candidate discovery, not complete inventories or mutation authorization.
Ambiguous matches enter a review list; they never trigger duplicate creation.

[Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1) was read during
the study: it is the existing GitHub #8 import, with marker
`moli-git:github-issue:6411982458` and four comments. Preserve it.
[Forgejo #4](https://git.uibcdf.org/MolI/molsyssketcher/issues/4) explicitly
continues GitHub #6 and links the live
[Sabueso consumer request](https://git.uibcdf.org/MolI/sabueso/issues/124).
That relationship is `continuation_of`, not a complete source import. The
maintainer's later request for new recovery issues selected a separate historical
dossier in Forgejo #6, with a pointer from #4. The current request is preserved.
The tracker map distinguishes import, partial reconstruction and continuation.

Provider histories stay with their owners. Do not attach MolSysSuite #199 or
PyUnitWizard #159 material to an unrelated component issue. When only comments
exist, use a newly described partial dossier with a clearly missing original
body, or a verified continuation. The dossier's curator summary is new prose,
separate from recovered source text. Keep original issue/PR/Discussion types.

## Execution sequence and acceptance

| Phase | Work and owner | Evidence required before advancing |
| --- | --- | --- |
| R0 — preserve | Operator/MolI-git seals the selected seed, creates a portable private copy and stores it independently of this working clone | Manifest verification and a test read/restore from the independent copy; local ignored files alone are not a completed backup |
| R1 — inventory | MolI-git indexes sources by repository/type and expands the bounded session search; operator supplies permitted existing Ixtlilton captures | Per-source coverage, record counts, hashes, unknowns and conflicts; existing source files remain untouched |
| R2 — preview | Receive complete Forgejo destination inventories; resolve known mappings; produce create/attach/skip/conflict actions and rendered bodies offline | Explicit origin/destination for each proposed write, expected state, metadata gaps and identity/duplicate checks; no tracker changes |
| R3 — pilot | In MolSysSketcher, receive GitHub #2 and the three #6 comments in a separate historical dossier linked to existing operational Forgejo #4 | Read back exact body/text/IDs/state and missing-field notices; repeat the same preview and observe zero additional writes |
| R4 — useful expansion | Apply verified batches in each owner; prioritize active #6/#159/#199 context, then remaining closed histories | Checkpoint/receipt after each item, no duplicate source identities, preserved live Forgejo content, updated per-repository maps |
| R5 — reconcile | After the maintainer restores and authorizes GitHub reads, acquire fresh complete source snapshots and compare by original identity | Add missing metadata/content/versions, bind provisional and canonical IDs, retain local history and record remaining gaps |

R0 is received for the selected portable archive: independent private Forgejo
storage, download/restore and sixteen payload hashes pass. R1 initially had the seed and
source census; the second pass below expands that bounded discovery. R2 received complete
destination inventories and a selected preview. R3 and R4 are received for
eleven selected dossiers and twenty-three exact comment copies, including
zero-write pilot/full replay. R5 remains pending authorized source access.
No full account recovery is claimed.

## Selected execution received — 2026-11-23

The maintainer explicitly requested execution and new Forgejo issues for the
recoverable histories. A one-off operator session followed the existing direct
API route, with visible original source URLs as provisional issue keys and
per-item receipts. It added no invented global issue IDs or canonical marker
syntax. The generic owner toolkit/schema extension remains separate work under
MolI-git #3; the selected operator profile and its limits were recorded there.

The pilot recovered GitHub #2 into Forgejo #5 and the partial GitHub #6 into
Forgejo #6. Exact readback passed; pilot replay wrote nothing. The remaining
batch completed nine additional dossiers across the three owners. Full replay
also wrote nothing. The [current map](ISSUE_TRACKING.md#selected-offline-recovery-delivered--2026-11-23)
and [execution receipt](evidence/github_recovery_execution_20261123.json) record
all destinations, comment IDs, hashes and source gaps.

Eight dossiers are closed historical snapshots. The source-6 dossier, suite-199
dossier and PyUnitWizard-159 dossier remain open for missing context or metadata.
The new Forgejo state is labelled as recovery state; native original authors
and server dates are not impersonated or backdated. All 193 preexisting issue
titles/bodies/states and 633 preexisting comment bodies were preserved. The
source-8 import and active source-6 continuation retain their current work.

The protected 88811-byte portable archive is attached to the private MolI-git
coordination issue, was independently downloaded/restored, and has a separate
operator-state copy outside this clone. This receives the selected archive's
preservation, not the whole Forgejo server's disaster-recovery system. Raw
source/operational captures remain outside Git. Provider-owner mapping adoption
is requested in their new recovery threads; sibling sources were not edited.

The pilot must validate uncertain outcomes as well as success. Use one writer
and serialized requests. If a POST succeeds but its acknowledgement is lost,
record `result-unknown` and re-read the destination before any retry. If a known
source ID has a different body, preserve both snapshots and flag the conflict.
Never overwrite later operator comments, delete current work or replay a dated
closure onto an active continuation. Archive or annotate a mistaken recovery
record with its receipt; do not erase its provenance.

The transition is useful when all selected known text is readable locally from
the protected copy, active work can cite it, every published fragment has a
source/destination receipt, replay is idempotent and unresolved gaps remain
queryable. It need not wait for complete global recovery or GitHub access.

## Discussions and later source reconciliation

Search saved structured Discussion/GraphQL results and prior local inputs by
actual operation and record type. For each recovered discussion/comment, retain
its own ID/URL, root, reply parent, body versions, author and server dates when
present; accepted-answer status is known only from saved evidence. References
alone remain references. A bounded search with no match is not proof of absence.

The maintainer subsequently selected new Forgejo issues as the transitional
presentation, including recoverable Discussions. Preserve the original Discussion
identity/type and reply metadata in those explicitly labelled historical dossiers;
this does not recreate a native forum or invent an accepted-answer relationship.
PRs, review comments and approvals similarly retain their original types and
associated commits; ordinary issue comments cannot establish a review approval.

When source access is authorized again, compare recovered snapshots with a
fresh complete export, the 2026-11-19 captures and current Forgejo receipts.
The suite-owned `github_inventory.acquire_inventory` is an existing bounded
complete-issue inventory route for that later scope; it is not called while
GitHub access is paused and does not cover every Discussion/review endpoint.
Append corrections and newly observed metadata, retain original evidence and
map both identities to the same existing destination rather than recreating it.
Reconciliation does not automatically authorize mirroring or public publication.

## Ownership, preservation and verification

The existing MolI-git procedure and session automation establish the owning
domain. No reusable recovery implementation was found in its current checked-out
tools. Implement extractor/schema, provisional identity, preview/apply and
receipts there, with that owner's contracts and tests; this component must not
become a parallel migration toolkit. MolI-git
[issue #2](https://git.uibcdf.org/MolI/MolI-git/issues/2) covers related workspace
continuity, not this partial tracker/Discussion reconstruction.

The MolI-git environment receipt locates private migration captures on
Ixtlilton under the operator's `~/.local/state/moli-git/issue-migration/`, including
`bulk/2026-11-19T180034Z/`. They were not accessed by this study. An operator can
receive selected captures through the existing private backup/transfer route;
captures and operational state stay outside Git. Publish only the plan,
sanitized inventory, hashes and mapping/status evidence to component devguides.

Future scans start with source metadata and one file at a time; stream bounded
records, checkpoint between batches and stop with explicit incomplete coverage
on size/time/pressure limits. Apply the active resource policy before broader
work, with no native/scientific dependency or environment installation. This
initial study used bounded metadata/seed reads and selected Forgejo requests;
its scope did not include the entire session store. The second pass below records
the subsequent frozen-prefix scan. Neither pass ran product/scientific suites.

The [study receipt](evidence/github_recovery_study_20261123.json) records inspected
identities, seed integrity, confirmed mapping observations and pending execution.
It remains an immutable study snapshot. The execution receipts separately receive
documentation/ledger/report consistency and the actual operator pilot; reusable
extractor/importer receiving remains with MolI-git.

## Comprehensive second offline pass received — 2026-11-23

The maintainer requested a second pass over everything recoverable locally. All
**438 frozen session prefixes, 2,026,623,290 bytes**, were scanned with no malformed
or oversized skipped records. The catalog adds exact saved GraphQL receipts and
one further native-command-confirmed comment. Source files were read without
modification; neither GitHub nor the blocked account was contacted.

The received selection has **407 source threads and 1,404 comment identities**:
374 issues, three PRs and thirty Discussions. **190 new recovery issues** were
created across seventeen repositories; **217 existing destinations** were
enriched across eighteen repositories. Existing PharmacophoreMT, TopoMT and
PeptideMT identity formats supplied 178 additional matches before their scopes
were written, correcting the initial 368-new/39-existing preview. Operational
continuations remain distinct from historical dossiers.

The pass published **1,333 source comment copies**, 69 source-body supplements
and 250 metadata notices. Another 71 selected comment texts/identities were
already represented and preserved. All saved variants remain in the archives;
the live dossiers show selected versions with explicit source keys. One source
root has only a surviving fragment; saved body text exists for the other 406,
without a whole-thread or complete-body guarantee. Known original authors,
server dates and native IDs supplement earlier gaps, including MolSysSketcher
#6 and MolSysSuite #199. Missing fields remain explicit.

**71 new dossiers are closed only on dated, returned historical closure
evidence; 119 remain open recovery dossiers.** No existing state was changed.
A later source reopening is unknown. Three PRs and thirty Discussions are
labelled issue archives at the maintainer's request; native merge/review/answer
semantics are not inferred. The documented DockingMT → BindingMT rename and
proven PR/issue-form aliases retain their observed original URLs.

Five holding dossiers in MolI-git preserve three UIBCDF owners absent from the
received target census and two own original third-party contributions. Their
original namespaces remain visible; no third-party write or new repository was
created. The [complete map](evidence/github_recovery_second_pass_map_20261123.json)
binds every selected source to its actual destination. The
[second-pass receipt](evidence/github_recovery_second_pass_20261123.json) records
counts, text hashes, coverage, resource bounds and remaining gaps.

Complete before/after inventories confirm all **1,909 preexisting issue
titles/bodies/states and 2,929 comment bodies** are unchanged. Exact readback
passes for every new publication. Pilot replay, all 407 main targets and 34
addendum targets propose zero further writes. Requests use one writer with
five writes/second, bounded batches and no blind retry.

The sealed 407-root/1,403-comment private archive and its one-comment/PR/GraphQL
addendum are attached to [MolI-git #3](https://git.uibcdf.org/MolI/MolI-git/issues/3).
Both were independently downloaded/restored; five and seventy payload hashes
pass, and unauthenticated downloads are gated. Protected operator copies exist
outside this clone. Original selected PR responses and 66 local GraphQL response
files preserve fields beyond the normalized first archive. Raw conversations,
credentials and unrelated workflow logs are excluded.

This completes the selected second-pass operator recovery. Fresh source history,
unknown metadata and canonical identity reconciliation await restored, authorized
GitHub access. Generic extraction/import tooling belongs to MolI-git; no migration
SDK, sibling source change, scientific run or product acceptance is introduced
here. The 69 product steps remain 7 done, 29 partial and 33 todo.
