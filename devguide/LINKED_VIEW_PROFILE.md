# Link a native interaction participant to a 3D model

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
The development example receives the 2D-to-3D direction. Reverse navigation,
actual Sabueso Card/Deck receiving and general transport remain pending.

## Reproduce the development example

In the bounded development environment run these operations serially.

```bash
npm run build
python -m devtools.molsysmt_adapter.linked_view /tmp/linked-model
node devtools/stage-linked-example.mjs /tmp/linked-model ../molsysviewer /tmp/linked-site
node devtools/receive-linked-browser.mjs /tmp/linked-site /tmp/linked-browser
node devtools/receive-linked-qt.mjs /tmp/linked-site ../sabueso /tmp/linked-qt
```

The generator uses the checksum-bound original structure, extracts the first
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

For receiving an installed prefix, copy the scripts and original prepared
inputs to a temporary consumer directory. From that directory use the pinned
Node runtime and the prefix created by Conda.

```bash
node run_test.mjs "$PREFIX" 0.0.0
node receive-prepared.mjs "$PREFIX" bts-prepared.json linked.json
```

`run_test.mjs` and `receive-prepared.mjs` live in
[`devtools/conda-build`](../devtools/conda-build/).
The BTS input is [bts-prepared.json](../examples/data/bts-prepared.json) and
`linked.json` comes from the regeneration above. The exact archive SHA-256 and
local retention path are in the receipt. The original producer recipe, installed
visual consumer matrix and exact public-candidate gates remain under
[Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1).
