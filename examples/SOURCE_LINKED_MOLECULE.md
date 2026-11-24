# Source-linked molecular development example

This relocatable example displays a retained BTS declaration through the public
MolSysSketcher ESM. It supports read-only atom/bond selection, mapped inspection,
zoom/pan/fit, resize, themes and original-source/Back navigation. The host owns
its Card revision, exact reading occurrence and source navigation. The example
does not install an adapter in Sabueso's product workspace.

## Receive a staged directory

Use the project's Node 24 development toolchain. From this extracted directory:

```bash
node server.mjs
```

The server verifies every listed asset SHA256 before binding to an ephemeral
loopback port. Its output names a private `access.json` file. Open that file's
`url` locally in your browser; keep the URL out of reports and exports. For
example, pass the printed file path to this command:

```bash
python -c 'import json,sys,webbrowser; webbrowser.open(json.load(open(sys.argv[1]))["url"])' /tmp/PRINTED-PRIVATE-DIRECTORY/access.json
```

Stop with Ctrl-C. The server removes its own private access file and directory.
It serves only immutable manifest-listed assets on that authenticated local
origin, refuses foreign origins and write methods, and requires no CDN, worker,
WASM or external chemical service. This is developer receiving, not application
networking or an installed companion service.

The import path relative to the example is
`./assets/share/molsyssketcher/dist/index.js`; declarations accompany it.
`assets/share/molsyssketcher/asset-manifest.json` identifies the runtime payload.
`handoff-manifest.json` identifies the example, input, source binding, reference
outputs and all runtime assets. The private `0.0.0` development version is not a
release. The staged prefix is not a built Conda archive.

## Reproduce from the provider checkout

In the provisioned `MolI_dev@3.14` source-development environment, run these
commands sequentially. Use new destinations; existing outputs are preserved.

```bash
npm run build
python -m devtools.rdkit_adapter examples/data/bts-request.json /tmp/new-bts-prepared.json
node devtools/stage-molecular-example.mjs /tmp/new-bts-site /tmp/new-bts-prepared.json examples/data/bts-source.json /rcsb_chem_comp_descriptor/SMILES_stereo
node /tmp/new-bts-site/server.mjs
```

The optional final staging argument is a caller-owned JSON file containing an
immutable Card revision, retained source-assertion identity and exact reading
occurrence when available. MolSysSketcher retains this context opaquely. A
source pointer must resolve to exactly the prepared original SMILES. Preparation
uses the existing RDKit adapter, not the renderer. Its output contains
`document` (renderer input) and `reference` (native verification only).

For current Sabueso Qt development receiving, without editing that checkout:

```bash
node devtools/receive-molecular-example-qt.mjs /tmp/new-bts-site ../sabueso /tmp/new-bts-qt-evidence
```

This optional probe uses Sabueso's existing committed Qt window and CDP/process
helpers, PySide6/QWebEngine, Xvfb and the provisioned Python environment. Run one
bounded job at a time. It is separate from the product Card/Deck journey.

## Source and mapping limits

Credit RCSB PDB and the wwPDB Chemical Component Dictionary for the retained
public BTS source data (the reviewed Sabueso fixture notice records CC0-1.0).
The exact 511-byte source SHA256 is
`12ec33e38ebf5a0fbfaf0d960610807228a279b7d3bca531cd035fe4afb3a5c8`.
Its acquisition time and native record revision are unknown. The SHA256 source
generation is a caller integrity token, not an authenticated native revision.

The supplied declaration produces 17 atoms and 18 bonds under the recorded RDKit
profile. Semantic/display IDs and origin maps describe that interpretation;
they do not identify CCD atom names or 3D atoms. Those correspondences are
explicitly unavailable. Depiction coordinates are schematic. The renderer does
not calculate biological activity or reinterpret retained assay/publication data.

`view.inspectSelection(pick)` resolves only the current instance/document,
scene/depiction generation, exact context and semantic/display pair. It returns
immutable semantic and depiction records, provider attribution and the original
declaration. Foreign, stale, unmapped and disposed selections refuse explicitly.
A failed replacement preserves the accepted drawing, declaration and valid
selection. Broader chemistry, actual Card/Deck integration, both primary-view
qualification, 2D/3D coordination and public Conda distribution remain pending.
