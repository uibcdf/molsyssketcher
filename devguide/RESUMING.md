# Resuming work after the GitHub pause

Status: **implementation resumed, 2026-11-23**. The Forgejo workspace and
`MolI_dev@3.14` remain active after the verified integration and legacy retirement.
Continue from the [checkpoint](CHECKPOINT.md) and
[MolI Git operations guide](https://git.uibcdf.org/MolI/MolI-git/src/branch/main/MOLI_GIT_GUIDE.md).
Do not contact GitHub or mirror there. Dated pause evidence remains historical.

## Read and preserve the local state

Read root `AGENTS.md`, the guide's `AGENTS.md`, the repository README, this guide's
README, CHECKPOINT.md and IMPLEMENTATION_PLAN.md. Read INTERACTION_LAYOUT_PROFILE.md
and its receipt before changing I2.3. The archived checkpoint is historical.

Use local facts first:

```bash
git status --short --branch
git log --oneline refs/remotes/origin/main..HEAD
git diff --stat refs/remotes/origin/main..HEAD
node --version
npm --version
python --version
```

The old project directory was verified redundant and removed. Do not require or
recreate `~/repos@uibcdf/molsyssketcher` to restart; the active clone is independent.
Read the retirement receipt from CHECKPOINT.md before interpreting old path references.

The reconciled history preserves three legacy commits after `a769a74` and the
newer suite policy/Forgejo mapping commits through `11e8ed3`. Preserve both sides
of the merge and any human work. `legacy-local/main` and the pre-integration
backup branch retain input identities. Ignored generated/dependency state is not
source history. The old clone was removed only after an independent Forgejo
readback preserved all 494 old objects and necessary files were reverified here.
Neither Conda environment itself was modified or removed; the old environment
is no longer used for development.

## Recover environment and evidence locally

Activate the maintainer-selected environment explicitly if the launching tool
still inherits the old prefix:

```bash
source /fast_data/home/liliana/miniconda3/etc/profile.d/conda.sh
conda activate MolI_dev@3.14
python --version
node --version
npm --version
```

Use existing source editables in `repos@MolI`; do not modify the shared prefix or
copy old environment binaries. MolSysSketcher is TypeScript/ESM, not a Python
package. The new environment supplies Node 24.22.3/npm 11.19.1/Python 3.14.10;
the source's declared Node 24.22.1 pin is preserved and local patch-version
receiving is explicit in the migration receipt. The 705 verified local Node
dependency entries match the same package-lock digest. If dependency restoration
is needed later, use the standard pinned npm route with a task-owned cache, or
its offline form when the required cache is populated. No dependency solve or
shared installation was needed to reconcile this clone.

The [retained evidence](evidence/pause_20261115/README.md) is self-contained in this
clone. Verify ZIP and member SHA256 hashes against the manifest before extracting
to a task-owned temporary directory. It includes the current implementation's
52 interaction drawings/12 molecular drawings and the earlier native CI files;
these two source scopes must remain separate.

Before relying on a changed native environment, record its actual observations:

```bash
python devtools/check_molsysmt_origin.py ../molsysmt /tmp/molsyssketcher-resume-origin.json
```

The pause receipt records source HEAD separately from the older pre-existing
local native/runtime stamp. A newer checkout alone does not authenticate that
binary. Python owns quantity field/unit/seal verification; TypeScript still
retains records opaquely under PyUnitWizard #159. Use the real support SDKs at
Python boundaries, pytest-receptor for pytest and gh-run-receptor when hosted
inspection becomes applicable again.

## Select checks for the work actually resumed

Documentation-only checkpoint edits need local links/anchors, ledger/format,
evidence integrity and whitespace checks. Existing successful code runs are
recorded evidence; the pause did not require re-running the scientific suites.
For a fresh code/environment receiving, run the relevant commands **sequentially**:

```bash
npm run check
npm run pack:check
npm run pack:conda:check
npm run example
npm run test:interactions
```

The build deletes and regenerates `dist/`. Do not overlap a build/package command
with Node, Python-to-Node or browser tests reading that directory. The P2.5
experiment also needs its separately generated `.experiment/` output.

In the previously provisioned local Chrome environment, complete browser/native
receiving can be reproduced with:

```bash
MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome \
MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR=/tmp/molsyssketcher-resume-browser/molecular \
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR=/tmp/molsyssketcher-resume-browser/interactions \
npm run test:browser
python devtools/check_svg_chemistry.py /tmp/molsyssketcher-resume-browser/molecular/drawings.json
python -m devtools.check_interaction_svg /tmp/molsyssketcher-resume-browser/interactions/drawings.json
```

If Chrome is unavailable, use the declared isolated Playwright runtime for the
actual supported host. Earlier Ubuntu 26.04 fallback probes did not qualify that
OS; native CI lanes pin Ubuntu 24.04. Do not substitute a browser/Qt support claim
for a successful engineering test. Provider preparation changes additionally need
`npm run test:provider`, `npm run corpus:check` and the appropriate native controls.
Follow [reporting_protocol.md](reporting_protocol.md) for focused selectors.

## Deliver only to Forgejo

Use `fj -H git.uibcdf.org` with this repository's origin for new internal issues
and PRs. Before every push, run `git remote get-url --push origin` and verify
that it points to the approved Forgejo instance. Do not fetch/push GitHub or
claim a GitHub Actions result for the merged head. Update the actual Forgejo
integration issue with the delivered commit, local checks and hosted limitations.
Do not release a package, mirror or mutate historical issue records as part of
ordinary internal delivery. [ISSUE_TRACKING.md](ISSUE_TRACKING.md) preserves the
GitHub-to-Forgejo map and deferred recovery of inaccessible LMMV records.

Historical run 43799616525 attempt 2 at `a769a74` and the source-policy adoption
receipt retain their original scope. Hosted validation and public delivery of
the merged source remain separate from successful local receiving.

## Next implementation slice

The finite I2.3/I2.5 dense-detail increment is received under
[Forgejo #14](https://git.uibcdf.org/MolI/molsyssketcher/issues/14): reversible
parent summaries, complete role inspection and bounded route refinement. Both
steps remain partial; see the [layout profile](INTERACTION_LAYOUT_PROFILE.md).

The [Sabueso molecular development handoff](SABUESO_HANDOFF.md) under
[Forgejo #4](https://git.uibcdf.org/MolI/molsyssketcher/issues/4) now includes the
retained BTS declaration, fresh preparation, exact mapped inspection, relocatable
private assets and current QWebEngine source/Back example. Verify its development
ZIP and per-member manifest before restoring to a new owned directory. Follow
[the example instructions](../examples/SOURCE_LINKED_MOLECULE.md) to reproduce
with new destinations; keep builds and visual probes sequential. Next receive
Sabueso's broader receiving on that exact artifact. Consumer commit `94a90c84`
confirms its bounded real BTS Card/Deck journey; P4.3 is now partial, with
complex/interface and researcher acceptance remaining. Older Qt controls retain their dates and independent scope.

The first [interaction snapshot/reopen profile](INTERACTION_SNAPSHOT_PROFILE.md)
is received under [Forgejo #15](https://git.uibcdf.org/MolI/molsyssketcher/issues/15).
Use `tests/interaction-snapshot.test.mjs` for public-module admission/round trips
and the interaction browser selector for actual Save/Open, lifetime and drawing
receiving. Native DOM evidence now has 104 baseline/pinned/expanded/reopened
fragments; receive it with the existing native oracle. Keep older 26/52/78
artifacts at their recorded source and scope. Broader persistence/Qt and filters
remain pending.

Broader interaction follow-up remains real complex/interface receiving, richer
scientific/accessible inspection, production transport and
actual Qt/current-model 2D↔3D. Preserve fixed prepared chemistry, exact native
roles, pins and atomic failure. Production editing remains P6. GitHub access,
mirroring and broad historical recovery remain paused pending new evidence or
restored, authorized source access.

The [shared navigation profile](INTERACTION_NAVIGATION_PROFILE.md) under
[Forgejo #16](https://git.uibcdf.org/MolI/molsyssketcher/issues/16) receives both
surface browser regressions and separate current Qt examples. Use
`tests/interaction-navigation.test.mjs` for the public-module guard. Stage the
interaction gallery and use `receive-interaction-example-qt.mjs` with new owned
directories; receive its 26 fragment drawings with the explicit `qt-navigation`
profile. Preserve the pinned consumer artifact; a new provider source does not
upgrade it automatically. Next work is richer native inspection/filtering and
reproducible figure context, with actual complex/interface and human receiving
still explicit.

The current interaction filter/figure-context increment is recorded in
[its profile](INTERACTION_INSPECTION_PROFILE.md). Run the public selector
`node --test --test-isolation=none tests/interaction-filter.test.mjs` after build.
The existing interaction browser selector now receives 130 native fragment
drawings. The Qt operation additionally writes `filtered-drawings.json` (receive
with `python -m devtools.check_interaction_svg <new-qt-output>/filtered-drawings.json qt-filter`)
and `inspections.json`. Keep the original `qt-navigation` baseline receiving too.

The current [source-summary/real-interface profile](REAL_INTERFACE_PROFILE.md)
adds diagram schema 2 and snapshot schema 3; original schemas remain supported.
Use `tests/interaction-source-summary.test.mjs`, the fresh-native
`devtools/molsysmt_adapter/tests/test_real_interface.py` selector and
`devtools/receive-real-interface-qt.mjs` with a newly staged gallery. The generator
uses MolSysMT's public bundled-system registry, preserves its source and records
its explicit provisional control declaration. Keep provider #662 and the
2026-12-01 review trigger visible; do not infer complete residue chemistry.
