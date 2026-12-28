# Link a native interaction participant to a 3D model

## Prepared system workspace

The [workspace panel](SYSTEMS_PROFILE.md#inspect-a-role-in-3d) uses the same
public selection functions as the standalone example below. Build with
`--systems --viewer` to include a local copy of the Python installation's
`viewer.js`. Both the site manifest and a workspace metadata entry identify
the runtime by SHA-256. The Qt scheme admits only the dedicated local
structure page as a child frame. The browser stage allows same-origin
frames on the workspace entry page only when this option is enabled.

For fresh exports use the MolSysViewer package and runtime together.
The [current checks](TESTS_AND_VALIDATION.md#temporal-figures-and-visible-tables)
use [0334ce2d](https://git.uibcdf.org/MolI/molsysviewer/commit/0334ce2d6177bc026c064301695519f1e1ed6096)
with both [panel events](https://git.uibcdf.org/MolI/molsysviewer/issues/415)
and [missing label preservation](https://git.uibcdf.org/MolI/molsysviewer/issues/423).
The frame reads the initial state from `getActivePanel()`. On each handle
click or N/W shortcut the controller sends one `panel_mode_state` with
the final panel and expansion flag. The frame releases its minimum width
on close. Older builds that omit this event can leave unused horizontal
space. The [earlier checks](TESTS_AND_VALIDATION.md#checking-3d-panels-and-atom-identity)
used the committed Python package and runtime from
[8d3bba53](https://git.uibcdf.org/MolI/molsysviewer/commit/8d3bba53981e4c284ff6c19cf89203966e2a4a9d).

Each request uses the original H5MSM bytes. MolSysMT resolves the selected
analysis, preparation and stored structure. The adapter requires a single
MolSys with one chemical state and common topology, chemical and structure
atom indices. It allows the analysis to address a subset in another order.
MolSysViewer prepares the model through its public HTML export in the
worker's temporary directory. Only the payload from a single
`load_molsys_payload` record enters the response. The workspace supplies
its own actions. The adapter checks every coordinate against MolSysMT via
PyUnitWizard in angstroms, with zero absolute tolerance and relative
tolerance of four times binary64 machine epsilon.

The adapter compares each exported atom row with a copy of the prepared
topology taken before export. It checks declared IDs, names, elements,
residue and chain indices, and which atoms lack either membership. The
current viewer carries atom IDs as integers. An ID must survive that
representation exactly, including a round trip through a JavaScript safe
integer. An opaque or zero-padded ID changed by conversion prevents this
optional 3D load. The 2D views retain the source identifiers.

The interaction summary also gives the client an independent check on
the names and elements of retained atoms at their prepared indices.
If the source omits a label, the workspace shows a notice and keeps the
missing value. After [MolSysViewer #423](https://git.uibcdf.org/MolI/molsysviewer/issues/423),
the adapter requires JSON `null` for a missing atom name or element
and exact text for declared strings, including blanks and literal `nan`.
The diagram can omit a blank display label. An inconsistent export is
refused before the previous model is retired. The 3D
profile checks element identity. Isotope information such as deuterium
in 4G0C comes from the original H5MSM summary.

The client checks the runtime digest, file generation, selected analysis,
original atom and frame axes, counts and active frame before connecting.
The map follows analysis source indices to prepared topology rows. A
fresh controller and generation are staged for each successful load.
The client checks the live structure object before each action. A changed
frame invalidates selection immediately and defers disposal until the
owner's callback finishes. Replacement removes the old observer, receiver,
choice buttons and frame. Ordinary snapshots contain only the 2D views.

The [S13 controls](evidence/system_viewer_20261226.json) distinguish
trusted group clicks from controlled partial events and altered worker
replies. The three-frame reference is an analytical example.

## Standalone linked example

The first linked development example uses the prepared barnase–barstar control.
Click a native role row in MolSysSketcher to select the corresponding atom in
the live MolSysViewer canvas. The source structure and atom indices come from
MolSysMT. [Forgejo #20](https://git.uibcdf.org/MolI/molsyssketcher/issues/20)

`mapInteractionParticipantToViewer` takes the current diagram scene, a current
participant incidence ID, a host-supplied binding and the currently accepted
viewer target. The binding declares the analysis generation, original source
structure and exact correspondence between original source indices and indices
of the loaded viewer model. The target identifies the model generation and the
current viewer structure independently. Host bindings are caller declarations
and must originate from a verified owner map.

The result contains viewer indices only when all constituents are mapped.
Absent bindings return `unavailable`. Different analysis, model, structure or
retired incidence returns `stale`. A missing constituent is `partial` and
returns its source index for inspection. Ambiguous supplied atom maps throw an
input diagnostic. Translated periodic image copies require separate viewer
correspondence and return `unsupported` in this profile.

The host resolves the map against current state just before dispatch and owns the
viewer lifetime. The example serializes model and frame changes with selection
writes and clears the selection it owns before retiring its target. After model
reload the previous binding remains stale until the host reconnects the exact
loaded model. MolSysViewer's selection projection applies to the actual canvas.
Its programmatic selection does not echo as a native user-selection event.

## Reverse selection and explicit focus

`mapViewerSelectionToInteractionRoles(scene, pick, binding, current)` receives
one host-stamped native user selection. Its `InteractionViewerPick` records the
live viewer target, diagram instance, scene generation and exact viewer atom
indices. The host stamps the event when it receives it. The operation checks
both stamps and reuses the bidirectional one-to-one source map. It accepts up
to 4,096 distinct atom indices from the current viewer. It returns separate
results for an empty selection, unmapped indices, incomplete native roles, no
intersection, stale binding and unsupported exact-image correspondence.

A candidate requires every native constituent of a role in the source group.
An occurrence and participant index retain each complete role independently.
One visible match is `mapped`. Multiple visible matches are `ambiguous` and
return all candidates in native order. The result counts complete hidden
matches without exposing them as selectable targets. When every complete
match is hidden, it returns `hidden`. Translated periodic copies require
separate correspondence before either direction can act on them.

The linked example uses MolSysViewer's `interaction_active_selection_changed`
event and its existing source-group controls. An unambiguous role selects the
matching 2D row. Multiple roles produce explicit choice buttons. Mirroring a
viewer event never sends a selection back to the viewer. A user-owned 3D
selection remains independent of the selection owned by the diagram. The host
discards candidates on frame/model changes and checks the diagram generation
again when the user chooses a stale button.

**Focus participant in 3D** sends the same exact mapped constituent indices to
the owner's `zoom` operation, which computes camera placement in the viewer.
The 3D scope is validated as for forward selection. The internal app and host
selectors exercise this on the retained 48-atom source subset. Sabueso main
now receives both selection directions for the exact pinned Card/Deck preview.
[Declared consumer profile](SABUESO_HANDOFF.md#bidirectional-consumer-adoption) ·
[Forgejo #28](https://git.uibcdf.org/MolI/molsyssketcher/issues/28)

## Reproduce the development example

In the bounded development environment run these operations serially.

```bash
npm run build
python -m devtools.molsysmt_adapter.linked_view /tmp/linked-model \
  --source ../molsysmt/tests/form/file_h5msm/data/v04/barnase_barstar.h5msm
node devtools/stage-linked-example.mjs /tmp/linked-model ../molsysviewer /tmp/linked-site
node devtools/receive-linked-browser.mjs /tmp/linked-site /tmp/linked-browser
node devtools/receive-linked-qt.mjs /tmp/linked-site ../sabueso /tmp/linked-qt
```

The generator accepts the checksum-bound original structure explicitly when
the provider's default example uses another revision. It extracts the first
page's 48 atoms and reverses the viewer input order using MolSysMT's public
permutation report. Atom IDs and coordinates are checked against the original
axis with explicit units. MolSysViewer exports the scene through its public HTML
operation and the example receives the exported replay messages. The second
viewer frame is an identical copy used to exercise a real frame transition.
Its frame index is deliberately outside the binding to structure 0 of the
native analysis. Model reload uses the same payload and issues a fresh host
generation. The staged viewer bundle must match both its committed Git blob and
the exporter digest. Its document styles are contained in a same-origin frame.

The [receipt](evidence/linked_view_20261124.json) separates native preparation,
public mapping tests, actual browser and Qt rendering, and the installed package
work. The prepared chemical reference retains the existing scope and missing
detail from the [real-interface profile](REAL_INTERFACE_PROFILE.md).

## Private Conda archive receiving

The development coordinate is `noarch/molsyssketcher-0.0.0-res_0.tar.bz2`.
It was built from commit `6c4c9a21b7e698701bd493517b56ccb624e45e0c`
with the checked-in build script and a temporary Rattler-Build 0.81.0 recipe.
The builder received the exact Git archive, pinned Node/npm, an offline npm
cache and an empty local Conda channel. The Rattler recipe exercised the
generic-resource profile independently of the draft production recipe.

Conda 24.11.1 installed the exact archive offline into a fresh prefix.
MolSysSuite's shared inspector verified the original archive, actual installed
prefix and copied resource tree. All 50 compiled ESM and declaration files
match the browser/Qt handoff byte for byte. The Node consumer outside the clones
opened the prepared BTS molecular scene and the native barnase–barstar diagram
from both resource locations. Native source atom 431 maps to viewer index 29
for structure 0. Structure 1 returns `stale`.

For receiving an installed prefix, copy the checked-in `devtools/conda-build/`
directory, `devtools/version.mjs` and the original prepared inputs to a
temporary consumer directory, preserving their relative paths. From that
directory use the pinned Node runtime and the prefix created by Conda.

```bash
node devtools/conda-build/run_test.mjs "$PREFIX" 0.0.0
node devtools/conda-build/receive-prepared.mjs "$PREFIX" bts-prepared.json linked.json
```

`receive-prepared.mjs` validates the complete installed inventory before
importing the library. Its receipt includes the manifest hash, installed
version and verified file count alongside the molecular and interface results.
[Inventory receiving](evidence/conda_prepared_inventory_20261130.json)

`run_test.mjs` and `receive-prepared.mjs` live in
[`devtools/conda-build`](../devtools/conda-build/).
The BTS input is [bts-prepared.json](../examples/data/bts-prepared.json) and
`linked.json` comes from the regeneration above. The exact archive SHA-256 and
local retention path are in the receipt. The separate versioned-recipe control
is documented in the [Conda recipe](../devtools/conda-build/README.md).
The broader installed visual matrix and exact public-candidate gates remain under
[Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1).

## Visual receiving from the private Conda install

After inspecting a fresh Conda prefix with MolSysSuite's shared resource
inspector, pass the prefix as `MOLSYSSKETCHER_INSTALLED_PREFIX` to the staging
commands. This copies the regular files named in the installed manifest only
after verifying their hashes, version and public entries. Both staged resource
trees match the installed bytes, including metadata and declarations. A changed
module refuses staging and leaves the requested output absent. The staging
command still uses the workspace tools to read and prepare supplied inputs.

```bash
MOLSYSSKETCHER_INSTALLED_PREFIX="$PREFIX" node devtools/stage-molecular-example.mjs \
  /tmp/installed-bts examples/data/bts-prepared.json examples/data/bts-source.json \
  /rcsb_chem_comp_descriptor/SMILES_stereo
MOLSYSSKETCHER_INSTALLED_PREFIX="$PREFIX" node devtools/stage-linked-example.mjs \
  /tmp/linked-model ../molsysviewer /tmp/installed-linked
node devtools/receive-molecular-example-browser.mjs /tmp/installed-bts /tmp/installed-bts-browser
node devtools/receive-linked-browser.mjs /tmp/installed-linked /tmp/installed-linked-browser
node devtools/receive-molecular-example-qt.mjs /tmp/installed-bts ../sabueso /tmp/installed-bts-qt
node devtools/receive-linked-qt.mjs /tmp/installed-linked ../sabueso /tmp/installed-linked-qt
```

In QtWebEngine 6.11.2, the BTS selector receives 22 controls for drawing,
pointer/keyboard, exact retained-source navigation and lifetime. The linked
selector receives 14 controls, including a live MolSysViewer canvas, strict
atom/structure binding and disposal. Chromium also receives eight linked
controls, and the native RDKit drawing check receives all 18 BTS bonds.
Both visual profiles use the privately installed
`noarch/molsyssketcher-0.0.0-res_0.tar.bz2`. [Receiving evidence](evidence/installed_visual_card_deck_20261124.json)

The subsequent versioned-recipe archive independently receives both Chromium
and Qt profiles using the same staged installed-byte boundary. It has its own
SHA-256, Conda test and Linux receipt. [Versioned recipe receiving](evidence/conda_recipe_20261124.json)

The current bidirectional profile receives a newly built private archive through
the same versioned recipe. Both installed examples run in Chromium and Sabueso
Qt. The linked control checks original atom 2400 from the trusted THR 42 group
pick, explicit choice among the four LYS 27 native roles, focus, hidden matches
and native viewer frame retirement. The molecular control keeps its independent
source, inspection and lifecycle checks. [Current evidence](evidence/reverse_link_20261125.json)

The Sabueso refresh can download the
[hash-pinned archive](https://git.uibcdf.org/attachments/9b364601-7ca7-4e15-8248-1c1ef1844997)
from [Forgejo #21](https://git.uibcdf.org/MolI/molsyssketcher/issues/21).
The private ZIP wraps the original `noarch/molsyssketcher-0.0.0-res_0.tar.bz2`
and its `SHA256SUMS`. Match the archived
`share/molsyssketcher/asset-manifest.json` and import both views and both
selection mapping functions from `share/molsyssketcher/dist/index.js`.
The artifact digest distinguishes this input from the earlier BTS-only package
with the same development coordinate.

The original archive was independently reinstalled offline in a fresh prefix
on 2026-11-29. MolSysSuite compared all 59 declared payload files and the
manifest, and the installed module received both BTS and the linked control
from outside the source clone. The installed 2D to 3D binding maps source
atom 431 to viewer atom 29 and refuses the stale frame. This matches the linked
asset used in the actual Sabueso application receiving.
[Original archive and installed readback](evidence/installed_linked_readback_20261129.json)

### Fresh installation in the current Linux hosts

Conda 26.9.4 installed the same `9dc48d25…` archive offline in a fresh
prefix. All 59 declared resources and the manifest matched byte for byte
across the archive, the prefix and both visual sites. BTS uses the original
source-linked site. The 1BRS site uses the checksum-bound viewer and native
input from the recovered Sabueso handoff. Its whole staged manifest matches
that handoff.

| Installed profile | Chromium 158 | Sabueso Qt 6.11.2 |
| --- | ---: | ---: |
| Retained BTS source and drawing | 5 checks | 22 checks |
| Bidirectional 1BRS diagram and actual viewer | 14 checks | 20 checks |

Chromium receives both sites in headless mode. Qt uses the unchanged
Sabueso window from published revision `7be8e899` on private Xvfb. The 1BRS
journey receives exact native selection in both directions, explicit choice
among repeated roles, focus and frame retirement. RDKit reconstructs the
17 atoms and 18 bonds from the Qt BTS drawing and matches its retained
canonical isomeric SMILES.

A separate strict TypeScript consumer resolves the installed public
declarations and verifies the matching runtime exports. The archive offers
Molecular View SVG export and Interaction View snapshot export. The
Molecular View snapshot API entered the component in `2288d86` after this
archive was built. Candidate qualification needs to receive the complete
current Save/Open profile from installed bytes.
[Molecular snapshot implementation](https://git.uibcdf.org/MolI/molsyssketcher/commit/2288d863878e17b11b90a3f136f62ec63a44dabd)

The exploratory Firefox run used Playwright's 144.0.2 build for Ubuntu 24.04
on Ubuntu 26.04. Firefox exited during page creation in the 128-task service.
Both headless diagnostics recorded task rejections. A separate virtual-display
launch with fewer auxiliary processes still reached the same limit and logged
a failed fork. A follow-up with a single visible CPU and fewer auxiliary
processes reached a minimal document. BTS and linked 1BRS still reached
128 tasks during the first navigation, before any application checks.
The later ESR receiving below reaches both installed profiles.
[Installed Linux receipt](evidence/installed_linux_hosts_20261130.json) ·
[Firefox follow-up](evidence/installed_firefox_followup_20261130.json) ·
[Distribution tracking](https://git.uibcdf.org/MolI/molsyssketcher/issues/1)

### WebKitGTK receiving of the private Conda archive

MiniBrowser on Ubuntu 26.04 uses WebKitGTK 2.52.6 and the matching Ubuntu
WebDriver package extracted into the task directory. The 59 resource
hashes agree across the original Conda archive, its offline installed
prefix and both staged sites. The site manifests match those received by
Chromium and Sabueso Qt above. The two archived Chromium selectors and
their helpers run through a local W3C WebDriver adapter. Native pointer
actions select BTS and the native group items in the linked 1BRS viewer.

| Installed profile | WebKitGTK checks | Peak tasks | Task creation rejections |
| --- | ---: | ---: | ---: |
| Retained BTS source and drawing | 5 | 78 | 0 |
| Bidirectional 1BRS diagram and actual viewer | 14 | 105 | 0 |

BTS retains the exact atom selection and camera through Original
declaration and Back. The 1BRS journey reaches the live 48-atom viewer,
both selection directions, explicit choice among repeated roles, focus,
frame retirement and disposal. The runs use a private Xvfb display at
1440 × 900, a 1370 × 802 content viewport and software GL. The display has
no accessibility bus. The exact current Conda candidate with both views'
Save/Open remains open under P5.3.
[Executed receipt](evidence/installed_webkit_hosts_20261130.json) ·
[Distribution tracking](https://git.uibcdf.org/MolI/molsyssketcher/issues/1)

### Firefox ESR receiving of the private Conda archive

Firefox 153.8.0 ESR from Mozilla receives the same offline installed
archive, 59 resource hashes and both site manifests. The release tarball
matches Mozilla's signed checksum manifest. The archived Chromium
selectors run through the Firefox WebDriver BiDi endpoint in a fresh
profile with one effective CPU and a 128-task service cap.
[Mozilla ESR files](https://archive.mozilla.org/pub/firefox/releases/153.8.0esr/) ·
[Firefox Remote Agent](https://firefox-source-docs.mozilla.org/remote/Security.html)

The early ESR headless run records an IPC I/O thread creation failure as
the service reaches 128 tasks. The graphical process sample shows the
main browser alongside extension, socket and decoder processes. Reducing
those auxiliary processes allows the automation session to start. With a
blank startup tab, a later sample also sees the initial content process
and the isolated loopback content process live at the same time.

The successful profile starts directly at the verified loopback URL.
The receiver serves the manifest files from its own process and verifies
the running tab's exact URL before checking the page. The fresh profile
limits auxiliary processes and still reports an isolated web content
process. The linked profile uses headless Firefox with private Xvfb for
software WebGL. BiDi issues the viewer's pointer input directly in the
viewer frame and the archived selector records trusted clicks there.

| Installed profile | Firefox ESR checks | Peak tasks | Task creation rejections |
| --- | ---: | ---: | ---: |
| Retained BTS source and drawing | 5 | 118 | 0 |
| Bidirectional 1BRS diagram and actual viewer | 14 | 121 | 0 |

BTS receives the exact atom and the return from the retained source.
1BRS receives both mapping directions, explicit repeated-role choice,
focus, frame retirement and disposal with the actual viewer. Exact
current Conda candidate receiving remains under P5.3.
[Executed receipt](evidence/installed_firefox_esr_20261130.json) ·
[Distribution tracking](https://git.uibcdf.org/MolI/molsyssketcher/issues/1)

### Closing during viewer opening or reload

The linked example retires its lifetime before disposing of either view.
Remaining replay commands and status updates stop at that boundary. The
frame owns its viewer controller and disposes of it once, even when the
controller finishes creating after the parent has closed.

Use the standard linked receivers for the full mapping journey and the
reload interruption. They hold the reply to the actual `clear_all` command,
close both views and then release the reply. The original Chromium build
sent `load_molsys_payload` to the disposed controller. The corrected
Chromium and Sabueso Qt runs send no further commands and retain the final
visible status.

The startup receiver holds the actual controller before `ready` resolves
and dispatches `pagehide` in the parent. Then it releases the controller.
Both hosts receive exactly one disposal, zero initial commands and no
published diagram. Use the same staged site and a fresh output directory.

```bash
node devtools/receive-linked-startup.mjs chromium "$site" "$work/startup-chromium"
node devtools/receive-linked-startup.mjs qt "$site" "$work/startup-qt" "$sabueso"
```

After teardown, the parent's development handle returns `null` for the
viewer, and the frame clears its controller readiness promise. In the
earlier build both references survived disposal and frame removal. The
reload receiver checks the two references alongside single disposal and
the absence of later viewer commands.
[Controller reference receipt](evidence/linked_controller_release_20261130.json)

This receives the linked example's lifecycle. The installed Card/Deck
integration, physical-display timings and budget approvals remain P5.2 work.
[Executed receipt](evidence/linked_teardown_20261130.json) ·
[Lifecycle tracking](https://git.uibcdf.org/MolI/molsyssketcher/issues/23)

## Card/Deck owner review

The trial applies a patch to a disposable copy of Sabueso
`2027df3acffa8f8b5699474377aa48da98ef8c90`. Its authenticated service
serves the verified installed resources, and its actual Qt React reading
embeds the two views together. The host binds one exact Deck occurrence,
the captured P00648 Card snapshot and its retained RCSB PDB assertion for
`pdb:1BRS`. A separate digest identifies the prepared MolSysMT control.
The retained assertion supplies the reading context. The scientific input
and 2D/3D correspondence come from the prepared control.

The native pointer selects source atom 431 as viewer index 29. Source/Back
retains the two live views and selection. Workspace reopening retains the
original reading and starts fresh visual instances. A repeated Card pin in
another Deck occurrence receives no linked view. The BTS route receives its
existing retained input from the pinned ZIP and uses the installed ESM.
Its actual bond selection is part of the 15 Card/Deck checks. The review
bundle preserves the exact public Deck bytes, prepared linked input, patch
and executable receiving instructions. The owner review uses the embedded
model for this control and leaves the separate molecular dock's existing
correspondence policy in place. Sabueso subsequently integrated the bounded
profile, including independent dock behavior. Researcher review and the exact
public Conda candidate retain their separate gates.
[Consumer adoption](SABUESO_HANDOFF.md#bidirectional-consumer-adoption) ·
[Review bundle on Forgejo #21](https://git.uibcdf.org/MolI/molsyssketcher/issues/21) ·
[Receiving evidence](evidence/installed_visual_card_deck_20261124.json) ·
[Sabueso #124](https://git.uibcdf.org/MolI/sabueso/issues/124)
