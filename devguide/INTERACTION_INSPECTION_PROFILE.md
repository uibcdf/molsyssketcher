# Interaction filters and figure context

The bounded I2.6/I3.4/I3.5 increment is owned by
[Forgejo #17](https://git.uibcdf.org/MolI/molsyssketcher/issues/17).
Its [receipt](evidence/interaction_inspection_20261124.json) distinguishes public
module, fresh native transfer, browser, native drawing, Qt and installed asset
receiving. Both modes retain the complete supplied scientific bundle. This is a
visual filter over a retained native page, with no detector or quantity decoder.

```javascript
const accepted = view.state.accepted;
view.setFilter(
  { occurrenceIndices: [1] }, // Exact retained native indices, never row numbers.
  accepted.scene.generation,
);
const context = view.inspect();
console.log(context.display, context.coverage, context.pagination);
const saved = view.exportSnapshot();
await view.replace(saved);
view.setFilter({ occurrenceIndices: null }, view.state.accepted.scene.generation);
```

The later [source-summary extension](REAL_INTERFACE_PROFILE.md) adds explicit
unavailable chemical detail under diagram schema 2/snapshot schema 3. This does
not change original diagram/snapshot 1/2 or the native filtering contract below.

## Structure identity

`inspectInteractionDiagram(scene)` reports `structureIndex` in the analysis
and `sourceStructureIndex` from the native structure map. Its `systemFrame`
and `getInteractionSystemFrame(diagram)` expose the same checked declaration
for H5MSM summaries. Both return `null` for a diagram without this attachment.
The exported SVG carries these fields in the root and inspection metadata.
The inspector and complete figure use the same `scope` lines, including the
one-based range of a partial query. [Examples and index conventions](SYSTEMS_PROFILE.md#identify-the-structure-in-an-export)
explain how to read them.

`SystemFrame` contains the zero-based analysis, source, stored structure
and chemical state indices, plus the exact preparation reference.
`describeSystemFrame(frame)` formats a checked frame for display. Admission
compares each summary with its parent, the native page and the other summaries.
This also applies to earlier H5MSM summaries without indexed atom details.
Other providers can retain their own provenance. Authentication of the source
and its state mapping requires the original file and a fresh host read.

## Display and retained meaning

`InteractionDiagramFilter.occurrenceIndices` is `null` for all retained
observations, `[]` for none, or unique exact retained native occurrence indices.
Admission sorts the explicit set without changing native page order. Unknown,
noninteger, duplicate and out-of-page indices, extra fields and unsafe JSON
refuse. Filtering happens after complete native/diagram admission; it cannot
bypass the retained page/fragment budgets. It selects complete observations,
including every ordered participant, compound atom set, direction, repeated
mediator and image declaration. Partial-role filtering is not supported.

The scene's `document` and `topology` remain complete. Only rendered
`observations`, `incidences` and nonempty group chips are restricted. Every parent
fragment remains, with its original mapped chemistry. Group/summary counts label
shown and retained roles when filtering is explicit. Headers, accessibility text,
inspection and the example legend distinguish display counts from native page
coverage. `filtered-empty` never replaces `evaluated-empty`, `unevaluated` or
`partial`, and establishes no absence outside the retained/evaluated source.

A molecular or parent-summary pick's `memberships`, and a native pick's
`native.memberships`, retain their complete native context. The additive
`visibleMemberships` reports its displayed subset. `member` still identifies the
exact selected participant. Hidden visual observation/role/group targets cannot
be selected; the source context remains inspectable through the public context.

## Atomic changes and persistence

`setFilter(filter, expectedSceneGeneration)` uses the same atomic relayout as
pins/detail. It refuses before acceptance, during replacement, for a retired
generation or after disposal. Invalid filters and measured conflicts preserve the
accepted document, scene, DOM, pins, detail, selection and camera. Successful
relayout retains document generation, advances scene generation, clears transient
selection/focus, refits the camera and retires old input. Pin/detail relayout keeps
the accepted filter. Independent views retain independent state.

Hidden observation pins remain retained. Unhiding restores their exact positions;
if later panel changes conflict, unhide refuses without moving/dropping pins.
Ordinary replacement retains the filter only for the existing exact native-page,
composition and depiction compatibility relation. A new context resets it.

[Snapshot schema 1](INTERACTION_SNAPSHOT_PROFILE.md) keeps its exact original
seven fields and means all retained observations, even when opened over a
filtered scene. `exportSnapshot()` emits schema 1 for an original layer-free
diagram when the filter is `null`. An explicit set (including `[]` or an explicit full set) emits schema 2,
which adds the required `filter` field. Both versions use the same native/pin/
detail validators and explicit coordinate/router declarations. Version 2 without
a filter, version 1 with a filter and unsupported versions refuse. Older readers
do not support schema 2; camera/theme/live identities remain excluded. This is a
bounded, versioned migration, not a promise to read arbitrary historical renderers.

## One inspection record

`inspectInteractionDiagram(scene)` and `view.inspect()` return the same immutable
`InteractionDiagramInspection`: exact source analysis/parent references, frame,
method and native criteria/provenance, source coverage/evaluation scope, pagination
including `nextOffset`, visible/hidden occurrence indices, every retained ordered
participant and evidence record, native numeric columns with their declared units,
opaque quantity records, pins/detail/filter/router diagnostics, theme and
depiction provenance. MolSysMT supplies the values and PyUnitWizard verifies
the records in Python. Original molecular declarations stay in the saved diagram.

Its `legend` explains complete roles, display versus source coverage, summaries,
nonphysical connection geometry and the limits of an empty display. The SVG's
existing metadata fields stay available; `inspection` embeds this exact record
and `filter` declares visual intent. Export adds the current camera/viewport as
before and excludes transient selection/focus. The gallery's **Save figure
context** downloads the same inspection as JSON; the expandable legend shows
criteria, native unit declarations and pagination. It is a sidecar/context record,
not a re-openable snapshot or a claim of researcher-approved publication layout.

The gallery offers exact native observation checkboxes, **Show all retained** and
**Hide all observations**. It preserves filter, pins and detail atomically across
theme/group changes and Save/Open. Its full-detail comparison remains a separate,
unfiltered reference with its own context.

## Interaction reading and complete figures

Observation cards use separate plus/minus, paired-ring, directed dash and
mediator symbols for the received ionic, pi–pi, hydrogen-bond and water-path
types. A generic diamond and explicit label preserve unknown type identities.
Card tooltips and the gallery reading panel show exact magnitudes from the
native page and their declared units. Symbols identify the observation class.
Directions and roles continue to come from the native constituents, including
each leg of a mediated path. The browser keeps sealed physical records opaque.

Arrow keys move between the visible observations, roles, summaries and groups.
Enter and Space choose the current target. Escape clears both focus and
selection. The computed accessible description includes the selected native
occurrence or the exact bound role and parent. Observation descriptions include
native field values and units. A polite host live region receives inspection
updates. [Joint accessible receiving](https://git.uibcdf.org/MolI/molsyssketcher/issues/22)

`view.exportFigureSvg()` renders the complete visible scene with its original
nonphysical bounds, static title, source scope, distinct interaction symbols,
native unit declarations and an active atom-layer legend. The figure's metadata
retains the same inspection, including exact query, criteria, filter and
pagination, and records scope `complete-visible-diagram`. The current camera
is available through `view.exportSvg()`, which keeps its existing crop. Both
exports retain the prepared geometry and layer definitions and omit ephemeral
selection/focus indicators. The development gallery offers both download
controls and reopens files with the active comparable layer in schema 4.

### Visible participants

The printed key follows the measurement table in a complete figure.
Each visible occurrence has a heading and each participant has one
line per bound atom. The line identifies the participant position, role,
parent and atom. Where supplied, the source mapping includes the prepared
or deposited index and isotope. Group positions in text start at one.
The `data-occurrence`, `data-participant` and `data-atom-position` attributes
carry the native occurrence and zero-based positions. Repeated atoms in
different roles keep separate entries. Long captions follow the figure
text limit. The full inspection in metadata retains the hidden rows,
including their original values and bindings.

[Example](evidence/ionic_roles_20270101.svg) · [Checks](reporting_protocol.md#verify-the-contact-list-and-printed-roles)

### Earlier receiving

The focused receiver takes fresh MolSysMT scope controls and RDKit/PyUnitWizard
mass layers. Both Chromium and Sabueso Qt test real input, computed accessible
descriptions and the gallery's file input. The complete figures cover both an
analytical two-water path with a calibrated atom layer and the first retained
1BRS source-summary page with exact partial coverage. Spoken output, actual
consumer file storage and publication layout review remain open.

```bash
npm run build
reading_work=$(mktemp -d)
python -m devtools.interaction_reading_example "$reading_work/inputs.json"
node devtools/stage-interaction-example.mjs "$reading_work/site"
node devtools/receive-interaction-reading.mjs chromium "$reading_work/site" "$reading_work/chromium" "$reading_work/inputs.json"
node devtools/receive-interaction-reading.mjs qt "$reading_work/site" "$reading_work/qt" "$reading_work/inputs.json" "$sabueso_checkout"
```

[Evidence](evidence/interaction_reading_20261125.json) ·
[Forgejo #27](https://git.uibcdf.org/MolI/molsyssketcher/issues/27)

### Original query count in the drawing

Partial native windows and explicit display filters show three counts on
the drawing itself. The label gives the visible observations, the retained
window and the original query total. Partial windows also carry the
original total in the SVG's accessible name. The HTML inspector uses the
same count formatter, and the complete figure retains the counts in its
printed legend and inspection metadata.

Chromium and Sabueso Qt receive the historical 1BRS window with `2/2/16`,
filter it to `1/2/16` and `0/2/16`, and reopen the serialized `0/2/16`
snapshot. The canvas caption stays inside the SVG viewport and the
accessible name identifies the original total. The inspector and figure
match the chosen subset at all four points. The original native page
remains byte-identical as serialized JSON. Independent scientific and
physical-display acceptance retain their own evidence.
[Executed receipt](evidence/interaction_window_scope_20261130.json) ·
[1BRS review #52](https://git.uibcdf.org/MolI/molsyssketcher/issues/52)

### Pointer picks in transformed viewports

The Interaction View uses the full orientation-preserving 2D viewport matrix
for hit testing. Boxes are tested in scene coordinates. Inside a chemical
fragment, its scene offset is transformed before the molecular geometry is
tested at the viewport point. The public selector checks rotation through
90 degrees, shear and axis-aligned scales for roles, fragments, groups and
observations. [SVG viewport matrix](https://www.w3.org/TR/SVG2/types.html#__svg__SVGGraphicsElement__getScreenCTM)

Chromium and Sabueso Qt reproduce a lost atom selection beneath a rotated
and sheared HTML ancestor. The corrected build receives the exact native
role and its mapped atom in the analytical water path. Both hosts also
select the deposited 4G0C first-leg deuterium at source index 4394 under the
transformed ancestor, in ligand-centered and interface-centered views.
PyUnitWizard and RDKit read back the original scientific records and drawings
from the native corpus outputs. The independent scientific and physical-display
reviews retain their separate acceptance.
[Executed receipt](evidence/interaction_viewport_picks_20261130.json) ·
[Forgejo #27](https://git.uibcdf.org/MolI/molsyssketcher/issues/27)

## Executed selectors and limits

Four public-module controls in `tests/interaction-filter.test.mjs` receive both
modes, all nine controls, whole-role filtering, exact nonzero native indices,
retained/visible picking, safe immutable admission, hidden pins, inspection and
schema compatibility. The full interaction browser selector adds two controls
for failure/lifetime/atomic conflicts and actual checkbox/sidecar/Save/Open input.
Its drawing profile now receives **130** fragment drawings: the existing 104 plus
26 after filtered schema-2 reopen. Earlier 26/52/78/104 profiles remain readable.

`devtools/molsysmt_adapter/tests/test_diagrams.py` runs through pytest-receptor.
Fresh native transfer receives exact roles, criteria and opaque units/records;
the native last-page control keeps occurrence 1, offset 1, total 2 and `partial`
after hiding all. The native RDKit DOM oracle validates actual chemical strokes
for all browser presentations and both Qt drawing profiles; this does not
requalify the native scientific detectors.

The existing Qt receiving operation exercises actual mouse checkbox/empty-filter
input, complete native roles, schema-2 reopen, identical SVG/inspection context,
source preservation, camera/chemical picking and independent disposal. Its
additional 26 filtered fragment drawings use explicit `qt-filter`; the unchanged
baseline uses `qt-navigation`. The private staged package and offline installed
consumer receive runtime imports, read-only declarations and assets. These are
finite Linux/Chrome/Xvfb/QWebEngine source-development profiles, not an actual
interaction-complex Card workspace or a public package.

Run material jobs serially in the provisioned environment, preserving native exit
statuses and task-owned output directories. The receipt records affinity/pool/
heap/timeout limits and missing reservation/family-RAM enforcement. Run the normal
`npm run check`, `npm run pack:check`, `npm run pack:conda:check` and the explicit
browser/native/Qt selectors from [resuming](RESUMING.md).

Frame aggregates, broader real-complex science, human review, spoken
accessibility and consumer storage retain their separate acceptance work.
