# Local source and tool map

The active workspace since 2026-11-20 is `repos@MolI/molsyssketcher`, using the
maintainer-selected `MolI_dev@3.14` environment. The old
`../../repos@uibcdf/molsyssketcher` clone was an integration input. It was
verified redundant and removed on 2026-11-20; it is no longer a development or
recovery dependency. Relative paths below start at this repository root. These
are development sources, not implicit runtime dependencies or supported public
installation routes.

| Local source | Use |
| --- | --- |
| `../MolI-git` | Canonical Forgejo operations, internal destinations and account-recovery procedure |
| `../molsysmt` | Molecular interoperability, supported chemistry and owner-native interaction results |
| `../molsysviewer` | Separate 3D view, current-model correspondence and host integration |
| `$HOME/repos@others/rdkit` | Chemical provider and prepared-depiction reference |
| `$HOME/repos@others/smilesDrawer` | Molecular drawing, typography and geometry reference |
| `$HOME/repos@others/ketcher` | Editing, document and interaction reference |
| `$HOME/repos@others/molstar` | 3D/scientific interaction implementation reference |
| `../pharmacophoremt` | Pharmacophore definitions, hypotheses and quantities |
| `../bindingmt` | Binding-specific analysis and characterization |
| `../topomt` | Pocket/topography and physical projection context |
| `../peptidemt` | Peptide-specific chemical/detail workflows |
| `../MolSysSuite` | Canonical governance, admission, reusable tooling and guide synchronization |

At the dated source review, the local RDKit, SmilesDrawer and Ketcher heads
matched its recorded commits. These sibling states were not freshly audited for
the pause handoff. Inspect actual local state before a new experiment after
resumption; do not change siblings/shared environments for checkpoint upkeep.
No third-party implementation was copied into this first increment.

## Where development files belong

Keep source, tests, documentation and other files intended for version
control in the checkout. Commit them to the applicable Forgejo branch,
including temporary branches used for review. Put reusable out-of-Git test
data, benchmark inputs and qualification artifacts in the shared data
directory. Record their provenance, version, size and SHA-256 in Git so a
different developer can retrieve and verify the same input.

### Temporary development resources

Regenerable files can stay in the checkout while they serve local work.
`node_modules/` is the installed development dependency tree. Restore it
with the pinned Node/npm and `npm ci`. Regenerate `dist/` and `.experiment/`
with `npm run build` and `npm run build:experiment`. Python bytecode and
pytest and Ruff caches can be discarded once their runs have finished.
Avoid sharing these generated trees between checkouts.

Use a task-owned directory for disposable installs, package downloads,
browser profiles and build trees. For large runs use disk-backed scratch
approved by the site operator. Point `TMPDIR` and any private package cache
at the run directory. For example, use `npm ci --cache "$run/npm-cache"`
in a disposable checkout, and put any temporary Python prefix and its
cache under the same run directory. Reuse the provisioned `MolI_dev@3.14`
environment for normal development.

Use managed cleanup on success and failure. Before removing an older run,
check that it belongs to your task, its processes have stopped and its
essential artifacts and receipts are available at their recorded paths.
Preserve the exact binary when a qualification needs it. Remove the
extracted installation, build tree and task cache after the final check.
Keep a retained run only for a named follow-up and record its owner,
purpose and cleanup condition. Review retained runs at task closeout.
Keep shared environments and other developers' files under their owners'
existing lifecycle. Report cleanup errors along with any retained path.
[Suite resource rules](../MOLSYSSUITE_GUIDE.md#temporary-development-resources) ·
[Desktop example](../desktop/README.md#build-and-install-locally)

## Shared development data on Ixtlilton

The MolSysSketcher data directory is
`/fast_data_2/MolI/molsyssketcher/local_data/`. The local alias
`/storage/ssd-work/MolI/molsyssketcher/local_data/` reaches the same directory.
On another authorized mount, set `MOLI_DEV_DATA_ROOT` to the shared root
above `molsyssketcher/`. On 2027-01-02 both paths resolved to the same directory on Ixtlilton.
All 30 directories and 178 files, including `SHA256SUMS`, belonged to
`moli-users` (GID 2002) on the host. Directories had setgid mode `2770`
and files had mode `0660`. Use `umask 0007` for collaborative creation.
Verify read access from the account and mount that will run the check.
[MolI convention](https://git.uibcdf.org/MolI/MolI/issues/73) ·
[Ixtlilton permissions and mount](https://git.uibcdf.org/MolI/MolI-Infraestructura/issues/2)

The paths in the table are relative to `local_data/`. Git records their exact
SHA-256 values in the [input manifest](shared-development-inputs.sha256).
The D49 qualification records their identities and historical inputs.
[D49 source and native inputs](evidence/ixtlilton_candidate_qualification_20261203.json)

| Artifact | Relative path | Bytes | Consumer and provenance |
| --- | --- | ---: | --- |
| Historical barnase and barstar | `native/d49-20261203/barnase_barstar.h5msm` | 421,861 | `MOLSYSSKETCHER_HISTORICAL_1BRS`. The exact H5MSM 0.4 source kept for the historical 1BRS interface. |
| Historical proline | `native/d49-20261203/proline_dipeptide.h5msm` | 96,624 | `MOLSYSSKETCHER_TEST_LEGACY_PROLINE`. MolSysMT source `be9aadc06bdb6e5ad2da3dcf35736a24d6ac0b44`. |
| Deposited 1BRS fragments | `native/d49-20261203/662-fragments.zip` | 89,867 | `MOLSYSSKETCHER_1BRS_ARCHIVE`. The exact owner archive used for the deposited boundary controls. [MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662) |
| Native 1IEP, 1BRS and temporal references | `native/structures-20261212/three-references.zip` | 331,001 | [MolSysMT delivery](https://git.uibcdf.org/attachments/e4668de2-6c12-48c5-85ca-5ddf44df236e). Three H5MSM 1.0 files with saved analyses, reports and eleven verified members. |
| Native 4G0C bridge | `native/structures-20261212/4g0c-water-bridge.zip` | 21,201 | [MolSysMT delivery](https://git.uibcdf.org/attachments/1abd283d-e5b9-4951-9a4f-cdb7e01175ca). Three verified members covering H5MSM 1.0, native page and source report. |
| Offline builder archives | `conda/preflight-20261130/builder/` | 96,497,133 | 122 pinned archives grouped by original channel and subdirectory. [Builder receipt](evidence/conda_builder_preflight_20261130.json) |
| Offline recipe channel | `conda/preflight-20261130/runtime-channel/` | 91,654,441 in archives | 29 inputs and two exact `repodata.json` files for the earlier preflight. [Archive receipt](evidence/conda_candidate_inputs_20261130.json) |
| Nauta linked Qt lifetime captures | `benchmark/linked-qt-lifetime-20261203/` | 42,538 | Four complete and prepared run directories for the two Sabueso 0.16.0 profiles. [Replay command](TESTS_AND_VALIDATION.md#offline-replay-of-the-linked-qt-lifetime-runs) · [Original captures](evidence/linked_lifetime_replay_20261203.json) |
| Nauta linked Qt repeat and process trace | `benchmark/linked-qt-lifetime-20261205/` | 329,267 | Complete and prepared Sabueso 0.17.0 runs and a separate 70-phase process-memory trace. [Repeat and replay](TESTS_AND_VALIDATION.md#connected-qt-repeat-and-separated-process-memory) |
| Two workspaces for the reading comparison | `benchmark/reading-review-20261228/` | 109,359 | `a.json` and `b.json` from `devtools.reading_review` with RDKit and the checked historical 1BRS pages. [R6 preparation and checks](reporting_protocol.md#independent-views-and-scientific-output) |
| Two saved sessions for maintainer review | `benchmark/system-session-20261226/` | 50,276 | The [S14 writers](evidence/system_session_20261226.json) produced identical `ionic.json` and `temporal.json` in both clients. [Prepare a review copy](RESUMING.md#prepare-the-system-session-review) using the existing MolSysMT archive. |
| Laboratory review kit | `benchmark/lab-review-20261230.zip` | 6,551,615 | Four staged sites, the two original R6 files and the S16 archive. [Verify and extract](RESUMING.md#laboratory-reviews) into private scratch. |

On 2027-01-02 all 177 paths (165 distinct payloads) matched the Git
manifest. The shared `SHA256SUMS` covers the original 156 paths from
December 4. Use the Git manifest for the complete inventory. The
[preflight](RESUMING.md#clean-checkout-preflight) also verified the 464
laboratory kit members in a fresh private extraction. Byte-identical archives
and capture receipts share storage. The offline Conda inputs document the
preflight under its historical scope. D53 governs current package activity.
The two BindingMT 1IEP files and its four-ion source are tracked by BindingMT
at `be8858c66b12ebcaa19e73aa3187256e10ebc42b`. The D49 record gives their
paths and digests for verification against the owner checkout.
For the two additional [MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662)
archives use the [local inventory recipe](SYSTEMS_PROFILE.md#inspect-the-saved-analyses-locally)
and the [S01–S03 selectors](reporting_protocol.md#executable-selectors).
Both delivered ZIPs are kept intact in shared storage. Only the requested
data members are copied to scratch. The bundled scripts are unused.

The [R5 Explorer run](evidence/embedding_20261228/receipt.json) copies
the BTS ZIP, linked Deck, 1TCD and admitted 1BRS site from Sabueso's
`local_data/explorer/visual-receiving-2026-12-01/inputs/` under the
same shared root. [Sabueso's register](https://git.uibcdf.org/MolI/sabueso/src/commit/583c15719d8466c2aab4b7d4f9362d41b2c99d12/devguide/README.md)
owns these inputs. Use the [copy and run instructions](reporting_protocol.md#independent-views-and-scientific-output)
to keep run-specific files out of that directory.

For an authorized checkout with the pinned toolchain, verify the native
subset before passing the paths to the existing test entry points.

```bash
npm ci
npm run build
(
  set -euo pipefail
  checkout=$(git rev-parse --show-toplevel)
  data_root="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
  shared_data="$data_root/molsyssketcher/local_data"
  (
    cd "$shared_data"
    awk '$2 ~ /^native\//' "$checkout/devguide/shared-development-inputs.sha256" |
      sha256sum --check --strict --quiet
  )
  native_data="$shared_data/native/d49-20261203"
  export MOLSYSSKETCHER_HISTORICAL_1BRS="$native_data/barnase_barstar.h5msm"
  export MOLSYSSKETCHER_TEST_LEGACY_PROLINE="$native_data/proline_dipeptide.h5msm"
  export MOLSYSSKETCHER_1BRS_ARCHIVE="$native_data/662-fragments.zip"
  python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_open_fragments.py
)
```

Verify the full inventory against the Git manifest from the base of `local_data/`.
Keep generated build trees and extracted caches in task-owned scratch. Use
per-run copies for any test that changes a fixture or indexes a package channel.
On 2026-12-04, an isolated clone verified all 156 paths and passed four native
checks using the three shared scientific inputs. Removing the verified old
preflight cache recovered 669 MiB in the clone.
[Ixtlilton transfer and validation receipt](evidence/shared_development_inputs_20261204.json)

## Required support boundaries

The maintainer requires using the supported libraries where their boundary
exists. Read their canonical `standards/*_GUIDE.md` before integration:

- `../pyunitwizard`: physical quantity validation, conversion and interchange;
- `../argdigest`: Python public argument contracts and normalization;
- `../smonitor`: structured diagnostics and preservation of application policy;
- `../depdigest`: selected optional dependencies and lazy loading;
- `../pytest-receptor`: `python -m pytest --receptor=llm` locally and the CI
  profile for hosted pytest;
- `../gh-run-receptor`: applicable first Actions inspection with native evidence
  fallback when information is incomplete.

The shipped web foundation is TypeScript. The separate RDKit source-development
adapter now uses ArgDigest, DepDigest and SMonitor plus pytest-receptor; local
controlled source versions and hosted installed SDK receiving are recorded
separately. The native MolSysMT source boundary now uses public PyUnitWizard
records with explicit Python field/unit verification and nondefault host-policy
controls. Drawing coordinates remain nonphysical and need no quantity conversion.
TypeScript retains physical records opaquely. The documented trusted Python host
route verifies candidate pages on Open under PyUnitWizard #82. No manufactured Python distribution or extra web runtime
dependency is introduced. Native Node/browser tests retain their selected tools.
The [0.2.0 checkpoint history](archive/checkpoint_020_20261210.md) records
the original source, runtime and native build identities.

Preserve sibling checkouts, shared environments and human work. Consult owning
instructions and supported APIs before proposing a provider change. Record exact
versions and source/artifact scope for each executed integration experiment.

### Measurement readers

Use PyUnitWizard 0.29.8 or later for every enabled quantity reader. Check the
runtime that executes the worker, including isolated Python imports. See the
[canonical guide](../PYUNITWIZARD_GUIDE.md#client-version-and-data-checks)
for the source installation while the public channel lags. The two environment
files declare the minimum. They have no current Conda solve receipt. Use
the [Linux development receipt](evidence/receiving_20261231.json) to match
the source, loaded version and existing native extension separately.
The archived CI checkout predates the new MolSysMT operations. Refresh it
and qualify its dependencies before resuming that workflow.

```bash
python -I -B -c 'import pyunitwizard as p, molsysmt as m; print(p.__version__, p.__file__, m.__version__, m.__file__); print(m.interactions.check_declared_limits, m.interactions.check_stored_geometry)'
```

For host verification of ionic, Baker–Hubbard and indexed water bridge
observations, use a provider with the public
[interaction checks](INTERACTION_INVESTIGATION_PROFILE.md#reusable-checks-proposed-to-the-providers).
The local workspace declares these capabilities when a host is selected.
Unverified web use keeps the original record text. The standalone TypeScript
library does not load a Python provider.

### Review Recorda coverage

Follow the [suite procedure](https://git.uibcdf.org/MolI/MolSysSuite/src/branch/main/devguide/recorda_review.md)
at admission and when a family, provider or recording capability changes.
Identify the call that chooses a method, scope or persistent interpretation.
Update the table, [owner issue](https://git.uibcdf.org/MolI/molsyssketcher/issues/1)
and verification selector together. Keep the journal, paths and source objects
with the caller. [Suite inventory](https://git.uibcdf.org/MolI/MolSysSuite/issues/139)

| Family and review date | Coverage and next check |
| --- | --- |
| Draft worker lifetime (2027-01-02) | The loopback server and Qt host supervise the same bounded RDKit preparation. The host chooses the source, graph, revision, cancellation and export. A reused process has no recording role. The [worker checks](reporting_protocol.md#verify-bounded-draft-worker-reuse) compare fresh and repeated results and verify retirement. Recording remains deferred at the editor. Recheck if the host adds capture or changes scientific scope. |
| Persisted molecular edits (2027-01-01) | The host controls source selection, revision, edit history, retries and export. RDKit checks the submitted graph and both files. The new checks reject foreign IDs and conflicting receipts before export. Recording stays deferred at the editor boundary. Repeat the [draft checks](reporting_protocol.md#verify-draft-integrity-and-measure-preparation) if the persistent fields or host capture change. |
| Source figure and atomic property table | The host chooses the anchors, mark text and listed subset. They affect presentation and the exported table. Quantity records, original chemistry and draft revisions keep their existing owners. Defer recording at this boundary and repeat the [figure and table checks](reporting_protocol.md#verify-a-molecular-property-table-and-annotated-figure) when the persistent scope changes. |
| Interaction notes (2027-01-01, [#112](https://git.uibcdf.org/MolI/molsyssketcher/issues/112) and [#113](https://git.uibcdf.org/MolI/molsyssketcher/issues/113)) | The host authors text on a retained occurrence or role. `createInteractionNote` captures the supplied participant identities. `prepareInteractionNotes` compares them with the page and `setNotes` changes presentation. Schema 7 retains the original bindings. Pending text stays in the editor. The provider owns the scientific method, population and interpretation. Defer Recorda capture for this presentation operation. Repeat the [note checks](reporting_protocol.md#verify-contact-notes) if notes become scientific inputs or the host adds a recording path. |
| Contact list and printed roles (2027-01-01) | The host chooses the visible occurrences. The diagram retains the native page and prints the ordered members of the visible roles. Keep Recorda deferred at this boundary. Repeat the [contact checks](reporting_protocol.md#verify-the-contact-list-and-printed-roles) when the host changes the persistent scope. |
| Interpretation and saving of interaction pages | Deferred at the workspace boundary. The host chooses the source and window. The controller can reject, cancel or retire a reply after a successful scientific check. The [coverage and relation tables](SYSTEMS_PROFILE.md#export-a-temporal-summary) copy an accepted report independently of unsent edits and page filters. Those export and replay choices remain in the host. Revisit when host transport or persistent scope changes. |
| Comparing prepared pages | The host chooses the two verified pages, their order and the group filter. The [pair report](SYSTEMS_PROFILE.md#share-a-structure-comparison) preserves those choices in a download. No new provider calculation or journal is involved. Keep recording deferred here and repeat the [pair readback](reporting_protocol.md#verify-a-structure-comparison) if the export scope or host changes. |
| Synchronous provider checks in the development adapter | MolSysMT owns its declared-limit and stored-geometry operation records. The [consumer test](../devtools/molsysmt_adapter/tests/test_measurements.py) reopens the limit decision under a caller-owned Recorda session. Repeat for a provider or capture change. The [geometry probe](../devtools/molsysmt_adapter/tests/test_system_inventory.py) checks the stored and source indices of both 4G0C deuteriums separately. |
| Strict draft conversion | MolSysMT owns the native conversion decision in the Python receiver. The [caller probe](../devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py) reopens equivalent ethanol and strict rejection of atom map loss. It covers the conversion within the handoff. Selection of the draft and final agreement of the axes remain separate. The [January receipt](evidence/draft_integrity_20270101.json) covers the independent revalidation of both file formats and the ordered graph. |
| Display, focus, zoom and getters | These calls do not choose a scientific interpretation. Recheck if they start changing the persisted scope or result. |

The Python probe wraps one accepted and one refused page in a test operation,
with unrelated operations on either side. It checks the method, provider,
row count, reason and parent IDs after reopening. It repeats refusal with
outputs disabled and with the operation excluded. The same check runs once
for equivalent unit spellings. A second physical representation requires
a second provider check. Recorda remains optional. A skip leaves the probe
unverified. Neither the Qt worker nor HTTP carries a caller session across
processes. Do not infer browser, worker or editor acceptance from a child
operation. A future supported host must define that handoff, omission rules,
failure behavior and stable identity before claiming application capture.

```bash
python -B -m pytest --receptor=llm -p no:cacheprovider devtools/molsysmt_adapter/tests/test_measurements.py devtools/molsysmt_adapter/tests/test_system_inventory.py devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py -k recorda
```

## Environment and local dependency continuity

Tool sessions may inherit the old Conda prefix despite the caller's shell.
Activate `MolI_dev@3.14` explicitly and verify `sys.prefix`, interpreter/tool
versions and actual scientific/support import origins. Do not replace a shared
environment or copy its native binaries into this clone. This ESM component has
no Python distribution/import facade; `src/` builds to `dist/` and uses the
repository-local npm dependencies. The 705 dependency entries copied from the
legacy clone match the identical npm lock and were individually verified.
Regenerate `dist/` and `.experiment/`; exclude old bytecode and test/lint caches.
Details are recorded in the [migration receipt](evidence/forgejo_integration_20261120.json).

## Pause closure and retired clone

The [retirement audit](evidence/legacy_clone_retirement_20261120.json) verifies
all 494 old Git objects in a fresh independent Forgejo readback, the 705 copied
dependency entries and the absence of active links/editables into the old project.
The old directory and its dispensable caches were removed. Historical absolute
paths in original receipts remain provenance; do not rewrite them or treat them
as current import dependencies. The active `.git/objects` store is preserved.
The old Conda environment is no longer a development requirement; neither prefix
was deleted or altered in that task. Product work has resumed; the current
checkpoint owns its implementation and executed receiving state.
