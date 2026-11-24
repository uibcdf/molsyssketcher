# Sabueso source-linked molecular handoff

Reviewed: **2026-11-24**. The provider development example is ready for bounded
consumer integration testing under
[MolSysSketcher #4](https://git.uibcdf.org/MolI/molsyssketcher/issues/4).
[Sabueso #124](https://git.uibcdf.org/MolI/sabueso/issues/124) owns the actual
Card/Deck journey and researcher receiving. Both issues retain their remaining
acceptance. The separate [dense-diagram work](INTERACTION_LAYOUT_PROFILE.md)
does not qualify this molecular handoff.

## Delivered boundary

The retained BTS declaration now has a reproducible preparation input, public
ESM assets, a relocatable source-linked example and current native Qt receiving.
Select an atom or bond, inspect its exact semantic/display correspondence, open
the supplied original source and return to the same accepted drawing, selection
and camera. Failed replacement preserves that accepted state.

The [runnable instructions](../examples/SOURCE_LINKED_MOLECULE.md) cover source
preparation, staging, local serving and Qt receiving. The exact delivered commit
and private artifact download are recorded on provider #4. The versioned
[development ZIP](evidence/bts_handoff_20261124.zip) contains that example and its
immutable manifests; [the receipt](evidence/bts_handoff_20261124.json) records
payload hashes, native/runtime identities, selectors and limits. The archive is
private development evidence, not a public release or built Conda package.

The source entry point is `devtools.rdkit_adapter.prepare_smiles(request)`, or:

```bash
npm run build
python -m devtools.rdkit_adapter examples/data/bts-request.json /tmp/new-bts-prepared.json
node devtools/stage-molecular-example.mjs /tmp/new-bts-site /tmp/new-bts-prepared.json examples/data/bts-source.json /rcsb_chem_comp_descriptor/SMILES_stereo
node /tmp/new-bts-site/server.mjs
```

The output contains `document` for `view.replace(prepared.document)` and native
`reference` outputs for verification. The existing Python adapter uses the real
ArgDigest, DepDigest and SMonitor boundaries; quantity verification belongs to
PyUnitWizard when physical records are present. This depiction has no physical
quantity. The adapter is source-development tooling, not an installed companion
or a production preparation service. No sibling source or shared environment
was changed.

The module is `assets/share/molsyssketcher/dist/index.js`, relative to the staged
site; TypeScript declarations accompany it. The runtime manifest receives the
existing draft Conda resource-prefix layout. The handoff manifest additionally
identifies source, preparation, reference, binding, example and server files.
The web runtime requires no external script, worker, CDN or WASM. The developer
server verifies bounded, regular, in-tree assets before serving immutable bytes
on a private capability-bearing loopback URL; it refuses foreign origins and
write methods and cleans only its own access file. Application transport remains
Sabueso-owned.

## Exact input and caller context

The input preserves all 511 bytes of Sabueso's retained
`temp_data/pdb_ccd/BTS.json`, SHA256
`12ec33e38ebf5a0fbfaf0d960610807228a279b7d3bca531cd035fe4afb3a5c8`.
The selected field is `/rcsb_chem_comp_descriptor/SMILES_stereo`, exactly:

```text
c1ccc2c(c1)nc(s2)SCCCS(=O)(=O)O
```

RDKit 2026.09.2 freshly prepares 17 atoms and 18 bonds, matching the frozen
[example](../examples/data/README.md) exactly. Complete semantic/display atom and
bond bijections, native origin properties, original text and provider/options
are retained. Native verification reconstructs the graph from actual Qt DOM
bond strokes and supplied atom identities, then compares the native chemical
round trip. This is not general chemical-image recognition.

Staging requires the whole retained-source SHA256 to equal the prepared original
source generation; matching SMILES alone cannot bind a different source capture.
The raw payload lacks CCD atom definitions, acquisition time and a native
record revision. Its SHA256 generation is an explicit caller integrity token.
CCD atom-name and 3D correspondence remain unavailable; no equality of indices,
SMILES, labels or coordinates supplies either mapping. Source-data credit goes
to RCSB PDB/wwPDB CCD; the reviewed fixture notice records CC0-1.0.

For this receiving, Sabueso's existing fixture client and Card builder created
a native fixture-derived captured Card with networking blocked. Its exact pin,
capture digest and SourceAssertion ID are retained opaquely in `binding.json`.
The assertion's `subject_ref` identifies `pdb.ligand:BTS`, and its original
`chem_comp` and descriptor fields were checked against the retained bytes.
The Card capture itself was kept private and unchanged. This is a provider
control over that captured Card, not a reopened product workspace or exact Deck
occurrence. Sabueso must supply those original reading identities during product
integration. Staging accepts that optional caller-owned context without decoding
or inventing the Card codec.

## Public selection inspection

`view.inspectSelection(pick)` returns a `MolecularSelectionInspection` with the
accepted original declaration, provider, document generation and discriminated
atom/bond semantic and depiction records. It validates the exact current public
`ScenePick`: instance/document identity, scene/depiction generation, molecular
context and semantic/display pair. Returned records are immutable. Foreign,
stale, unmapped, extra-field, executable and disposed inputs refuse explicitly.
Failed replacement retains the accepted document and valid correspondence.
The caller owns source navigation and its retained Card/reading revision.

The first actual Qt run found that pointer hits included internal renderer
fields while programmatic selection returned the declared public fields.
`hitTestMolecularScene` now returns exactly the public event contract for both
atoms and bonds. A public-module Node regression and actual pointer receiving
cover the correction; the inspector keeps its strict correspondence checks.

## Executed receiving and remaining consumer work

The optional selector is:

```bash
node devtools/receive-molecular-example-qt.mjs /tmp/new-bts-site ../sabueso /tmp/new-bts-qt-evidence
```

It reuses Sabueso's existing committed Qt window and CDP/owned-process helpers,
without copying or modifying its frontend/service. Current PySide6/QWebEngine
6.11.2 (Chrome 140), Linux/Xvfb/software rendering receives actual BTS asset
loading, mouse atom/bond picks, keyboard selection, source/Back, caller context,
failed replacement, camera commands, resize, stale/disposed refusal, independent
instances, themes, SVG export and native window capture. The receipt identifies
the exact Qt module bytes and observed moving consumer checkout; unrelated
consumer work was preserved. This is one finite molecular Qt profile. Interaction
View/composition and broad host/OS receiving remain pending.

The consumer thread was re-read through its 2026-11-24 BTS navigation update at
`dddd54ff3c690c76b2b2620ff6606e1056a43fe6` (twelve comments at inspection).
Its retained ligand/assay/publication navigation and measured activity remain
original Sabueso knowledge, distinct from prepared drawing data. Earlier 27-check
consumer Qt receiving at provider `bda182d` remains historical, not the current
BTS result. Current provider checks and their actual counts belong to the receipt.

Next, Sabueso should receive the exact development artifact in the actual React
Card/Deck workspace, bind the retained Card/source and exact reading occurrence,
and verify source/Back, reopen/replacement and disposal alongside the pinned
reference. Request that concrete receiving on #4/#124. Provider #4 stays open
pending consumer feedback. P4.2 is partial for this molecular Qt profile; P4.3,
actual consumer product integration, remains todo. Neither primary-view gate,
public Conda qualification, 2D/3D coordination nor production editing is complete.
