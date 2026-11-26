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

The declared local and external endpoints, order, source bond ID and inferred
connectivity evidence suffice for these schematic continuations. The public
boundary mark, inspection, persistence and figure contract are tracked under
[Forgejo #40](https://git.uibcdf.org/MolI/molsyssketcher/issues/40).
[Executed two-host SVGs, captures and reproduction scripts](https://git.uibcdf.org/attachments/b47534a7-b88d-45d1-ba71-4bc43e693da7)

The provisional H5MSM control below retains its own 16 observed occurrences and
axes. The deposited cut fragments carry their own pose and scope. This experiment
contains no transfer of occurrences between the two carriers.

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

## Checks and reproduction

```bash
npm run build
node --test --test-isolation=none tests/interaction-source-summary.test.mjs
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_real_interface.py
python -m devtools.molsysmt_adapter.complex_corpus --output /tmp/new-real-interface.json
node --test --test-isolation=none tests/browser/interactions.browser.mjs
node devtools/stage-interaction-example.mjs /tmp/new-interface-site
node devtools/receive-real-interface-qt.mjs /tmp/new-interface-site ../sabueso /tmp/new-interface-qt
```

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
