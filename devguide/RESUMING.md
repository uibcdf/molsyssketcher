# Resuming development on Forgejo

Status on **2027-01-02**. The [0.2.0 tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.2.0)
pins the completed 69-step plan. The [0.3.0 tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0)
pins `c0bdf4e` with the [Linux checks in #114](https://git.uibcdf.org/MolI/molsyssketcher/issues/114).
Forgejo `main` includes later [contact navigation](READING_PLAN.md#returning-from-an-atom-to-a-contact),
[draft integrity](EDITOR_SCOPE.md#draft-integrity-and-response-time)
and [worker reuse](EDITOR_SCOPE.md#reusing-the-draft-worker).
The [laboratory kit](#laboratory-reviews) preserves the earlier candidates for
W14, S16 and R6. Use those candidates for the corresponding human reviews.
D53 records the local Linux development profile with the
shared editable Sabueso installation. Start with the
[checkpoint priorities](CHECKPOINT.md#restart-from-here) and the
[MolI Git operations guide](https://git.uibcdf.org/MolI/MolI-git/src/branch/main/MOLI_GIT_GUIDE.md).
Do not contact GitHub or mirror there. Dated pause evidence remains historical.

## Read and preserve the local state

Read root `AGENTS.md`, the guide's `AGENTS.md`, the repository README, this guide's
README, CHECKPOINT.md and IMPLEMENTATION_PLAN.md. For the current cycle read
[the system inventory](SYSTEMS_PROFILE.md) and [its plan](SYSTEMS_PLAN.md).
For the pending W14 review read [the workspace design](WORKSPACE_DESIGN.md)
and [the workspace plan](WORKSPACE_PLAN.md).
Read INTERACTION_LAYOUT_PROFILE.md and its receipt before changing I2.3.

Check the local clone and its Forgejo references.

```bash
git status --short --branch --ignored --untracked-files=all
git remote get-url --push origin
git rev-parse HEAD
git ls-remote origin refs/heads/main 'refs/tags/0.3.0^{}' 'refs/tags/0.2.0^{}'
git log --oneline refs/remotes/origin/main..HEAD
git rev-list --branches --tags --not --remotes=origin --count
node --version
npm --version
python --version
```

The old project directory was verified redundant and removed. Do not require or
recreate `~/repos@uibcdf/molsyssketcher` to restart; the active clone is independent.
Read the [retirement audit](evidence/legacy_clone_retirement_20261120.json)
before interpreting old path references.

The reconciled history preserves three legacy commits after `a769a74` and the
newer suite policy/Forgejo mapping commits through `11e8ed3`. Preserve both sides
of the merge and any human work. `legacy-local/main` and the pre-integration
backup branch retain input identities. Ignored generated/dependency state is not
source history. The old clone was removed only after an independent Forgejo
readback preserved all 494 old objects and necessary files were reverified here.
Neither Conda environment itself was modified or removed; the old environment
is no longer used for development.

## Recover environment and evidence locally

Activate the maintainer-selected environment from the local Conda installation:

```bash
sketcher_conda_base=$(conda info --base)
source "$sketcher_conda_base/etc/profile.d/conda.sh"
conda activate MolI_dev@3.14
python --version
node --version
npm --version
```

Use the existing source editables in `repos@MolI` and preserve the shared
prefix. The Linux development checks used Python 3.14.10, Node 24.22.1
and npm 11.19.1. Check the active binaries. On 2027-01-02 the shared
environment selected Node 24.22.3 and npm 12.2.3. Use a task-owned
toolchain to match the pins. The [shared-data manifest](shared-development-inputs.sha256)
identifies `nodejs-24.22.1-h5bd7f29_0.conda` and its runtime libraries.
The [adoption receipt](evidence/typescript_adoption_20261116.json)
records the upstream Node and npm archives.

### Clean checkout preflight

From the repository root, verify the shared data and extract the frozen
review kit into private scratch. Run the following in a subshell with the
pinned binaries available. Set `MOLI_DEV_DATA_ROOT` for another authorized
mount. The subshell removes the extraction when it exits.

```bash
(
  set -euo pipefail
  umask 0077
  checkout=$(git rev-parse --show-toplevel)
  cd "$checkout"
  data_root="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
  shared="$data_root/molsyssketcher/local_data"
  (
    cd "$shared"
    sha256sum --check --strict --quiet "$checkout/devguide/shared-development-inputs.sha256"
  )
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  python -B -m devtools.lab_review "$work/lab"
)
```

For a documentation check, use a disposable source copy with the current
files, including any edits under review. In that copy set `work` to the
absolute path of the private run directory and use a task-owned npm cache.
Use `--offline` if the four Linux dependencies are already cached there.
[Cleanup and input locations](WORKSPACE.md#temporary-development-resources)

```bash
npm ci --cache "$work/npm-cache"
npm run check:docs
npm run check:reports
npm run check:version
```

The [retained evidence](evidence/pause_20261115/README.md) is self-contained in this
clone. Verify ZIP and member SHA256 hashes against the manifest before extracting
to a task-owned temporary directory. It includes the current implementation's
52 interaction drawings/12 molecular drawings and the earlier native CI files;
these two source scopes must remain separate.

Before relying on a changed native environment, record its actual observations:

```bash
sketcher_receipt_dir=$(mktemp -d)
python devtools/check_molsysmt_origin.py ../molsysmt "$sketcher_receipt_dir/molsysmt-origin.json"
```

The pause receipt records source HEAD separately from the older pre-existing
local native/runtime stamp. A newer checkout alone does not authenticate that
binary. Python verifies quantity fields, units and seals. TypeScript retains
the records opaquely under [PyUnitWizard #82](https://git.uibcdf.org/MolI/pyunitwizard/issues/82),
the recovery of historical #159. Use the real support SDKs at Python boundaries,
pytest-receptor for pytest and gh-run-receptor when hosted inspection becomes
applicable again.

## Select checks for the work actually resumed

For documentation-only checkpoint edits, verify locally referenced paths,
anchors, task counts, report indexes and whitespace. For any changed evidence,
verify its receipt and file hashes.

```bash
npm run check:docs
npm run check:reports
npm run check:version
git diff --check
```

For implementation, choose the smallest relevant public-module, native or host
checks from [reporting_protocol.md](reporting_protocol.md). Build before checking
the built public entry point. Run bounded workloads under the active site policy
with task-owned output locations. The build replaces `dist/`, so run it
sequentially with any Node, Python or host check that reads that directory.
P2.5 uses its separate `.experiment/` build output.

### Development editor and private Linux installation

For the current draft worker, start with the [stream and host checks](reporting_protocol.md#verify-bounded-draft-worker-reuse)
and [January receipt](evidence/draft_worker_20270102.json). The first
request and each new batch include interpreter startup. For the terminal
replacement and halogen controls, use the
[profile selector](reporting_protocol.md#terminal-editing-and-file-compatibility)
and [receipt](evidence/draft_profile_20261231.json). The installed route
uses the same provider environment as the staged route. Keep the README
fixed between builds when comparing manifests. The
[compatibility table and timings](EDITOR_SCOPE.md#file-compatibility)
distinguish the new draft profile from the frozen laboratory cases.

### Exact candidate validation on Ixtlilton

D49 qualified the frozen source `baf92f532f4bb44c1f9d29f3db37a4c7f1fb8e42`
on December 3. Its tar SHA-256 is
`d6edc9e7c6e0a877918e33ecf4fef9b59b20df63abd31de0af86401853f6816e`.
Diego authorized the turn at 14:42 local time and it was released at 14:49.
The bounded source and package controls ran on the alternate disk. The
native retry passed all 73 tests with the frozen provider inputs. The exact
Ixtlilton archive passed installed file receiving on Nauta in Chromium and
Sabueso Qt. These results complete P5.3 and P5.4 within the private Linux
scope. Confirm site headroom and an operator window for subsequent full runs.
[Executed qualification](evidence/ixtlilton_candidate_qualification_20261203.json) ·
[Prior withdrawal](https://git.uibcdf.org/MolI/MolI-Infraestructura/issues/1#issuecomment-12153) ·
[Current site queue](https://git.uibcdf.org/MolI/MolI-Infraestructura/issues/1)

The December candidate's task-owned directory held the verified source
export, 122 verified builder archives and all 29 runtime archive entries.
Pinned Node and npm restore the four locked Linux dependencies offline
using the private cache. The intake receipt gives the local path and the
output digests.
[Candidate intake](evidence/ixtlilton_candidate_request_20261202.json)

The offline preflight restores Conda and conda-build 25.11.1 in a task-owned
`builder` prefix, indexes all 29 recipe archives under `channel` and seeds
`recipe-cache`. Libmamba resolves Node 24.22.1 and Python 3.14.9 for the build
and Node 24.22.1 for the recipe test. The resulting 29- and 15-package
plans match the local archive hashes. Treat `preparedWorkspace` in
the receipt as historical. For a new authorized run, recover the archives
from the [shared register](WORKSPACE.md#shared-development-data-on-ixtlilton)
and create separate writable copies in scratch. The
recipe procedure documents the build and separate original-archive test.
[Prepared offline builder](evidence/ixtlilton_candidate_offline_preflight_20261202.json) ·
[Recipe procedure](../devtools/conda-build/README.md#build-and-test-the-private-recipe) ·
[Builder preflight](evidence/conda_builder_preflight_20261130.json) ·
[Offline input receipt](evidence/conda_candidate_inputs_20261130.json)

The private rehearsal on Nauta verified the recipe procedure. It seeds the
input and output channels before offline solving and uses scratch outside
unrelated TypeScript dependency trees. For the native source suite, provide
`MOLSYSSKETCHER_HISTORICAL_1BRS`, `MOLSYSSKETCHER_TEST_LEGACY_PROLINE` and
`MOLSYSSKETCHER_1BRS_ARCHIVE` from the checksummed inputs in the qualification
receipt. In an isolated source export, provide the two pinned BindingMT
1IEP files and four-ion model at the recorded relative paths.
[Nauta rehearsal](evidence/nauta_exact_conda_rehearsal_20261203.json)

```bash
npm run check
npm run pack:check
npm run pack:conda:check
npm run test:provider
npm run test:interactions
sketcher_browser_dir=$(mktemp -d)
MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome \
MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR="$sketcher_browser_dir/molecular" \
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$sketcher_browser_dir/interactions" \
npm run test:browser
python devtools/check_svg_chemistry.py "$sketcher_browser_dir/molecular/drawings.json"
python -m devtools.check_interaction_svg "$sketcher_browser_dir/interactions/drawings.json"
```

If Chrome is unavailable, use the declared isolated Playwright runtime for the
actual supported host. Record the observed OS, browser and Qt versions. Native
CI lanes pin Ubuntu 24.04. Provider preparation changes additionally use
`npm run corpus:check` and the appropriate native controls. The full suite,
Conda staging and installation of the exact candidate archive have separate
receipts. Package publication remains deferred.

## Deliver only to Forgejo

Use `fj -H git.uibcdf.org` with this repository's origin for new internal issues
and PRs. Before every push, run `git remote get-url --push origin` and verify
that it points to the approved Forgejo instance. After delivery, compare local
`HEAD`, `origin/main` and the remote `refs/heads/main` from `git ls-remote`.
Check that `git status --porcelain=v1 --untracked-files=all` is empty.
Do not fetch/push GitHub or claim a GitHub Actions result for the merged head.
Update the actual Forgejo integration issue with the delivered commit, local
checks and hosted limitations.
Do not release a package, mirror or mutate historical issue records as part of
ordinary internal delivery. [ISSUE_TRACKING.md](ISSUE_TRACKING.md) preserves the
GitHub-to-Forgejo map and deferred recovery of inaccessible LMMV records.

Historical run 43799616525 attempt 2 at `a769a74` and the source-policy adoption
receipt retain their original scope. Hosted validation and public delivery of
the merged source remain separate from successful local receiving.

## Browser workspace for remote review

Open the shared workspace in the browser for interactive remote reviews.
Run the Qt launcher in the local graphical session of the workstation.
[Desktop launcher](../desktop/README.md)

For current work, [stage the comparison gallery](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
with the current build. Use the forwarding instructions below once the
server starts. The following alternative replays the historical December 1
site only. Its JavaScript predates later workspace changes.

```bash
(
set -eu
browser_work=$(mktemp -d)
trap 'rm -rf -- "$browser_work"' EXIT
browser_archive=devguide/evidence/workspace_visual_review_guided_20261201.zip
printf '%s  %s\n' 40345cea1e2cb5bfac859e0e49f55041418c91224854a8549537ffbc234f1c80 \
  "$browser_archive" | sha256sum -c &&
  unzip -q "$browser_archive" -d "$browser_work" &&
  (cd "$browser_work" && sha256sum -c SHA256SUMS) &&
  node "$browser_work/site/server.mjs"
)
```

Read the `url` field from the private access file named in the server output.
When the browser runs on another workstation, forward that port over SSH from
the browser workstation. Set `workspace_host` to the SSH host and
`workspace_port` to the port in the access URL. The same port at both ends
preserves the host and port expected by the server.

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L "127.0.0.1:${workspace_port}:127.0.0.1:${workspace_port}" "$workspace_host"
```

Open the access URL in the browser while the tunnel is active. Keep the access
file inside the review session and stop the server when the session ends.

## Laboratory reviews

Use the [verified kit](evidence/lab_review_20261230.json) on Ixtlilton
or an authorized mount. The four sites are ready to serve. The kit
contains only their declared files, two R6 inputs and the S16 archive.
Keep the review files private. Use the pinned Node and Python tools.
From the repository root set `work` to a fresh private directory for
this session. The extraction verifies 464 members and creates `lab`.

```bash
python -B -m devtools.lab_review "$work/lab"
```

For R6 ([#80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80))
use `r6-first` and `r6-second` with the files in `r6-inputs`.
Assign the first reader `a.json` in the first site and `b.json` in the
second. For the next reader reverse the order of the sites. For the
following two readers exchange the file assignments and repeat both
orders. Record prior exposure and keep the viewport and input method
fixed for each pair. Give only the current file to the reader. Capture
the first answers before help or the later audit. Follow the
[unguided review](READING_PLAN.md#unguided-review).

Start the relevant site's `server.mjs` with the
[private access procedure](#browser-workspace-for-remote-review).
For example, start the first R6 site from the checkout with
`node "$work/lab/r6-first/server.mjs"`.

For W14 ([#66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66)),
follow the [physical review](WORKSPACE_DESIGN.md#review-on-nauta) on Nauta.
For the browser, run the frozen site with its matching provider source
from the checkout root.

```bash
(
  set -euo pipefail
  mkdir "$work/w14-source"
  git archive d1075f998e3ffa2b4daec2f7cd69a82553a7bdbb | tar -xf - -C "$work/w14-source"
  MOLSYSSKETCHER_PROVIDER_ROOT="$work/w14-source" node "$work/lab/w14/server.mjs"
)
```

For S16 ([#67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67))
use the `s16` site with the original reader and `$work/lab/system-review.zip`.
The site was staged from `15262e9`.
Follow the [reader and file instructions](#prepare-the-system-session-review)
with the supplied ZIP.
For the [usability audit](READING_PLAN.md#repeat-the-usability-audit),
stage the then-current revision after R6 with fresh inputs. Stop the
servers and remove the private extraction after the session.

## Prepare the system session review

The maintainer can use a local Qt app or a remote browser. For S16 use
the [frozen site and archive](#laboratory-reviews). For a separate
development repeat, use the current `--systems` workspace. The [S14 commands](reporting_protocol.md#executable-selectors)
stage both versions from the same source. For remote use, run
`node "$work/session-site/server.mjs"` and use the forwarding procedure
above with the reported access URL.

To reconstruct the inputs separately, create a new ZIP from the checkout
on Ixtlilton in a private working directory. The only inputs are the [two pinned session files and
the original MolSysMT archive](WORKSPACE.md#shared-development-data-on-ixtlilton).

```bash
python -B -m devtools.system_review "$work/system-review.zip"
```

Use the MolSysMT reader version saved in these sessions,
`0.25.0+71.g39b27d1fe`. A source archive missing its version stamp
can report `0+unknown`. If the versions differ, the app keeps the
current views and shows the mismatch. Restore the original reader for
the review. The [new session option](SYSTEMS_PROFILE.md#when-software-versions-differ)
is a separate check. Opening the H5MSM alone starts a separate analysis.

The December 30 preflight used a private checkout of MolSysMT at
`39b27d1fe` and ran `versioningit --write` there. The isolated Python
prefix used that package, the recorded PyUnitWizard and MolSysViewer
sources and the compatible native extension from Ixtlilton. Check the
imported `molsysmt.__version__` before starting the server. The
[receipt](evidence/lab_review_20261230.json) records the extension digest.

Transfer the archive to the workstation running the browser or Qt app
and unzip it there. The file chooser reads that workstation's files.
In **Open JSON**, choose `temporal.json`. When
prompted, choose `temporal-presence.h5msm`. Explore the summary and
its original structures. Then open `ionic.json` with `1brs-ionic.h5msm`
and inspect a participant. See the [review prompts](reporting_protocol.md#executable-selectors).
Record the maintainer's observations before comparing them with the
technical results. Remove the review copies when the session ends.

## Next acceptance checks

Follow the [current priorities](CHECKPOINT.md#restart-from-here) and
[owning issues](ISSUE_TRACKING.md#prepared-systems--2026-12-12).
For remote work, reproduce the [inventory](SYSTEMS_PROFILE.md#inspect-the-saved-analyses-locally)
with [prepared associations](SYSTEMS_PROFILE.md#resolve-a-prepared-system),
[molecular selection](SYSTEMS_PROFILE.md#select-a-molecule-chain-or-residue),
[structure navigation](SYSTEMS_PROFILE.md#navigate-a-structure),
[pair comparison](SYSTEMS_PROFILE.md#compare-two-structures),
[live temporal presence](SYSTEMS_PROFILE.md#summarize-temporal-presence),
[indexed role search](SYSTEMS_PROFILE.md#find-a-participant-in-a-prepared-system)
and [optional MolSysViewer selection](SYSTEMS_PROFILE.md#inspect-a-role-in-3d).
Use the [S14 session files](SYSTEMS_PROFILE.md#resume-a-system-session)
to repeat cross-host reopening and native readback. S15 covers
independent processes, disposal and separate embedded Sabueso checks.
Continue with the [frozen S16 review](#laboratory-reviews).
The current build [starts empty](SYSTEMS_PROFILE.md#start-with-one-view).
Reuse the [integrity controls](evidence/workspace_integrity_20261226.json)
when checking the four sources and larger paged interface. Recheck the
native scope and map refusals with a draft open. H5MSM navigation always verifies the page.
Use `--verify-quantities` for fresh verification of ordinary JSON imports.
For W14 use the [Nauta checklist](WORKSPACE_DESIGN.md#review-on-nauta)
and the `--editor --participant-review` stage from `d1075f9`. The
[workspace ledger](WORKSPACE_PLAN.md) and [focused receiving selectors](reporting_protocol.md#executable-selectors)
record the preceding automated controls.

## Accepted 0.2.0 controls

The installed workspace on Nauta receives the complete file walkthrough,
including a fresh-process reopen and normal close.
Chromium and Qt pass the connected-display timing repeat, and D50 accepts
I5.4 for the Nauta profile. D52 accepts the finite P0.6 matrix, including
the 40 ms direct 1BRS connector limit on Nauta.
[Nauta installation receipt](evidence/nauta_qt_runtime_preflight_20261202.json) ·
[Nauta file walkthrough](evidence/nauta_desktop_workspace_20261202.json) ·
[Nauta timing acceptance](TESTS_AND_VALIDATION.md#nauta-timing-acceptance) ·
[P0.6 acceptance](TESTS_AND_VALIDATION.md#direct-connector-limit-repeat-on-nauta)

P5.2 receives the preliminary Sabueso Conda build on Nauta in complete
and prepared reading. The checked MolSysViewer, MolSysMT and OpenMM runtime
keeps the independent dock in both prepared runs. The repeat meets the
prepared timing proposal. The wheel built from the exact source tag
subsequently passes the linked functional repeat and both lifetime modes.
The connected Sabueso 0.17.0 repeat meets the Nauta timing and memory limits
for both reading modes. D55 closes P5.2 and prioritizes the functional
editor. The prior diagnostic overruns and native memory trace remain recorded.
[Nauta preliminary Conda measurements](TESTS_AND_VALIDATION.md#prepared-reading-in-the-preliminary-sabueso-conda-build) ·
[Tagged linked Qt receiving](TESTS_AND_VALIDATION.md#linked-qt-receiving-with-the-sabueso-0160-source-tag) ·
[Connected 0.17.0 acceptance](TESTS_AND_VALIDATION.md#connected-qt-repeat-and-separated-process-memory)

P1.2 receives the BTS worker using the same Python as the editable
Sabueso Explorer in `MolI_dev@3.14`. The earlier diagnostic installation
of the exact `0.16.0` tag supplies the connected Qt Card evidence.
P5.1 is complete for keyboard operation and inspection in both views under D54.
[Shared development receiving](SABUESO_HANDOFF.md#shared-editable-sabueso-receiving) ·
[Optional worker runtime](SABUESO_HANDOFF.md#optional-rdkit-worker-runtime-for-explorer) ·
[Tagged source receiving](SABUESO_HANDOFF.md#tagged-sabueso-0160-diagnostic-installation) ·
[Keyboard and inspector receiving](TESTS_AND_VALIDATION.md#native-accessibility-receiving)
The connected Qt performance launchers use the verified Sabueso 0.17.0
source tag on Nauta.
[Performance commands](SABUESO_HANDOFF.md#nauta-review-of-the-sabueso-0170-source-tag)
Forgejo source tags follow the applicable exact-source Linux checks.
D61 separates the 0.3.0 source checkpoint from the physical review.
Use the [workspace plan](WORKSPACE_PLAN.md) and
[annotation checks](reporting_protocol.md#verify-contact-notes)
for the post-audit changes. The development packages retain `0.0.0`.
D53 defers new Conda package builds, publication and remote CI.
[Development decision D53](DECISIONS.md)
[BTS worker #149](https://git.uibcdf.org/MolI/sabueso/issues/149) ·
[Inspector accessibility #22](https://git.uibcdf.org/MolI/molsyssketcher/issues/22)

## Focused validation examples

The finite I2.3/I2.5 dense-detail increment is received under
[Forgejo #14](https://git.uibcdf.org/MolI/molsyssketcher/issues/14): reversible
parent summaries, complete role inspection and bounded route refinement. The
[layout profile](INTERACTION_LAYOUT_PROFILE.md) records the completed scope.

The [Sabueso molecular development handoff](SABUESO_HANDOFF.md) under
[Forgejo #4](https://git.uibcdf.org/MolI/molsyssketcher/issues/4) now includes the
retained BTS declaration, fresh preparation, exact mapped inspection, relocatable
private assets and current QWebEngine source/Back example. Verify its development
ZIP and per-member manifest before restoring to a new owned directory. Follow
[the example instructions](../examples/SOURCE_LINKED_MOLECULE.md) to reproduce
with new destinations and keep builds and visual probes sequential. Sabueso
main at `0eb48d7e53edd5ab84ff8c647f401bc9069d0fa5` completed the finite prepared
Card/Deck scope of P4.3/P4.4/I5.3. Broader production preparation, researcher
and complex/interface acceptance remain separate.
[Consumer receipt](SABUESO_HANDOFF.md#bidirectional-consumer-adoption)

The first [interaction snapshot/reopen profile](INTERACTION_SNAPSHOT_PROFILE.md)
is received under [Forgejo #15](https://git.uibcdf.org/MolI/molsyssketcher/issues/15).
Use `tests/interaction-snapshot.test.mjs` for public-module admission/round trips
and the interaction browser selector for actual Save/Open, lifetime and drawing
receiving. Native DOM evidence now has 104 baseline/pinned/expanded/reopened
fragments; receive it with the existing native oracle. Keep older 26/52/78
artifacts at their recorded source and scope. Broader persistence/Qt and filters
remain pending.

Broader interaction follow-up includes real complex/interface chemistry,
scientific and accessible inspection, and production transport. Preserve fixed
prepared chemistry, exact native roles, pins and atomic failure.

The [shared navigation profile](INTERACTION_NAVIGATION_PROFILE.md) under
[Forgejo #16](https://git.uibcdf.org/MolI/molsyssketcher/issues/16) receives both
surface browser regressions and separate current Qt examples. Use
`tests/interaction-navigation.test.mjs` for the public-module guard. Stage the
interaction gallery and use `receive-interaction-example-qt.mjs` with new owned
directories; receive its 26 fragment drawings with the explicit `qt-navigation`
profile. Preserve the pinned consumer artifact when validating a new provider
source.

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
