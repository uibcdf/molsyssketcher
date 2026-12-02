# MolSysSketcher desktop development app

Run `molsyssketcher` to open MolSysSketcher in its own Linux window. It shows
the Molecular View and Interaction View with the same controls as the browser
workspace. The launcher uses PySide6 and Qt WebEngine to load the packaged UI
and examples locally. The app can run independently of Sabueso, MolSysViewer,
an external browser, Node.js and a running scientific provider.

- Choose a prepared example or use **Open workspace** to open a saved workspace
  JSON file. A refused file leaves the current workspace and selection available.
- Use the wheel to scroll the workspace. Select **Explore drawing** in a figure
  to use its wheel zoom and right-button drag.
- Use **Save workspace** to choose a JSON file. Use **Export molecular SVG**
  or **Export interaction SVG** to save either two-dimensional figure.
- With desktop accessibility active, both inspectors send selection and
  clear messages to the system screen reader.
- Close the MolSysSketcher window to end the session.

The app preserves scientific records in prepared workspaces. This profile
provides workspace schema validation. Scientific result verification and
preparation of new sources use their separately supported provider routes.

## Build and install locally

Use the checkout's pinned Node and npm and a Python 3.14 Linux environment with
matching PySide6 6.11.2 and Qt WebEngine, DepDigest, SMonitor, pip, build and
setuptools. `MolI_dev@3.14` supplied those Python components for development
receiving on Ixtlilton. The runtime needs a graphical session.

Build from the checkout root and install into a separate environment with
access to the provisioned Qt stack.

```bash
npm ci
npm run build
desktop_work=$(mktemp -d)
python desktop/build.py "$desktop_work/wheel"
python -m venv --system-site-packages --without-pip "$desktop_work/runtime"
python -m pip --python "$desktop_work/runtime/bin/python" install --no-index --no-deps \
  "$desktop_work"/wheel/*.whl
"$desktop_work/runtime/bin/molsyssketcher"
```

The build stages the current workspace and compiled ESM resources. It verifies
and copies the exact prepared sample bytes from the
[guided review archive](../devguide/evidence/workspace_visual_review_guided_20261201.zip).
The launcher checks the resulting resource manifest before it displays the window.

## Check an installed build

Launch from outside the checkout. Open `cases/1brs-ionic.workspace.json` from
the guided review archive. The Interaction View shows an ionic contact and four
deposited peptide boundaries. Select `atom:0` in the Molecular View and try
opening a copy of the file with an unsupported `schemaVersion`. Check that
the original drawing, interaction and selected atom are still available.
Cancel a save, then save the workspace and both SVGs to a new directory.
Close the window, relaunch and open the saved JSON to check the retained
drawings and measures.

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

On Nauta, Orca receives the exact selection and clear messages after
desktop accessibility is activated with the workspace already open.
Replacing the workspace retires the old inspector messages. The next
selection announces the current diagram.
[Orca receiving](../devguide/TESTS_AND_VALIDATION.md#orca-in-the-installed-desktop-workspace-on-nauta)

The private [Orca review ZIP](../devguide/evidence/orca_independent_review_20261202.zip)
includes the tested wheel and exact 1BRS workspace. Use its `REVIEW.md`
from a provisioned Linux desktop, with Orca started before launching the app.
The offline installation check verifies the launcher and the complete
90-member site. [Startup and ZIP verification](../devguide/evidence/nauta_orca_startup_20261202.json)

### File regression with native inspector announcements

The same installed wheel receives 16 checks in two fresh Qt processes on
Nauta. It opens the reviewed 1BRS file, announces the selected BTS carbon,
preserves both drawings and that selection after refusal, and completes a
save cancellation, the JSON save and both SVG exports. A fresh window
reopens the saved workspace. Both windows close through Qt with exit 0.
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
