# MolSysSketcher desktop development app

Run `molsyssketcher` to open MolSysSketcher in its own Linux window. It shows
the Molecular View and Interaction View with the same controls as the browser
workspace. The launcher uses PySide6 and Qt WebEngine to load the packaged UI
and examples locally. The app can run independently of Sabueso, MolSysViewer,
an external browser, Node.js and a running scientific provider.

- The workspace opens empty. In **Examples**, choose an example and set
  **Open in** before pressing **Open example**. Use **Open JSON** for a saved
  workspace or view. The same picker opens drafts with the editor enabled
  and sessions with the systems profile. A single view
  replaces just that drawing. A refused file keeps the current selection.
- Use the wheel to scroll the workspace. Select **Explore drawing** in a figure
  to use its wheel zoom and right-button drag. **Expand** puts the inspector
  beside the drawing on wide screens. **Both views** restores the layout.
- Use **Save molecule** or **Save diagram** for a single view. With both
  views open, **Save workspace** writes a pair. Use **Save draft** to keep
  edits. **Export** offers a figure for each open view and tables for
  visible observations. Use **Layout**
  to adjust the split or focus on one of two drawings.
  For a large pair, follow the [separate save and recovery steps](../devguide/SYSTEMS_PROFILE.md#save-a-large-pair).
- Use Tab to reach each inspector. Choose a target, then activate
  **Select target** or **Clear selection** to update the visible details.
- Close the MolSysSketcher window to end the session.

The default profile checks workspace structure and preserves the supplied
records. It flags unverified measurements in full interaction figures.

## Try the current source on a Linux desktop

With a graphical session, the pinned JavaScript tools and the provisioned
Python environment, run the following from the checkout root. This uses
the same resources as the desktop build. No installation is needed.

```bash
(
  set -eu
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  npm ci
  npm run build
  python desktop/build.py "$work/app" --stage-only --editor --systems
  python "$work/app"
)
```

Save files outside the temporary directory. For a strict 1BRS review,
replace `--editor --systems` with `--verify-quantities`. The options
and their Python dependencies are described below. Use the
[browser workspace](../devguide/RESUMING.md#browser-workspace-for-remote-review)
for a remote session.

## Build and install locally

Use the checkout's pinned Node and npm and a Python 3.14 Linux environment with
matching PySide6 6.11.2 and Qt WebEngine, DepDigest, SMonitor, pip, build and
setuptools. `MolI_dev@3.14` supplied those Python components for development
receiving on Ixtlilton. The runtime needs a graphical session.

Build from the checkout root and install into a separate environment with
access to the provisioned Qt stack. The disposable install and its build
files are removed when the launcher exits. Save workspaces and SVG figures
outside its temporary directory.

```bash
(
  set -eu
  desktop_work=$(mktemp -d "${TMPDIR:-/tmp}/molsyssketcher-desktop.XXXXXX")
  trap 'rm -rf -- "$desktop_work" || exit 1' EXIT
  export TMPDIR="$desktop_work"
  npm ci
  npm run build
  python desktop/build.py "$desktop_work/wheel"
  python -m venv --system-site-packages --without-pip "$desktop_work/runtime"
  python -m pip --python "$desktop_work/runtime/bin/python" install \
    --no-cache-dir --no-index --no-deps "$desktop_work"/wheel/*.whl
  cd "$desktop_work"
  "$desktop_work/runtime/bin/molsyssketcher"
)
```

The build stages the current workspace and compiled ESM resources. It verifies
and copies the exact prepared sample bytes from the
[guided review archive](../devguide/evidence/workspace_visual_review_guided_20261201.zip).
The launcher checks the resulting resource manifest before it displays the window.

### Verify interaction measurements

Pass `--verify-quantities` to `python desktop/build.py`. The launcher's
Python needs PyUnitWizard 0.29.8 or later with qrec/0.3, packaging,
Pint, NumPy, ArgDigest, DepDigest and SMonitor. For ionic contacts,
Baker–Hubbard bonds and indexed water bridges it also needs MolSysMT
with `interactions.check_declared_limits`. A missing reader refuses
the page. [Check the host](../devguide/WORKSPACE.md#measurement-readers). Qt runs the bundled verifier in a separate process on each
interaction page open, including the prepared 1BRS example. The app
checks the original quantity records and the native columns before
committing the page. Missing records, altered seals, incompatible units,
different values or a failed verifier leave the accepted views in place.
Older examples without the original text cannot open in this profile.
The reader also [checks the measurement ranges and charge signs](../devguide/INTERACTION_INVESTIGATION_PROFILE.md#physical-domains-and-original-units).
Select a role or observation and expand **Measurements** in the interaction
inspector to see which values belong to it. For an ionic contact, a
Baker–Hubbard hydrogen bond or a water bridge, [compare the values with the declared limits](../devguide/SYSTEMS_PROFILE.md#compare-an-observation-with-its-declared-limits).
The host refuses a conflicting measurement or an invalid limit even if
the sealed quantity records are intact.
The badge applies to the current page only. Saving a JSON file does
not transfer verification to another session.

### Inspect a trusted H5MSM file

Add `--systems` to the `python desktop/build.py` command above. This
option works independently of `--editor`. The launcher's Python environment
needs the measurement readers above and MolSysMT with the H5MSM axis
reader and `interactions.check_stored_geometry` for the three methods. The build includes inventory and verification workers.
The host supplies the scientific libraries.

Expand **Open H5MSM**, choose a local file of at most 8 MiB, then use
**Analysis** to inspect its atom and structure counts. Choose a zero-based
structure number and press **Open structure**. The app checks the original
page and measurements before showing indexed source summaries in the
Interaction View. Use **Previous structure** and **Next structure** to
browse the same analysis. A failed read keeps the current diagram.

You can open a catalogue while RDKit refreshes an edited drawing. The
Qt launcher runs one worker at a time. An independent draft refresh
and a page read can wait for one another within the original timeout.
Canceling the read leaves the draft available. Closing the application
retires both requests.

Select a role and expand **Measurements**. For supported nonperiodic
contacts, **Coordinates checked** identifies the stored structure used
to check the distances and angles. **Records only** means the host
checked the quantity records without a coordinate comparison.
The [coordinate check](../devguide/SYSTEMS_PROFILE.md#check-a-measurement-against-stored-coordinates)
works with the 3D panel disabled. Reopen the original H5MSM to repeat it.

Choose **Export** in the header or expand
[Filter and export](../devguide/SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations)
below the diagram to save visible measurements or participants as CSV.
The SVG metadata and the saved diagram retain the whole page.
In **Temporal presence**, use [Export accepted summary SVG](../devguide/SYSTEMS_PROFILE.md#export-a-temporal-summary)
for the most recent accepted sample. **Export accepted coverage CSV**
lists each distinct sampled structure. With observed relations,
**Export accepted relations CSV** preserves the owner fractions and
participant roles. Each export opens a native save dialog.

For an optional 3D panel add `--viewer` alongside `--systems` when
staging. Use the same Python environment with MolSysViewer at build
and launch. **Open in 3D** loads the verified structure on request.
See [Inspect a role in 3D](../devguide/SYSTEMS_PROFILE.md#inspect-a-role-in-3d)
for the model limits, selection rules and recovery steps.

Choose **Browse molecules** at the current structure index to search
the topology. **Open in Molecular View** uses RDKit in the same Python
environment as the launcher. This also works with the editor disabled.
See the [selection guide](../devguide/SYSTEMS_PROFILE.md#select-a-molecule-chain-or-residue)
for the required chemistry and the specific 1BRS fragment controls.

Select a role in the diagram to inspect its atoms in a matching drawing.
For a multi-structure analysis, use **Compare from structure** and step
to a second structure. The [comparison guide](../devguide/SYSTEMS_PROFILE.md#compare-two-structures)
explains how to revisit the individual measurements and why some
structures cannot be compared.

Expand **Temporal presence** to summarize a sample within the selected
analysis. With both fields blank, **Summarize with MolSysMT** requests
the full axis with equal weights (up to 64 structures). See the
[worked example](../devguide/SYSTEMS_PROFILE.md#summarize-temporal-presence)
for custom weights and links to the verified pages.

Before closing the catalogue, use **Save session** to resume navigation
later. In a new `--systems` window, choose **Open JSON**,
select `system-session.json`, then use **Choose H5MSM** to locate the same
bytes. Both steps use the native file dialog. A different filename is fine.
If the open file matches, **Use open H5MSM** repeats verification without
another file picker. A different file shows its name and received SHA-256.
If only the software versions differ, **Open as new session** uses the
current versions. **Save session** then suggests `new-system-session.json`.
Choose an unused name to keep the original.
The [session guide](../devguide/SYSTEMS_PROFILE.md#resume-a-system-session)
explains the checks, summary scope and separate draft recovery.

**Close catalogue** releases the file and keeps both views and any draft.
Ordinary workspace and view snapshots contain the current views. Add
`--verify-quantities` to check those imports too.
See the [navigation guide](../devguide/SYSTEMS_PROFILE.md#navigate-a-structure)
for coverage, source indices and limits.

### Enable molecular draft editing

Pass `--editor` to `python desktop/build.py` to include the editor and its
RDKit worker in the private wheel. Launch it with the Python environment that
provides RDKit, ArgDigest, DepDigest and SMonitor. The launcher uses Qt
WebChannel to send validation requests to a supervised local
Python process. This build also includes the reviewed 1IEP and 1BRS
comparisons. Use **Import molecule** to prepare SMILES, MOL or a
single-record SDF with the same worker. A selected file takes priority
over pasted text. This adds molecular preparation to the desktop app.
The interaction page label still reports schema checks only.
[Combined walkthrough](../devguide/WORKSPACE_DESIGN.md#review-on-nauta)

Choose **Edit ethanol** on the starting page to open a draft directly.
To start from the original instead, open **Ethanol · chemical editing**
in **Examples**, select an atom or bond and choose **Edit molecule**
above the drawing. The editor focuses the matching field. Pick an atom
or bond on the draft and use the actions below it. RDKit checks changes
automatically. Choose **Validate with RDKit** to retry. Use
**Show original** to compare, then **Go to draft** to resume.
For a terminal atom on a single bond, choose **Replace with** and press
**Replace atom**. The [development profile](../devguide/EDITOR_SCOPE.md)
includes neutral terminal halogens and explains which files use schema 2.
Use Ctrl+Z and Ctrl+Shift+Z in the draft for undo and redo. **Discard draft**
offers to save, discard or cancel when you have unsaved changes.
The [editing profile](../devguide/EDITOR.md#basic-molecular-editing-in-the-workspace)
describes the supported chemistry.

Use **Save draft with both views** to keep the draft, the selected atom or
bond and its source workspace. With a molecule alone, use **Save draft
with molecule**. **Save workspace (no edits)** saves the original pair
and leaves pending edits in the editor. If you open another file or example
with unsaved edits, choose **Save draft**, **Discard and continue** or
**Cancel**. The app waits for a completed write when you choose to save.
Canceling the file picker or a write failure lets you retry.
Use **Open JSON** to restore the file written by **Save draft**.
The editor also supports a [draft with only a molecular source](../devguide/SYSTEMS_PROFILE.md#start-with-one-view).
If you close or reload with unsaved changes, **Cancel** returns to the
editor. Choose **Save draft** there, wait for **Draft saved**, then close.
**Discard** leaves without saving. This protects ordinary window closing
after interaction. Keep a saved file to recover from a process failure.
Use **Validate with RDKit** to prepare a drawing for the reopened revision.
[Draft format and interaction scope](../devguide/EDITOR.md#saved-workspace-drafts-and-interaction-scope)

After RDKit validates the current draft, use **Export draft SMILES** or
**Export draft MOL** to save its chemical files. After Undo or Redo,
choose **Validate with RDKit** to refresh the exports.
[Stereo scope and chemical exports](../devguide/EDITOR.md#stereo-scope-and-chemical-exports)

**Export for MolSysMT** saves the validated draft for the separate owner
workflow. [MolSysMT handoff](../devguide/EDITOR.md#hand-a-validated-draft-to-molsysmt)

## Check an installed build

Launch from outside the checkout. Open `cases/1brs-ionic.workspace.json` from
the guided review archive. The Interaction View shows an ionic contact and four
deposited peptide boundaries. Select `atom:0` in the Molecular View and try
opening a copy of the file with an unsupported `schemaVersion`. Check that
the original drawing, interaction and selected atom are still available.
Cancel a save, then save the workspace and both SVGs to a new directory.
Close the window, relaunch and open the saved JSON to check the retained
drawings and measures. To repeat the launch with the same temporary install,
add a second launcher command inside the subshell before it exits.

Linux Qt receiving on Ixtlilton used a private Xvfb display and an installed
wheel outside the checkout. It covered native dialogs, exact JSON readback,
both SVG exports, reopening in a fresh process and normal window close.
Two builds with the recorded `SOURCE_DATE_EPOCH` produced the same wheel.
[Installed receiving](../devguide/evidence/linux_desktop_workspace_20261201.json)

The connected-display walkthrough on Nauta receives native opening, schema
refusal with retained selection and both figures. The saved workspace matches
the 1BRS input byte for byte. PyUnitWizard reads the preserved ionic distance
and molecular mass records from the files. Diego also reopened the saved
workspace in a new process and closed the window normally.
[Nauta desktop review](../devguide/evidence/nauta_desktop_workspace_20261202.json)

### File regression with native inspector announcements

The 2026-12-02 installed wheel received 16 checks in two fresh Qt processes
on Nauta. It opened the reviewed 1BRS file, selected the BTS carbon,
preserved both drawings and that selection after refusal, and completed a
save cancellation, the JSON save and both SVG exports. A fresh window
reopened the saved workspace. Both windows close through Qt with exit 0.
The receiver checks each save destination before accepting its dialog.

The renderer protocol supplies the file path through the actual workspace
input. The installed Qt host handles the save and export dialog results.
All three files match the earlier maintainer review byte for byte, and
PyUnitWizard verifies the sealed masses and ionic measurements.
[Executed file receipt](../devguide/evidence/nauta_desktop_files_with_announcements_20261202.json)

This is a private Linux development wheel. The
[implementation plan](../devguide/IMPLEMENTATION_PLAN.md#p5--joint-exploration-qualification-and-delivery-partial)
tracks qualification of the public artifact and platform coverage.
[Forgejo #58](https://git.uibcdf.org/MolI/molsyssketcher/issues/58)
