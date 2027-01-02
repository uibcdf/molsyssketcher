# Editing after exploration

This document concerns chemical editing. Presentation editing of interaction
diagrams—pins, node placement, filters and annotations—is part of the core
exploration capability and does not wait for P6.

The [P6 editor](#production-editing-capabilities) is accepted for the finite
Linux development profile under D56. The earlier P2.5 experiment is recorded
under [component #5](https://github.com/uibcdf/molsyssketcher/issues/5).

## Why defer editing

The viewer, scientific layers and host integration provide useful software
before editing is complete. Editing introduces draft chemistry, tool semantics,
history, stereo changes and export obligations that need their own acceptance.

The shared foundation must nevertheless contain stable object IDs, revisions,
separate chemical/layout state, typed transitions, provider boundaries and an
explicit read-only capability.

## Early feasibility check

Run P2.5 before treating the scene/document contract as stable:

1. Load a supported structure and retain its original declaration.
2. Change one bond in an internal draft through a typed operation.
3. Request validation against the exact draft revision.
4. Undo the change and verify graph, IDs and displayed state.
5. Verify undo advanced the live generation instead of rewinding it, then
   complete an old request and verify it cannot overwrite restored content.
6. Complete competing same-graph layout requests in reverse order and verify
   that only the applicable destination intent is accepted.
7. Attempt the mutation in read-only mode and verify rejection.

This is a bounded architectural experiment. It does not require public editing
tools, a complete history engine, all chemical classes or a production editor.
Keep its results and adjust the document contract if the experiment reveals
an obstacle.

## Received P2.5 experiment (2026-11-15)

The typed model is `devtools/editor_experiment/session.ts`, built separately
into ignored `.experiment/` assets. It imports the built public library and is
absent from the ESM tarball and proposed Conda resource payload. It is a
developer experiment, not a public editing API, chemical interchange codec,
production history engine or live provider transport.

The finite profile has ethanol's three neutral, nonisotopic C/C/O atoms,
implicit hydrogens, fixed topology and a typed `set-bond-order` operation.
RDKit constructs the graph declarations, sanitizes the changed molecule,
recomputes implicit H, prepares the valid depictions and verifies native MOL
round trips with actual index/endpoint checks. Initial `CCO\n`, `C=CO` and
`CC=O` are valid controls; neutral C–C≡O is invalid by native oxygen valence.
Three valid states each have an original and rigidly rotated preparation.
No chemical validity is inferred from the drawing.

`tests/data/editor-experiment.json` contains these stored native reports. The
browser receives them through explicitly controlled deliveries; it does not
execute RDKit or represent a live asynchronous service. Python SDK integration
is reused through `prepare_smiles`; fixed test-only native sanitization and
coordinate-transform controls add no production Python boundary. All drawing
positions are nonphysical. ArgDigest/DepDigest/SMonitor retain their existing
source-adapter roles; no PyUnitWizard conversion or application-policy change
is introduced.

| Contract check | Executed evidence |
| --- | --- |
| Load and retain source | Original `CCO\n` and exact source/context stay frozen separately from draft-native declarations |
| Typed bond edit | One draft bond changes to double; source atom/bond IDs stay stable, and old prepared labels are hidden while no current preparation exists |
| Exact-revision validation | An opaque in-process ticket binds instance, live draft generation, destination and monotonically increasing request intent |
| Undo coherent content | Browser restores the original graph, preparation, semantic selection and visible bond indicators; redo restores the edited native preparation |
| Undo and stale validation | Undo advances the live draft generation; an older real native report delivered afterward is stale even when graph content matches again |
| Same-graph layout competition | Two controlled native layout deliveries complete newest first; the older response cannot replace the accepted rotated layout |
| Read-only barrier | Apply/undo/redo reject in a read-only experiment; selection remains an exploration operation |

History retains eight content snapshots (graph, matching preparation and
selection). A new edit clears redo. Chemical transitions reset validation and
retire both destinations. At most two receipts per destination are outstanding;
retired tickets retain their slot until received. This bounds the test ledger;
it neither starts/cancels provider jobs nor supplies a production scheduler.
Foreign, duplicate, wrong-graph and disposed receipts cannot publish.

Invalid drafts retain their declared bond orders without fabricated current
depictions. Actual native invalidity, unvalidated/pending, unsupported and
execution-failed states are separate. Unsupported/failure controls are synthetic
receipt-contract checks; they do not qualify an additional scientific provider.

Undo may reuse an attributed preparation from history, with its original
provider/source references and explicit basis generation. It does not claim a
fresh validation for the restored live revision. A declared synthetic observation
reference becomes historical after an edit and stays historical after undo;
this does not receive native interactions or complete I3/P6 invalidation.

The architectural adjustment is a read-only public view operation:
`view.setSelection(target, expectedSceneGeneration)`. The target contains only
`kind` and `semanticId`, or is null to clear. It resolves exact display/context
IDs from the current scene and refuses an old generation, unknown target or
executable/accessor payload. The host restores a selection using the **new**
accepted scene generation after replacing its depiction. Draft generation,
scene generation and provider preparation identity stay distinct. This method
does not change chemistry or infer external correspondence.

Ketcher's undo/redo specification and `Editor.history.test.ts` were inspected
at `cfbc2c84a4d9d3476ec4388eb595e30f9df77a2f`: atomic restoration, bounded
history and redo-branch invalidation informed the receiving criteria. No
reference implementation was incorporated. The experiment uses its own small
history model, independent of Ketcher's production modes and command engine.

Run `npm run test:experiment` for the six typed-model Node controls. `npm run check`
includes these alongside the 31 core tests. `npm run test:browser` now has 18
actual Chromium controls, including the internal journey and selection seam.
Use `npm run corpus:experiment:check` and
`python -m pytest --receptor=llm devtools/tests` for native reproduction and 44
Python tests. Native fixture generation is
`python -m devtools.editor_experiment.corpus` and requires explicit review of
changed receipts. The current source receipt is
[editor_experiment_20261115.json](evidence/editor_experiment_20261115.json).

`npm run demo` links to `/examples/editor-experiment.html`. It labels the fixed
native-receipt scope and preserves invalid drafts visibly as data. Its limited
engineering review does not qualify a production editor, all chemical classes,
native interactions, Qt, saved histories or a public installation route.

## Saved drafts in the internal experiment

The development page saves and reopens the bounded ethanol draft as UTF-8
JSON schema 1. The file retains the immutable prepared source as exact JSON
text, the draft graph with its exact atom and bond identities, and the
semantic selection. The admitted order changes are the same as the experiment.
An oxygen-valence-invalid draft therefore retains its triple bond as a
declaration. The file limit is 256 KiB.

The experiment opens only drafts bound to its exact source. Opening first
validates the file, graph correspondence and selection, then starts a fresh
draft revision. Its prior depiction, validation and undo/redo history do
not accompany the draft. The reopened draft requires a fresh native receipt.
Old tickets cannot publish, and continue to count as outstanding until
delivered. Corrupt, incompatible and read-only intake keep the accepted state.

An empty validation receipt and an incomplete provider identity both settle
the current request as failed. A malformed layout result retires its request
and retains the accepted drawing. The draft, selection and revision stay
available, and a later valid native response can produce an export. The
internal editor test reproduces the former exception and checks recovery,
including a malformed receipt that arrives after a newer request.
[Owner receipt control](../devtools/editor_experiment/session.test.mjs)

Chromium and Sabueso Qt drove the page's Save control and file input.
Both hosts produced identical saved bytes, preserved an accepted drawing
and selection on mismatched-source Open, and replayed the native invalidity
control after reopening. The new path is part of the unshipped experiment.
[Executed receipt](evidence/draft_reopen_20261129.json)

```bash
npm run test:experiment
draft_work=$(mktemp -d)
node devtools/receive-editor-draft.mjs stage "$draft_work/site"
node devtools/receive-editor-draft.mjs chromium "$draft_work/site" "$draft_work/chromium"
node devtools/receive-editor-draft.mjs qt "$draft_work/site" "$draft_work/qt" ../sabueso
```

## Terminal carbon removal in the internal experiment

**Remove terminal carbon** deletes the initial ethanol `atom:0` and its
incident `bond:0` in one edit. The surviving carbon and oxygen keep
`atom:1` and `atom:2`; their bond keeps `bond:1`. The experiment retains
the exact original `CCO\n` preparation. A removed selection clears,
and the oxygen remains selected when it survives the edit. Undo and redo
restore the matching draft graph, drawing and selection in fresh generations.

The RDKit control removes the atom on a native molecule and sanitizes the
result. Temporary atom-map numbers 2 and 3 survive the provider MOL
round trip and bind native indices 0 and 1 back to the surviving draft
IDs. The exported structure reads back as `CO` after clearing those
identity markers. The stored prepared drawing retains the native provider
indices and binds its semantic and depiction references to the draft IDs.
The layout receiver rejects a result that substitutes the provider's renumbered
IDs for the surviving draft identities.

The reduced draft writes file schema 2. Opening it checks the one-carbon
removal against the exact initial graph, holds the remaining selection, and
starts a new revision with fresh preparation required. Fixed-topology
files continue to use schema 1. The experiment can reopen either file
shape into a session currently showing the other one.

The [native fixture](../tests/data/editor-experiment.json) is regenerated and
checked through the same RDKit adapter as the original controls. The
[experiment tests](../devtools/editor_experiment/session.test.mjs) exercise
history, file round trips and refusal with the accepted state retained.
The [Chromium selector](../tests/browser/svg.browser.mjs) drives the real
editor experiment, Save and Open controls and the resulting SVG selection.
On 2026-12-03, RDKit 2026.09.2 on Python 3.14.10 reproduced the fixture and
passed all five native tests. Node passed 148 library and ten experiment
tests. Chromium 158 passed all three internal editing journeys, including
reopening the downloaded schema 2 file and restoring the selected oxygen.
The packed public module passed its clean-consumer check with the
experiment excluded. This prepares the first topology case for P6.1
through P6.3.
[Forgejo #11](https://git.uibcdf.org/MolI/molsyssketcher/issues/11)

## Native interaction context in the internal editor

The editor's original ethanol context and a water partner share a declared
test frame. RDKit supplies the explicit covalent connectivity and
MolSysMT's Baker–Hubbard calculation produces one ethanol-to-water
hydrogen bond. The native donor, hydrogen and acceptor are O2, H9 and O3.
The donor–acceptor distance is 0.3 nm and the donor–hydrogen–acceptor angle
is π radians.
The native test verifies all retained quantity records through PyUnitWizard.

The internal editor receives the owner page through the public interaction
reader. An accepted page matching the ethanol context starts current.
Selection and a no-op edit preserve that status. Removing the terminal
carbon makes the dependent page historical. Undo, redo and opening the
saved draft keep the original page and its quantity records intact. An
independent native ionic page stays current during those transitions.
A page for the same molecule in a different structure, preparation or
resource generation enters as historical.

The interaction pages are attached by the caller. The current draft file
continues to hold the graph, original molecule and semantic selection.
The scope is the internal lifecycle of real native records in a test
geometry. Recomputing contacts and receiving the production editing
journey retain their own P6 work.

On 2026-12-03 Ixtlilton reproduced the control with RDKit 2026.09.2 and
MolSysMT `0.23.0+1045.gbe9aadc06`. Six native tests and twelve Node editor
tests passed, including reopen in a fresh editor session.

```bash
python -m devtools.editor_experiment.native_interactions --check
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_editor_context.py
npm run test:experiment
```

[Native control](../tests/data/editor-native-interactions.json) ·
[Lifecycle tests](../devtools/editor_experiment/session.test.mjs) ·
[Forgejo #11](https://git.uibcdf.org/MolI/molsyssketcher/issues/11)

## Validated draft handoff in the internal editor

**Export validated draft** writes the experiment's version 1 snapshot from a
current RDKit validation. The file carries the editor instance and generation,
the exact original declaration and context, and the validated graph with its
draft IDs. Editing, undo, redo or opening a saved draft calls for another
validation. A pending or refused validation prevents export. The exported
revision remains available after the editor moves on.

The development receiver sanitizes the submitted graph with RDKit and checks
its isomeric SMILES against the submitted validation. It creates a fresh
MolSysMT topology and checks the readback before assigning the original draft
IDs as native atom and bond labels. For the terminal-carbon control,
`atom:1` and `atom:2` occupy native indices 0 and 1, and `bond:1` occupies native
index 0. The new system has zero structures. The handoff runs topology
conversion and readback.
The receipt records the input file's SHA-256 and identifies the submitted
revision and both native runtimes.

On 2026-12-03 Ixtlilton passed the four internal Chromium tests on
158.0.8127.88. The new test downloaded the file after validating generation 2
and received the expected refusal before validation and after undo. RDKit
2026.09.2 and MolSysMT `0.23.0+1045.gbe9aadc06` from editable source
`0853f211408c12ed1bbd59092fb4cd2f82e853af` received those exact bytes
and returned the same revision. Eleven native tests, thirteen editor tests
and the npm clean-consumer check passed. The download SHA-256 was
`01a9c6b7d73297e9805dfb114db857ff52fd7de35301c2212b39a2cee68c9b0f`.

Run the Chromium selector and feed its exact downloaded file to the receiver
from the development checkout.

```bash
npm run build:experiment
export MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR="$(mktemp -d /tmp/sketcher-handoff.XXXXXX)"
node --test --test-isolation=none --test-name-pattern='internal validated draft' tests/browser/svg.browser.mjs
python -m devtools.editor_experiment.receive_validated_draft "$MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR/validated-ethanol-draft.json"
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_validated_draft.py
```

This topology control preceded the
[production handoff](#hand-a-validated-draft-to-molsysmt).
[Forgejo #11](https://git.uibcdf.org/MolI/molsyssketcher/issues/11)

## Draft graph editing core

The P6.1 development branch accepts a molecular draft as an ordered atom and
bond graph with stable IDs. `prepareMolecularDraftGraph` owns the declarations
and checks the exact endpoints. `applyMolecularDraftEdit` adds and removes
atoms and bonds and sets a declared single, double or triple bond. Removing
an atom removes its incident bonds in the same edit. An incomplete draft can
retain isolated atoms while the owner prepares or validates the chemistry.

The internal ethanol tools use these same graph operations for terminal
carbon deletion and changing bond order. The public-module test covers added
atoms, bond endpoints, failure without mutation and preservation of the
surviving identities. The production controls and native validation workflow
remain under P6.
[Draft graph controls](../tests/molecular-draft.test.mjs)

Ixtlilton passed 151 library and 14 experiment tests, four Chromium
draft Save/Open and receipt lifecycle controls, and the offline clean
consumer of the 87-file npm archive. The browser controls exercise the
existing ethanol editor with the shared graph operations.

## Production editing capabilities

### Basic molecular editing in the workspace

P6.1 opens an explicit draft of a supported RDKit-prepared SMILES source.
The initial profile covers neutral C, N and O, implicit hydrogens, and
single, double and triple bonds with unspecified stereo. It receives up to
32 atoms and 64 bonds. RDKit checks the source graph before tools become
available and evaluates the submitted graph after editing or on request.
The [development extension](EDITOR_SCOPE.md) also admits neutral F, Cl,
Br and I, each with one single bond to C, N or O.

For an imported source, check the active filename or text and format
above **Prepare with RDKit**. [Import controls](WORKSPACE_DESIGN.md)
keep text available when you try a file. The workspace shows a reason
and the original export for read-only sources. The public
`molecularDraftSourceRestriction(source)` reports a declared exclusion or
`null`. A null result lets you request an RDKit check. Only the provider
can admit the full graph, including implicit hydrogen and stereo rules.
See the [strict handoff](EDITOR_SCOPE.md#chemical-limits).

Choose **Edit ethanol** on the starting page to go straight to **Atom**
with the ethanol–water pair open. To inspect the source first, open
**Ethanol · chemical editing** in **Examples**. On an eligible source,
select an atom or bond in the drawing or inspector and choose **Edit
molecule** above the drawing. Once the source graph matches, the draft
focuses the corresponding field and shows the current order for a bond.
With no selection the atom field starts empty. **Cancel opening** leaves
the original available. A saved draft restores its own selection.

The new draft uses the matched source depiction. Click an atom or bond
on the draft, or focus the drawing and use the arrow keys and Enter.
Escape clears the selection. The **Atom** and **Bond** fields offer the
same targets. The counts refer to explicit atoms and bonds in the draft.

- Select a carbon, nitrogen or oxygen and choose an element under
  **Attach by single bond**. One Undo removes the new atom and its bond together.
  **Remove atom** removes the selected atom and all incident bonds.
- Select a terminal atom with a single bond. Choose a different element
  in **Replace with** and press **Replace atom**. The new atom and its
  bond get fresh IDs. One Undo restores the previous target and graph.
- Select a bond between C, N or O atoms and choose **Single**, **Double**, **Triple** or
  **Remove bond**. The highlighted order is the current declaration.
- Expand **Add a separate atom or connect existing atoms** for an
  isolated atom or a bond to an existing partner. Select the first
  atom before setting the partner and new bond order.

Surviving objects keep their identifiers. Each edit retires the drawing
and the chemical exports. The editor waits 120 ms after the last change
before sending the graph to RDKit. The status above the drawing shows
progress. When the current revision passes, the drawing and available
exports return automatically. A newer edit cancels the previous request.

If RDKit refuses the graph, use the fields to correct it or undo the
edit. The original and the draft remain available. **Validate with RDKit**
starts an immediate check or retries a failed preparation. If the graph
is unchanged, the previous drawing stays available during a retry.
Export needs a successful response for that revision. Reopening a draft
and restoring history still require an explicit check for exports.
The [integrity checks](EDITOR_SCOPE.md#draft-integrity-and-response-time)
cover the source identities, revision and native files.
See the [two-edit walkthrough](READING_PLAN.md#consecutive-edits-on-the-drawing).

Use **Show original** to inspect the source. **Go to draft** returns to
the existing edits and selection. Inside **Molecular draft**, Ctrl+Z
undoes an edit, Ctrl+Shift+Z or Ctrl+Y redoes it. Cmd+Z and Cmd+Shift+Z
are also bound. The shortcuts leave text fields and other panels alone.

**Discard draft** returns to the original. With unsaved changes it first
offers to save, discard or cancel. Cancel keeps the graph, history and
current validation. In the browser, confirm that the download completed
before leaving the draft. Qt can report completion of the file write.
A draft matching its saved state closes immediately. See the [editor checks](READING_PLAN.md#starting-a-molecular-draft)
for both hosts. Draft persistence and invalidation of dependent interaction
contexts follow the
[saved draft profile](#saved-workspace-drafts-and-interaction-scope).

Stage the browser workspace with `--editor` and the reviewed
`site/samples.json` from the [guided review archive](evidence/workspace_visual_review_guided_20261201.zip).
Start `node <site>/server.mjs` in the development checkout with the selected
Python environment. The server reports its private access file. Use the
[desktop editor profile](../desktop/README.md#enable-molecular-draft-editing)
for the standalone Qt window.

```bash
node devtools/stage-workspace.mjs "$site" --snapshots --editor "$samples"
node devtools/receive-workspace-draft.mjs chromium "$site" "$chromium_receipt"
node devtools/receive-workspace-draft.mjs qt "$site" "$qt_receipt" ../sabueso
node devtools/receive-desktop-draft.mjs "$desktop_install" "$desktop_receipt" ../sabueso
```

The browser and Qt workspace receivers exercise the HTTP route. The local
desktop receiver invokes the executable from a private wheel installation
and exercises the Qt WebChannel route. Both routes use the same versioned
request and bound native reply. [P6.1](https://git.uibcdf.org/MolI/molsyssketcher/issues/60)

The December 5 receiving passes seven editing checks in Chromium 158 and the
installed Qt 6.11.2 editor, and thirteen including host controls in Sabueso
Qt 6.11.2. The checks prepare ethanol, change a bond order, reject the neutral
oxygen triple bond, remove a terminal carbon, add an atom and bond, remove a
bond, and discard the draft. Every host uses RDKit 2026.09.2.
[Executed receiving](evidence/workspace_draft_editing_20261205.json)

### Saved workspace drafts and interaction scope

**Save draft with both views** writes a `sketcher-workspace-draft` JSON file. It holds
the exact source workspace, declared graph, semantic selection and identity
counters. Drafts that fail chemical validation can be saved. **Open JSON**
checks the whole file before replacing the workspace and restores the draft at
a fresh revision. The draft drawing becomes available after explicit RDKit
validation. **Undo opening** restores the previous workspace and its draft
declarations. **Save workspace** captures the two source views.

Both draft file kinds and **Export for MolSysMT** use schema 1 for C/N/O
and schema 2 if the retained source or edited graph contains a halogen.
Removing the last halogen from a halogenated source still requires schema 2.
The source workspace keeps its own schema. See the
[compatibility checks](EDITOR_SCOPE.md#file-compatibility).

An accepted chemical edit retires interaction contexts whose exact owner
parent matches the edited source. The Interaction View and its exported SVG
label those results historical. The original owner observations, quantities
and mappings remain inspectable. The saved draft records the retirement,
including when the graph returns to its original declarations. Pages that refer
to another structure, preparation or source generation keep their own scope.

The **Ethanol · water hydrogen bond** example uses the retained Baker–Hubbard
page from MolSysMT. The native control verifies the 0.3 nm distance, the
donor, hydrogen and acceptor roles, and the complete quantity records through
PyUnitWizard. The workspace restores those exact records alongside the draft.
The browser and Sabueso Qt receivers hold an actual RDKit reply across Open
and verify that the reply cannot validate the new revision. The three hosts
save identical draft bytes. [Executed receiving](evidence/workspace_draft_context_20261205.json) · [Forgejo #61](https://git.uibcdf.org/MolI/molsyssketcher/issues/61)

### Protect a modified draft

With a draft open, choose the file according to what you need to reopen.

| Open views | Keep the source and edits in `molecular-draft.json` | Keep the source without edits |
| --- | --- | --- |
| Molecule | Save draft with molecule | Save original molecule → `molecular.json` |
| Both | Save draft with both views | Save workspace (no edits) → `workspace.json` |

The same draft action appears below the drawing and before replacing
unsaved work. It preserves the graph even when RDKit cannot validate it.
**Export original molecule SVG** draws the molecular source. **Save session
(no edits)** keeps the system session separately. See the
[single-view and paired file formats](SYSTEMS_PROFILE.md#start-with-one-view).

If the pair exceeds the combined snapshot limits, **Save molecule with
draft** retains the molecular source and the edits in one file. Save
the interaction diagram separately before leaving. Follow the
[recovery sequence](SYSTEMS_PROFILE.md#save-a-large-pair) to reopen both.

**Open example**, **Open JSON** and **Undo opening** ask
before replacing a modified draft. **Cancel** or Escape keeps the editor,
selection and edit history. **Discard and continue** releases them only when
the replacement is ready. Opening an interaction diagram alone leaves the
editor intact and checks the relationship to the new page. An invalid
file leaves the previous data in place.

- In a browser or the HTTP workspace in Sabueso Qt, check that the draft file
  arrived before choosing **I saved a copy, continue**. Requesting a download
  leaves the draft marked as modified. If the download failed, retry or cancel.
- In the standalone Qt editor, a completed save from the prompt continues
  the opening. Canceling the file dialog or failing to write leaves the
  draft available for another attempt.

The comparison covers the draft graph, selection, identity counters and
retirement of the original chemical context. A reopened file starts with
no pending edits, even when its observations are historical. **Undo opening**
restores the prior draft and its saved state for joint replacements.

The editor registers `beforeunload` only while changes are pending.
Chromium controls the wording and may suppress the prompt without user
interaction. A requested download keeps the warning active. In standalone
Qt, closing the editor window requests WebEngine's normal page close.
Choose **Cancel** to stay and save, or **Discard** to leave. A canceled
or failed write leaves the edits available. The warning clears after a
confirmed native save of the current revision. Neither host writes a
recovery file automatically. A killed process or a system shutdown can
lose unsaved changes. [Close and reload checks](evidence/workspace_start_20261212.json)

### Undo and redo a draft edit

**Undo edit** and **Redo edit** restore the matching graph, prepared drawing
and semantic selection. The editor retains up to eight edit states. A new
chemical edit after Undo discards the redo branch. Atom and bond identity
counters advance across the history so newly added objects have fresh IDs.
Opening a draft file starts a new edit history from its saved declarations.

Restoration advances the live revision and retires previous drawing events
and provider replies. It can display the retained drawing for that graph.
Use **Validate with RDKit** for current validation. Interactions retired by
an edit remain historical even when Undo restores the original graph.
[Executed receiving](evidence/workspace_draft_history_20261205.json) · [Forgejo #62](https://git.uibcdf.org/MolI/molsyssketcher/issues/62)

### Stereo scope and chemical exports

**Export draft SMILES** and **Export draft MOL** become available after RDKit
validates the current draft. Both files come from that preparation. RDKit
reopens its isomeric SMILES and checks its MOL round trip before the workspace
receives the files. Edits, Undo, Redo and reopening a draft require fresh validation
for export. The separate workspace file retains the original declaration,
source references and interaction records.

The initial editor supports graphs whose meaning does not require a stereo
assignment. A prepared source with declared tetrahedral or double-bond stereo
shows a read-only notice. Its inspection details remain available and
**Export original SMILES**, **Export original MOL** or **Export original SDF**
writes the retained declaration when that format is available. RDKit also
checks for potential stereo when opening a source and validating an edit.
For example, an edit that produces `CC=CC` makes a geometric assignment
possible and receives an unsupported-stereo result. The draft stays editable.

The staged tests open assigned tetrahedral and alkene controls, verify the
stereo refusal, and download both chemical files after removing a terminal
carbon from ethanol. The actual exports reopen as methanol. The installed
Linux editor saves them through native file dialogs.
[Executed receiving](evidence/workspace_draft_chemical_export_20261205.json) ·
[Forgejo #63](https://git.uibcdf.org/MolI/molsyssketcher/issues/63)

### Hand a validated draft to MolSysMT

**Export for MolSysMT** saves `validated-molecular-draft.json` from the
current RDKit validation. The file holds the revision, retained
source declaration and context, the edited graph and its semantic IDs, the
validation provider, and the native SMILES and MOL. The button becomes
available again after a successful validation following an edit, Undo, Redo
or reopening a draft. The owner file represents that submitted revision.
To resume editing, use **Open JSON** with the file written by **Save draft**.

From the development checkout, use the Linux Python environment with RDKit
and MolSysMT's H5MSM 1.0 writer. The second argument selects a new local
topology file. With only the draft argument the command prints the receipt
after native conversion.

```bash
python -m devtools.molsysmt_adapter.receive_draft \
  "$draft_directory/validated-molecular-draft.json" "$draft_directory/topology.h5msm"
```

The receiver revalidates the draft against its retained source. It compares
the SMILES and the ordered atom and bond graph read from the MOL. It removes
drawing coordinates before converting and checks the native topology and
labels. H5MSM publication follows a successful native readback and uses a
new path. The receipt binds the input digest, source and validation revision
to the received runtime, atom and bond indices, and output digest.
For in-memory work, `receive_validated_draft(file_bytes)` returns the
MolSysMT system and receipt.

The terminal-carbon control produces methanol with `atom:1`, `atom:2` and
`bond:1` and zero structures in all three hosts. The ethanol–water
observation remains attributed to its historical source workspace. Pose
preparation and interaction calculation are separate owner workflows.

[Executed receiving](evidence/workspace_draft_handoff_20261205.json) ·
[Forgejo #64](https://git.uibcdf.org/MolI/molsyssketcher/issues/64)

Introduce explicit edit tools for atoms and bonds, selection/deletion, fragment
placement and coordinate manipulation. Extend rings/templates and advanced
features after the initial supported scope is validated.

Define each gesture's chemical meaning. Dragging an atom in a drawing changes
layout; changing its element or bond order changes chemistry. Stereo-sensitive
operations, including mirroring, need explicit provider-backed semantics.
Recheck the prepared depiction after orientation-sensitive changes. Preserve
the intended stereo meaning rather than treating a changed wedge as mere style.

Use transactional commands for undo/redo. A user action should have a coherent
history effect even when validation or layout runs asynchronously. Redo cannot
reapply a result against an unrelated document generation.

Use a bounded history policy and a separate saved/dirty marker. Restoring
historical content must not rewind live generations or revive old provider
callbacks. Reusing IDs for the same restored history objects does not
automatically revive their external correspondences.

## Drafts and validation

Preserve temporarily invalid or incomplete drafts. Display pending,
invalid, unsupported and execution-failed states distinctly. If the selected
chemical engine cannot represent a draft, retain it in the editor document and
report that limitation without data loss.

Separate explicit user edits from provider normalization proposals. Review
changes to aromaticity, hydrogens, charges, protonation or stereo instead of
silently replacing the user's declaration.

A chemical edit invalidates affected scientific layers and external
correspondences. A valid new mapping or calculation may re-enable them.
Undo requires coherent state restoration, not revival of stale async messages.

## Workflow submission

Scientific execution begins with an explicit snapshot and user action.
The scientific owner validates prerequisites such as protonation, conformer,
charge model, parameters and applicable method.

Docking, simulation or free-energy calculations are independent jobs with
their own inputs, ownership and lifecycle. Mouse movement is not an automatic
scientific execution request. Results identify the submitted revision even if
the user continues editing.

## Acceptance

Qualify the supported chemical scope, draft preservation, undo/redo,
revision-safe validation, source immutability and import/export round trips.
Have a maintainer/researcher review actual editing journeys before calling the
editor ready. Exploration can ship under its own scope beforehand.

### Review source preservation and interaction validity

Use the editor-enabled workspace with `Ethanol · water hydrogen bond`.

1. Choose **Examples**, select the ethanol case and press **Open example**.
   Check the ethanol source in Molecular View and the
   ethanol–water hydrogen bond in Interaction View. In the inspector select
   the observation and read its donor–acceptor distance of 0.3 nm.
2. Choose **Edit molecule**, select `C · atom:0` under **Atom**, and choose
   **Remove atom** and **Validate with RDKit**. The original ethanol figure
   stays above the editor, and the two-atom draft appears below its controls.
   The right panel displays
   **Historical interactions · original molecular context** with the same
   observation and distance.
3. Choose **Save draft** and select its file with **Open JSON** in
   the workspace header. If prompted, verify the
   download and choose **I saved a copy, continue**. Check the two remaining
   atom IDs, retained source, and historical observation.
   **Export for MolSysMT** becomes available after another validation.
   **Discard draft** returns to the original source workspace.
4. Open **Tetrahedral stereo · source review**. Check the notice about
   stereo-sensitive editing and use **Export original SMILES** to save the
   inspectable source declaration.

Record the reviewed source revision, host, observations, and the maintainer's
acceptance or issues to address in
[Forgejo #65](https://git.uibcdf.org/MolI/molsyssketcher/issues/65).

Diego completed these controls in Chromium on Nauta on 2026-12-05 and accepted
P6.6 under D56. The automated replay and native readback verify the separate
quantity and topology checks for the reviewed profile.
[Review receipt](evidence/workspace_draft_maintainer_review_20261205.json)

## Consequences for the interaction pillar

A molecular draft change invalidates dependent current observations without
destroying historical records bound to their original inputs. Undo/redo
advances live generations and cannot revive a stale interaction callback.
Recomputing preparation, a pose or contacts is a separate scientific-owner
action.

The internal editor receives the native ethanol context control above.
P6 receives the user-facing integration and its editing journeys.
