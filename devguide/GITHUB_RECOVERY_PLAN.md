# Partial offline GitHub recovery

Study date: 2026-11-23. Status: **proposed execution plan; no historical
records imported by this study**. The maintainer requested a useful transitional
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

## What the study establishes

The private seed is in `test-results/github-recovery-20261123/`, ignored by Git.
Its README provides eleven readable thread fragments; normalized JSON retains
the exact issue/comment text and selected historical tool responses. Sixteen
payload files have verified sizes/SHA256, with a separate manifest. All forty
selected events were previously matched to original session records by line
and SHA256. Original conversations remain outside the repository payload.

| Source | Recovered content | Useful transitional disposition |
| --- | --- | --- |
| MolSysSketcher GitHub #1–#5, #7, #9, #10 | Eight creation bodies/titles, fifteen comments and eight returned closed-state snapshots | Historical reference records with exact text and dated last-known state |
| MolSysSketcher GitHub #6 | Three published comment texts/IDs; creation body missing | Historical annex to the existing operational continuation, Forgejo #4 |
| PyUnitWizard GitHub #159 | Creation body/title, verified author LMMV and one published comment | Owner-side recovered issue or attachment to an existing exact continuation after full destination inspection |
| MolSysSuite GitHub #199 | Four published comment texts/IDs; creation body missing | A clearly partial coordination dossier or annex in its owning repository |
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
Reuse known canonical IDs/markers. MolI-git must receive a URL-keyed provisional
identity/receipt contract before automating issues whose global IDs are missing;
this document does not invent an incompatible canonical marker. The private
archive remains immediately usable while that extension is designed.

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
That relationship is `continuation_of`, not a complete source import. Attach
recovered #6 material there without replacing the current request. The tracker
map must distinguish exact import, partial reconstruction and continuation.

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
| R3 — pilot | In MolSysSketcher, receive one small historical thread, preferably GitHub #2, and the three #6 comments on existing Forgejo #4 | Read back exact body/text/IDs/state and missing-field notices; repeat the same preview and observe zero additional writes |
| R4 — useful expansion | Apply verified batches in each owner; prioritize active #6/#159/#199 context, then remaining closed histories | Checkpoint/receipt after each item, no duplicate source identities, preserved live Forgejo content, updated per-repository maps |
| R5 — reconcile | After the maintainer restores and authorizes GitHub reads, acquire fresh complete source snapshots and compare by original identity | Add missing metadata/content/versions, bind provisional and canonical IDs, retain local history and record remaining gaps |

R0's local integrity check is done; its independent backup/restore is pending.
R1 has the seed and source census; comprehensive discovery is pending. R2 has
the mapping observations above, not full destination inventories. R3–R5 are
unexecuted. No full source recovery or new historical Forgejo import is claimed.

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

Use a separate discussion archive/index until MolI-git selects a supported
presentation on the actual Forgejo instance. A coordinating issue may link the
archive, but does not impersonate a migrated Discussion or invent its reply tree.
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
study used ordinary bounded metadata/seed reads and selected Forgejo requests;
it did not scan the entire session store or run product/scientific test suites.

The [study receipt](evidence/github_recovery_study_20261123.json) records inspected
identities, seed integrity, confirmed mapping observations and pending execution.
Validate documentation/ledger/report consistency for this design-only change;
future extractor/importer receiving belongs to MolI-git and the actual pilot.
