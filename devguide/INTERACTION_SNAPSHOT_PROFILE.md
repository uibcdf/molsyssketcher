# Interaction diagram snapshot profile

The first bounded I3.4 persistence increment is owned by
[Forgejo #15](https://git.uibcdf.org/MolI/molsyssketcher/issues/15).
It saves the supplied scientific bundle and explicit presentation for reopening
without a scientific calculation. It does not persist a host Card, Deck, file
location, service session or live view. The [receipt](evidence/interaction_snapshot_20261124.json)
records exact source/runtime, selectors, artifacts and remaining acceptance.

## Joint workspace files

`createSketcherWorkspace(container, { instanceId })` mounts two public
views in a connected HTML container. Use `workspace.views.molecular` and
`workspace.views.interaction` to operate each view independently. The
workspace file has `kind: "sketcher-workspace-snapshot"`, `schemaVersion: 1`
and the existing `molecular` and `interaction` view snapshots. Both
source identities retain their own meaning. The pair can include a
molecular reference and a diagram from a different analysis. Pinning
the reference is a separate session action.

The app starts empty and can [open either saved view first](SYSTEMS_PROFILE.md#start-with-one-view).
Call `replace`, `exportSnapshot` and `exportFigureSvg` on the individual
view in that case. A pending single diagram can be retired with
`workspace.views.interaction.cancelPending()`. The accepted scene and
selection stay available while a late verifier drains. Joint file
validation and `workspace.exportSnapshot()` still require both views.
Historical initial-open measurements below used automatic example
loading. Current receivers explicitly open the interface example and
record that entry path with timing results.

### Reading the two sources

`inspectWorkspaceRelationship(molecularDocument, interactionDocument)`
validates the prepared molecule and interaction diagram. Pass the two
accepted documents, for example `snapshot.molecular.document` and
`snapshot.interaction.document`. The returned value is immutable. Invalid
documents still fail their normal input checks. The function compares the
source pair, independently of selections, filtering and draft changes.

| Returned kind | Meaning |
| --- | --- |
| `independent` | No matching molecular identity occurs on the native parent axis. |
| `different-context` | The molecular ID occurs, but the owner, generation, state, structure or preparation differs. |
| `summary-only` | A matching context has a source summary without a prepared drawing to compare. |
| `conflict` | The context matches and the prepared documents differ. |
| `source` | The prepared parent matches exactly. No retained occurrence uses an atom of this parent. |
| `participant` | The prepared parent matches exactly and at least one retained role contains an atom bound to it. |

Only `source` and `participant` include the native `parentIndex` and
declared `label`. The index refers to the native axis even when panels
are reordered. Participation follows the occurrences on the loaded page.
A catalog entry alone cannot establish participation. A filtered-out
observation still belongs to the retained page. Use the inspector for
visibility, evaluation coverage and the original query count.

The workspace example displays the molecule ID and relationship in the
molecular panel, and the analysis ID and structure index in the interaction
panel. A single retained family uses the same `interactionTypeLabel(type)`
as the diagram. Headers follow accepted source replacements and Undo.
No relationship claim is serialized in the workspace or inferred from a
label. The historical draft warning refers to edits of the source and
remains separate.

### Visiting a prepared participant

`workspace.visibleParticipants` returns the prepared parents represented by
at least one visible role whose atoms all map to that parent. It uses the
validated parent index and atom bindings. The list follows diagram parent
order, includes each qualifying parent once and excludes summaries. An empty
filter or a retired diagram gives an empty list. Read the list again after
a filter or diagram change. Use `inspectWorkspaceRelationship` for membership
in the entire retained page.

`molecular.createReturnPoint()` captures the accepted drawing in memory and
returns a function bound to that view. Call it before the first visit. Keep
the function while visiting other participants, then await its result to
return. The usual replacement result reports success, refusal, supersession
or disposal. The source, layer, annotations and any prepared chemical exports
travel together. The camera uses the original nonphysical drawing units.
The selection is rebound to the restored scene generation. The function
cannot act on a later workspace. Drop it on return or retirement.

The workspace UI uses this mechanism after **Pin reference**. A participant
visit replaces only the molecule and starts with its own drawing, without
the previous selection or overlays. The diagram keeps its live drawing,
selected observation, camera, filter and layout pins. The
[draft prompt](EDITOR.md#protect-a-modified-draft) applies before switching.
Canceling leaves the editor intact. Explicit discard releases the draft on
successful replacement. Returning to a saved draft requires fresh validation.

**Save workspace** writes the displayed pair. The file omits the temporary
reference, camera and selection. **Undo opening** restores the previous
displayed pair with a new session. Refusing a new file keeps the current
return point available.

### Following a role to an atom

`workspace.selectedRole` resolves the current participant selection in
the visible interaction scene. It returns `null` for a cleared selection,
a retired page or a selection of another kind. Read it again after any
change to the scene or pick. The result retains the native `member`,
including its occurrence, participant index, role and atom bindings.

| Kind | Available information |
| --- | --- |
| `prepared` | The exact parent and all its participating semantic atoms in binding order. Resolve each by parent index and atom ID. |
| `summary` | The supplied parent label, atom IDs, reason and provenance. No prepared molecule is available for this parent. |
| `multiple-parents` | The bindings span sources. There is no single molecule to show. |

Use **Choose a role** above the diagram, click a role row in the drawing
or use **Select target** in the interaction inspector. This leaves the
other pane unchanged. For a single prepared atom, the action beside the
[contact reading](WORKSPACE_DESIGN.md#read-a-contact) opens the parent and selects the atom in
that drawing. **Inspect temporarily** respects the pinned reference and
the draft prompt. If the role changes during that prompt, the prior decision
expires. A conflicting document disables the action. For a multi-atom
role, each button follows one member while retaining the complete
group. The carrier index comes from the native binding. If an exact
covalent source map exists, the button also shows the deposited index and ID.

**Select atom in Molecular View** reuses an exact current drawing and its
camera. If the atom is outside the viewport, the drawing fits again.
The molecular inspector reports the selected element and ID. The role,
filter, diagram camera and layout remain in place. Clearing or filtering
out the role retires its action without changing the molecular selection.

### From a molecular atom to its roles

`workspace.matchingRoles` returns a frozen array of `WorkspaceRoleMatch`
values for the selected atom. Matching requires the current scene,
the exact parent context and document, and the atom ID on that parent.
Each result exposes the complete native `member` in occurrence and
participant order. A `null` `visualId` means the membership has no target
in the visible scene. A water oxygen may match both legs of a path.
An unrelated molecule, a bond or a cleared selection yields no matches.

The example lists these actions below the molecular inspector. Only
an explicit choice of a visible match selects the interaction role.
The callback checks both live views and the original selection. Read the
matches again after any selection, filter or document change.

### Preparation and verification in the workspace

`createSketcherWorkspace(container, options, verifyPage?, prepareSource?)`
passes the two optional provider functions to their respective views
on each mount. The example's **Import molecule** prepares the molecular
source through RDKit. On success the diagram stays mounted and the
relationship is recomputed. A malformed source, an unsupported record,
an unavailable provider or cancellation leaves both panes available.
The [editor profile](EDITOR.md) still determines whether the new source
can be edited.

The verification label reads `pageVerifiedByHost` from the accepted
interaction page. In the strict HTTP and [local Qt](../desktop/README.md#verify-interaction-measurements)
stages, the Python service checks
the page's original qrec/0.3 record text with PyUnitWizard. An invalid
seal, incompatible unit or missing text prevents committing either
pane. No verification state is serialized. Both default hosts report
schema checks even after opening a workspace previously accepted by a
strict host. The complete figure flags unverified measurements in the SVG.

For [system sessions](SYSTEMS_PROFILE.md#resume-a-system-session),
`workspace.replace(snapshot, { verifyPage })` requests verification on
this opening only. A verifier installed when creating the workspace takes
precedence. A refused candidate leaves both accepted views in place.
Cancellation retires the candidate while its pending verifier drains.
Subsequent ordinary openings and undo use the workspace's original policy.

Both profiles check the full native relation catalogue against MolSysMT's
declared evaluation scope. Known source atom indices must be distinct.
Unknown positions may repeat as `-1`. An internal relation must stay in the
selected atoms. An incident relation must touch the selected atoms. A
between relation must touch both disjoint sets. Mediators may be outside
those sets. Every member must remain within the declared universe.
The display query and visual filters do not change these checks.

### Opening and saving

`workspace.replace(file)` prepares both views in a hidden, inert mount
and publishes the pair together. Acquire the new `workspace.views`
references after acceptance. Either preparation can refuse while leaving
the current views, camera, selection and host controls usable. The queue
admits one opening and the newest waiting request. Use `cancel()` to
retire opening work, and `dispose()` to remove the workspace. A successful
replacement retires the old views and opens fresh cameras and selections.

With `rememberPrevious: true`, a successful replacement retains the prior
complete accepted workspace in memory. `canUndo` reports whether that
snapshot is available. `undo()` uses the same atomic publication path and
consumes the history after a successful restore. Failed or canceled openings
preserve the saved history. A retired pane or a previous pair above the
workspace file budget leaves history empty after the next successful opening.
Restoration opens fresh view identities, camera and selection. The reference
host exposes the action as **Undo opening**.

`exportSnapshot()` captures the current accepted pair.
`exportFigures()` captures that same snapshot with the two complete SVG
figures and their native criteria, coverage, visible subset and units.
Both exports require two live, accepted views. A retired native dependency
can be inspected in its view's history while the pinned molecule remains
live. Reopen an explicit file to restore a complete pair. File bounds use
the shared JSON limits over both view snapshots together.
The figure receiver compares drawing and metadata with stable replacements
for each export's generated SVG IDs.

The reference host opens files through its native file control and writes the
workspace and the two SVGs through the browser download boundary. The
staged example exercises a native water-mediated interface, a ligand-centered
ring case and the historical 1BRS source-summary window. The RDKit BTS
reference and native atom layers remain in the saved pair. Python reopens the
MolSysMT quantity records and the RDKit mass records from the actual exports.
[Forgejo #42](https://git.uibcdf.org/MolI/molsyssketcher/issues/42)

After building with the pinned tools, use fresh paths in task-owned scratch.

```bash
python -m devtools.scientific_layer_example "$work/science.json"
node devtools/stage-workspace.mjs "$work/site" "$work/science.json"
node devtools/receive-workspace.mjs chromium "$work/site" "$work/chromium"
PYTHONPATH="$sabueso" node devtools/receive-workspace.mjs qt "$work/site" "$work/qt" "$sabueso"
python -m devtools.check_owner_exports workspace "$work/site/samples.json" "$work/chromium"
python -m devtools.check_owner_exports workspace "$work/site/samples.json" "$work/qt"
```

For interactive use, start `node "$work/site/server.mjs"` and open the URL
from the reported access file. The same reference host runs in Chromium and
the bounded Sabueso Qt development window. Card/Deck adoption and wider
installed-package/platform acceptance have separate plan steps.

### Host teardown during publication

During replacement, the host can run a custom element's
`disconnectedCallback` as the old mount is detached. The callback receives
the visible new pair through `workspace.views` and can undo it when prior
history is available. Closing the workspace from that callback resolves
the opening as disposed and releases both pairs. Focus returns to the
workspace only when it was inside the retired pair and the browser has
returned it to the document body. A control focused by the host keeps focus.

Chromium and Sabueso Qt reproduce the old pair, incomplete history, stolen
focus and live mount left by a callback that closes during publication.
The corrected build restores the exact earlier snapshot through a callback
that invokes Undo. A separate callback closes both pairs and leaves the
host's unrelated control mounted. The full native file receiver passes 35
checks in Chromium and 41 in Sabueso Qt, including ordinary focus transfer,
supersession, refusal and exact reopening.
[Custom element reactions](https://html.spec.whatwg.org/multipage/custom-elements.html#custom-element-reactions) ·
[Executed receipt](evidence/workspace_publication_callbacks_20261130.json) ·
[Forgejo #42](https://git.uibcdf.org/MolI/molsyssketcher/issues/42)

#### Closing from blur or restored focus

The new pair stays in its staged position beside the outgoing pair. Both
panes and the undo history are available when the outgoing pair retires.
Closing the workspace from the old SVG's blur event removes both mounts.
Closing it from restored focus on the new pair also returns `disposed`.
When the host focuses its own control, that control keeps focus and the
new pair occupies the outgoing pair's position among host siblings.

The original Chromium build reinserted an empty mount after closure from
blur. It returned `accepted` after closure from the incoming mount's focus
event. Chromium and Sabueso Qt receive both corrected outcomes plus the
existing focus and native file journeys.
[Workspace focus receipt](evidence/workspace_focus_publication_20261130.json)

### Reentrant opening during staged teardown

An opening or cancellation can retire a hidden pair after both panes have
prepared, before the workspace publishes them. The retired pair is detached
from the workspace's candidate slot, and the controller records the current
intent before removing its DOM. A disconnect callback that requests another
opening can therefore supersede the operation that retired the pair.

The Chromium baseline lost that newer opening during both replacement and
cancellation. The replacement also left a second mount. The corrected
Chromium and Sabueso Qt receivers adopt the exact latest pair in both cases
and retain a single mount. The ordinary file intake, native downloads,
successful publication callbacks and independently operable views receive
the same run.
[Executed receipt](evidence/workspace_staged_teardown_20261130.json) ·
[Forgejo #42](https://git.uibcdf.org/MolI/molsyssketcher/issues/42)

### Canceling a workspace with host verification in flight

Canceling a staged opening settles its caller as `superseded` and keeps
the accepted pair and selection available. The canceled verifier receives
its abort signal. If it keeps working, a successor waits before starting
another staged verification. A pane deadline can settle the pane's own
caller early. The workspace waits for the pending host call before another
staged mount starts verification.

The Chromium baseline holds the canceled caller until the host replies.
Settling that caller by itself leaves a second failure when the pane has
a configured deadline. The next verifier starts before the canceled host
call finishes. The corrected Chromium and Sabueso Qt controls hold the
host response open with and without a deadline configured and verify one
active mount, the original selection and no new verification. Releasing
the held call lets the newest opening restore the exact snapshot and
retain undo history.
[Executed receipt](evidence/workspace_canceled_verification_20261130.json) ·
[Workspace #42](https://git.uibcdf.org/MolI/molsyssketcher/issues/42) ·
[Preparation #43](https://git.uibcdf.org/MolI/molsyssketcher/issues/43)

### Disposing a workspace with host verification in flight

`dispose()` removes the active and staged mounts, aborts the staged
verification and settles running and queued openings as `disposed`.
`workspace.work.running` continues to report the staged verification
until its host settles. A late result leaves the workspace closed.

With a held host verifier, the original Chromium build removed both
mounts and settled the queued opening while the running caller still
waited. Chromium and Sabueso Qt now receive both `disposed` results
before the verifier settles. They observe one running verifier and zero
mounts at that point, then zero running work after release. Both hosts
also repeat the cancel and exact recovery path with and without a pane
deadline. The held verifier is a controlled test of the public API.
[Executed receipt](evidence/workspace_disposal_verification_20261130.json) ·
[Forgejo #42](https://git.uibcdf.org/MolI/molsyssketcher/issues/42)

### Native file downloads from relocated resources

Set `MOLSYSSKETCHER_INSTALLED_PREFIX` when staging the site from a verified
resource prefix. Use `--native-downloads` with the full workspace receiver
in both hosts.

```bash
MOLSYSSKETCHER_INSTALLED_PREFIX="$prefix" \
  node devtools/stage-workspace.mjs "$work/site" "$work/science.json"
node devtools/receive-workspace.mjs chromium "$work/site" "$work/chromium" --native-downloads
PYTHONPATH="$sabueso" node devtools/receive-workspace.mjs qt "$work/site" "$work/qt" "$sabueso" --native-downloads
```

Chromium waits for completed Playwright downloads. The Qt development
receiver enables downloads to its task-owned directory using the page
DevTools command. Both receivers open the JSON written by the host via the
file input. Each rerun also downloads the two SVGs and opens the saved
missing-mass workspace from its own path.
[DevTools page download command](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-setDownloadBehavior)

With current development bytes, Chromium passes 30 checks and Sabueso
Qt 6.11.2 passes 36. The relocated resource layout and an offline npm
installation share the same 82 ESM and declaration files. PyUnitWizard
reopens the sealed owner records from the actual downloads. The saved
missing-mass workspaces are byte-identical. The edited workspaces differ
only in the coordinates of a pin derived from their respective diagram
bounds. Each host restores its own coordinates exactly.

The frozen `baf92f5` Conda archive also passes from a fresh installation on
Nauta's connected display. The receiver now scopes its selection and disabled
button checks to the inspector fieldset. The drawing navigation lock precedes
the inspector in the panel and the earlier selector clicked that lock.
Chromium passes 41 checks and Sabueso Qt passes 47. The saved missing-mass
JSON is byte-identical across hosts, and each host reopens its edited pin
coordinates exactly. PyUnitWizard verifies the scientific records in both
sets of files. The original Ixtlilton archive was installed in a new Nauta
prefix and passed those same 41 Chromium and 47 Qt checks. Both receipts
verify the same installed resource manifest.
[Original Conda archive rehearsal](evidence/nauta_exact_conda_rehearsal_20261203.json) ·
[Qualified Ixtlilton archive](evidence/ixtlilton_candidate_qualification_20261203.json)

The recipe's installed test also requires the snapshot export and
replacement methods on both views and on their joint workspace. Its
current relocated resources pass. The historical private archive stops at
the missing workspace factory, before its file data could be received. D49
qualifies the later archive for the declared Chromium and Qt profile.
[Executed receipt](evidence/installed_workspace_files_20261130.json)

#### WebKitGTK native downloads and reopen

WebKitGTK 2.52.6 uses the same relocated resource manifest and prepared
input as the Chromium and Sabueso Qt checks above. The 82 built modules
and declarations match the offline npm installation. A private Xvfb
MiniBrowser session writes to a task-owned XDG Downloads directory.
WebDriver supplies the written path to the real file input. The receiver
records trusted button clicks and trusted file-change events.
[Default WebKitGTK download destination](https://www.webkitgtk.org/reference/webkit2gtk/stable/method.Download.set_destination.html) ·
[WebDriver file input](https://www.w3.org/TR/webdriver/#element-send-keys)

The ten checks receive the workspace JSON, both SVG figures and a second
workspace with intentionally missing masses. The valid JSON reopens with
the exact native page, filter, collapsed parent and pin. A wrong-schema
file preserves both accepted views and their original SVGs. The missing
mass example reopens with the original source and explicit missing marks.
PyUnitWizard reopens the sealed owner measures from the native downloads.

The three hosts produce identical missing-mass JSON. Only the coordinates
of the same host-measured interaction pin differ in the edited workspace.
The WebKitGTK unit peaks at 87 tasks with zero rejections. This receives the
development resource layout. The exact Conda candidate remains pending.
[Executed receipt](evidence/installed_workspace_webkit_20261130.json)

#### Firefox ESR native downloads and reopen

Firefox 153.8.0 ESR uses the same relocated resource manifest, offline npm
module bytes and prepared workspace input. It starts directly at the local
site in a fresh headless profile. WebDriver BiDi directs native downloads
to a task-owned directory and supplies the actual file paths to the Open
control. The same ten file checks as WebKitGTK receive trusted clicks and
file selection. The service peaks at 118 tasks with zero rejections.
[BiDi download behavior](https://w3c.github.io/webdriver-bidi/#command-browser-setDownloadBehavior) ·
[BiDi file selection](https://w3c.github.io/webdriver-bidi/#command-input-setFiles)

Firefox writes the workspace JSON and both complete SVGs. It restores the
exact filtered, collapsed and pinned state from the downloaded JSON. A
wrong-schema file preserves both current panes. The missing-mass workspace
reopens with the original source and explicit absence. PyUnitWizard with
Pint independently verifies the sealed inputs in the written JSON and SVGs.
All four hosts produce identical missing-mass JSON. The edited workspace
differs only in the host-measured coordinates of the same pin. Exact
current Conda-candidate validation remains under P5.3.
[Executed receipt](evidence/installed_workspace_firefox_20261130.json)

### Return through browser history

When the browser keeps the workspace page in its back-forward cache, the
page retains both views, selection and undo history. An ordinary document
unload disposes both views and their inspectors. In Chromium, the targeted
receiver restores the same page twice, verifies the original SVGs and
selections, uses Undo opening and then verifies disposal on reload.

```bash
node devtools/receive-workspace-history.mjs "$work/site" "$work/history"
```

The receiver uses local intercepted resources that permit the browser
history cache. The staging server continues to serve its original
`Cache-Control: no-store` profile.
[Browser lifecycle](https://web.dev/articles/bfcache) ·
[Executed receipt](evidence/workspace_history_and_initial_open_20261129.json)

## Capture and reopen

```javascript
import {
  createInteractionSvgView,
  parseSketcherJson,
  prepareInteractionDiagramSnapshot,
} from "@uibcdf/molsyssketcher";

const view = createInteractionSvgView(mount, { instanceId: "current-diagram" });
await view.replace(suppliedDiagram);
const saved = view.exportSnapshot();
const text = JSON.stringify(saved);
// Check the original file before the snapshot schema.
const received = prepareInteractionDiagramSnapshot(parseSketcherJson(text));
const result = await view.replace(received);
```

`InteractionDiagramSnapshot` is an immutable JSON object with these exact fields:

| Field | Current meaning |
| --- | --- |
| `schemaVersion` | `1` for the original seven-field format, `2` for an explicit filter in original diagrams, `3` for source summaries with a filter, `4` for a comparable atom-layer bundle with a filter, `5` for pharmacophore data, `7` for author notes with exact participant bindings. Version 6 is retired. |
| `kind` | `interaction-diagram-snapshot` |
| `coordinateSystem` | `nonphysical-drawing-units` |
| `routingAlgorithm` | Exact current `rectilinear-congestion@2`; unsupported algorithms refuse |
| `document` | Complete supplied `InteractionDiagram`: original prepared declarations, semantic/display and source bindings, native page/provenance/quantity records, composition and explicit groups |
| `pins` | Complete explicit parent/observation panel positions; empty deliberately restores automatic placement |
| `presentation` | Complete current chemical-detail declaration and optional `observationLayout`; empty `collapsedParents` deliberately restores full detail |
| `filter` | Required for schemas 2–5 and 7. `occurrenceIndices: null` shows all retained native observations |
| `atomLayers` | Required for schemas 4, 5 and 7. Schemas 5 and 7 allow null. Exact comparable prepared-participant layers, including native results, units, scale, atom bindings and missing values |
| `pharmacophore` | Required for schemas 5 and 7. Schema 7 allows null. |
| `notes` | Required only for schema 7. The page target and ordered author notes with their original bindings. |

For layer-free files, source-summary diagram schema 2 uses snapshot schema 3
and original diagram schema 1 uses schemas 1/2. Schema 4 admits both diagram
schemas with a valid layer on at least one prepared parent. Older readers reject
newer versions. See
[the source-summary extension](REAL_INTERFACE_PROFILE.md) for exact receiving.

For eligible two-sided source summaries, the optional value
`"between-source-summaries"` restores the selected observation column. The field
is absent in earlier files, which reopen with the original presentation.
The [layout profile](INTERACTION_LAYOUT_PROFILE.md#observation-column-between-source-summaries)
defines the exact receiving scope and manual pin behavior.

Schema 1 stays exact and means all retained observations. Schema 2 adds the
required whole-observation `filter`; older readers cannot read schema 2. Capture
emits schema 1 for `occurrenceIndices: null`, schema 2 for an explicit set. See the
[filter/inspection extension](INTERACTION_INSPECTION_PROFILE.md) for current receiving.

Capture emits schema 4 for a quantitative layer alone. Admission uses
the normal `prepareInteractionAtomLayers` validator and requires exact page,
parent and provider correspondence. Reopen restores the layer and its filter
with a fresh scene and a fitted camera. A stale layer rejects the whole incoming
snapshot. The gallery receives a new JSON file through its existing file input
in Chromium and Sabueso Qt. [Evidence](evidence/interaction_reading_20261125.json)

The existing diagram, pin and detail validators retain ownership of their
contracts. The coordinate declaration applies to panel pins; native quantity
records retain their original units and declarations. Source/context mismatches, incomplete maps, unsupported schemas,
physical-coordinate declarations, stale indices, unsafe JSON, unknown fields and
bounds violations refuse explicitly. Pure snapshot admission validates retained
data; font measurement and geometric pin conflicts are checked when reopening
in a view. This validates a supplied historical declaration, not its external
authenticity or scientific correctness. No quantity is decoded in TypeScript.

`exportSnapshot()` captures the accepted state, including while another request
is pending or has failed. It refuses before acceptance and after disposal.
Returned records and nested source data are immutable. The original text/native
records are retained as data; JSON formatting of the enclosing file is host-owned.
The existing depth/node/text, native-page, diagram, pin and detail limits apply.
The gallery's file picker additionally caps a file at 8 MiB before reading it.
It rejects [repeated field names](SYSTEMS_PROFILE.md#repeated-fields-in-a-saved-file)
and invalid UTF-8 before replacing the drawing or its saved presentation.

Version 4 also carries the explicitly versioned BindingMT surface layer.
New files use atom-layer schema 2 for this profile. The prior nested schema
remains readable. The surface envelope binds the original owner record and
both prepared participants to the same source frame and chemical state.
[Surface profile](INTERFACE_SURFACE_PROFILE.md)

### Author notes on a retained page

Use `interactionNotesTarget(document)` for the document ID, analysis,
structure index, native offset, ordered occurrence indices, query,
parent contexts and frame correspondence. The validator
`prepareInteractionNotes(input, document)` compares this exact `target`
and every entry in `notes` against the retained page. Each note carries
`occurrenceIndex`, `relationIndex`, `participantIndex`, `text` and
`bindings`. Each binding holds a native role, its ordered atoms
(`index`, `sourceIndex`, `parentIndex`, `atomId`) and its periodic
image or null. A whole contact includes every role in native order.
Use `createInteractionNote` when authoring a new note on the live page.
A saved note must supply the original bindings for comparison.
A null participant addresses the whole occurrence. Otherwise the index
is the zero-based native position in that relation. Only one note per
anchor is allowed. Use one to 32 single-line notes of at most 240 UTF-16
code units each. The text must be trimmed and free of control characters.

```ts
const { document, scene } = view.state.accepted!;
const row = scene.topology.observations[0]!;
view.setNotes({
  target: interactionNotesTarget(document),
  notes: [
    createInteractionNote(
      document,
      {
        occurrenceIndex: row.occurrenceIndex,
        relationIndex: row.relationIndex,
        participantIndex: null,
      },
      "Check the source preparation",
    ),
  ],
}, scene.generation);
```

The immutable `view.notes` bundle survives relayout and filtering.
`setNotes(null, scene.generation)` clears it. A stale generation or an
invalid bundle leaves the previous notes intact. A new document takes
only its own supplied notes. The snapshot uses schema 7 while notes are
present. Clearing them restores the schema selected by the remaining
layers and filter. Existing schemas 1–5 continue to open.

Development schema 6 stored only positions. The original atoms can be
ambiguous after a page change. Opening such a file raises
`unsupported-schema` at `$.notes` and leaves the accepted views intact.
Keep the old file, inspect the original page and recreate each note
after checking its role and atoms. This applies to diagrams, workspaces,
drafts and sessions. The checks establish consistency with supplied
data. Scientific verification still requires the original owner records.

The complete SVG includes all committed notes in `figure.authorNotes`.
Only visible occurrences have printed note text. The caption carries
`data-author-note` with the occurrence index and, for role notes,
`data-note-participant` with the native participant position.
The [reader](reporting_protocol.md#verify-contact-notes) compares the
anchors, printed text and the original page's quantity records.

## Exact owner quantity JSON

New prepared inputs retain the producer-side JSON text beside each displayed
record. A native page uses `native.quantityRecordsText` for the whole field
map. An atom layer uses `quantity.recordText`. BindingMT's full surface
object uses `surface.recordText`, and the hypothesis uses
`directionTolerance.recordText` for its angular criterion. SVG inspection
metadata exposes the page text at `inspection.quantities.recordsText`.

These additive fields survive Save, Open and SVG export without numeric
reserialization. TypeScript checks that the parsed text agrees with the
supplied object and retains the original string. The Python owner reader
verifies the seals and units. The surface file and figure retain the full
BindingMT record and both independent per-atom area records.

Older inputs with object-only records remain readable for display. A prior
export with altered numeric tokens needs its original provider output for
native seal verification. All-missing atom layers omit the text.
[Forgejo #36](https://git.uibcdf.org/MolI/molsyssketcher/issues/36)

## Atomic replacement and lifetime

A snapshot reopens through the existing one-running/newest-queued `replace`
operation. It supplies its own pins and detail even for the same scientific
context; ordinary diagram replacement keeps its existing compatibility rule.
Document, scene and SVG publish together. An invalid or conflicting snapshot
preserves the accepted document, scene, original inputs, pins, detail, selection
and DOM. Superseded requests and disposed views cannot publish late results.

Reopening rebuilds measured glyphs and layout, with a fresh scene generation,
local visual IDs and owned DOM resources. It clears transient selection/focus
and retires old DOM events. Independent instances remain independent. Snapshots
do not serialize live instance/generation IDs, selection, measured geometry,
theme, viewport size, credentials or external application state. They are not
pixel-identical render archives: host fonts/metrics can differ, and a pin conflict
then refuses rather than moving a saved panel. Chemical preparation and native
interaction detection are never rerun by capture or reopen.

## Development example and executed receiving

`npm run demo` links to the interaction gallery. **Save diagram** downloads the
current snapshot; **Open diagram** restores a saved file or visibly refuses it
with the drawing preserved. A reopened source appears as **Opened diagram**;
its partial detail and pins survive theme changes. Opening a new snapshot closes
the gallery's separate comparison so it cannot show an unrelated old reference.
File/storage and broader application journeys remain host-owned.

Three public-module controls cover all nine mapped native diagrams in both
modes, exact retained inputs/quantities/original declarations, pin/detail round
trips, fresh visual scope, invalid/unsafe/oversized inputs and deferred measured
conflicts. Three added browser controls receive independent reopen, lifetime,
failed/burst/disposed replacement, explicit empty layout and actual Save/Open
with malformed, unsupported and oversized file refusals. Existing chemical DOM
receiving now includes 104 drawings: 26 prepared fragments in baseline, pinned,
summarized-then-expanded and snapshot-reopened presentations. Native RDKit
reconstructs the actual painted chemical bonds and compares native round trips.
The earlier 26/52/78 drawing profiles retain their original scope and remain
readable. Fresh native composition receiving crosses the same built snapshot API
through pytest-receptor; this does not requalify the interaction detectors.

At this earlier receiving I3.4 was partial. The bounded visual-filter/Qt extension is received separately; broader
historical/renderer migrations, actual consumer storage and researcher reproducibility acceptance
remain pending. The separate [BTS handoff](SABUESO_HANDOFF.md), both primary-view
minimums, current-model 2D/3D, actual Conda archive/publication and production
editing retain their own acceptance. No sibling source or shared environment
is changed by this profile.
