# Source summaries and a real interface control

[Forgejo #18](https://git.uibcdf.org/MolI/molsyssketcher/issues/18) owns this bounded
I2.5/I3.4/I5.2 increment. **MolSysMT calculates every interaction.** MolSysSketcher
receives native observations, context/mappings, units and provenance, then renders
and inspects them. It implements no detector, residue repair, chemical template
assembly, charge/stereo inference or browser quantity decoder. The separate Python
geometry arithmetic is an independent test oracle, outside the shipped runtime.

The [receipt](evidence/real_interface_20261124.json) records executed scope and
identities. Full chemical readiness is owned by
[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662). The maintainer
reiterated calculation ownership during this work; no sibling source was edited.

## Mapped 1BRS ionic residues

The exact 1BRS H5MSM 1.0 reference from [MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662)
contains the prepared ARG A83 and ASP D39 residues, 19 heavy atoms, 17 internal
bonds and one native ionic observation. The source adapter checks retained atom
IDs, names, elements and coordinates against the pinned deposited BCIF. The
owner report supplies the four cut orders and inferred connectivity evidence.
The adapter resolves the source bond indices (621, 633, 2947 and 2963) on that
deposited bond table. RDKit arranges the stored graph with temporary layout
endpoints for the declared cuts and preserves the stored charges and hydrogen
counts. The rendered continuation marks represent the four source links and
the prepared molecule contains only its retained atoms and internal bonds.

The diagram's optional `covalentSourceMap` in schema 2 applies to the exact
native analysis, carrier structure and chemical state. It links each retained
carrier index to a unique deposited index and atom ID, with the deposited
revision, frame, state and atom count. The native page keeps its carrier-local
axis and opaque quantity records. Each prepared parent retains the original
owner report verbatim. The identity checks refuse a mismatched source or
carrier relationship during admission and workspace reopen.

Chromium and Sabueso Qt rendered both chemical parents, picked a retained atom
at a cut and inspected the complete four-atom positive and three-atom negative
roles at 0.24972514891376116 nm. Both hosts preserved the displayed scene and
selection after altered mappings and reopened the original. Independent Python
readback verified the saved page, the map in the figure, the four cut marks,
the painted internal bond orders and the native quantity text. The earlier Gly
and Baker–Hubbard profiles retain their distinct preparations. Wider protein
chemistry and independent researcher review remain under I5.2.
[Forgejo #52](https://git.uibcdf.org/MolI/molsyssketcher/issues/52) ·
[Execution receipt](evidence/ionic_open_fragments_20261128.json)

### Reading the ionic roles and deposited boundaries together

The Interaction Inspector shows the carrier atom index, deposited atom index
and deposited atom ID for each constituent of the selected role. This detail
also appears in the accessible selection description. Search accepts the
deposited index, for example `deposited atom 2896` for ASP D39 OD1 in the
negative role. Picking a retained atom directly keeps its own mapping and any
declared continuation.

The reference gallery keeps the native distance and charges visible while the
reviewer moves between the four-atom ARG role and the three-atom ASP role.
The separate peptide-boundary list shows the four deposited source bonds
621, 633, 2947 and 2963, with the retained atom, external endpoint, order and
evidence for each. Switching to 1IEP clears the 1BRS measurement and source
panels. Chromium and Sabueso Qt exercise both roles after the verified reopen,
and PyUnitWizard readback receives the original sealed values and maps.

The [ionic review supplement](evidence/1brs_ionic_reading_20261130.zip) includes
the current gallery, both host captures, the exact saved diagram and the
complete figures. Verify its `SHA256SUMS` and start `node site/server.mjs`
with Node 24. The review site serves prepared cases and retains their seals
opaquely. The separate host receipts cover PyUnitWizard verification. The
historical 16-observation Baker–Hubbard profile below keeps its own preparation.
[Executed receipt](evidence/1brs_ionic_reading_20261130.json)

### Selecting a deposited boundary by keyboard

Tab to the retained-atom buttons in **Deposited peptide boundaries** and
press Space. The Interaction View outlines the exact atom and updates its
inspector while focus stays on the button. The list still shows the external
endpoint, both deposited indices and source bond evidence. The native distance
and charges stay visible independently of the chemical selection. On a wide
viewport the drawing stays beside the controls while the reviewer tabs
through the list.

The public `setSelection({ parentIndex, atomId }, sceneGeneration)` accepts
an exact atom in a visible chemical parent. It uses the same scoped pick as
pointer input. Reopen creates fresh buttons. Previous scene targets and
atoms hidden by a parent summary refuse. A parent summary keeps the boundary
descriptions visible and disables its selection buttons.

Chromium and Sabueso Qt select all four exact mapped atoms with trusted
keyboard input and independently reread the five native snapshots and figures.
The [keyboard review ZIP](evidence/1brs_ionic_keyboard_review_20261130.zip)
contains the ready-to-run gallery, two captures and file checksums. Replay of
the extracted site selects the same four boundaries in Chromium. Independent
scientific review remains open.
[Executed receipt](evidence/1brs_ionic_keyboard_20261130.json)

### Keeping the accepted page after verification refusal

The reference gallery restores the accepted page in its selector when the
Python host refuses a new page. The status names the page still displayed.
This keeps the source label consistent with the drawing, selected atom,
measurements and four peptide boundaries.

Both development hosts open the exact 1BRS ionic case, select a deposited
boundary atom and try to open 1IEP with its distance seal altered only in the
verification request. The real PyUnitWizard route returns HTTP 422 with
`quantity-verification-failed`. The earlier Chromium receiver keeps 1BRS in
the drawing while the selector shows 1IEP. The current receivers restore the
1BRS choice, preserve the exact accepted view and then open the unchanged 1IEP
case successfully. The accepted transition clears the ionic detail.
[Verification refusal receipt](evidence/owner_page_refusal_20261130.json)

## Deposited 1BRS open-fragment receiving

[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662#issuecomment-11824)
supplies two independently mapped H5MSM 1.0 fragments from deposited 1BRS
revision 1.4 and model 1. They are barnase Gly A40 and barstar Gly D43.
The [owner ZIP](https://git.uibcdf.org/attachments/09973fea-2b1c-489a-91ef-6dc8b5870184)
matches SHA-256
`d5546073aa6ec44037eacebc893582dd8cc481129be3f73ae22b2697355dd2d7`.
Every manifest checksum was verified. The native receiver independently
compared both sets of coordinates to the exact bundled deposited BCIF and
resolved all four cut bond IDs against its source endpoints.

Each accepted internal drawing retains four heavy atoms, three internal bonds,
zero formal charges and hydrogen counts 1, 2, 0 and 0. Stereo remains unassigned.
The exact MolSysMT converter at `befb6695f1841fd083c6d34a2f0999783ec3a409`
refuses standalone conversion of both open graphs because RDKit perceives
radicals at the cut endpoints. The drawing experiment uses RDKit for layout
directions and renders the real internal graph through the public Molecular View.
A development overlay paints the boundary continuations outside the semantic
atom and bond inventories. Chrome and Sabueso Qt verified both drawings,
original atom selection and all four boundary records.

## Covalent continuations in the public module

[Forgejo #40](https://git.uibcdf.org/MolI/molsyssketcher/issues/40) receives
these source-declared cuts through the built TypeScript module. A prepared
molecule may supply `depiction.covalentContinuations` at schema 1. The declaration
has an exact document, molecular context and depiction generation target.
Its parent source carries an explicit revision, structure index and chemical
state index. The retained atom map binds every semantic atom to one source
position and atom ID. Each cut records its retained atom ID, external source
position and atom ID, source bond index, declared single order, evidence and
unit direction in the depiction's axes. At most sixteen cuts per depiction are
admitted. The optional declaration requires explicit partial coverage.

Cuts use a capped stroke in drawing units. The same glyph mask as internal
bonds protects measured atom labels. The cap expands fitting and figure bounds.
A cut stays outside the semantic atom and bond inventories. Pick the retained
atom to read its external endpoint, source bond identity and connectivity
evidence. The source declaration survives molecular and interaction
snapshots, SVG metadata and the visible complete figure legend. The molecular
source export retains the original H5MSM bytes encoded as base64.

An interaction parent with cuts must align the diagram's native source ID,
source revision, structure index, chemical state and each retained native
atom binding with the same declaration. The external positions remain
outside the displayed fragment and within the native parent source. The
deposited example evaluates a nonperiodic geometrical query between its exact
eight heavy atoms at 0.35 nm. MolSysMT returns an evaluated-empty page.

The provisional H5MSM control below retains its own 16 observed occurrences
and indices. The deposited fragments retain their own pose and scope. Each
native result remains with its declared source carrier.

[Built module receipt](evidence/covalent_continuations_20261126.json)
and [both hosts' saved files and complete SVGs](https://git.uibcdf.org/attachments/7d33217d-3b64-4b12-89f5-1941a741cc81)
record the exact executed scope.

### Reproduction

Use the pinned tools and the development environment, with a task-owned
scratch directory and the exact owner ZIP from #662. The stored fragment
chemistry and topology come from MolSysMT. RDKit supplies schematic layout
directions. The Python dev driver uses a temporary layout copy and retains
the original H5MSM bytes, atom and bond order, declared hydrogens and charges.

```bash
npm run build
MOLSYSSKETCHER_1BRS_ARCHIVE="$owner_zip" python -m pytest --receptor=llm \
  devtools/molsysmt_adapter/tests/test_open_fragments.py
node --test --test-isolation=none tests/covalent-continuations.test.mjs
python -m devtools.molsysmt_adapter.open_fragments "$owner_zip" "$open_work/inputs.json"
node devtools/stage-open-fragments.mjs "$open_work/site" "$open_work/inputs.json"
node devtools/receive-open-fragments.mjs chromium "$open_work/site" "$open_work/chromium"
PYTHONPATH="$sabueso_checkout" node devtools/receive-open-fragments.mjs qt \
  "$open_work/site" "$open_work/qt" "$sabueso_checkout"
python -m devtools.check_owner_exports open-fragments "$open_work/inputs.json" "$open_work/chromium"
python -m devtools.check_owner_exports open-fragments "$open_work/inputs.json" "$open_work/qt"
```

## Source-summary contract

`InteractionDiagram` schema **1** keeps its original detailed parent shape.
Schema **2** additionally accepts a source-summary parent:

```javascript
{
  parentIndex: 0,
  label: "Exact source context label",
  summary: {
    kind: "source-summary",
    atomIds: ["source-atom:123", "source-atom:124"],
    reason: "No prepared chemical depiction is available.",
    provenance: { profile: "caller-declared-source-subset@1" },
  },
}
```

Its molecular context is the already validated `page.document.parents[parentIndex]`.
`atomIds` is a nonempty unique set matching **every** declared native binding for
that parent. Complete native participants must still have their exact bindings.
Provenance is an immutable JSON object, not origin authentication. The caller owns
source/subset declarations; the core never matches residue labels or guesses a
molecular graph. Existing eight-parent/128-atom/eight-observation/48-role budgets
apply before filtering, counting summary atom membership too.

A detailed parent retains its original `molecule`, exact context and mapped graph.
A source summary has no `molecule`, chemical graph or invented 2D atom positions.
Both/extra alternatives, missing/duplicate/foreign membership, unsafe JSON,
unknown kinds, empty reasons and schema-1 summaries refuse. A ligand-centered
focus still requires an actual prepared chemical depiction; surrounding source
summaries can coexist with it. Both interface sides remain explicitly partitioned.

`DiagramFragment.scene` is now `MolecularScene | null`. Null means chemical detail
is unavailable; `summary` stays present and reports that state. Existing prepared
parents retain their actual scene, including when reversibly collapsed.
`DiagramIncidence.member.atoms` always retains complete native bindings;
`atoms`/`visibleAtoms` contain chemical drawing points only where available.
Summary routes use schematic panel ports, never physical coordinates. Retained
role order, compound memberships, images and source page meaning are unchanged.

Pointer, keyboard and generation-bound selection inspect source-summary parents
and native roles. The SVG marks `data-parent-detail="source-summary"`, contains
no molecular drawing for these parents and explains the missing chemistry in
text/tooltips. Figure inspection exports `representation: "source-summary"`,
`chemicalDetail: "unavailable"`, original atom IDs, reason and provenance.
There is no reversible chemical expansion without a compatible actual depiction;
`collapsedParents` only controls prepared parents. Pins, filtering and camera
remain visual operations. Failed replacement/refused relayout retains accepted
source, DOM, selection, pins and camera.

## Snapshot compatibility

Original diagram schema 1 still writes snapshot **1** (all retained observations)
or **2** (explicit filter). New diagram schema 2 writes snapshot **3**, always with
its required filter, including `occurrenceIndices: null`. Snapshots 1/2 do not
admit diagram schema 2; snapshot 3 requires it. All versions preserve source inputs,
pins/detail and the existing explicit coordinate/router declarations. Unknown
versions refuse. Older readers explicitly reject the new diagram/snapshot schemas.

The gallery combines the analytical controls with the complete eight-page real
interface query. The [pagination profile](INTERACTION_PAGINATION_PROFILE.md)
records how to navigate its supplied windows.
Save/Open, theme changes and figure context preserve the page/filter and missing
chemical state. **Toggle selected fragment detail** explains an unavailable source
summary; it does not manufacture an expanded residue. A separate full-detail
reference shows available chemical detail only. Snapshot migration, actual host
storage and researcher figure reproducibility remain partial.

## Real source and declared control

The source is MolSysMT's bundled `systems["Barnase-Barstar"]["barnase_barstar.h5msm"]`:
a **prepared** model derived from 1BRS, not the original deposited pose. Its owner
recipe combines prepared proteins and minimizes their geometry. The source has
3,159 atoms, 199 groups, two proteins, 3,193 stored edges and one structure. It
retains indexed H and coordinates, but its legacy H5MSM 0.4 chemistry lacks bond
types/orders. The unmodified native hydrogen-bond calculation correctly refuses
missing bond chemistry. Conversion is not a license to silently infer a complete
fixed state or cap a cut residue.

The generator accepts only the reviewed source checksum, including a relocated
byte-identical copy; unreviewed bytes refuse before preparation. It uses supported MolSysMT operations: `convert`, `get`,
`copy`, `set`, `interactions.hbonds.get_hbonds`, `query(...).to_page`, and the existing
native projection/PyUnitWizard boundary. It makes an independent **declared control
copy**, classifies its original protein edges as covalent with the public setter,
and explicitly requests complete-connectivity assumption. No atom, indexed H,
edge or coordinate is added/moved; original object/file remain unchanged. Missing
orders, formal charges and stereo are left unavailable. This is a provisional
control declaration, not an inferred experimental state, general legacy migration
or scientific qualification of all protein chemistry.

MolSysMT's `baker_hubbard` / `nitrogen_oxygen` definition calculates **16** native
cross-protein observations with `selection_mode="between"`, structure 0 and
`pbc=False`. The original receiving used three pages at offsets 0, 2 and 14. The active
catalog contains all eight pages with limit two. Each retains its original
occurrence and relation indices and six ordered roles. Every native source atom index is
explicit; group/protein/atom names and IDs are retained as provenance. Repeated
labels across the proteins are never identities. Each page stays `partial`,
including the last page with `next_offset: null`.

`tests/data/real-interface.json` retains the actual source checksum, complete
control declaration, unsupported chemistry, native criteria/units/quantity records
and exact page/subset mappings. Reference participant coordinates use public
PyUnitWizard records with explicit field/unit receiving. The fresh-native test
independently checks D–H/D–A/H–A distances and D–H–A/H–D–A angles from those source
coordinates against native records. It validates transfer/geometry within this
control, not the experimental biological truth of the interactions.

The provisional control is owned by MolSysSketcher's development receiving under
#18 and linked provider #662. Review it on the provider's response or by
**2026-12-01**. Replace its active role when an owner-managed chemistry-ready real
reference and exact fragment scope are received; preserve this dated declaration
and evidence. Interim impact is limited to this named example. No production
repair/classification API or chemical fallback is added to MolSysSketcher.

## Two-sided pages of eight native observations

The [S12 workspace route](SYSTEMS_PROFILE.md#page-through-the-historical-1brs-control)
uses the same preparation and a new H5MSM 1.0 file generated in scratch.
The original declaration remains in the file's preparation history.
The receiver follows occurrences 0 and 15, rejects conflicting pages and
verifies the JSON and SVG metadata under two unit policies.
[Workspace receipt](evidence/system_interface_20261226.json)

In a live H5MSM summary, `provenance.h5msmAtoms` follows the parent's
ordered correspondence. Each row carries the analysis index, its source
index and the mapped topology row. The host reads the atom name, element
and isotope from that row. Missing values are null. Deposited indices
require the separate source revision and the checked 1BRS ionic report.
That evidence supports role inspection without creating a chemical parent
or attaching covalent continuations to a summary. A full diagram from
this route supplies the indexed rows for every parent. Older summaries
without the extension remain readable.

`complex_corpus --page-size 8` receives the same analysis in two adjacent
windows. Each window has two declared protein sides and 24 ordered native
roles. Each side retains the exact atoms participating in that window, with
their source indices, atom names and residue identities. The complete original
native axis and all 16 cross-protein observations remain available through the
two pages. The source summaries make the unavailable chemical depiction
explicit. Two- and four-observation windows still have residue-level panels.

Chromium and Sabueso Qt receive Next and Previous, trusted role and side
selection, whole-observation filtering and snapshot reopen. Invalid changed
bindings preserve the last accepted view and camera. Python rereads the saved
documents and full figures, including all five native quantity columns and
the untouched native window behind the visible filter. The two-mode diagram
context also receives the [prepared peptide journey](PEPTIDE_INTERFACE_PROFILE.md).
These controls complete I2.2 for the declared two-sided composition. Researcher
review and broader protein chemistry remain I5.2 work.
[Forgejo #49](https://git.uibcdf.org/MolI/molsyssketcher/issues/49)

## Checks and reproduction

The historical regression requires the reviewed H5MSM 0.4 bytes. MolSysMT's
bundled demo moved to H5MSM 1.0 under `43c5bb18b`. Its maintained compatibility
fixture at `tests/form/file_h5msm/data/v04/barnase_barstar.h5msm` retains the
original checksum. Supply it to the generator with `--source` or to the native
pytest selector through `MOLSYSSKETCHER_HISTORICAL_1BRS`. The generator checks
the checksum before scientific work. The newer ionic reference has its own
[receipt](INTERACTION_INVESTIGATION_PROFILE.md#three-owner-reference-analyses).

```bash
npm run build
node --test --test-isolation=none tests/interaction-source-summary.test.mjs
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_real_interface.py
python -m devtools.molsysmt_adapter.complex_corpus --output /tmp/new-real-interface.json
node --test --test-isolation=none tests/browser/interactions.browser.mjs
node devtools/stage-interaction-example.mjs /tmp/new-interface-site
node devtools/receive-real-interface-qt.mjs /tmp/new-interface-site ../sabueso /tmp/new-interface-qt
```

For the eight-observation profile, generate with `--page-size 8` and pass the
output as the third argument to `stage-interaction-example.mjs` after the
site and `tests/data/interaction-diagrams.json`. The same interface receiver
accepts `chromium SITE EVIDENCE` and the previous Qt argument order. Run
`python -m devtools.check_owner_exports real-interface CORPUS EVIDENCE` on both
outputs. To measure changed compositor frames, stage the same corpus through
`receive-frame-latency.mjs stage SITE --native-interface CORPUS` and use the
interaction-only fresh replacement profile.

Use the provisioned environment and existing serial bounded resource wrapper;
never overlap builds with built-module readers. Native Node exit status and
pytest-receptor results remain separate. The native test uses the provider's
public system registry, so it does not depend on a sibling checkout location.
Staging retains the real-interface source bytes and external gallery module under
the existing strict CSP. Qt reuses Sabueso's committed host, CDP element/input
driver and owned process lifecycle; it does not install an actual complex Card.
Offline package/declaration and proposed Conda-prefix receiving remain separate
from an actual Conda archive/public release. Current receipt counts distinguish
analytical chemical drawings, mixed chemical/source context, source-only panels,
fresh native calculation, browser and Qt input. Source-only panels have no painted
chemical bonds to send to a chemical drawing oracle.

I5.2 becomes **partial**. Full chemistry/fragment boundaries and broader real
protein/peptide interfaces, public ligand-complex controls (I5.1), current-model
2D/3D, complete accessibility, scientific/human and installed/public artifact
acceptance remain pending. Both full primary-view gates and production editing
retain their independent acceptance.
