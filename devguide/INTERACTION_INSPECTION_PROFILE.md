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
filtered scene. `exportSnapshot()` continues emitting schema 1 when the filter is
`null`. An explicit set (including `[]` or an explicit full set) emits schema 2,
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
participant and evidence record, native unit declarations and opaque quantity
records, pins/detail/filter/router diagnostics, theme and depiction provenance.
Physical values are neither decoded nor reformatted in TypeScript; their owner
remains MolSysMT/PyUnitWizard. Original molecular declarations stay in the saved
diagram, outside figure context.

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

I2.6/I3.4/I3.5/P4.2 remain partial. Method/type convenience filters, richer numerical
inspection, frame/aggregate semantics, real complex/interface scientific and
human review, complete accessibility, broader migrations/consumer storage,
actual Conda build/install/publication and the primary-view gates remain pending.
