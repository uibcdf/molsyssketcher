# First molecular SVG profile

Implemented under [component #3](https://github.com/uibcdf/molsyssketcher/issues/3),
extended with navigation/hover under [component #4](https://github.com/uibcdf/molsyssketcher/issues/4),
2026-11-15. This is an experimental read-only molecular surface over the
[supplied prepared-document contract](SUPPLIED_INPUT_PROFILE.md). It does not
complete Molecular View or the independent Interaction View. The original
provider declaration and prepared coordinates are never edited.

## Public API and ownership

The root ESM module exports `buildMolecularScene`, `hitTestMolecularScene`,
`createBrowserTextMeasurer`, `renderMolecularSvg`, `createMolecularSvgView`,
`MolecularSvgView` and their immutable public types. Importing the module in
Node does not allocate browser resources. Constructing a view needs a connected
HTML container and a browser with SVG text bounds, the font loading API,
pointer capture and ResizeObserver.

```typescript
import { createMolecularSvgView } from '@uibcdf/molsyssketcher';

const view = createMolecularSvgView(container, {
  instanceId: 'host-molecule-1',
  theme: 'light',
});
const unsubscribe = view.subscribeSelection(pick => inspect(pick));
await view.ready;
const outcome = await view.replace(preparedDocument);
if (outcome.status === 'accepted') {
  saveFigure(view.exportSvg());
}
// At host teardown:
unsubscribe();
view.dispose();
```

Here `container`, `preparedDocument`, `inspect` and `saveFigure` belong to the
host. The view creates only its measurement probe and one SVG root; it preserves
host siblings. Instances have independent documents, masks, listeners, selection
and disposal. Each host supplies an instance identity. Selection, hover and
interaction each allow at most 32 subscriptions. Unsubscription and disposal
remove owned listeners.
The view also owns and disconnects its viewport resize observer.

`state` separates accepted document/scene, operation status, selection, hover,
focus and immutable viewport camera.
`replace` reports accepted, failed, superseded or disposed. It inherits one
running/one newest queued preparation and retires stale intent. A document,
measured scene and detached SVG are prepared before publishing the accepted
view. A failed candidate keeps the accepted document and actual SVG together.
Generation gaps are allowed; generations never rewind.

The SVG fits its container using `viewBox` and positive uniform scaling.
`resize(width, height)` sets an explicit SVG viewport, retained across replacement;
the host must provide room for it. The camera survives resizing, while hover and
active gestures retire. Successful replacement resets the camera to fit and
clears hover/selection/focus; failed replacement retains the accepted state.
Disposal is idempotent and retires pending replacements.

## Viewport navigation and hover

`view.fit()` restores the full scene bounds. `view.zoomBy(factor, clientPoint?)`
uses a positive factor and optional client CSS-pixel anchor (`clientX/clientY`,
not coordinates relative to the container). Without an anchor it zooms around
the camera center. `view.panBy(dx, dy)` moves the drawing by client CSS pixels;
each component is bounded to absolute 16,384 per call.

With a selected atom or bond, [`view.locateSelection()`](INTERACTION_NAVIGATION_PROFILE.md#locate-the-active-selection)
frames the rendered atom outline or both bond endpoints. The molecular
inspector includes an owner-supplied atom map number in the searchable
label. Matching map numbers retain their individual atom IDs.

The reusable pure tools `fitViewport`, `panViewport`, `zoomViewport` and
`viewportBounds` operate on a nonphysical `Rect` and frozen `ViewportState`
(`zoom`, `center`). Pure `panViewport` changes the camera center in scene units;
its delta therefore has the opposite sign from the drawing's CSS displacement.
`VIEWPORT_LIMITS` bounds relative zoom to **0.25–8** and center displacement to
four fitted widths/heights from the original center. Zoom preserves the anchor's
screen position unless a pan limit clamps it. Degenerate/nonfinite/overflowing
bounds or invalid camera inputs refuse explicitly. These are finite navigation
guards, not scientific or performance limits.

Primary-pointer drag pans after four CSS pixels of motion. A smaller gesture is
a click; a drag does not select. Pointer capture keeps a drag coherent outside
the viewport. Pointer cancellation, loss or release of capture (including release
before its pending acquisition), blur, resize, navigation APIs, replacement and
disposal retire the corresponding gesture. One primary pointer is admitted;
multi-touch/pinch gestures remain pending.

The unmodified wheel zooms around its client position, normalizing pixel, line
and page delta modes with a bounded per-event step. W/A/S/D move the drawing by
40 CSS pixels; +/= and − zoom by 1.25 and its inverse; Home or 0 fits the molecule.
Arrow keys retain semantic navigation. Modified application shortcuts are
preserved, except Shift with + for the ordinary plus key. Controls act within
the active component. The development gallery also provides native labeled buttons.

`view.subscribeHover(listener)` returns an unsubscribe function. It emits a
`ScenePick` or null when the target changes, deduplicating repeated motion over
the same semantic object. It does not emit cursor coordinates or every mouse
move. Picks carry the exact instance/document/scene/context identity used by
selection. Separate hover, focus and selection overlays have no pointer ownership.
For a labeled atom or bond endpoint, each overlay's outline encloses the
combined measured glyph bounds with clearance for its stroke. Unlabeled
endpoints retain the position-centered rings. The isotopic carbon control
keeps its isotope numeral and element glyph clear during exploration.
[Browser and Qt review](RDKIT_PROVIDER.md#visible-preparation-refusals)
Hover clears on leaving, navigation, explicit or observed CSS resize, accepted
replacement and blur. Touch dragging does not manufacture hover. Disposal clears
state and subscriptions without delivering further callbacks. Reentrant callbacks
cannot deliver an older pick to remaining subscribers after it has retired.

The camera and hover do not revise the chemical document, prepared coordinates,
scene generation or provider provenance. Export records the current camera,
viewBox and viewport dimensions, including its intentional crop. Hover, focus and
selection overlays are empty in the exported SVG. Exported text retains the
generic-font policy; a cropped viewport is not partial scientific preparation.

MolSysViewer's `CameraManager` was reviewed at
`0dcdd6ce574d3c99483480cb38c16c1e3cc4782f`: it focuses native 3D selections with
physical radii and a viewer transport. This nonphysical 2D rectangular camera
belongs to the accepted sketcher scene boundary and is implemented as a reusable
pure tool here. No reference code was incorporated. Python support libraries
retain their existing scientific-adapter scope; CSS pixels introduce no physical
quantity conversion or new Python runtime dependency.

## Finite representation matrix

| Feature | Received behavior | Remaining scope |
| --- | --- | --- |
| Mapping | Exact source/context/provider, semantic/display identities, separate immutable scene | Generated/condensed/grouped objects remain refused by the input profile |
| Coordinates | Normalize median bond length to 48 scene units; convert declared y-up to screen y-down once | Drawing units are nonphysical; no physical projection or reflection control |
| Bond strokes | Single, symmetric and crossed double, triple, solid directed triangle, eight widening hatches, wavy polyline and measured dative arrow | Ring perception and inner-ring offsets remain outside this profile. Wavy bonds have geometric controls |
| Stereo | Exact wedge origin, assigned tetrahedral/E/Z, explicit unknown declarations and measured ABS/OR/AND group marks | CIP/stereo perception belongs to the provider. Bond-centered groups and broader stereo profiles remain outside this receiving |
| Labels | Provider-supplied labels; matching element/isotope/charge/H declarations become measured element, super/subscript runs. Opt-in fitting repositions supported H groups and reduces size in bounded steps | Other labels stay literal text. Broader abbreviation and dense-structure policies remain pending |
| Typography | Actual browser SVG `getBBox` using generic sans-serif or one loaded host face, regular weight, geometric precision and a bounded measurement cache | Embedding and cross-platform font equivalence remain outside this profile |
| Masks/hits | Label masks and painted bond strokes share measured scene geometry; six CSS-pixel slop stays constant under uniform camera zoom | External shear/stretch uses a conservative stroke bound. Remaining overlaps are reported |
| Themes | Light/dark, monochrome chemical strokes and labels, separate selection/focus overlays and fixed scientific category colors | Full palette accessibility and calibrated continuous scales remain pending |
| Exploration | Pointer and keyboard inspection, bounded camera, scoped callbacks and exact scientific layer inspection including missing rows | Pinch, multiselection, broader scientific marks and human accessibility receiving remain pending |
| Export | Own SVG primitives/text with exact context, provider/options, coverage, theme, font policy, camera/viewBox and nonphysical-coordinate record | The recipient supplies the declared face. Chemical export is separate |

The scene admits at most 256 atoms and 512 bonds; labels have at most 128 UTF-16
code units and font size is 10–32 scene units (default 18). Raw coordinates are
bounded to absolute 1,000,000; near-zero median bonds and coincident bonded
positions refuse explicitly. These are initial admission guards, not measured
performance budgets or a promise of legibility at maximum size.

Hit testing uses viewport CSS pixels and actual label-mask/bond geometry, with
atom priority and a default six-pixel tolerance. Picks include instance,
document, scene/depiction generations and exact molecular context. The host
owns tooltips, panels and calculations. Keyboard focus is distinct from
selection. Modified application shortcuts are preserved. No exploration method
mutates a chemical declaration or invokes a scientific calculation.

The P2.5 experiment adds host-controlled selection:
`setSelection({kind, semanticId}, expectedSceneGeneration)` (or null to clear).
The host obtains the expected generation from the newly accepted scene; a stale
generation, unknown semantic target or unsafe JSON input refuses without changing
selection. Returned events use that scene's exact display/context IDs. This is
a read-only exploration seam, not a chemical edit or implicit cross-view mapping.
See [the internal experiment](EDITOR.md#received-p25-experiment-2026-11-15).

### Directed dative bonds

`SemanticBond.dativeFrom` identifies one supplied semantic endpoint as donor.
The matching depiction declares `style: "dative"` and its mapped display ID as
`from`. Tuple order can vary independently. A missing, foreign or reversed
drawing origin, or a different drawing style for the same dative declaration,
refuses before the view publishes.

The scene draws a shaft between measured endpoint-label masks and an open tip
toward the acceptor. Opt-in label fitting can reduce type size to expose the
arrow within its existing candidate sizes. It preserves the atom positions.
An arrow with insufficient space after the selected layout receives an explicit
unsupported-feature result. The painted shaft and head use the normal bond
pick path. Inspection reports both semantic endpoints and complete figures
retain the arrow, a visible legend and `dativeBonds` metadata.

The native import matrix receives four declared coordination controls and six
existing source controls through the Molecular View. The same SVG path and
nested-drawing inspection also receive a separate synthetic interaction
contract control. Provider verification and human scientific review retain
their own scope. [RDKit profile](RDKIT_PROVIDER.md#directed-dative-import-controls)

### Assigned double bonds

An owner can supply `assignedDoubleStereo` with an `E`, `Z`, `e` or `z`
CIP descriptor on a mapped double bond. The drawing uses the prepared
double-bond geometry. Bond selection
reads the assignment in both views, and complete SVG figures retain the exact
bond ID and label in `assignedDoubleStereoBonds` metadata. The snapshot retains
the original assignment for inspection after reopening.
[RDKit receiving](RDKIT_PROVIDER.md#assigned-double-bond-stereochemistry)

### Crossed double bonds

`unknownDoubleStereo: true` belongs to the semantic bond. Its mapped
`crossed-double` depiction has two intersecting lines and no directed origin.
A declaration with mismatched style or dative direction refuses. The scene
tests the intersection against measured label masks, uses the existing bounded
fit candidates when requested, and refuses if the crossing would be obscured.
Selection identifies the bond and its explicit unknown E/Z state. Complete
figures show the crossing and a visible legend. The nested SVG metadata retains
the relevant semantic bond IDs in `unknownDoubleStereoBonds`.
[RDKit import and verified export](RDKIT_PROVIDER.md#explicitly-unknown-double-bond-stereochemistry)

An explicit tetrahedral marker carries `unknownTetrahedralAtoms` on the
semantic bond. The bound wavy depiction requires room for consecutive
opposite lobes to remain visible between label masks. Either endpoint order
can be used for the drawing. The scene, accessible selection and complete
figure retain the exact set of centers. Figure metadata records the bond and
semantic atom IDs in `unknownTetrahedralStereoBonds`. Nested Interaction View
fragments use the same geometry and label mask rules.
[RDKit tetrahedral profile](RDKIT_PROVIDER.md#explicitly-unknown-tetrahedral-stereochemistry)

`inspectSelection(pick)` resolves an exact current `ScenePick` to immutable
semantic and depiction records, accepted document generation, provider and
original declaration (`MolecularSelectionInspection`). It checks instance,
document, scene/depiction generation, full molecular context and the explicit
semantic/display pair. Foreign, stale, extra-field, unmapped, unsafe and disposed
inputs refuse; failed replacement preserves the accepted correspondence. Pointer
and programmatic selection now expose the same eight public fields. The host
owns its Card/source/reading identity and navigation; no CCD atom-name or 3D map
is inferred. The [BTS handoff](SABUESO_HANDOFF.md) receives this boundary in a
retained-source example, including one current Qt profile.

### Atom-map numbers

An optional owner `atomMapNumber` follows the semantic atom into inspection.
SVG metadata records the numbers by semantic atom ID, including in the
molecular fragments of an interaction figure. The chemical label glyphs retain
their supplied text. Selecting an atom with a repeated number still resolves
its own semantic and display IDs.
[RDKit import and verified export](RDKIT_PROVIDER.md#owner-atom-map-numbers)

### Enhanced stereo group marks

Measured `ABS`, `OR` and `AND` marks follow the exact declared member atoms.
`OR` and `AND` show the original group number. Atom inspection explains the
group and lists its centers. Complete SVG figures explain the marks and retain
the original group inventory in metadata. The same marks and inspection
apply inside visible Interaction View fragments. Tags are scoped to their own
molecular drawing.
[RDKit group profile](RDKIT_PROVIDER.md#enhanced-tetrahedral-stereo-groups)

## Molecular inspection and host events

`view.describeSelection(pick)` applies the exact `inspectSelection` checks and
describes the target with its stable atom or bond ID. Atom descriptions retain
element, isotope, formal charge and hydrogen count. Bond descriptions include
the style and the directed wedge's semantic origin. When a scientific layer is
active, atom inspection has a `measurement` with the field, result reference,
unit and exact present or missing row. Description text uses the formatted
owner value or explicit missing reason. The SVG exposes separate focus and
selection descriptions in its computed accessibility tree. The example connects
selection to a host-owned polite live region and shows the retained source and
exact inspection in adjacent panels.

`view.subscribeInteraction(listener)` delivers immutable `MolecularInteractionEvent`
values. `scene` carries the accepted snapshot. `focus`, `selection` and `hover`
carry an exact pick or null. `atom-layer` and `annotations` carry their active
value or null. Each event carries `instanceId`, `documentId` and `sceneGeneration`.
Use the scene event to refresh dependents on successful replacement, which
resets transient targets and presentation layers. Changes deliver synchronously
after publication. Legacy selection and hover callbacks run first. Unsubscribed
listeners, disposed views, superseded same-kind changes and retired replacement
intent stop outdated delivery. If a listener throws, the browser reports the
error separately after the view has notified the remaining current listeners.
The host owns its panels, cross-view maps and
lifetime of subscriptions.

### Host fonts and dense labels

The default face is generic sans-serif. `fontFamily` optionally names one CSS
face registered by the host with `@font-face`. Await `view.ready` and handle
font-loading failure before staging the view. The browser loads the declared
normal-weight face and measures the actual glyph runs. Rendered text and masks
use those same runs and sizes. The exported SVG declares the resolved font
policy. The examples use a local DejaVu Serif face under a host alias.

`labelLayout: 'fit'` first measures the requested size and counts overlapping
glyph pairs belonging to different atoms. It can flip supported hydrogen groups
in one deterministic traversal, then tries 85%, 70%, 55% and a 10-unit floor.
It keeps the largest size that attains the lowest received overlap count and
stops at zero. The scene records the requested size, effective size and overlap
counts, and residual overlaps yield an accessible warning. Prepared coordinates,
chemical data and all label text stay intact. The default reports overlaps at
the requested size.

The staged native example received actual keyboard input, computed AX trees,
live-region properties, host event delivery and measured bounding boxes in
Chromium and Sabueso Qt. RDKit reconstructed the fully supplied fragments from
their rendered bond primitives. Spoken output, general font portability and
broader research usability remain joint acceptance work.

```bash
npm run build
reading_work=$(mktemp -d)
python -m devtools.rdkit_adapter.reading "$reading_work/inputs.json"
node devtools/stage-molecular-reading.mjs "$reading_work/site" "$reading_work/inputs.json"
node devtools/receive-molecular-reading.mjs chromium "$reading_work/site" "$reading_work/chromium"
node devtools/receive-molecular-reading.mjs qt "$reading_work/site" "$reading_work/qt" "$sabueso_checkout"
python devtools/check_svg_chemistry.py --reading "$reading_work/chromium/drawings.json"
python devtools/check_svg_chemistry.py --reading "$reading_work/qt/drawings.json"
```

[Evidence](evidence/molecular_reading_20261125.json) ·
[Forgejo #26](https://git.uibcdf.org/MolI/molsyssketcher/issues/26)

## Scientific atom layer

`prepareMolecularAtomLayer(input, document)` accepts a `MolecularAtomLayer`
for an already prepared molecule. Its target names the document, full molecular
context and depiction generation. Each depicted atom has exactly one row
identified by semantic atom ID, display ID and provider index. A present row
names a legend category, a preformatted value and its index in the retained
quantity record. A missing row supplies a reason. An all-missing layer carries
a null record. Layer input is snapshotted, preserves row order and supports
up to 256 atoms and eight distinct hexadecimal legend swatches.

`view.setAtomLayer(layer, expectedSceneGeneration)` puts one scientific layer
on the accepted drawing. A null layer clears it. Marks use nonphysical scene
positions under chemical bonds and labels, with dashed outlines for missing
atoms. They leave pointer and keyboard selection with the molecular scene.
The accepted document, selection and camera survive a layer-only change or a
failed molecule replacement. A successful replacement retires the layer and
requires the host to bind any next layer to the new scene generation.

The source-linked example shows the category legend with its declared unit
and includes the selected atom's row and result reference in the inspection
panel. Exported SVG contains the halos and the complete layer in its
`metadata`, including the legend, result, exact mappings and opaque quantity
record. The TypeScript boundary verifies presentation structure and
correspondence. The provider or host owns quantity-record verification,
unit conversion and category assignment.

The first source route uses RDKit's `GetAtomicWeight` and
`GetMassForIsotope` for reference atomic masses in dalton, with the same
prepared interpreting route and explicit mapping as the molecular drawing.
PyUnitWizard verifies the sealed `atomic_mass` record, including an explicit
field and dalton handshake. The fixed example categories are below 14,
14 to below 20, and 20 and above. The selected mass describes each depicted
atom, with implicit hydrogens excluded from that atom's value.

```bash
layer_work=$(mktemp -d)
python -m devtools.rdkit_adapter.atom_mass examples/data/bts-request.json \
  "$layer_work/atom-layer.json"
node devtools/stage-molecular-example.mjs "$layer_work/site" \
  examples/data/bts-prepared.json examples/data/bts-source.json \
  /rcsb_chem_comp_descriptor/SMILES_stereo --atom-layer "$layer_work/atom-layer.json"
node "$layer_work/site/server.mjs"
```

The same staged BTS input passed 12 live Chromium checks and 29 Qt checks.
Both hosts verified layer inspection, export, toggle behavior, explicit missing
marks and lifetime. Native RDKit independently received the 18 chemical bonds
from the Qt drawing with the layer active. The provider receiving also checks
carbon-13 under an alternate PyUnitWizard configuration.
[Exact evidence](evidence/molecular_atom_mass_20261125.json) ·
[Forgejo #24](https://git.uibcdf.org/MolI/molsyssketcher/issues/24)

### Property tables

The [workspace](WORKSPACE_DESIGN.md#find-a-property) exports
`atom-properties.csv` in supplied row order. The list and the export
have the same filters. Each row identifies the document and depiction,
molecule, chemical state, structure, preparation, layer and result with
their supplied references. The two counts describe all depicted atoms
and the current list. The atom ID, element, optional isotope, display ID
and provider index travel together. A present row retains its record
index, formatted text and category or calibrated fraction. A missing
row carries its reason and leaves the record index and value empty.
Indices keep their original values in a subset.

The CSV uses UTF-8 and CRLF. It quotes text and prefixes formula-like
strings with an apostrophe for spreadsheet import. The export stops
before 6,500,000 UTF-16 code units are exceeded, including repeated
references. Narrow the list or save JSON if the table is too large.
Use the original quantity record in the snapshot or figure metadata
for numerical work. The table contains the provider's display precision.

### Anchored annotations and calibrated scales

`prepareMolecularAnnotations(input, document)` receives up to 32 host marks in
one exact depiction. A measured label and leader use one semantic atom, a
directed arrow uses two distinct atoms, and a padded schematic region encloses
two or more atom anchors. The label position stays within the base figure
bounds. The annotation group is separate from the scientific halos and
chemical picking, with pointer events disabled. `view.setAnnotations(input,
expectedSceneGeneration)` replaces this group or clears it with null.
Layer and annotation toggles preserve the accepted molecule, camera and
selection. Successful molecule replacement retires both overlays.

Annotation arrows try the straight segment and six sampled arcs, three
on each side. The renderer checks the shaft and head against the drawing
bounds, protected atom boxes, bond primitives and continuation strokes.
In BTS the arrow from `atom:2` to `atom:3` curves outside the two strokes
of the double bond. A long arrow from `atom:0` to `atom:16` has no clear
candidate. It keeps both anchors in the figure legend and metadata, and
the workspace key locates its tip. The finite search can miss usable
space. It makes no guarantee about crossings between annotations.
The complete figure names each arrow in order from tail to tip and lists
the anchors of each region.

Use `placeMolecularLabels(scene, sizes)` for an independent overlay.
Supply up to 32 entries with a depicted semantic `atomId` and positive
finite `width` and `height` in drawing units. The result keeps input order.
A placement gives the `atomId`, `box` and two endpoints `from` and `to`
for the leader. Keep a null result in a separate key. Recompute with the
accepted scene after replacement.

The search tries eight directions at five distances, stays inside the
drawing and reserves earlier successful placements. It protects glyph
masks, space for the atom halos, bond strokes, filled wedges, arrowheads
and open-bond caps. The annotation renderer also reserves the bounds of
authored arrows and regions. The search can miss open space. A label
that exceeds the entire drawing still raises `input-limit` in
`setAnnotations`. A valid label without a free slot keeps its anchor and
text in the SVG group title, the [workspace key](WORKSPACE_DESIGN.md#inspect-an-atom)
and the visible legend of `exportFigureSvg()`. A host using only the
drawing must supply its own visible key. The renderer leaves existing
overlaps among the original chemical labels unchanged.

The optional `scale: {kind: "linear", domain: [lower, upper]}` extends the
categorical layer. Its two ordered legend entries are the endpoints.
Present rows supply an owner-calibrated `fraction` between zero and one.
The renderer interpolates sRGB channels at that position. The physical domain,
explicit unit, formatted value and opaque owner record remain available to
consumers and in SVG metadata. The source-development example normalizes the
verified mass in dalton over 0–40 and clamps larger values to the high swatch
while retaining the exact record. Missing rows use dashed marks. The legend
draws the same sRGB ramp as the marks.

Run the shared gallery from the built public module:

```bash
npm run build
layer_work=$(mktemp -d)
python -m devtools.scientific_layer_example "$layer_work/inputs.json"
node devtools/stage-scientific-layers.mjs "$layer_work/site" "$layer_work/inputs.json"
node "$layer_work/site/server.mjs"
```

[Exact Chromium, Qt and provider evidence](evidence/shared_scientific_layers_20261125.json) ·
[Interaction layers](INTERACTION_SVG_PROFILE.md#quantitative-participant-layers) ·
[Forgejo #24](https://git.uibcdf.org/MolI/molsyssketcher/issues/24)

## Molecular files and complete figures

[Forgejo #30](https://git.uibcdf.org/MolI/molsyssketcher/issues/30) receives
three separate export operations. `exportSnapshot()` produces a portable
scientific view. `exportFigureSvg()` produces a complete SVG for sharing.
`exportSvg()` continues to capture the current viewport. Chemical export is
a separate owner operation. [Source review](REFERENCES.md#source-review-for-molecular-files-and-figures)

| Snapshot field | Schema 1 |
| --- | --- |
| `kind` | `molecular-view-snapshot` |
| `coordinateSystem` | `nonphysical-drawing-units` |
| `document` | Prepared molecule with exact original text, provider, context, semantic graph and depiction correspondence |
| `atomLayer` | Exact mapped scientific layer with its declared units, legend, opaque owner record and explicit missing values, or `null` |
| `annotations` | Exact mapped label, arrow and region declarations, or `null` |

`prepareMolecularViewSnapshot` validates the closed envelope and exact targets.
Pass the snapshot to the ordinary `view.replace` operation. The view measures
the drawing and renders both overlays into a candidate before publication. The
scene event observes the drawing and both layers together. A valid file opens
with a fresh live generation and a fitted camera. The saved document retains its
preparation generation. A failed file read, a stale target or an annotation that
cannot fit leaves the accepted scene and overlays available. Disposed or
superseded candidates retire through the existing queue. The independent
Interaction View keeps its own state.

The schema persists scientific inputs and the two overlays. Camera, transient
selection, per-mount resources and owner chemical exports are outside the
schema. The original source remains available on reopen. A host can explicitly
submit that original source for native chemical exports. The saved opaque
quantity record retains its original attribution. The TypeScript reader never
recalculates measurements.

The complete SVG fits the whole measured scene. It includes the atom labels,
their masks, both overlays, a visible source and preparation line, and the
scientific unit and legend when a layer is present. Missing rows keep their
dashed halo and receive a visible legend entry. Its metadata retains exact
source references, provider options, context and scientific layer provenance.
A figure uses the host's font declaration and inherits the recipient's
available fonts when re-rendered. The figure carries no camera or transient
targets.

The staged import example exposes **Save view**, **Open saved view** and
**Download complete SVG**. The host receivers choose local files through the
browser protocol and inspect the bytes passed to the download API. Both hosts
receive the native reference-mass layer and the independent MolSysMT interaction view. Fresh native reconstruction receives the decorated
BTS figure and the stereospecific SDF figure from live SVG primitives.

```bash
npm run build
python -m devtools.rdkit_adapter.import_controls "$work/controls.json"
python -m devtools.scientific_layer_example "$work/scientific.json"
node devtools/stage-molecular-import.mjs "$work/site" "$work/controls.json"
node devtools/receive-molecular-files.mjs chromium "$work/site" "$work/chromium" "$work/scientific.json"
PYTHONPATH="$sabueso" node devtools/receive-molecular-files.mjs qt "$work/site" "$work/qt" "$work/scientific.json" "$sabueso"
python -m devtools.check_svg_chemistry "$work/chromium/drawings.json" --figure
python -m devtools.check_svg_chemistry "$work/qt/drawings.json" --figure
```

Production Sabueso storage, independent scientific review and public artifact
receiving remain open. [Executed receipt](evidence/molecular_files_20261125.json)

## Executed receiving and reproduction

The [shared camera adapter](INTERACTION_NAVIGATION_PROFILE.md) now serves this
surface and Interaction View. Molecular navigation/hover APIs retain their
existing contract; all 19 molecular browser controls and current BTS Qt receiving
guard the extraction. The original pinned Sabueso consumer artifact retains its
separate exact source and receipt.

Run the finite browser controls with a managed Chromium runtime:

```bash
npx playwright install --with-deps chromium
npm run test:browser
python devtools/check_svg_chemistry.py /tmp/molsyssketcher-svg-review/drawings.json
```

For an explicitly selected installed browser, set
`MOLSYSSKETCHER_BROWSER_EXECUTABLE`. The local run used
`/usr/bin/google-chrome`, version **157.0.8103.38**. Playwright **1.57.0** is an
exact development dependency (Apache-2.0); no browser or test runner is shipped
in the library. CI installs Playwright's own Chromium and records its actual
version on an explicit Ubuntu 24.04 runner. Playwright 1.57.0 refused the first
CI attempt on the moving Ubuntu 26.04 default before executing browser controls;
the provider/browser job now selects its supported Ubuntu runtime explicitly.
Neither browser route qualifies Firefox, Safari or Qt/QWebEngine. Separate
current molecular Qt receiving is recorded in the [BTS handoff](SABUESO_HANDOFF.md).

The nineteen real-browser tests cover the twelve actual RDKit preparations, glyph
bounds at multiple viewport sizes and relative zooms 0.25/1.75/8, pointer labels/atoms/bonds, keyboard focus
and selection, modified shortcuts, burst/failing replacement, retired DOM events,
independent disposal, safe literal labels, host typography, export metadata,
axis/endpoint controls and light/dark comparison galleries. Navigation controls
include cursor anchoring, all wheel delta modes, capture/blur/cancel, drag versus
click, keyboard pan/zoom/fit, observed resize, hover bounds/deduplication/reentry,
retired DOM events, export crop/context and current-selection/source inspection.
Painted-stroke hit tests also execute
at device scale factor 2. The 31 Node tests include pure camera invariants;
synthetic geometry tests are separate from real font receiving.

`devtools/check_svg_chemistry.py` receives DOM-extracted primitives: stroke count
determines order; triangle apex and hatch-width gradient determine wedge origin
and polarity. Atom identity/attributes and endpoint membership are supplied.
Native RDKit interprets the reconstructed graph/2D coordinates and round-trips
it through MOL, comparing isomeric SMILES for all twelve cases. Four reflected
controls check tetrahedral inversion and unchanged relative E/Z. Current input
is transformed client CSS-pixel geometry from the actual DOM after zoom 1.4
and pan, with each shape's actual screen transform applied. The oracle
does not prove label spelling, all pixel visibility or arbitrary chemical-image
recognition; metrics and visual review address separate concerns. Its pinned
native coordinate-stereo function is exposed with a deprecated Python binding;
it is confined to developer verification.

`MOLSYSSKETCHER_BROWSER_EVIDENCE_DIR` selects an owned evidence directory; the
default is `/tmp/molsyssketcher-svg-review`. It contains browser version,
DOM geometry/context, exported SVGs and two gallery screenshots. CI retains
these synthetic, nonprivate controls for 14 days. The source receipt is
[molecular_svg_20261115.json](evidence/molecular_svg_20261115.json).
The navigation extension is recorded separately in
[molecular_navigation_20261115.json](evidence/molecular_navigation_20261115.json);
its local evidence directory is `/tmp/molsyssketcher-navigation-review`.

Use `npm run demo` to open the printed local gallery URL, or append
`?theme=dark`. It serves only the built modules and explicit public fixtures;
it is a development demo, not a production server or published site.

Visual inspection of this finite gallery found the declared labels, wedges,
fragment separation and native E/Z pair distinguishable. Symmetric double
strokes have visible corner joins/gaps relative to RDKit's inner-ring style.
The gallery is an engineering review, not maintainer/researcher scientific or
accessibility acceptance. Crowded structures, pinch, edit feasibility,
broader native interaction diagrams, full Qt profiles and both installed visual journeys
remain pending; no G-M/G-I/G-J gate is complete.
