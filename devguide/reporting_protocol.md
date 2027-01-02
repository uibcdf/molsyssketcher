# Reporting and local validation profile

The common lifecycle is owned by
[MolSysSuite](https://github.com/uibcdf/molsyssuite/blob/main/devguide/reporting_protocol.md).
Published policy-v1.6.0 registers this component and provides its immutable native
TypeScript engineering gate. Component #8 receives actual adoption and the remaining
original artifact/profile acceptance; suite #199 owns the shared contract.

Use the [Forgejo tracker](https://git.uibcdf.org/MolI/molsyssketcher/issues) for
new internal component work and the owning provider tracker for provider behavior.
New report metadata uses the full `https://git.uibcdf.org/MolI/molsyssketcher/issues/N`
URL. Historical `uibcdf/molsyssketcher#N` references retain their GitHub identity;
do not rewrite their numbers to Forgejo. See [ISSUE_TRACKING.md](ISSUE_TRACKING.md). Every queued or archived report has a local owning issue.
An incoming issue or a maintained plan need not acquire a queued report.
Open the owning issue before adding a report from `templates/report.md`.
Open bugs live in `pending_bugs/`, proposals in `pending_proposals/` and all
resolved, withdrawn or superseded records in permanent `archive/`.
Use the common front matter and statuses. A blocked report names `blocked_by`;
a resolved report names a relevant durable `guard` or `normative` document and
an ISO closing date. Move closed reports to the archive and synchronize the
owning issue's outcome. Archive, never delete; append dated historical corrections.

Regenerate and validate metadata/identity/status/guard/index consistency offline:

```bash
python devtools/devguide_index.py
npm run check:reports
```

`check:reports` runs the policy-generated administrative Python validator/index
checker. `check:docs` verifies Markdown links, anchors and the 69, 14 and 16
step ledgers against the checkpoint. `npm run check` executes both. Python 3.14 is administrative tooling,
not a distributed Python package, scientific runtime or facade.

The maintainer authorizes issue publication in UIBCDF repositories and direct
commits/pushes to this component. Third-party issue publication requires prior
explicit permission and confirmation for its destination and concrete content.
Package publication and cross-owner source changes retain separate authorization.

## Git service and environment

The maintainer resumed local/Forgejo development on 2026-11-20 under the
[MolI Git operations guide](https://git.uibcdf.org/MolI/MolI-git/src/branch/main/MOLI_GIT_GUIDE.md).
GitHub access, account probes and mirroring remain paused. Use `fj` for everyday
Forgejo issues/PRs, explicit-host API calls for automation, and verify origin's
push URL before delivery. The active environment is `MolI_dev@3.14`.

The generated TypeScript report validator/index originally accepted GitHub
shorthand only. This component's bounded adaptation also receives exact own
Forgejo issue URLs and cross-repository Forgejo dependencies without relabeling
historical reports. Its controls are `devtools/tests/test_devguide_reports.py`;
central adoption is tracked in [MolSysSuite #108](https://git.uibcdf.org/MolI/MolSysSuite/issues/108).
The historical checkpoint receives lifecycle metadata under the
[integration issue](https://git.uibcdf.org/MolI/molsyssketcher/issues/2).

## Executable selectors

For [#67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67), follow
the [system inventory profile](SYSTEMS_PROFILE.md). Set the shared root
explicitly when receiving the owner references. A missing archive then
fails the run. Without a configured mount these optional controls can
skip and provide no owner-file evidence for S01, S03, S06, S07 or S09–S14.

```bash
export MOLI_DEV_DATA_ROOT="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_attachment.py \
  devtools/molsysmt_adapter/tests/test_system_inventory.py \
  devtools/molsysmt_adapter/tests/test_investigation.py
```

Check the [two archive pins](shared-development-inputs.sha256), the
actual MolSysMT checkout and runtime, and the CLI output in a fresh
temporary directory. The tests cover native queries, the supplied
analytical reference and [prepared associations](SYSTEMS_PROFILE.md#resolve-a-prepared-system).
Check the four shared files under both unit policies separately from
the synthetic reordered, unlinked and conflicting axes. Client-host
integration has its own later steps.

For S08 use the [gallery recipe](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
through its `unzip` command. Substitute the following commands for
staging and starting the preview in that subshell. Use a short path below `/tmp` on
Ixtlilton so the Chromium profile socket fits. Set `SABUESO` to the
absolute path to the local Sabueso checkout for its automation driver.
Use the pinned Node/npm, a built module and the desktop development
environment. Each receiver takes a new output path.

```bash
export MOLI_DEV_DATA_ROOT="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
python -m devtools.system_catalogue_inputs "$work/inputs"
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_worker.py
node --test --test-isolation=none devtools/system-inventory-route.test.mjs tests/system-catalogue.test.mjs
node devtools/stage-workspace.mjs "$work/plain" --snapshots "$work/site/samples.json"
node devtools/receive-system-catalogue.mjs "$work/plain" "$work/no-host"
node devtools/stage-workspace.mjs "$work/systems" --snapshots "$work/site/samples.json" \
  --systems --editor --participant-review "$work/cases"
node devtools/receive-system-catalogue.mjs "$work/systems" "$work/browser" "$work/inputs"
python desktop/build.py "$work/wheel" --systems --editor
python -m pip install --no-index --no-deps --no-cache-dir --no-compile \
  --target "$work/installed" "$work"/wheel/*.whl
node devtools/receive-desktop-draft.mjs "$work/installed" "$work/qt" "$SABUESO" systems "$work/inputs"
cmp "$work/browser/workspace.json" "$work/qt/workspace.json"
```

The two clients delay a real reply and shorten the file-read timer for
the UI controls. Separate supervisor tests kill deliberately stalled
workers, check their temporary files disappear and exercise cancellation,
timeouts and shutdown. Record any skipped Qt test. The extra draft check
runs only with the editor enabled. [S08 receipt](evidence/system_catalogue_20261214.json)

For S09, use the same environment, generated inputs and built module.
These commands use staged source and the editor, so the receiver can
check the user's draft and both selections during navigation. Run each
host separately in a bounded workload. The browser site here is a copy
of the staged site.

```bash
python desktop/build.py "$work/current" --stage-only --systems --editor
cp -R "$work/current/molsyssketcher_desktop/site" "$work/structure-site"
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/browser-frames" "$work/inputs" structures
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-frames" \
  "$SABUESO" structures "$work/inputs" --staged
python -m devtools.check_system_structures "$work/inputs" \
  "$work/browser-frames" "$work/qt-frames"
```

The receivers check both directions, a direct jump, late delivery,
cancellation, a stale pick, an altered record and a missing attachment.
Generate fresh catalogue inputs to include `negative-distance.h5msm`.
This synthetic file places a negative distance in occurrence 8. The
first page must open. The second must leave the first selection, the
other view and its modified draft in place.
The separate nine-observation control uses synthetic data and two states.
Compare native pages with the original files and verify the saved JSON
and SVG records under Pint in nm/ps and pm/fs. S12 exercises the larger
historical interface separately.
[S09 receipt](evidence/system_structure_navigation_20261226.json)

For [S07](evidence/system_molecular_selection_20261226.json), reuse the
S09 stage, inputs and Python environment with RDKit. Start each client
separately. The readback checks four saved drawings and their visible
SVG titles, source metadata and cut bonds against fresh preparations
under Pint in nm/ps and pm/fs.

```bash
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/browser-molecules" "$work/inputs" molecules
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-molecules" \
  "$SABUESO" molecules "$work/inputs" --staged
python -m devtools.check_system_molecules "$work/inputs" \
  "$work/browser-molecules" "$work/qt-molecules"
```

For [S10](evidence/system_frame_comparison_20261226.json), use the S09
stage and the S07 Python environment. For a fresh run, replace the S08
input generation command with the first command below. It adds synthetic
controls with reordered axes and sparse relation indices. Run the two hosts separately.
Readback checks the individual native pages, quantities and 1BRS map.
Use the same generated files for both hosts. A regenerated synthetic
file can have the same measurements and maps with a different SHA-256.
Keep the exact file generation for all visits in a session.

```bash
python -m devtools.system_catalogue_inputs "$work/inputs" --linked
node --test --test-isolation=none tests/interaction-investigation.test.mjs \
  tests/interaction-page.test.mjs tests/system-catalogue.test.mjs
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/browser-links" "$work/inputs" links
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-links" \
  "$SABUESO" links "$work/inputs" --staged
python -m devtools.check_system_structures --links "$work/inputs" \
  "$work/browser-links" "$work/qt-links"
```

For [S11](evidence/system_temporal_presence_20261226.json), use the same
S09 stage and S10 inputs generated with `--linked`. The receivers exercise
the real worker, including returned pages and deliberate corruption or
delays after the worker has replied. Run each host separately. The final
command repeats the owner queries, checks both hosts' JSON and verifies
the original quantity records and SVG metadata under both unit policies.

```bash
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_inventory.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py
node --test --test-isolation=none tests/interaction-temporal-summary.test.mjs \
  tests/system-presence.test.mjs tests/system-catalogue.test.mjs
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/browser-presence" "$work/inputs" presence
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-presence" \
  "$SABUESO" presence "$work/inputs" --staged
python -m devtools.check_system_presence "$work/inputs" \
  "$work/browser-presence" "$work/qt-presence"
```

The current S11 receiver writes two sessions. For `outside-sample.json` it opens
structure 0, samples only structure 1, edits the inputs without submitting
them and saves with the result folded. After a catalogue change it
reopens the session and checks the visible scope and accepted inputs.
For `linked-outside.json` it saves structure 2 with a summary over
structures 1 and 0. On replay the test exchanges the donor and acceptor
of one relation in the returned summary. It checks refusal, retries
the original file and selects occurrence 2 again. The test waits for
the source input's change event before reading the retry outcome in Qt.
The readback compares ten summaries, twelve visits, both sessions and
the original exports. Run the S10 and S11 selectors with the same
input directory to check the source axes across both workflows.

For [S12](evidence/system_interface_20261226.json), reuse the S09 stage
and generate a fresh directory with `--interface`. The generator checks
the original legacy file hash and compares the two saved windows,
coordinates, edges, bond types and preparation history after reopening.
Retain one generated copy for both receivers and readback. A new H5MSM
write can have a different digest even when both native pages agree.
Select an occurrence or participant to inspect the native measurements.
The receiver compares each displayed value and unit to its page, checks
both 4G0C leg highlights and reopens a saved diagram without verification.
The Chromium run saves `measurements.png` with the second leg selected
and `ionic-measurements.png` with the closest pair in ionic 1BRS.
Both tables show the declared limits. The interface reader checks the
visible SVG legend independently of the original page metadata. It resolves
each structure against the H5MSM attachment and checks the printed analysis,
indices and both ranges of the historical query.
The generator also produces `4g0c-threshold.h5msm` by reducing the
H–A limit to 0.2499 nm without changing either leg. Both hosts must
refuse this input with the distance warning and retain the ionic pair.
The generator moves D2 (stored row 34) by 0.02 nm along x in a separate
`4g0c-moved.h5msm`. Both hosts must refuse this file and keep the accepted
ionic selection and table. A separate control changes the stored roles in
a reply from the historical second page. Use the same inputs in S14 to
check that the reopened session gets its geometry from the source.

```bash
export MOLSYSSKETCHER_HISTORICAL_1BRS="$MOLI_DEV_DATA_ROOT/molsyssketcher/local_data/native/d49-20261203/barnase_barstar.h5msm"
python -m devtools.system_catalogue_inputs "$work/controls" --interface --linked
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_real_interface.py \
  devtools/molsysmt_adapter/tests/test_system_attachment.py \
  devtools/molsysmt_adapter/tests/test_system_inventory.py
node --test --test-isolation=none tests/interaction-source-summary.test.mjs tests/system-catalogue.test.mjs
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/browser-interface" "$work/controls" interface
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-interface" \
  "$SABUESO" interface "$work/controls" --staged
python -m devtools.check_system_interface "$work/controls" \
  "$work/browser-interface" "$work/qt-interface"
```

For [#83](https://git.uibcdf.org/MolI/molsyssketcher/issues/83), run
the `interface`, `contact` and `start` journeys on the same
[workspace build](#reading-a-contact-in-the-live-workspace).
Run the interface readback above on those two output directories.
The Chromium receiver captures `export-narrow.png` and `filter-narrow.png`
at 360 CSS pixels. Check the printed legend, embedded observation IDs
and visibility against the retained page, then compare the two CSV
tables with just the visible occurrences. The isolated SVG check also
covers empty results and wide measurement tables.

```bash
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/export-check" \
  node --test --test-name-pattern='printed measurements use' tests/browser/interactions.browser.mjs
```

For [#78](https://git.uibcdf.org/MolI/molsyssketcher/issues/78), use
the S12 commands above with fresh directories. Retain `filtered` and
`hidden` alongside the six full pages in both hosts. Also check
`unverified.svg` after opening the ordinary JSON file. The reader
checks the text actually printed in the legend against the original
fields, values, units and occurrence and relation IDs in both unit
policies. Changing just the second printed occurrence or one distance
must fail readback even if the embedded records are intact.

Use the following focused controls for field labels, overlapping cells,
the fallback for wide labels and the difference between hidden and
evaluated-empty results.

```bash
node --test --test-isolation=none tests/interaction-page.test.mjs tests/interaction-snapshot.test.mjs
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/figure-checks" \
  node --test --test-isolation=none \
    --test-name-pattern="printed measurements|whole-observation filters|revisited route geometry" \
    tests/browser/interactions.browser.mjs
```

For [S13](evidence/system_viewer_20261226.json), reuse the S10 inputs
generated with `--linked`. The optional profile requires MolSysViewer
in the Python environment for staging and both receivers. Keep that
revision fixed. Exercise the S10 commands separately without `--viewer`
and compare the saved pairs. These clients use software WebGL on Linux.

```bash
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_inventory.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py
node --test --test-isolation=none tests/interaction-link.test.mjs tests/system-viewer.test.mjs
python desktop/build.py "$work/viewer" --stage-only --systems --editor --viewer
cp -R "$work/viewer/molsyssketcher_desktop/site" "$work/viewer-site"
node devtools/receive-system-catalogue.mjs "$work/viewer-site" \
  "$work/browser-viewer" "$work/inputs" viewer
node devtools/receive-desktop-draft.mjs "$work/viewer" "$work/qt-viewer" \
  "$SABUESO" viewer "$work/inputs" --staged
cmp "$work/browser-viewer/ionic.json" "$work/qt-viewer/ionic.json"
cmp "$work/browser-links/ionic.json" "$work/browser-viewer/ionic.json"
cmp "$work/qt-links/ionic.json" "$work/qt-viewer/ionic.json"
python -m devtools.check_system_viewer "$work/inputs" \
  "$work/browser-viewer" "$work/qt-viewer"
```

For [#77](https://git.uibcdf.org/MolI/molsyssketcher/issues/77), use
[8d3bba53](https://git.uibcdf.org/MolI/molsysviewer/commit/8d3bba53981e4c284ff6c19cf89203966e2a4a9d)
or repeat the checks on a named candidate. The two clients must load
the same committed `viewer.js` as the worker. For a moving checkout,
use the isolated prefix procedure under S15 below. Add `-k viewer`
to the pytest command for a focused adapter run.

For [#79](https://git.uibcdf.org/MolI/molsyssketcher/issues/79), repeat the
S10, S11, S12 and S13 journeys and readbacks above with the same S13
stage. Generate the inputs once using `--linked --interface` with the
historical 1BRS path set. Use MolSysViewer
[`0334ce2d`](https://git.uibcdf.org/MolI/molsysviewer/commit/0334ce2d6177bc026c064301695519f1e1ed6096)
in the stage and in both Python hosts. Include
`node --test --test-isolation=none tests/workspace-exports.test.mjs`.

S10 and S11 revisit hidden observations. S11 also saves each temporal
figure and repeats an export after a refusal. Compare the complete files,
printed ratios, accepted requests and metadata. S12 saves both CSV tables
for 1BRS, 4G0C, a filtered historical page and an unverified JSON reopening.
Check native row order, units, atom identities, counts and verification
status with `devtools.check_system_interface`. Run the standard automated
Chromium viewport to include the 360 CSS pixel layout and Tab checks.

The `viewer` journey compares every handle and keyboard event with the
active panel, checks Studio scrolling and restores a 480 CSS pixel
frame after closing. It follows OD1 from the drawing through the
negative role, then swaps the two oxygen labels in one worker reply.
The old model and picks must survive. Each client compares complete
SVGs across the visit after normalizing generated IDs. The Python
command compares the four figures per client with the original H5MSM
and checks cross-host provenance under both Pint policies.
[Executed controls](TESTS_AND_VALIDATION.md#checking-3d-panels-and-atom-identity)

The receiver waits for the panel slide to finish. Its two
`host_timeout_` checks inject an HTTP 504 or the matching Qt failure
before the first 1BRS model and before replacing 4G0C. Each retry uses
the real host. The [Ixtlilton display check](TESTS_AND_VALIDATION.md#embedded-3d-panels-on-ixtlilton)
records the separate hardware run and the observed worker timeout.

For [S14](evidence/system_session_20261226.json), use the S10 inputs
generated with `--linked`. Stage once with the editor and the systems
reader. Run each writer and reader separately. Give each reader the
other host's output folder. The writers include copies with new names
and an altered copy with the old name. The readers exercise the file
picker, cancellation, independent draft recovery and both kinds of SVG.
For [#74](https://git.uibcdf.org/MolI/molsyssketcher/issues/74), keep the
altered files from each writer alongside the originals. The readers reject
an inconsistent diagram and session before any source prompt. A consistent
but incorrect stored row must reach the prompt and fail on fresh replay.
Check the seven interaction and two molecular figures per reader against
the original input files. Include the extra visits to the first page of
the synthetic query and to the unevaluated structure.

```bash
node --test --test-isolation=none tests/interaction-snapshot.test.mjs tests/interaction-source-summary.test.mjs
node --test --test-isolation=none --test-name-pattern="workspace session verifier" tests/browser/interactions.browser.mjs
python desktop/build.py "$work/sessions" --stage-only --systems --editor
cp -R "$work/sessions/molsyssketcher_desktop/site" "$work/session-site"
node devtools/receive-system-catalogue.mjs "$work/session-site" \
  "$work/browser-write" "$work/inputs" session
node devtools/receive-desktop-draft.mjs "$work/sessions" "$work/qt-write" \
  "$SABUESO" session "$work/inputs" --staged
node devtools/receive-system-catalogue.mjs "$work/session-site" \
  "$work/browser-open" "$work/qt-write" session-open
node devtools/receive-desktop-draft.mjs "$work/sessions" "$work/qt-open" \
  "$SABUESO" session-open "$work/browser-write" --staged
python -m devtools.check_system_session "$work/inputs" \
  "$work/browser-write" "$work/qt-write" "$work/browser-open" "$work/qt-open"
```

To reproduce the [reordered session check](TESTS_AND_VALIDATION.md#reopening-sessions-with-reordered-json-keys),
use the S13 stage with `--viewer` and the two S16 review pairs. The
receivers write reformatted copies into their own output directories.
They exercise the actual source picker, model and temporal query.
The repeated `source` control must fail before the H5MSM prompt while
the current 1BRS model and its selected group remain attached.
Use the [matching MolSysMT reader](RESUMING.md#prepare-the-system-session-review).
The receiver changes only the version in a copy of the temporal session,
chooses the original H5MSM and checks that the prompt identifies both
versions. Canceling must retain the original 1BRS selection in 2D and 3D.
The final refusal changes one measurement record after the worker
returns. Keep the same MolSysViewer revision for both commands.

```bash
python -B -m devtools.system_review "$work/review.zip"
unzip -q "$work/review.zip" -d "$work/review"
node devtools/receive-system-catalogue.mjs "$work/viewer-site" \
  "$work/browser-order" "$work/review" session-order
node devtools/receive-desktop-draft.mjs "$work/viewer" "$work/qt-order" \
  "$SABUESO" session-order "$work/review" --staged
for name in ionic temporal; do
  cmp "$work/browser-order/$name-saved.json" "$work/qt-order/$name-saved.json"
done
```

For [#93](https://git.uibcdf.org/MolI/molsyssketcher/issues/93) repeat
the #84 commands with a fresh stage and the current code. After removing
`atom:0`, open the ionic session immediately. Qt must complete
the automatic draft validation before offering the session choice.
Check the original draft on cancellation and compare both hosts' saved
files. The laboratory kit retains the earlier S16 candidate.

For [#84](https://git.uibcdf.org/MolI/molsyssketcher/issues/84), reuse
the same review pairs and stage with a **different MolSysMT reader**.
Use a private Python environment with the [recorded revisions](evidence/session_recovery_20261229/receipt.json).
Check both ordinary and isolated Python imports. Keep the RDKit build
fixed. The receiver requires a real change in the MolSysMT version
reported for both files. It writes additional RDKit and geometry
controls only in the output directory.

```bash
node devtools/receive-system-catalogue.mjs "$work/viewer-site" \
  "$work/browser-rebuild" "$work/review" session-rebuild
node devtools/receive-desktop-draft.mjs "$work/viewer" "$work/qt-rebuild" \
  "$SABUESO" session-rebuild "$work/review" --staged
for name in new-temporal new-ionic strict drawing; do
  cmp "$work/browser-rebuild/$name.json" "$work/qt-rebuild/$name.json"
done
```

Check the suggested names, original draft and both picks, as well as
the regenerated page, drawing and sample. Confirm the exact second
opening and inspect both `choice.png` and `narrow.png`. Use the matching
reader for the separate `session-order` control above.

For [S15](evidence/system_lifetime_20261226.json) keep the S14 files.
Repeat S12 with its six pages and S13
with its live 3D controls on the same `--systems --editor --viewer`
stage. Substitute `"$work/viewer-site"` and `"$work/viewer"` for the S12
site and desktop paths. Compare the two S13 ionic exports with the
ordinary `workspace.json` from S14. Use a fresh process for each
command. Keep the MolSysViewer runtime and the matching Python source
fixed across both 3D runs. The receipt uses MolSysViewer
`c93b5dfc3e96040c1803e037f088c2a213268560`. For a moving editable
checkout, use an isolated Python prefix for the receivers. Stage the
same committed package into its site-packages directory and verify that
`python -I` and ordinary Python both resolve it there. Check the runtime
hash against the site before running either viewer.

Repeat both S14 `session-open` commands with the viewer site and
desktop paths and new output directories, retaining the two S14 writer
directories. Give the new reader directories to the same Python check.

```bash
node devtools/receive-system-catalogue.mjs "$work/viewer-site" \
  "$work/browser-lifetime" "$work/qt-write" session-lifetime
node devtools/receive-desktop-draft.mjs "$work/viewer" "$work/qt-lifetime" \
  "$SABUESO" session-lifetime "$work/browser-write" --staged
cmp "$work/browser-lifetime/resumed.json" "$work/qt-lifetime/resumed.json"
node devtools/receive-system-lifetime.mjs "$work/viewer-site" \
  "$work/embedded-lifetime" "$SABUESO" "$work/browser-write"
```

The last command loads the loopback workspace in the Sabueso Qt window.
Its CDP driver supplies the file controls. Check native file dialogs in the
standalone app. Follow the separate Qt participant and strict verification
commands below to check the existing embedded workflows.

For S16 use the [review archive](RESUMING.md#prepare-the-system-session-review)
with the two known sessions and their verified source files. The
intentionally damaged control in the writer directory must stay out of
this exercise.

Have the maintainer open each JSON file with **Open workspace, view or
session**, then locate the matching H5MSM file. Ask which structures
were evaluated, which contributed to each denominator and what the
two fractions mean. Ask how to follow one residue atom to the deposited
source and identify its two indices. Record the reviewer's answers,
any assistance, defects, host and explicit scope decision in #67.
Keep the independent W14 review in #66.

Run each receiver in a fresh bounded Linux cgroup on Ixtlilton. Record
`memory.peak`, `pids.peak` and `pids.events` from that unit before it
exits. Include the launcher, driver, host and workers. Exclude staging
and readback from those units. Each S12 receiver writes `elapsed-ms.json`
with driver wall times from the start of each file or page action until
the UI settles and two animation frames pass. The receiver changes three
real replies after the worker returns. Check the selected donor and the
previous accepted page after each refusal. Compare both hosts' six JSON
files byte by byte and verify SVG metadata using the original quantities.

For a TypeScript contract guard use one explicit module path under `tests/`,
ending in `.test.mjs`, for example:

```bash
npm run build
node --test --test-isolation=none tests/controller.test.mjs
```

The preparation-deadline selector also runs through
`devtools/receive-molecular-import.mjs` in Chromium and Sabueso Qt. A held
owner response checks accepted SVG retention, slot ownership, stale-result
retirement and recovery.
[RDKit import profile](RDKIT_PROVIDER.md#molecular-source-import-and-export)

The I3.4 snapshot selector is `tests/interaction-snapshot.test.mjs`; actual
Save/Open and fresh-scene lifetime controls remain in the interaction browser
selector. Its current native drawing profile receives 130 fragment drawings,
including snapshot reopen; previous profiles remain explicitly readable. See
[the snapshot contract](INTERACTION_SNAPSHOT_PROFILE.md).

For joint workspace files use `tests/workspace.test.mjs` and the
`devtools/receive-workspace.mjs` selectors in Chromium and Sabueso Qt.
The paired figure readback uses `python -m devtools.check_owner_exports workspace`
on the actual host downloads.
[Workspace receiving](INTERACTION_SNAPSHOT_PROFILE.md#joint-workspace-files)

For [#66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66), use the
[comparison gallery recipe](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery).
In the same subshell, replace the server command with the following two
receivers. Supply an absolute Sabueso checkout in `SABUESO` and select
a local Chrome installation via `MOLSYSSKETCHER_BROWSER_EXECUTABLE`.

```bash
node devtools/receive-workspace.mjs chromium "$work/preview" "$work/browser" --participant-review
node devtools/receive-workspace.mjs qt "$work/preview" "$work/qt" "$SABUESO" --participant-review
cmp "$work/browser/workspace.json" "$work/qt/workspace.json"
```

The comparison profile uses headless Chromium and offscreen Sabueso Qt
by default. Use `--desktop` only in an available graphical session. Both
receivers compare source labels, full snapshots, atom counts and drawing
roots, then save ASP, undo to ARG and reopen ASP. W02 also exercises a
stale boundary target, distinct preparations, conflicting source records,
file refusal, Undo, independent replacement and diagram retirement.
The [matching rules](INTERACTION_SNAPSHOT_PROFILE.md#reading-the-two-sources)
have additional public-module controls in `tests/workspace.test.mjs`.
W05 pins BTS and visits STI with a filtered observation and layout pin.
Check the live SVG identity and position, selection and camera, then return
to BTS. The second route visits both ionic parents before returning. Inspect
`temporary/workspace.json` in each output directory. The receivers derive
the layout pin from the host drawing bounds, so compare that position with
its own source. W06 clicks both 1IEP acceptor rows and reaches both
through the inspector keyboard controls. Check the selected atom, signal
count, focus, drawing identity and summary reasons, then clear, filter
and attempt a conflicting source. Capture results before the temporary
directory closes. Installed Qt receiving remains separate.

For W04, run the [editor receivers](EDITOR.md#basic-molecular-editing-in-the-workspace)
with the reviewed samples and compare both `workspace.json` and
`molecular-draft.json` across hosts. The two HTTP receivers inject one
download dispatch failure. The standalone receiver rejects the first
draft dialog, sends the second write below an existing regular file and
accepts the retry. Use a fresh private output directory for each host.
Record whether the standalone code came from a source stage or a wheel.
The same receivers exercise W05 with a modified ethanol draft, canceling
the first visit and confirming discard before a later visit and return.
W06 changes a selected role during the draft prompt. Verify the previous
decision expires and a new action selects the ammonia nitrogen.

The same participant receivers cover W07 and W08. Check the seven
ionic group members, the two OD1 indices, the four continuations and
the water oxygen's two roles. Filter, clear and replay old actions.

For W03 and W09–W13, use new paths in the same gallery subshell.
Run the selectors sequentially. Use `MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"`
in the environment of the server. The development Python environment
supplies RDKit and PyUnitWizard.

```bash
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
node devtools/stage-workspace.mjs "$work/all" --snapshots "$work/site/samples.json" \
  --editor --participant-review "$work/cases"
node devtools/stage-workspace.mjs "$work/verified" --snapshots "$work/site/samples.json" \
  --verify-quantities --participant-review "$work/cases"
python -m devtools.check_workspace_cycle "$work/all/samples.json" "$work/incompatible.json" --incompatible
for host in chromium qt; do
  node devtools/receive-workspace-providers.mjs "$host" "$work/verified" \
    "$work/verify-$host" "$SABUESO" "$work/incompatible.json"
  node devtools/receive-workspace-providers.mjs "$host" "$work/all" "$work/import-$host" "$SABUESO"
done
node devtools/receive-workspace-cycle.mjs "$work/all" "$work/direct"
node devtools/receive-workspace-cycle.mjs "$work/all" "$work/relay" \
  "$work/verify-chromium/verified.workspace.json" --forwarded
for mode in direct relay; do
  python -m devtools.check_workspace_cycle "$work/all/samples.json" "$work/$mode"
done
```

The relay forwards TCP between two local loopback addresses on the
same port. Chromium checks the actual peer. Record any cross-machine
SSH session separately. Inspect the browser's saved files on the client.
The strict stage refuses older pages without original quantity text.
The navigation receiver also checks the responsive view for 1BRS at
1366, 1024, 768 and 390 CSS pixels when the participant gallery is staged.

```bash
node devtools/receive-workspace-navigation.mjs "$work/all" "$work/navigation"
```

For the standalone Qt cycle install the private `--editor` wheel into
a fresh target directory. The receiver expects both the launcher under
`bin/` and the Python package directly below that target.

```bash
python desktop/build.py "$work/wheel" --editor
python -m pip install --no-index --no-deps --no-cache-dir --no-compile \
  --target "$work/installed" "$work"/wheel/*.whl
mkdir "$work/desktop"
node devtools/receive-desktop-draft.mjs "$work/installed" "$work/desktop/write" "$SABUESO" write
node devtools/receive-desktop-draft.mjs "$work/installed" "$work/desktop/reopen" "$SABUESO" \
  reopen "$work/desktop/write"
python -m devtools.check_workspace_cycle \
  "$work/installed/molsyssketcher_desktop/site/samples.json" "$work/desktop"
```

The desktop driver launches two separate Qt processes and operates
their file dialogs. It uses Sabueso's test driver for inspection.
The app runs independently of the Sabueso host. Compare the saved pairs,
draft and four SVGs against the source records before cleanup.
[Executed controls](evidence/workspace_integrated_20261211.json)

For strict standalone Qt use the incompatible-record control generated
above. The launcher expects its own verifier alongside the site. Compare
the saved figure and the refused single and paired replacements with
the two HTTP receivers.

```bash
python desktop/build.py "$work/strict-wheel" --verify-quantities
python -m pip install --no-index --no-deps --no-cache-dir --no-compile \
  --target "$work/strict-installed" "$work"/strict-wheel/*.whl
node devtools/receive-desktop-draft.mjs "$work/strict-installed" "$work/strict-qt" \
  "$SABUESO" verify "$work/incompatible.json"
```

The [integrity controls](evidence/workspace_integrity_20261226.json) used
the following source staging for standalone Qt. Run after generating the
catalogue inputs and incompatible records described above.

```bash
python desktop/build.py "$work/current" --stage-only --editor --systems
python desktop/build.py "$work/strict" --stage-only --verify-quantities
node devtools/receive-desktop-draft.mjs "$work/strict" "$work/source-verify" \
  "$SABUESO" verify "$work/incompatible.json" --staged
node devtools/receive-desktop-draft.mjs "$work/current" "$work/source-catalogue" \
  "$SABUESO" systems "$work/inputs" --staged
node devtools/receive-desktop-draft.mjs "$work/current" "$work/source-start" \
  "$SABUESO" start --staged
mkdir "$work/source-cycle"
node devtools/receive-desktop-draft.mjs "$work/current" "$work/source-cycle/write" \
  "$SABUESO" write --staged
node devtools/receive-desktop-draft.mjs "$work/current" "$work/source-cycle/reopen" \
  "$SABUESO" reopen "$work/source-cycle/write" --staged
python -m devtools.check_workspace_cycle \
  "$work/current/molsyssketcher_desktop/site/samples.json" "$work/source-cycle"
```

Installed distribution checks remain separate. The catalogue receiver
opens the exact-name controls and tests
the public temporal table on `tests/data/temporal-presence.json`. The
startup receiver checks invalid pages with a modified draft, followed by
separate save and reopen at each aggregate limit.

For S04–S05 use the same staged gallery, private installation and
environment. Keep separate output directories. The standalone receiver
uses actual Qt file and confirmation dialogs with automated decisions.
Its failed write attempts to create a directory below the regular
`molecular.json` file it just saved. The browser receiver uses actual
pointer input before testing the navigation prompt.

```bash
node --test tests/workspace-draft.test.mjs
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/cancel" node --test \
  --test-name-pattern='canceling a single diagram|workspace cancellation|disposing a workspace' \
  tests/browser/interactions.browser.mjs
node devtools/receive-workspace-start.mjs "$work/all" "$work/start-chromium"
node devtools/receive-desktop-draft.mjs "$work/installed" "$work/start-qt" "$SABUESO" start
```

Repeat the strict provider selectors above for both hosts. They check
corrupted seals, incompatible units and missing original quantity text
on single diagrams and joint snapshots. Keep the browser history and
two-process file controls as regressions.
[Executed start and recovery checks](evidence/workspace_start_20261212.json)

The per-figure navigation lock uses
`devtools/receive-workspace-navigation.mjs SITE OUTPUT` in Chromium. It checks
page scrolling, wheel zoom, both mouse buttons, trusted picking, keyboard
operation, file refusal and a successful replacement through the staged workspace.
[Navigation contract](INTERACTION_NAVIGATION_PROFILE.md#input-and-ownership) ·
[Forgejo #59](https://git.uibcdf.org/MolI/molsyssketcher/issues/59)

The independent Linux launcher is received from the installed wheel outside
the checkout. Its file controls cover native dialogs, retained selection on
refusal, byte-exact workspace save and reopen, both SVGs and window close.
[Desktop receiving procedure](../desktop/README.md#check-an-installed-build) ·
[Installed receiving](evidence/linux_desktop_workspace_20261201.json)

The whole-observation filter/figure-context selector is
`tests/interaction-filter.test.mjs`. Its browser/native/Qt and installed-asset
receiving is recorded in [the inspection profile](INTERACTION_INSPECTION_PROFILE.md);
the additional Qt native drawing profile is explicitly `qt-filter`.

For native atom queries, use `devtools/molsysmt_adapter/tests/test_projection.py`
through pytest-receptor and `tests/interaction-page.test.mjs`. The shared
`devtools/receive-interaction-reading.mjs` selector receives glyphs and native
numeric columns, keyboard and pointer targets, layer-preserving file reopen
and complete figures. [Reading profile](INTERACTION_INSPECTION_PROFILE.md#interaction-reading-and-complete-figures)

The page-navigation selectors are `tests/interaction-page.test.mjs` and
`tests/browser/interactions.browser.mjs`. The real-interface native selector
receives all eight query windows, and the Qt operation clicks through their real
controls. See [the pagination profile](INTERACTION_PAGINATION_PROFILE.md).

The frame investigation selector is `tests/interaction-investigation.test.mjs`.
The source control uses `devtools/molsysmt_adapter/tests/test_investigation.py`
through pytest-receptor. The shared Chromium and Qt receiver exercises the
two mounted panes and explicit revision events. [Investigation profile](INTERACTION_INVESTIGATION_PROFILE.md)

The routing latency selector stages a synthetic extent by default and accepts
the exact native 1BRS four-observation fixture through `--native-interface`.
Invoke `devtools/receive-frame-latency.mjs` with `--fresh-layout` to measure
cold routing. CPU attribution also uses fresh layouts. Retained-view controls
exercise route reuse, while the existing browser selectors cover atomic
replacement, geometry changes and independent lifetime.
[Route comparison](TESTS_AND_VALIDATION.md#route-planning-and-layout-reuse)

For direct SVG pointer input, run the frame receiver with `--operations`
`hover,pointer-select` for Molecular View or `pointer-select` for Interaction
View. The recording checks exact current-generation targets and changed drawing
pixels in Chromium and Qt. [Pointer controls](TESTS_AND_VALIDATION.md#direct-svg-pointer-input)

For open covalent fragments use `tests/covalent-continuations.test.mjs` and the
checksum-bound native selector
`devtools/molsysmt_adapter/tests/test_open_fragments.py` through pytest-receptor.
The materialized example uses `devtools/receive-open-fragments.mjs` in Chromium
and Sabueso Qt. The `open-fragments` export checker reopens exact atom maps,
cut identities, painted marks and the native distance record. The host
controls use a new site and evidence directory for each run.
[Open-fragment profile](REAL_INTERFACE_PROFILE.md#covalent-continuations-in-the-public-module)

For joint HTML inspector receiving, stage the open-fragment example and run
`devtools/receive-inspectors.mjs` in Chromium and Sabueso Qt. The selector
exercises native HTML controls, trusted keyboard input, owner-declared target
details, filtered and retired scopes, and independent view lifecycle. It can
also read the native Chromium AT-SPI tree in an isolated X11 and D-Bus session
after requesting the computed text node. Record focus, exact inspection text,
and any computed or native accessibility tree readback at their observed scopes.
The inspector and workspace receivers both exercise optional list search.
They cover native typed input, exact selection, empty matches, reactivation
after clearing, filtering by the real diagram and disposal of the search field.
[HTML inspector selectors](TESTS_AND_VALIDATION.md#html-view-inspectors)

### Independent views and scientific output

For [R5](READING_PLAN.md#r5-in-the-library-and-hosts) under
[#80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80), use the
[staging commands below](#reading-a-contact-in-the-live-workspace)
through the site copy. Choose a new output directory for each run.
The current selectors include the interface checks. Run them once
in each host. Keep the Python readbacks separate from the 3D hosts
on a time-limited machine. The checks use the same scientific files.

```bash
export MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR="$work/drawings"
export MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/fragments"
npm run test:browser
python devtools/check_svg_chemistry.py "$work/drawings/drawings.json"
python -m devtools.check_interaction_svg "$work/fragments/drawings.json"
for journey in interface presence viewer
do
  node devtools/receive-system-catalogue.mjs "$work/site" \
    "$work/browser-$journey" "$work/inputs" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-$journey" \
    "$SABUESO" "$journey" "$work/inputs" --staged
  python -m "devtools.check_system_$journey" "$work/inputs" \
    "$work/browser-$journey" "$work/qt-$journey"
done
```

For the independent Card check use Sabueso
[583c1571](https://git.uibcdf.org/MolI/sabueso/commit/583c15719d8466c2aab4b7d4f9362d41b2c99d12)
in its editable Python environment. Check the [identities](evidence/embedding_20261228/receipt.json)
against the [shared inputs](WORKSPACE.md#shared-development-data-on-ixtlilton).
Run from a scratch copy for each reading mode. This host verifies
its pinned module and Viewer. The current workspace uses its own build.

```bash
inputs="$MOLI_DEV_DATA_ROOT/sabueso/local_data/explorer/visual-receiving-2026-12-01/inputs"
for mode in complete prepared
do
  card="$work/inputs-$mode"
  mkdir "$card"
  cp -R "$inputs/linked-1brs-deck.jsonl" "$inputs/bts_handoff_20261124.zip" \
    "$inputs/1tcd.pdb" "$inputs/linked-1brs-native-controls-v1" "$card/"
  extra=()
  if [ "$mode" = prepared ]; then
    extra=(--experimental-scope --model "$card/1tcd.pdb")
  fi
  XDG_DATA_HOME="$work/data-$mode" XDG_CONFIG_HOME="$work/config-$mode" \
    XDG_STATE_HOME="$work/state-$mode" \
    node "$SABUESO/devtools/deck_explorer_journey.mjs" --offscreen \
    --output "$work/card-$mode" --deck "$card/linked-1brs-deck.jsonl" \
    --sketcher-handoff "$card/bts_handoff_20261124.zip" \
    --linked-sketcher-handoff "$card/linked-1brs-native-controls-v1/site/sabueso-link.json" \
    --receive-linked-sketcher "${extra[@]}"
done
```

For [R6](READING_PLAN.md#unguided-review) stage the two named revisions
in disposable source directories with the same `--editor --systems --viewer`
flags and pinned Viewer. Use the current drivers for **both** builds.
Set `$app` to the staged directory and `$revision` to a unique name for
each. Verify the manifest against the receipt and copy the frozen
tasks once before running the following pair of checks per build.

```bash
shared="$MOLI_DEV_DATA_ROOT/molsyssketcher/local_data"
tasks=benchmark/reading-review-20261228
awk -v prefix="$tasks/" 'index($2,prefix)==1' devguide/shared-development-inputs.sha256 |
  (cd "$shared" && sha256sum --check --strict)
cp -R "$shared/$tasks" "$work/review"
```

```bash
node devtools/receive-system-catalogue.mjs "$app/molsyssketcher_desktop/site" \
  "$work/browser-review-$revision" "$work/review" review
node devtools/receive-desktop-draft.mjs "$app" "$work/qt-review-$revision" \
  "$SABUESO" review "$work/review" --staged
```

To reproduce the preparation, run
`python -m devtools.reading_review "$work/browser-interface" "$work/new-review"`
after the interface readback. The corresponding Qt files gave identical
results. A regenerated H5MSM can have another identity. Keep the frozen
files for the blind comparison. Opening JSON retains the original records
and starts without a host verification. Record human responses separately.

### Reading a contact in the live workspace

For [R1](READING_PLAN.md#r1-in-the-live-workspace),
[R2](READING_PLAN.md#r2-in-the-live-workspace),
[R3](READING_PLAN.md#r3-in-the-live-workspace) and
[R4](READING_PLAN.md#r4-in-the-live-workspace) under
[#80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80), use a fresh
`$work` directory, the pinned Node and npm, the S13 Python profile with
[MolSysViewer 0334ce2d](https://git.uibcdf.org/MolI/molsysviewer/commit/0334ce2d6177bc026c064301695519f1e1ed6096)
and the Sabueso driver at `$SABUESO`. Use one build for all checks.
The contact and focus journeys read the staged gallery. The detail journey also
uses the RDKit reading controls and an imported mapped SMILES.

```bash
export MOLI_DEV_DATA_ROOT="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
export MOLSYSSKETCHER_HISTORICAL_1BRS="$MOLI_DEV_DATA_ROOT/molsyssketcher/local_data/native/d49-20261203/barnase_barstar.h5msm"
npm run build:experiment
python -m devtools.system_catalogue_inputs "$work/inputs" --linked --interface
python -m devtools.rdkit_adapter.reading "$work/inputs/reading.json"
python desktop/build.py "$work/app" --stage-only --editor --systems --viewer
cp -R "$work/app/molsyssketcher_desktop/site" "$work/site"
for journey in contact focus detail comparison links interface locate
do
  node devtools/receive-system-catalogue.mjs "$work/site" \
    "$work/browser-$journey" "$work/inputs" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-$journey" \
    "$SABUESO" "$journey" "$work/inputs" --staged
done
cmp "$work/browser-contact/workspace.json" "$work/qt-contact/workspace.json"
cmp "$work/browser-focus/workspace.json" "$work/qt-focus/workspace.json"
for case in filtered water
do
  cmp "$work/browser-comparison/$case-before.json" "$work/qt-comparison/$case-before.json"
  cmp "$work/browser-comparison/$case-located.json" "$work/qt-comparison/$case-located.json"
done
for table in "$work/browser-interface/"*.csv
do
  cmp "$table" "$work/qt-interface/$(basename "$table")"
done
cmp "$work/browser-links/ionic.json" "$work/qt-links/ionic.json"
python -m devtools.check_system_structures --links "$work/inputs" \
  "$work/browser-links" "$work/qt-links"
python -m devtools.check_system_interface "$work/inputs" \
  "$work/browser-interface" "$work/qt-interface" --locate "$work/browser-locate" "$work/qt-locate"
node devtools/receive-workspace-navigation.mjs "$work/site" "$work/navigation"
node devtools/receive-workspace.mjs chromium "$work/site" "$work/browser-part" --participant-review
node devtools/receive-workspace.mjs qt "$work/site" "$work/qt-part" "$SABUESO" --participant-review
node devtools/receive-workspace-start.mjs "$work/site" "$work/browser-start"
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-start" "$SABUESO" start --staged
```

For [#86](https://git.uibcdf.org/MolI/molsyssketcher/issues/86), run
`focus`, `contact` and the browser navigation check. They use the
staged gallery and need no additional catalogue inputs. Compare each
host's `focus.json` with its `search.png` and `acceptor.png`. Coordinates
are CSS pixels from the top of the viewport. At 390 px the receiver
sets the root font size to 150%. This tests text enlargement separately
from browser zoom. The two values in `roleWidth` are the available
width and the natural width of a copy with the same options and style.
Keep the recorded first answers for R6 independent.

The comparison journey opens historical 1BRS and 4G0C from H5MSM. It
exercises the 48 hydrogen-bond roles on the two pages and the six roles
of one water bridge. Check `sizes.json` for the role and distance text
sizes and panel bounds at four desktop widths and two font sizes at
390 px. The height is 768 px. Width available for content excludes
the vertical scrollbar. Pin occurrence 15 at (860, 169) and the water
bridge at (36, 228) in drawing units. Pinning relative to the initial
layout produces different coordinates across font engines.
Each host compares the downloaded JSON bytes
and the full diagram SVG before and after locating a selection. Only
generated SVG identifiers are normalized. For the R3 baseline, stage
[bf67d176](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/bf67d1761e48fdd3c7036b2e40cd817152788191)
with the same inputs. Open both 1BRS pages and the 4G0C page.
Compare each parsed interaction snapshot against `first.json`, `last.json`
and `bridge.json` respectively in each interface directory. The filtered
and water downloads in the comparison directories retain the original
documents and also record a filter and a pin.
Parse the metadata in both `interaction-*-before.svg` files and their
`-located.svg` counterparts. Match each observation in
`inspection.observations` to the R3 inspection by native occurrence.
Only `visible` follows the new filter. Compare the SVG metadata across
hosts and record differences in figure bounds and route quality.

For the R3 comparison with R2, use the
[baseline sources](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/2a03dd37eaa9ec9aa0f729dfc83f875fef083079)
in a second clean stage with the same dependencies. At 1366 × 768 in
Chromium, open the workspace examples `1iep-bts`, `1iep-sti`, `1brs-arg`
and `1brs-asp` in this order on each fresh site. Save the molecular
`state.accepted.scene`, `state.annotations` and fitted SVG dimensions and
scale after each open. Compare the entire records. For BTS compare the
`[data-annotation-id="label-a"] rect` with the two line segments of
`bond:0` in drawing units. Check both strokes for intersection.

Compare the saved `before.json` and `after.json` in each detail
directory. Inspect the BTS label, its fallback in `key.svg` and the
presence of the selected atom in the crop. Repeat the independent
gallery in its own stage to check the shared renderer.

```bash
node --test tests/scene.test.mjs
python -m devtools.scientific_layer_example "$work/layers.json"
node devtools/stage-scientific-layers.mjs "$work/layer-site" "$work/layers.json"
node devtools/receive-scientific-layers.mjs chromium "$work/layer-site" "$work/layer-chromium"
node devtools/receive-scientific-layers.mjs qt "$work/layer-site" "$work/layer-qt" "$SABUESO" --offscreen
```

Compare the [R3 sizes](evidence/detail_20261228/receipt.json) and the
two `contact.json` files with the
[R1 baseline](evidence/contact_20261228/receipt.json) and the
[R2 controls](evidence/controls_20261228/receipt.json). Check the
reading and the transformed selection outline separately. On narrow
screens the receiver scrolls to the interaction pane. At 390 CSS px
it also repeats the measurement at 150% root font size. The Qt runs
use emulated viewport sizes. The participant review uses Sabueso Qt
and the other Qt journeys use the staged standalone application.
Repeat the [inspector browser checks](#locating-a-selection-in-either-view)
for library changes. The [manual example](WORKSPACE_DESIGN.md#read-a-contact)
is available independently of these automated checks.

For [#91](https://git.uibcdf.org/MolI/molsyssketcher/issues/91) repeat
the #90 journeys. Compare the two-edit path with the same gallery on
[d96376b8](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/d96376b863aaa08f40bb3001cfc7d599490f66a1).
Use the oxygen glyph and first bond midpoint in the draft. Count manual
validations after attaching N and after setting the bond to double.
Inspect `successive-1024.png` and `successive-390.png` from both hosts.
Check the refusal and correction after attaching N to carbon instead.
The HTTP draft journey delays a real double-bond reply until a subsequent
single-bond revision is ready. Compare the saved draft and the reopened
files and run the cycle readback below.

For [#90](https://git.uibcdf.org/MolI/molsyssketcher/issues/90) run
`focus`, `start`, the draft and cycle journeys below in both hosts.
The focus journey uses Shift+Tab from the atom field, the arrow keys
and Enter on the draft drawing. At 1024 × 640 and 390 × 700 it clicks
the midpoint of the first bond and its terminal carbon using the SVG
screen transform. Check the selected IDs, the visible actions, the
retired drawing and the single Undo after attaching nitrogen. Review
`bond-1024.png` and `atom-390.png` in each focus directory. The 390 px
case uses 150% root font size. Compare the draft files written by the
two hosts before and after reopening. Use the same gallery as in #89
to compare the number of actions needed before the first edit.

For [#89](https://git.uibcdf.org/MolI/molsyssketcher/issues/89) run
`focus`, `contact` and `start` in both hosts, then the draft and cycle
checks below. The focus journey edits ethanol by keyboard, compares
the validated drawing with the source and selects a bond in the original
inspector. The draft journey opens a selected oxygen and checks the
reset after discard. Only the HTTP receiver holds the source reply
to test cancellation and moving focus before completion.

To repeat the [pointer measurements](READING_PLAN.md#starting-a-molecular-draft),
stage [8aaec1d0](https://git.uibcdf.org/MolI/molsyssketcher/src/commit/8aaec1d044cf81b8b958b2b69fb708752f32fcd8)
and the current workspace with the same gallery. Use Chromium at
1366 × 768, 1024 × 640 and 390 × 700 CSS pixels with default text size.
Reload the empty page at each size. Click **Edit ethanol** and, on
8aaec1d0 only, **Edit molecule**. When atom options appear, record the
viewport bounds of `#draft-atom` and `#draft-validate`. Remove `atom:0`,
validate and measure `[data-draft-preview] svg` once the MolSysMT export
is enabled. Use two animation frames to settle each step and round
`getBoundingClientRect()` to whole pixels. Let clicks scroll their
own targets into view. Record focus before and after discarding.

For [#88](https://git.uibcdf.org/MolI/molsyssketcher/issues/88) run
`interface`, `contact` and `start` in both hosts, then the draft and
cycle journeys below. Run `devtools.check_system_interface` on the
interface directories as in the [S12 checks](#executable-selectors).
Compare every CSV across hosts. The interface journey compares
`toolbar-*.csv` with `filtered-*.csv` on the same page before changing
layout, follows Tab through the three interaction exports and returns
with Escape. Check the disabled exports at zero visible and the lack of
tables on evaluated empty and unevaluated pages. The cycle writer
visits all four file actions with Tab at 360 × 320 CSS pixels while
editing ethanol. Inspect `export-narrow.png` and `editing.png`.
Repeat the S14 exchange to check the save labels when a system page
joins an existing molecular draft and after discarding the draft.

For R2 and [#87](https://git.uibcdf.org/MolI/molsyssketcher/issues/87),
run the `start` checks above and the draft and cycle checks below.
Use **Open JSON** for sources and both kinds of draft. Reopen in a
fresh process for each host. Check the saved files, historical diagram
context and source-only label during editing. The draft journey also
tries the actual MolSysMT export in the picker after validation.
The start journey pads otherwise valid JSON with spaces to check the
two byte limits independently of the graph and text limits.
Also run the [S14 cross-host session checks](#executable-selectors)
with each reader using the other writer's directory. The verifier runs
below use a stage without the editor. The two synthetic draft declarations
check the unavailable-editor message while the verified pair stays open.

```bash
node devtools/receive-workspace-history.mjs "$work/site" "$work/history"
node devtools/receive-workspace-draft.mjs chromium "$work/site" "$work/browser-draft"
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-draft" "$SABUESO" --staged
node devtools/receive-workspace-cycle.mjs "$work/site" "$work/browser-cycle"
mkdir "$work/qt-cycle"
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-cycle/write" "$SABUESO" write --staged
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-cycle/reopen" "$SABUESO" reopen "$work/qt-cycle/write" --staged
cmp "$work/browser-draft/molecular-draft.json" "$work/qt-draft/molecular-draft.json"
cmp "$work/browser-cycle/write/molecular-draft.json" "$work/browser-cycle/reopen/molecular-draft.json"
cmp "$work/browser-cycle/write/molecular-draft.json" "$work/qt-cycle/write/molecular-draft.json"
cmp "$work/browser-cycle/reopen/molecular-draft.json" "$work/qt-cycle/reopen/molecular-draft.json"
python -m devtools.check_workspace_cycle "$work/site/samples.json" "$work/browser-cycle"
python -m devtools.check_workspace_cycle "$work/site/samples.json" "$work/qt-cycle"
node devtools/stage-workspace.mjs "$work/plain" --snapshots "$work/site/samples.json"
node devtools/receive-system-catalogue.mjs "$work/plain" "$work/no-host"
python desktop/build.py "$work/verify" --stage-only --verify-quantities
cp -R "$work/verify/molsyssketcher_desktop/site" "$work/verified"
python -m devtools.check_workspace_cycle "$work/site/samples.json" "$work/incompatible.json" --incompatible
node devtools/receive-workspace-providers.mjs chromium "$work/verified" \
  "$work/browser-verify" "$SABUESO" "$work/incompatible.json"
node devtools/receive-desktop-draft.mjs "$work/verify" "$work/qt-verify" \
  "$SABUESO" verify "$work/incompatible.json" --staged
```

The above comparisons use shared sources. In `start`, each host imports
`CCO` separately. Check each draft against its own `molecular.json` as
the receiver does. The two preparations have distinct generation IDs.
For each of the four reopened figures, compare the whitespace-normalized
SVG text, titles and descriptions. Compare the parsed metadata separately.
Report differences in figure bounds and routing scores independently
from differences in the scientific data.

In `contact`, each menu must sit below its button at 1366 CSS px and at
390 CSS px with enlarged text. Check the first Tab stop, Escape, focus
return and the original selection, cameras and reading position.
In the participant runs, compare `temporaryDiagram` before the visit,
during it and after the refused file. These are document coordinates.

To check the shortcuts in a site without Python, reuse the entire
`samples.json`, then restrict it to the three required snapshots and
repeat with just one additional comparison. Each visible shortcut must
open the corresponding pair and set the same choice in **Examples**.

```bash
for kind in all basic partial
do
  samples="$work/site/samples.json"
  if [ "$kind" != all ]; then
    python -B - "$samples" "$kind" <<'PY' > "$work/$kind.json"
import json, sys
from pathlib import Path
pairs = json.loads(Path(sys.argv[1]).read_bytes())
keys = ["interface", "ligand", "historical"]
if sys.argv[2] == "partial":
    keys.append("1iep-sti")
print(json.dumps({key: pairs[key] for key in keys}))
PY
    samples="$work/$kind.json"
  fi
  node devtools/stage-workspace.mjs "$work/plain-$kind" --snapshots "$samples"
  node devtools/receive-system-catalogue.mjs "$work/plain-$kind" "$work/shortcuts-$kind"
done
```

For **Save session** and **Open JSON**, repeat the four S14 writer and
reader commands and `devtools.check_system_session` in
[Executable selectors](#executable-selectors). Use the same R2 stage
at `$work/app` and `$work/site` for those commands. Each reader takes
the other host's writer directory.

### Locating a selection in either view

For [#75](https://git.uibcdf.org/MolI/molsyssketcher/issues/75), reuse the
S12 inputs generated with `--interface --linked` in `$work/controls`.
Use a fresh staging directory with both RDKit and the H5MSM reader.
Point `$SABUESO` at the local checkout providing the Qt driver.

```bash
npm run build
MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR="$work/molecule-browser" \
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/diagram-browser" \
node --test --test-concurrency=1 --test-name-pattern='inspector search|locating|crowded native' \
  tests/browser/svg.browser.mjs tests/browser/interactions.browser.mjs
python desktop/build.py "$work/locator" --stage-only --systems --editor
site="$work/locator/molsyssketcher_desktop/site"
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-locate" "$work/controls" locate
node devtools/receive-desktop-draft.mjs "$work/locator" "$work/qt-locate" \
  "$SABUESO" locate "$work/controls" --staged
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-interface" "$work/controls" interface
node devtools/receive-desktop-draft.mjs "$work/locator" "$work/qt-interface" \
  "$SABUESO" interface "$work/controls" --staged
python -m devtools.check_system_interface "$work/controls" \
  "$work/browser-interface" "$work/qt-interface" --locate "$work/browser-locate" "$work/qt-locate"
```

The receivers retain original downloads in their own output directories.
Within each host compare each complete figure before and after locating.
Normalize the fresh SVG ID prefixes and their references together. Preserve
all source IDs, measurements, leg identities, visible labels and paths.
The last command checks each pair against the original map declarations
and an independently verified first page of historical 1BRS.
Check the [executed profile](TESTS_AND_VALIDATION.md#locating-a-selection-in-either-view)
separately from human review.

### Searching by atom index or ID

For [#76](https://git.uibcdf.org/MolI/molsyssketcher/issues/76), use
the same stage, controls and checks above. Add the molecular selections
with their own output directories.

```bash
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-molecules" "$work/controls" molecules
node devtools/receive-desktop-draft.mjs "$work/locator" "$work/qt-molecules" \
  "$SABUESO" molecules "$work/controls" --staged
python -m devtools.check_system_molecules "$work/controls" \
  "$work/browser-molecules" "$work/qt-molecules"
```

The molecular receiver checks both meanings of 2896 before and after
reopening ASP D39. The interface receiver checks one member against the
entire role. For a narrow layout, open the two snapshots from the pinned
ionic review session in a 390 × 844 browser viewport. Use the
[keyboard steps](SYSTEMS_PROFILE.md#find-an-atom-by-index-or-id).
Repeat at 1366 × 850 and verify that the same atom is selected.

### Molecular import and directed bonds

For directed dative receiving use `tests/documents.test.mjs`,
`tests/scene.test.mjs` and `tests/interaction-diagram.test.mjs`.
The source boundary uses `devtools/tests/test_molecular_import.py`
through pytest-receptor. The import example receiver and
`devtools.check_svg_chemistry --import` receive actual geometry in
Chromium and Sabueso Qt.
[Dative receiving profile](RDKIT_PROVIDER.md#directed-dative-import-controls)

For explicit unknown double stereochemistry, the same provider selector,
`tests/molecular-import.test.mjs` and `tests/scene.test.mjs` cover the
semantic and output contracts. Generate the host inputs with `--stereo-interface`
and use the `stereo-interface` owner-export readback for nested chemistry and the
sealed MolSysMT distance. [Profile](RDKIT_PROVIDER.md#explicitly-unknown-double-bond-stereochemistry)

For the finite I1.3 vocabulary, generate `devtools.molsysmt_adapter.diagram_corpus`
with `--include-ionic`, stage it through `devtools/stage-interaction-example.mjs`
and run `devtools/receive-interaction-topology.mjs` in both hosts. Follow with
`devtools.check_owner_exports topology` on the actual corpus and each evidence
directory. [Participant inventory](INTERACTION_TOPOLOGY_PROFILE.md#native-participant-inventory-in-both-hosts)

For peptide chemistry and two-sided contacts use `tests/interaction-peptide.test.mjs`
and `devtools/molsysmt_adapter/tests/test_peptide_interface.py` through
pytest-receptor. The shared `devtools/receive-peptide-interface.mjs` receiver
exercises both views, trusted selection, the historical source-only state,
native pagination, Save/Open and complete SVG. The `peptide` profile in
`devtools.check_owner_exports` verifies the native seals and painted chemistry.
[Peptide receiving](PEPTIDE_INTERFACE_PROFILE.md)

The participant correspondence selector is `tests/interaction-link.test.mjs`.
The linked profile uses `devtools/receive-linked-browser.mjs` and
`devtools/receive-linked-qt.mjs` to exercise the live MolSysViewer canvas,
owner source-group input, focus and generation-bound reverse navigation.
Both visual examples can stage from `MOLSYSSKETCHER_INSTALLED_PREFIX`; the
`tests/handoff-assets.test.mjs` guard covers installed byte preservation and
refusal of a modified module. The installed Node receiver separately loads the
two prepared controls through the exact Conda resource prefix.
[Linked and installed receiving](LINKED_VIEW_PROFILE.md)

The versioned recipe runs the producer test from the built Conda archive.
Independent installation receives both Chromium and Qt examples from its
manifest-checked prefix. The molecular browser selector is
`devtools/receive-molecular-example-browser.mjs`. [Recipe evidence](evidence/conda_recipe_20261124.json)

The typography and molecular reading selector is
`devtools/receive-molecular-reading.mjs`, exercised in both Chromium and Sabueso
Qt with inputs from `python -m devtools.rdkit_adapter.reading`. The selector
records computed AX nodes, live-region status, host event delivery, measured
label bounds and native drawing captures. [Molecular reading profile](MOLECULAR_SVG_PROFILE.md#molecular-inspection-and-host-events)

Molecular import uses `tests/molecular-import.test.mjs` for exact schema and
correspondence and `devtools/tests/test_molecular_import.py` through
pytest-receptor for native parsing and export. The shared
`devtools/receive-molecular-import.mjs` selector uses the actual bounded
loopback provider in Chromium and Qt. Receive both geometry captures with
`python -m devtools.check_svg_chemistry <drawings.json> --import`.
[Source import profile](RDKIT_PROVIDER.md#molecular-source-import-and-export)

The molecular file schema is covered in `tests/atom-layer.test.mjs`.
`devtools/receive-molecular-files.mjs` receives file Open, downloads, the view
camera and independent native state in Chromium and Qt. The native selector is
`python -m devtools.check_svg_chemistry <drawings.json> --figure`.
[Files and figure profile](MOLECULAR_SVG_PROFILE.md#molecular-files-and-complete-figures)

The 1IEP profile uses `devtools/molsysmt_adapter/tests/test_ligand_contacts.py`
through pytest-receptor and the fixed local BindingMT reference bytes.
`devtools/receive-ligand-contact.mjs` receives the native pages and figures
in Chromium and Qt. Send the captured ligand fragments through
`python -m devtools.check_svg_chemistry <drawings.json> --ligand-contact`.
[Public ligand contact profile](PUBLIC_LIGAND_CONTACT_PROFILE.md)

The optional `--observed-features` input uses the same 1IEP selector and
receiver. Pytest-receptor exercises the native PharmacophoreMT payload,
PyUnitWizard geometry, exact source axis and built public snapshot admission.
The staged browser/Qt route also checks feature markers, visible coverage,
failed feature-file Open and complete figure metadata.
[Observed feature profile](PUBLIC_LIGAND_CONTACT_PROFILE.md#observed-ligand-pharmacophore)

The `--reference-hypothesis` generator option adds native model and angular
criteria receiving under the same 1IEP selectors. The pytest-receptor route
repeats owner geometry and units under a picometer/femtosecond/radian host
policy. Use `python -m devtools.check_svg_chemistry <drawings.json> --reference-hypothesis`
for the complete hypothesis SVG and reopened ligand chemistry.
[Reference hypothesis profile](PUBLIC_LIGAND_CONTACT_PROFILE.md#reference-ligand-hypothesis-and-tolerances)

The BindingMT surface selector is
`devtools/molsysmt_adapter/tests/test_interface_surface.py` through
pytest-receptor. It uses the pinned four-ion input from the sibling BindingMT
checkout. `devtools/receive-interface-surface.mjs` receives the calibrated
views, zero, wrong-frame refusal, file Open and complete figure.
[Interface surface profile](INTERFACE_SURFACE_PROFILE.md)

Add `--nonbonded-energy` to the optional four-ion generator for the separate
MolSysMT/OpenMM energetic profile. The same pytest-receptor selector receives
direct owner model readback and the alternate kcal/mol policy. The Chromium
and Qt selector also receives the long-range result, exact excluded zero,
saved energy page and complete figure.
[Nonbonded potential profile](INTERFACE_SURFACE_PROFILE.md#cross-set-nonbonded-potential)

Run `python -m devtools.check_owner_exports <profile> <staged-inputs.json> <exports>`
after receiving the browser downloads. The `surface` selector expects both
the contact/surface and optional energy controls. The `ligand` selector
expects the reference hypothesis. The `molecular` selector uses the scientific
mass inputs and Molecular Files receiver. The command verifies the saved
owner text with BindingMT and PyUnitWizard as applicable.
[Exact owner JSON contract](INTERACTION_SNAPSHOT_PROFILE.md#exact-owner-quantity-json)

The optional `--cartesian-projection` input adds a declared physical plot
to the surface selector. The same receive command checks source-frame
updates and the plotted common scale. Native tests independently verify
rotation, coordinates and owner seals after a nondefault unit policy.
[Physical projection](INTERFACE_SURFACE_PROFILE.md#physical-cartesian-projection)

The `--native-hydrogen-bonds` ligand generator adds the separate 1IEP
Baker–Hubbard queries to the same file and host selectors. The classified
owner-export selector verifies actual downloaded quantity records. Use
`--native-hydrogen-bonds` on the drawing oracle for this receiving run.
[Native hydrogen-bond profile](PUBLIC_LIGAND_CONTACT_PROFILE.md#native-bakerhubbard-hydrogen-bonds)

The source-summary selector is `tests/interaction-source-summary.test.mjs`. Fresh
real-interface geometry/unit receiving uses
`devtools/molsysmt_adapter/tests/test_real_interface.py` through pytest-receptor;
its source-only panels have no chemical drawings. Native input/lifetime receiving
uses `devtools/receive-real-interface-qt.mjs`. See
[the declared real-interface profile](REAL_INTERFACE_PROFILE.md) for assumptions
and the provider-owned chemistry gap.

The shared camera selector is `tests/interaction-navigation.test.mjs`. Actual
input/lifetime and both-view regression stay in the molecular/interaction browser
selectors. Current Qt operations are `receive-molecular-example-qt.mjs` and
`receive-interaction-example-qt.mjs`; the latter's 26 native fragment drawings use
the explicit `qt-navigation` oracle profile. See
[the navigation contract](INTERACTION_NAVIGATION_PROFILE.md) for exact scope.

The current test command imports the built public ESM module and runs named
tests in one process. This explicit Node runner mode exposes individual test
counts in the local environment. Preserve its native exit status and failure
evidence. Tests exercise independent instance ownership without relying on
separate test-file processes. Python tests use pytest-receptor when introduced.

Run `npm run check` for strict types/compiler code checks, formatting, all
contract tests and local Markdown link/anchor/task-ledger consistency.
`npm run pack:check` builds and installs a tarball offline into a task-owned
temporary consumer, verifies public imports and declarations, then removes it.
`npm run example` executes the supplied-data journey. These checks do not
qualify chemistry, rendering, browser, Qt or a published package.

`npm run pack:conda:check` receives the proposed installed asset-prefix layout,
relocation, version/digests and imports. Conda distribution, canonical X.Y.Z
versions and a draft generic-resource recipe are recorded; no Conda archive
or public channel is qualified by that layout check.

For the finite molecular browser boundary use `npm run test:browser` with
Playwright's installed Chromium, or an explicit `MOLSYSSKETCHER_BROWSER_EXECUTABLE`.
Preserve its native Node exit status. Receive extracted DOM bond geometry using
`python devtools/check_svg_chemistry.py <evidence-directory>/drawings.json` in
the provisioned native RDKit environment. Browser evidence, the native chemical
oracle and graphical review have different scopes; none qualifies Qt or the
complete primary views. See [the profile](MOLECULAR_SVG_PROFILE.md).

The internal editor selector is `devtools/editor_experiment/session.test.mjs`,
compiled/type-checked and run by `npm run test:experiment`. `npm run check`
includes that runner. Native controls live in `devtools/tests/test_editor_experiment.py`
and use pytest-receptor; browser receiving stays in `tests/browser/svg.browser.mjs`.
The internal topology handoff uses
`devtools/molsysmt_adapter/tests/test_validated_draft.py` with pytest-receptor.
These selectors exercise the developer experiment tracked in
[Forgejo #11](https://git.uibcdf.org/MolI/molsyssketcher/issues/11).

The production draft handoff uses the Chromium and Qt workspace draft
receivers and the installed desktop draft receiver. Pass their downloaded
`validated-molecular-draft.json` to
`python -m devtools.molsysmt_adapter.receive_draft` with a fresh H5MSM path.
The native selector
`devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py` checks
source and graph correspondence, chemical refusal, native labels, zero
structures and preservation of an existing output.
[Production handoff](EDITOR.md#hand-a-validated-draft-to-molsysmt)

The first MolSysMT source-provider selector is
`devtools/molsysmt_adapter/tests/test_projection.py`, using pytest-receptor via
`npm run test:interactions`. Its recorded native pages cross
`tests/interaction-page.test.mjs`; Python also sends freshly calculated pages to
the built public Node module. CI builds the exact native provider source and
retains its runtime/binary identity separately. See the
[native profile](MOLSYSMT_INTERACTIONS_PROFILE.md); this receives inspection,
not interaction drawings, a published provider pair or Qt.

The I1.3 selectors are `tests/interaction-topology.test.mjs` and
`devtools/molsysmt_adapter/tests/test_participants.py`. The latter uses the same
pytest-receptor command/CI native source build. Fresh native participant pages
cross the built public topology API; these are analytical membership controls,
not graphical interaction evidence. See the
[topology profile](INTERACTION_TOPOLOGY_PROFILE.md).

The first interaction SVG selectors are `tests/interaction-diagram.test.mjs`,
`tests/browser/interactions.browser.mjs` and
`devtools/molsysmt_adapter/tests/test_diagrams.py`. Browser drawing evidence is
received by `python -m devtools.check_interaction_svg <path>/drawings.json`,
reusing the established RDKit primitive oracle. CI runs both stored diagrams and
fresh diagrams generated after the exact native provider build. See the
[SVG profile](INTERACTION_SVG_PROFILE.md) for their independent finite scopes.

## Running the system checks on a connected display

Use an available graphical session dedicated to the test. The receivers
drive their own window and file dialogs. They leave the display service
under the operator's control. Append `--desktop` to either
[S11 receiver](#executable-selectors). The Qt receiver uses X11 with
the same rendering settings as its offscreen checks. The Chromium
receiver uses the existing desktop and the browser window's viewport.

For a task-limited machine, Chromium also accepts `--single-process`
with `--desktop`. Use this diagnostic only with trusted local test
files. Its receipt records `singleProcess: true` for the requested
mode. Include any helper processes in resource accounting. Keep its
measurements separate from ordinary browser timings. Repeat the S11
checks one at a time in fresh bounded units with these arguments.

```bash
node devtools/receive-system-catalogue.mjs "$work/structure-site" \
  "$work/chrome-display" "$work/inputs" presence --desktop --single-process
node devtools/receive-desktop-draft.mjs "$work/current" "$work/qt-display" \
  "$SABUESO" presence "$work/inputs" --staged --desktop
python -m devtools.check_system_presence "$work/inputs" \
  "$work/chrome-display" "$work/qt-display"
```

The default runs stay headless in Chromium and offscreen in Qt.
Automated input on a physical display does not complete S16 or W14.

### Measurement verification on both hosts

Run [S09, S10 and S12](#executable-selectors) with the display arguments
above and a single input directory generated with `--linked --interface`.
Run the two strict hosts separately with the same Python environment.
The strict test changes the D–H–A angle unit on the 1IEP page to a bare
ratio. Separate controls change only the angular cutoff, the 1BRS ionic
cutoff or its unit. The range control sets a distance to 2⁵³ with the
original record intact. Both a diagram and a workspace must fail. Check the
specific advice and both retained selections. The same checks can run
without the display arguments for local software rendering.

```bash
python -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_measurements.py \
  devtools/molsysmt_adapter/tests/test_participants.py \
  devtools/molsysmt_adapter/tests/test_projection.py \
  devtools/molsysmt_adapter/tests/test_system_inventory.py \
  devtools/molsysmt_adapter/tests/test_system_attachment.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py \
  devtools/molsysmt_adapter/tests/test_real_interface.py \
  devtools/molsysmt_adapter/tests/test_investigation.py
python desktop/build.py "$work/strict" --stage-only --verify-quantities
site="$work/strict/molsyssketcher_desktop/site"
python -m devtools.check_workspace_cycle "$site/samples.json" "$work/incompatible.json" --incompatible
node devtools/receive-workspace-providers.mjs chromium "$site" "$work/browser-verify" \
  "$SABUESO" "$work/incompatible.json" --desktop --single-process
node devtools/receive-desktop-draft.mjs "$work/strict" "$work/qt-verify" "$SABUESO" \
  verify "$work/incompatible.json" --staged --desktop
cmp "$work/browser-verify/verified.workspace.json" "$work/qt-verify/verified.workspace.json"
python - "$site/samples.json" "$work" <<'PY'
import sys
from pathlib import Path
import pyunitwizard as puw
from devtools.check_owner_exports import _page, _read

samples, work = map(Path, sys.argv[1:])
original = _read(samples)["1brs-bts"]["interaction"]["document"]
for units in (["nm", "ps"], ["pm", "fs"]):
    with puw.context(default_form="pint", default_parser="pint", standard_units=units):
        for host in ("browser-verify", "qt-verify"):
            _page(_read(work / host / "verified.workspace.json")["interaction"], original)
        _page(_read(work / "qt-verify/verified.svg"), original)
PY
```

To [compare integer conversions](TESTS_AND_VALIDATION.md#integer-lengths-and-the-exact-range-of-measurements),
set `PUW_SOURCE` to a local PyUnitWizard repository with the revisions in
the [receipt](evidence/integer_lengths_20261228.json). Run this subshell
once per revision in a fresh temporary directory under `$work`. The
same interpreter must load the selected module in isolated mode for the
worker. Use the source revision and import path to identify it, since
the installed distribution metadata can still describe the shared copy.

```bash
(
  set -eu -o pipefail
  prefix="$work/units-$revision"
  python -m venv --system-site-packages --without-pip "$prefix"
  export VIRTUAL_ENV="$prefix" PATH="$prefix/bin:$PATH"
  site=$(python -c 'import sysconfig; print(sysconfig.get_path("purelib"))')
  git -C "$PUW_SOURCE" archive "$revision" pyunitwizard | tar -x -C "$site"
  python -I -B -c 'import pathlib, sys, pyunitwizard as p; assert pathlib.Path(p.__file__).is_relative_to(sys.prefix)'
  python -B -m pytest --receptor=llm -p no:cacheprovider \
    devtools/molsysmt_adapter/tests/test_measurements.py
  if git -C "$PUW_SOURCE" grep -q 'def test_integer_length_arrays_round_once' "$revision" -- tests/pint/test_length_rounding.py; then
    git -C "$PUW_SOURCE" archive "$revision" tests/pint/test_length_rounding.py | tar -x -C "$prefix"
    python -B -m pytest --receptor=llm -p no:cacheprovider \
      "$prefix/tests/pint/test_length_rounding.py::test_integer_length_arrays_round_once"
  fi
)
```

For the old and latest readers run the strict commands above inside
the corresponding subshell with separate output paths. Omit `--desktop`
and `--single-process` for the headless and offscreen profiles. Compare
the four verified workspace files byte for byte. The independent reader
guard runs with `node --test tests/interaction-page.test.mjs` after a build.

### Opening files with repeated fields

For [#72](https://git.uibcdf.org/MolI/molsyssketcher/issues/72) use a fresh
work directory and the pinned toolchain. Build the public module first.
Run the [strict checks](#measurement-verification-on-both-hosts) without
`--desktop` or `--single-process`, then the `session-order` pair under
[S14](#executable-selectors). The strict receiver writes a screenshot
of the first refusal in Chromium. Supply raw files, since parsing and
stringifying them first would remove the repeated names.

```bash
node --test --test-isolation=none tests/json.test.mjs tests/interaction-page.test.mjs
MOLSYSSKETCHER_INTERACTION_EVIDENCE_DIR="$work/gallery" node --test \
  --test-isolation=none --test-name-pattern="gallery saves and reopens native diagram files" \
  tests/browser/interactions.browser.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_measurements.py \
  devtools/molsysmt_adapter/tests/test_projection.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py \
  devtools/molsysmt_adapter/tests/test_validated_draft.py \
  devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py
python desktop/build.py "$work/start" --stage-only --editor --systems
node devtools/receive-workspace-start.mjs "$work/start/molsyssketcher_desktop/site" \
  "$work/browser-start"
node devtools/receive-desktop-draft.mjs "$work/start" "$work/qt-start" "$SABUESO" start --staged
```

## Verify the contact round trip

Use the [contact list setup](#verify-the-contact-list-and-printed-roles)
through the desktop stage. Use a fresh output directory for each host.
Run the [notes and cross-host checks](#verify-contact-notes) on the same
stage. Keep the frozen laboratory kit outside this run.

```bash
for journey in round-trip contact focus
do
  node devtools/receive-system-catalogue.mjs "$site" "$work/browser-$journey" "$work/controls" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-$journey" "$SABUESO" "$journey" "$work/controls" --staged
done
```

Start from the focused 1IEP shortcut. Use three Down keys on the native
picker in both routes. The pointer route clicks the shortcut, follow
and return actions. The keyboard route uses Tab and Enter. The driver
records elapsed time and the sum of absolute changes in page position
at four stops. Inspect `round-trip.json` for 1366 and 390 CSS pixels
and 150% text at 390. The [receipt](evidence/contact_round_trip_20270101.json)
includes the earlier 0.3.0 measurements. Its pointer baseline used a
focus assist when the shortcut left the picker outside the viewport.

Check that returning to the same role sends no extra selection and
keeps the measurement, unit and verification status visible. Exercise
off-screen camera restoration, compact and expanded views, a pinned
visit, stale actions and both ionic groups. The mediated control uses
two roles on the same water oxygen. Verify that the selected leg stays
exact. For filtered notes, check the original native data and the text
of visible and hidden entries after the round trip.
For the mapped route repeat the [S10 controls](#executable-selectors)
with `--linked`, the same stage and fresh inputs. Check all five
native pages and the ionic workspace under both Pint unit policies.

## Verify contact notes

Use the [contact list setup](#verify-the-contact-list-and-printed-roles)
through the staging command. Use the same `$site`, `$work/app`,
`$work/controls` and `$SABUESO` with fresh output directories.

```bash
node --test --test-isolation=none tests/interaction-filter.test.mjs tests/interaction-source-summary.test.mjs \
  tests/workspace.test.mjs tests/workspace-draft.test.mjs tests/system-catalogue.test.mjs
python -B -m devtools.rdkit_adapter.reading "$work/controls/reading.json"
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-notes" "$work/controls" notes
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-notes" "$SABUESO" notes "$work/controls" --staged
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-open" "$work/qt-notes" notes-open
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-open" "$SABUESO" notes-open "$work/browser-notes" --staged
for host in browser qt
do
  python -B -m devtools.check_owner_exports notes "$site/samples.json" "$work/$host-notes"
done
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-annotations" "$work/controls" annotations
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-annotations" "$SABUESO" annotations "$work/controls" --staged
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-annotations-open" "$work/qt-annotations" annotations-open
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-annotations-open" "$SABUESO" annotations-open "$work/browser-annotations" --staged
for host in browser qt
do
  python -B -m devtools.check_owner_exports annotations "$site/samples.json" "$work/$host-annotations"
done
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_measurements.py devtools/molsysmt_adapter/tests/test_system_inventory.py \
  devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py -k recorda
```

The native controls reject foreign scopes, invalid participant positions
and duplicate notes. The two hosts check keyboard editing, narrow layout,
filtering, cancellation, historical draft context and an H5MSM session.
Each fresh process opens the other host's diagram, workspace and draft.
The reader checks both printed figures and the original quantities for
1IEP and the ethanol draft. Compare the visible captions with the
retained notes in metadata. The [original receipt](evidence/contact_notes_20270101.json)
covers the earlier development format. The [annotation integrity receipt](evidence/annotation_integrity_20270101.json)
covers schema 7. Check the ordered ring atoms, all mediated participants
and periodic images. Exchange entries 2 and 5 in the saved 1IEP
participant array and verify refusal, then repeat with a schema 6 file.
Check selection, history and visibility after each refusal. Exercise an
unfinished label on a pinned visit and a hidden role note. Confirm the
save diagnostics and the continued availability of the original text.

## Verify the contact list and printed roles

Use the [measurement readers](WORKSPACE.md#measurement-readers), pinned
Node and npm and an empty absolute directory in `$work`. Set `$SABUESO`
to the local checkout supplying the Qt driver. Use the historical
1BRS file from the [shared register](WORKSPACE.md#shared-development-data-on-ixtlilton).

```bash
export MOLI_DEV_DATA_ROOT="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
export MOLSYSSKETCHER_HISTORICAL_1BRS="$MOLI_DEV_DATA_ROOT/molsyssketcher/local_data/native/d49-20261203/barnase_barstar.h5msm"
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
export MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome
npm run build:experiment
python -B -m devtools.system_catalogue_inputs "$work/controls" --interface
python -B desktop/build.py "$work/app" --stage-only --editor --systems
site="$work/app/molsyssketcher_desktop/site"
for journey in contacts interface
do
  node devtools/receive-system-catalogue.mjs "$site" "$work/browser-$journey" "$work/controls" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-$journey" "$SABUESO" "$journey" "$work/controls" --staged
done
for host in browser qt
do
  python -B -m devtools.check_owner_exports contacts "$site/samples.json" "$work/$host-contacts"
done
python -B -m devtools.check_system_interface "$work/controls" "$work/browser-interface" "$work/qt-interface"
```

The first journey checks search, keyboard movement, reveal, undo, stale
controls and reopening with a filtered 1IEP page. The second checks
native pages including empty and unevaluated structures. The independent
readers resolve visible roles from the native relation catalogue and
participant offsets. Check the original unit, atom position and mapping,
including the same oxygen in both legs of 4G0C. For a negative control
change one printed role, atom position or deposited index in a disposable
copy. The corresponding reader must reject the copy.

## Verify a molecular property table and annotated figure

Use the [measurement readers](WORKSPACE.md#measurement-readers), pinned
Node and npm, and a fresh absolute scratch directory in `$work`.
Point `$SABUESO` at the checkout providing the standalone Qt probe.
The technical run uses the guided BTS inputs in the desktop stage.
Use a new destination for every journey.

```bash
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
export MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome
npm run build:experiment
node --test --test-isolation=none tests/atom-layer.test.mjs tests/workspace-exports.test.mjs \
  tests/workspace.test.mjs tests/workspace-draft.test.mjs tests/system-presence.test.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider devtools/tests/test_atom_mass.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py::test_desktop_admits_the_optional_viewer_only_as_a_complete_matching_set
python -B desktop/build.py "$work/full" --stage-only --editor --systems
python -B desktop/build.py "$work/plain" --stage-only
mkdir "$work/inputs"
python -B -m devtools.rdkit_adapter.reading "$work/inputs/reading.json"
for stage in full plain
do
  cp -R "$work/$stage/molsyssketcher_desktop/site" "$work/site-$stage"
done
for journey in annotations detail
do
  node devtools/receive-system-catalogue.mjs "$work/site-full" \
    "$work/browser-$journey" "$work/inputs" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/full" "$work/qt-$journey" \
    "$SABUESO" "$journey" "$work/inputs" --staged
done
for host in browser qt
do
  python -B -m devtools.check_owner_exports annotations "$work/site-full/samples.json" \
    "$work/$host-annotations"
done
for stage in full plain
do
  node devtools/receive-system-catalogue.mjs "$work/site-$stage" \
    "$work/browser-open-$stage" "$work/qt-annotations" annotations-open
  node devtools/receive-desktop-draft.mjs "$work/$stage" "$work/qt-open-$stage" \
    "$SABUESO" annotations-open "$work/browser-annotations" --staged
done
node devtools/receive-workspace-start.mjs "$work/site-full" "$work/browser-start"
node devtools/receive-desktop-draft.mjs "$work/full" "$work/qt-start" \
  "$SABUESO" start "$work/inputs" --staged
node devtools/receive-desktop-draft.mjs "$work/full" "$work/qt-start-repeat" \
  "$SABUESO" start "$work/inputs" --staged
node --test --test-isolation=none --test-name-pattern='a canceled Qt job' \
  tests/system-catalogue.test.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_worker.py \
  -k 'qt_reader_and_refresh_share_one_worker or qt_parent_reclaims_private_staging'
```

The [Qt reload check](https://git.uibcdf.org/MolI/molsyssketcher/issues/105)
captures a native acknowledgement on each side of a reload. It delivers
the first response while the second call is pending, then delivers the
second twice. Require the new call to complete exactly once with its own
reply. Treat any uncaught page exception as a failure even if all named
checks pass. Use the current receiver against the earlier desktop stage
at `227c1c4` to reproduce the retired reply completing the new call.

The [property checks](https://git.uibcdf.org/MolI/molsyssketcher/issues/102)
cover complete, filtered, empty and all-missing lists. The native tests
include partial coverage, categories, exact matches, spreadsheet escaping
and bounded output. The [mark checks](https://git.uibcdf.org/MolI/molsyssketcher/issues/103)
include an oversized label, a bad anchor, cancellation, pinned return,
separate chemical undo and a new history after replacement. The arrow
check measures the signed distance from both double-bond strokes in
the live drawing and the exported figure. A blocked route keeps a
locatable tip and a legend entry.

The [cross-host check](https://git.uibcdf.org/MolI/molsyssketcher/issues/104)
uses the other process's JSON files and compares the complete table.
The plain stage has no chemistry editor. The full stage also reopens the
annotated ethanol draft. The Python reader compares the four CSV downloads,
both SVG metadata blocks, the independent 1IEP records and all 17 reference
masses with the staged originals. Check numeric values against the sealed
record for this exact BTS fixture. General display text can be rounded.
For negative controls, work on a disposable copy of the outputs. Change
one value, unit, reason, display ID or SVG anchor at a time. Require a
nonzero reader exit and restore the original before the next check.

## Verify a structure comparison

Use the [measurement readers](WORKSPACE.md#measurement-readers), pinned
Node and npm, and a fresh absolute scratch directory in `$work`.
Set `$SABUESO` to the Sabueso checkout that supplies the Qt probe.
The comparison uses an editor and systems stage in both hosts.

```bash
export MOLI_DEV_DATA_ROOT="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}"
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
export MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome
npm run build
node --test --test-isolation=none tests/interaction-investigation.test.mjs \
  tests/system-catalogue.test.mjs tests/workspace-exports.test.mjs tests/system-presence.test.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_system_inventory.py \
  -k 'temporal_presence_and_pages or presence_subset or live_presence_preserves or structure_pages_require'
python -B -m devtools.system_catalogue_inputs "$work/inputs" --linked --interface
python -B desktop/build.py "$work/app" --editor --systems --stage-only
cp -R "$work/app/molsyssketcher_desktop/site" "$work/site"
for journey in pairs links
do
  node devtools/receive-system-catalogue.mjs "$work/site" \
    "$work/browser-$journey" "$work/inputs" "$journey"
  node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-$journey" \
    "$SABUESO" "$journey" "$work/inputs" --staged
done
python -B -m devtools.check_system_pairs "$work/inputs" \
  "$work/browser-pairs" "$work/qt-pairs"
python -B -m devtools.check_system_structures --links "$work/inputs" \
  "$work/browser-links" "$work/qt-links"
```

- [#99](https://git.uibcdf.org/MolI/molsyssketcher/issues/99) covers
  frame identity, reversing the reference, single-participant filters and
  readable columns at 1366, 1024 and 390 CSS pixels. Repeat 390 with the
  root font at 150%. Check both reordered atom axes and reversed donor roles.
- [#100](https://git.uibcdf.org/MolI/molsyssketcher/issues/100) covers
  the exact participant, Enter and return focus, revealing a hidden
  occurrence and retiring a delayed response on clear. The `links`
  journey also checks refusals for partial pages and changed preparations.
- [#101](https://git.uibcdf.org/MolI/molsyssketcher/issues/101) covers
  two CSV tables and the standalone comparison SVG. The `pairs` journey
  measures text bounds. The [independent reader](../devtools/check_system_pairs.py)
  compares the exported rows, metadata and printed observations with
  native MolSysMT pages, relation records and resolved frames in two
  unit policies. It alters scratch copies of an occurrence number, a
  printed unit, a source atom, an absence and a measured value. Each
  change must fail readback. Compare the files byte for byte across hosts.

The [Linux receipt](evidence/structure_pairs_20261231.json) separates
these targeted checks from package qualification and human review.

## Protect edits, reopen a source and share a sample

The [workspace follow-up](READING_PLAN.md#repeat-the-usability-audit)
uses the same stage, private wheel, input directory and host variables
as [the first-page comparison](#time-and-reopen-a-prepared-page).
Choose fresh output directories. Outside the checkout, point Qt to
the installed entry and use the path to the Sabueso probe checkout.

```bash
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py
node --test --test-isolation=none tests/workspace-draft.test.mjs \
  tests/molecular-draft.test.mjs tests/system-presence.test.mjs tests/workspace-exports.test.mjs
node devtools/receive-workspace-cycle.mjs "$work/site" "$work/browser-cycle"
(cd "$work" && node "$qt" "$work/installed" "$work/qt-write" "$SABUESO" write)
(cd "$work" && node "$qt" "$work/installed" "$work/qt-reopen" "$SABUESO" reopen "$work/qt-write")
for journey in focus presence session
do
  node "$browser" "$work/site" "$work/browser-$journey" "$work/inputs" "$journey"
  (cd "$work" && node "$qt" "$work/installed" "$work/qt-$journey" "$SABUESO" "$journey" "$work/inputs")
done
python -B -m devtools.check_system_presence "$work/inputs" "$work/browser-presence" "$work/qt-presence"
node "$browser" "$work/site" "$work/browser-open" "$work/qt-session" session-open
(cd "$work" && node "$qt" "$work/installed" "$work/qt-open" "$SABUESO" session-open "$work/browser-session")
python -B -m devtools.check_system_session "$work/inputs" "$work/browser-session" "$work/qt-session" "$work/browser-open" "$work/qt-open"
```

- [#96](https://git.uibcdf.org/MolI/molsyssketcher/issues/96) covers
  strict topology transfer, canceled file reads, returning to text after
  choosing a MOL file and the retained mapped source. Run the editing
  and [history controls](#terminal-editing-and-file-compatibility). Confirm
  keyboard undo and redo in the draft and their scope outside the editor.
  Check cancellation at 1024 and 390 CSS pixels before discarding.
- [#97](https://git.uibcdf.org/MolI/molsyssketcher/issues/97) covers the
  received digest for an altered file, canceling a delayed retry with
  the open source, and rejection after changing a fresh measurement seal.
  Repeat the [different-reader control](#executable-selectors) with
  `session-rebuild`. Reusing the open source must still require consent
  for a version change and reject a mismatch in the fresh drawing.
- [#98](https://git.uibcdf.org/MolI/molsyssketcher/issues/98) covers
  preview order, repeated indices and the restored vector. Compare CSV
  output with the native report, occurrence joins and attachment frames
  under both unit policies. Include a zero denominator, an empty result,
  a sparse relation ID, filtering, refused edits and replay. Compare the
  hosts byte for byte. These controls provide technical evidence for the
  audit. Keep human observations in their own review.

## Time and reopen a prepared page

[Forgejo #94](https://git.uibcdf.org/MolI/molsyssketcher/issues/94)
uses the five S12 systems and the same private installation for every
pass. Start with the [measurement readers](WORKSPACE.md#measurement-readers),
a built module and the shared S12 inputs from [the executable selectors](#executable-selectors).
Use an absolute scratch directory and the Sabueso driver. These commands
assume a local software-rendering run on Linux.

```bash
export MOLSYSSKETCHER_PROVIDER_ROOT="$PWD"
export MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome
python -B -m devtools.system_catalogue_inputs "$work/inputs" --interface --linked
python -B desktop/build.py "$work/app" --editor --systems --stage-only
python -B desktop/build.py "$work/wheel" --editor --systems
python -B -m pip install --no-index --no-deps --no-cache-dir --no-compile \
  --target "$work/installed" "$work"/wheel/*.whl
diff -rq "$work/app/molsyssketcher_desktop" "$work/installed/molsyssketcher_desktop"
cp -R "$work/app/molsyssketcher_desktop/site" "$work/site"
qt="$PWD/devtools/receive-desktop-draft.mjs"
browser="$PWD/devtools/receive-system-catalogue.mjs"
```

Use separate task-owned Python prefixes for the two copies of the same
MolSysMT tree. Check the origin with `python -I` and compare every source
file and the native extension. Start both with no bytecode in that package.
Enable bytecode **only in the disposable comparison prefix**, before timing,
with `python -m compileall -q -j 1 "$private_molsysmt"`. Keep
`PYTHONDONTWRITEBYTECODE=1` for both receivers. Qt workers use `-I -B`.
Leave shared and editable trees untouched. Delete both copies at task close.

For each pass, put the intended interpreter first on PATH. Use a fresh
`label` for every run. Reverse the order for the second pair. Compare
input hashes, occurrence indices, verification, manifest and worker identities.
Use the median of the ten observations per host and setup as a description
of this workload. Collect a full sample before proposing any budget.

```bash
python -B -m devtools.profile_system_page "$work/inputs" > "$work/$label-phases.json"
node "$browser" "$work/site" "$work/$label-browser" "$work/inputs" page-timings
(cd "$work" && node "$qt" "$work/installed" "$work/$label-qt" "$SABUESO" \
  page-timings "$work/inputs")
```

The Python probe runs an independent inspection in a fresh process per
file. A new process still benefits from OS file caches. Startup ends at
entry to the probe. Imports cover eager dependencies. Public H5MSM reads,
record checks and coordinate checks exclude time in nested measured calls.
Lazy imports count where they occur. The remaining interval covers other
inspection work. Do not add these figures to the host trace.

The host trace records the catalogue separately. The first page runs from
the structure request to two animation frames after acceptance. It includes
structure transport, the independent verification round trip and intervals
before and after verification. Driver scheduling, DOM updates and frame
callbacks contribute to these last intervals. They do not measure physical
display latency. The receivers retain the last SVG for readback.
Compare the four `timed.svg` digests within each host. Compare the XML
metadata with the same host's `first.svg` from the interface run. Check
that the generation counters in the scene and inspection agree in each
file, then omit just those two counters for the cross-journey comparison.
Keep the method, original quantities, page indices and display settings.

Repeat the [interface and session checks](#executable-selectors) and
[terminal edits](#terminal-editing-and-file-compatibility) against that
installation. Supply the installation directory and omit `--staged`.
Use the other host's writer folder for each `session-open`. Run the interface,
session and draft readback commands.

For [strict JSON refusals](#measurement-verification-on-both-hosts), build
a separate wheel with `--verify-quantities`, install it in a fresh directory
and copy its site for Chromium. Compare the two `verify-page.pyz` files.
The systems profile verifies a live page and its session replay. Verifying
a standalone JSON file on Open requires the explicit strict option.

The [Sabueso control](#independent-views-and-scientific-output) uses its
own pinned renderer. For a clean revision alongside active development,
extract its `sabueso`, `devtools/standalone_probe` and
`devtools/deck_explorer_journey.mjs` paths with `git archive` and pass the
extracted directory as `--application-root`. Compare both Deck reading modes
and all six input hashes to the previous receipt.

## Terminal editing and file compatibility

[Forgejo #92](https://git.uibcdf.org/MolI/molsyssketcher/issues/92) ·
[Scope](EDITOR_SCOPE.md) · [Receipt](evidence/draft_profile_20261231.json)

Use the pinned tools and a fresh task-owned directory outside the checkout.
Set `SABUESO` to the local driver checkout and
`MOLSYSSKETCHER_BROWSER_EXECUTABLE` to the local Chrome executable.
Repeat with fresh output paths to collect the per-action `elapsed-ms.json`
files. Run the old-reader controls with a separate extraction of
`be8fcf5` and its own built module.

```bash
npm ci --offline
npm run build:experiment
node --test --test-isolation=none tests/molecular-draft.test.mjs tests/workspace-draft.test.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/tests/test_draft_chemical_export.py \
  devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py
python -B desktop/build.py "$work/app" --stage-only --editor --systems
mkdir "$work/inputs"
node devtools/receive-system-catalogue.mjs "$work/app/molsyssketcher_desktop/site" \
  "$work/browser" "$work/inputs" draft-profile
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt" "$SABUESO" \
  draft-profile "$work/inputs" --staged
python -B -m devtools.check_draft_profile "$work/browser" "$work/qt" "$work/readback"
npm run pack:check
python -B desktop/build.py "$work/wheel" --editor --systems
python -B -m pip install --no-index --no-deps --no-cache-dir --no-compile \
  --target "$work/installed" "$work"/wheel/*.whl
diff -rq "$work/app/molsyssketcher_desktop" "$work/installed/molsyssketcher_desktop"
receiver="$PWD/devtools/receive-desktop-draft.mjs"
(cd "$work" && node "$receiver" "$work/installed" "$work/installed-qt" \
  "$SABUESO" draft-profile "$work/inputs")
python -B -m devtools.check_draft_profile "$work/browser" "$work/installed-qt" \
  "$work/installed-readback"
```

For the earlier reader, pass `nitrogen.json` and each of the four paired
halogen JSON files to `prepareSketcherWorkspaceDraftSnapshot`. Require
exact equality for nitrogen and `unsupported-schema` for the others.
Require the same refusal from `prepareMolecularViewDraftSnapshot` for
`source-halogen.json`. The older Python `receive_validated_draft` must
raise `DraftSnapshotError` for the four `*-owner.json` inputs.

## Verify draft integrity and measure preparation

Use the [terminal profile](#terminal-editing-and-file-compatibility)
through the two staged `draft-profile` runs. Use an empty absolute
directory for each output. The checks below use those two exact sets
of files and the same staged worker under `$work/app`. Run from the
development checkout with the pinned tools and Linux Python profile.

```bash
site="$work/app/molsyssketcher_desktop/site"
python -B -m devtools.profile_draft_worker "$work/browser/F-owner.json" \
  "$work/app/molsyssketcher_desktop/draft-preparer.pyz" > "$work/worker.json"
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-refusals" "$work/inputs" draft-refusals
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-refusals" "$SABUESO" \
  draft-refusals "$work/inputs" --staged
node devtools/receive-system-catalogue.mjs "$site" "$work/browser-open" "$work/qt" draft-profile-open
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-open" "$SABUESO" \
  draft-profile-open "$work/browser" --staged
python -B -m devtools.check_draft_profile "$work/browser" "$work/qt" "$work/readback" \
  --cross "$work/browser-open" "$work/qt-open"
node devtools/receive-workspace-draft.mjs chromium "$site" "$work/browser-draft"
node devtools/receive-desktop-draft.mjs "$work/app" "$work/qt-draft" "$SABUESO" --staged
cmp "$work/browser-draft/molecular-draft.json" "$work/qt-draft/molecular-draft.json"
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/tests/test_draft_chemical_export.py \
  devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py \
  devtools/molsysmt_adapter/tests/test_validated_draft.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py -k 'draft or worker'
```

The timed host route writes `phases.json` alongside `elapsed-ms.json`.
The application clock runs from the click to host submission, then
to the decoded HTTP reply or Qt signal. The drawing and readiness
intervals both start at receipt and end at observed DOM changes.
The separate Python control keeps one request fixed for three fresh
source calls, three fresh archive calls and four preparations within
one diagnostic process. Compare all result hashes. The first preparation
includes lazy imports.

The refusal receiver modifies real responses in the test page. Check
the retained drawing and selection, unavailable exports and a successful
retry. Confirm the owner files match the saved source and graph and that
all 12 cross-host topologies reopen. The [January receipt](evidence/draft_integrity_20270101.json)
records the finite sample. The [Recorda review](WORKSPACE.md#review-recorda-coverage)
covers the unchanged capture boundary.

## Verify bounded draft worker reuse

Use the [draft integrity procedure](#verify-draft-integrity-and-measure-preparation)
on a fresh stage. Use the two `draft-profile` directories and the
archive produced by that stage. In addition to the two-host controls
and cross-host readback, run these focused checks.

```bash
node --test --test-isolation=none devtools/draft-worker-route.test.mjs \
  devtools/system-inventory-route.test.mjs
python -B -m pytest --receptor=llm -p no:cacheprovider \
  devtools/tests/test_rdkit_worker_archive.py devtools/tests/test_draft_chemical_export.py \
  devtools/molsysmt_adapter/tests/test_system_worker.py
python -B -m devtools.compare_draft_workers "$work/browser" \
  "$work/app/molsyssketcher_desktop/draft-preparer.pyz" > "$work/batch.json"
```

Compare the complete bytes of the eleven fresh replies with the source
and archive streams. The host controls include malformed frames,
wrong revisions, oversized replies, cancellation, shutdown and idle
expiry. Test page and draft submissions in both orders. Check the
one-shot worker as well as the stream. Use the same source graph for
each comparison, with its original context and the chosen revision.

Compare `phases.json` for the first opening, each replacement and the
explicit checks. The first and seventeenth calls start new workers.
The [worker receipt](evidence/draft_worker_20270102.json) records a
fresh Chromium stage, a pilot and the repeated stage. The [earlier
Qt profile](evidence/draft_integrity_20270101.json) is a separate
measurement. Keep the host round trip separate from the quiet period
and the DOM update. Do not infer a physical display budget from these
measurements.

## Reading study

The [#80 proposal](pending_proposals/reading_workspace.md) is a frozen
HTML design comparison. Open [study.html](evidence/reading_20261228/study.html)
locally. [Receipt](evidence/reading_20261228/receipt.json)

To repeat a small geometry check from the repository root after the
pinned `npm ci`, set `MOLSYSSKETCHER_BROWSER_EXECUTABLE` to the local
Chrome executable. Use the normal bounded browser environment.

```bash
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const root = pathToFileURL("devguide/evidence/reading_20261228/study.html");
const browser = await chromium.launch({
  executablePath: process.env.MOLSYSSKETCHER_BROWSER_EXECUTABLE,
  args: ["--disable-gpu"]
});
try {
  const p = await browser.newPage();
  for (const width of [1366, 1140, 1139, 1024, 390]) {
    await p.setViewportSize({ width, height: 768 });
    for (const name of ["ligand", "ionic", "interface", "water", "bts"]) {
      await p.goto(root.href + "#" + name);
      await p.waitForSelector('nav [data-case=' + name + '][aria-pressed=true]');
      const [w, h] = await p.evaluate(() => [
        document.documentElement.scrollWidth, document.documentElement.scrollHeight
      ]);
      assert.equal(w, width);
      if (width >= 1024) assert.equal(h, 768);
      if (name === "ligand") {
        await p.press('[data-visit="1"]', "Enter");
        assert.equal(await p.inputValue("#atom"), "atom:35");
        await p.press('[data-visit="0"]', "Enter");
        assert.equal(await p.inputValue("#atom"), "atom:4");
      }
    }
  }
} finally {
  await browser.close();
}
JS
```

On 2026-12-28 the larger Chrome check covered 15 widths at height 768,
all five examples and the full precision setting for the four interaction
examples. All 135 layouts fit the document width. At the four target
laptop widths and 1280 and 1440, the document fit the available height
as well. The selection checks compared all 17 BTS masses, both ligand
acceptors, all seven ionic group members, both water legs and all 16
historical contacts with the captured records. They exercised Enter,
pointer picks, the independent BTS visit, full readings and direction
changes. The screen uses CSS pixels at default zoom. For SVG text multiply
its computed font size by the length of the first column of its screen
transform. The crop uses a second viewport on the same SVG group.

An offscreen QWebEngineView loaded the same local file at the five widths
in the example. All 20 laptop layouts fit the window. At 390 px Qt left
375 px for the page beside the vertical scrollbar. Programmatic clicks
checked the ligand and independent reference, ionic precision, occurrence
14 and leg 2. The software-rendered view reported OpenGL and D-Bus startup
diagnostics. These observations cover neither the native file workflow
nor the physical screen reviews.

## Local Node guard profile

This TypeScript starter uses one regular module selector under `tests/`, ending
in `.test.mjs`. `devtools/check-node-guard.mjs` parses the module with the pinned
TypeScript compiler, resolves an imported `node:test` binding and at least one
top-level named static test call. Comments, unrelated calls, dynamic wrappers,
symlinks, traversal and shell/node suffixes do not establish addressability.
Run `npm run build` and `node --test --test-isolation=none <module>` for actual
execution; static addressability never proves relevance or scientific validity.
Administrative Python/index tooling calls this resolver after npm ci, offline.
It is not shipped or installed as a Python package or scientific runtime.
The bounded interaction-layout selector is `tests/interaction-layout.test.mjs`.
The same browser selector now renders both automatic and pinned presentations;
the native drawing oracle requires every presentation ID. See the
[layout profile](INTERACTION_LAYOUT_PROFILE.md). GitHub 403/account suspension
is recorded as a delivery limitation in the current receipt, not a passing
hosted run or an implicit implementation issue number. The resumed finite
congestion/inspection scope is owned by
[Forgejo #3](https://git.uibcdf.org/MolI/molsyssketcher/issues/3), with three added
public Node controls and two added browser controls in those same selectors.
Fresh composition receiving uses
`python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_diagrams.py`;
the other previously received native selectors are not reclassified as new runs.
