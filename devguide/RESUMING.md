# Resuming work after the GitHub pause

Status: **dormant instructions**. The maintainer paused implementation on
2026-11-15 until the account suspension is resolved. Do not execute remote steps
or continue implementation during this pause. Resume when the maintainer returns
to the work after resolution; access recovery itself does not start a background
agent task. The [checkpoint](CHECKPOINT.md) owns current facts and limits.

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

The cached remote ref is `a769a740acb27bb6306fb41ef0dfe5d6b20399df` at the pause;
it is not a fresh server observation. Preserve implementation `d235569`, receipt
`38d13e7` and the pause documentation commit. No product edits or pending provider
jobs were left outside commits. Ignored `dist/`, `.experiment/`, `node_modules/`
and caches are regenerable; they are not the source of truth. Keep any new human
work discovered on resumption. Do not reset the clone to the cached remote.

## Recover environment and evidence locally

Use the pinned Node 24.22.1 / npm 11.19.1 and package lock. A populated task cache
was available at `/tmp/molsyssketcher-npm-cache`; it may disappear during the pause.
If dependency installation is needed and that cache remains usable:

```bash
npm ci --offline --include=dev --cache /tmp/molsyssketcher-npm-cache
```

Otherwise use the declared `npm ci` route after resumption; a missing cache is
not lost product work. Do not upgrade pins or rebuild/alter the shared Python
prefix to make a stale environment look current. `devtools/conda-envs/` records
disposable provider fixtures; [WORKSPACE.md](WORKSPACE.md) identifies sibling SDKs.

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

## Reconcile remote delivery only after the pause ends

Once the maintainer resumes after account resolution:

1. Inspect remote state with the supported GitHub connection/local Git tools.
   Fetch only then, compare the branch histories and preserve every local commit.
   Resolve any actual divergence without discarding unpublished implementation.
2. Push the reviewed local commits under the maintainer's existing direct-push
   authorization. No new approval round is introduced by this checkpoint. Do not
   publish a package, tag or release.
3. Open an owning component issue for the completed finite I2.3 routing/pins slice,
   linking `d235569`, the final delivered head, layout profile and local receipt.
   Component #10 already closed the earlier composition; do not reuse its old CI
   result as receiving for local pins. Update component #6 with the finite surface
   and remaining real consumer/Qt/3D work; keep it open.
4. Receive the exact delivered head's Actions run with gh-run-receptor and actual
   run/job/step facts. All three existing jobs matter: foundation, RDKit and freshly
   source-built MolSysMT. The native job generates fresh diagrams, renders those
   exact bytes in the interaction browser selector and receives 52 drawings through
   RDKit. Record actual producer/runtime/binary and SDK identities separately.
5. Receive retained artifacts and scope: stored-fixture browser controls versus the
   freshly built native-provider route, immutable head, run attempt, failures/skips
   and artifact digests. Old 14-day GitHub artifacts may have expired; the retained
   local snapshot preserves earlier evidence but cannot qualify a new head.
6. Record the end of the pause in the checkpoint and update the explicit pause
   notices in root/nested instructions, README, plan and reporting guidance. Keep
   the dated pause manifest as history. Update the owning issue with actual remote
   disposition. Do not mark
   I2.3, either primary view, admission or delivery complete because CI is green.

The last known successful run, 43799616525 attempt 2 at `a769a74`, belongs to the
previous composition. The local increment has no exact-head hosted receipt yet.

## Next implementation slice

Recommended: continue I2.3 with connection separation/crossing controls and an
explicit finite dense-layout policy. Inspect the existing visual owner before
adding a layout dependency. Retain whole-panel pins, exact zero ligand offset,
native occurrences/roles/compound constituents, source mappings, opaque quantities,
atomic refusal, generation-bound selection and independent view disposal.

Use analytical controls in both diagram modes, including repeated mediators and
parallel occurrences. Check readability and accessible role inspection separately
from native chemical reconstruction. Compare candidate layout strategies and
measure against an agreed corpus before claiming performance/dense acceptance.
Do not infer contacts, physical projections or missing biological classifications.

Broader follow-up remains real complex/interface receiving, scientific/accessible
inspection, persistence/reopen, production transport and actual Qt/current-model
2D↔3D integration. Suite #199/component #8, component #6, Sabueso #154, Viewer #368
and PyUnitWizard #159 retain their distinct ownership. Production editing is P6.
