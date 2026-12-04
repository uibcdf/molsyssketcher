# Sabueso source-linked molecular handoff

Status on **2026-11-28**. Sabueso main received the original BTS Card and the
optional prepared 1BRS link in its actual React/Qt Card/Deck workspace.
The link retains exact occurrence identity and bidirectional 2D/3D navigation
in the accepted development profile. Broader production preparation, additional
interfaces and independent researcher receiving remain open.
[Consumer adoption](#bidirectional-consumer-adoption) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149) ·
[Sabueso continuation #124](https://git.uibcdf.org/MolI/sabueso/issues/124)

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

## Proposed production preparation

Sabueso proposes using the HTTP origin that already serves its interface.
Sabueso resolves the exact retained source and Deck occurrence, assigns the
job identity, supervises the Python worker and owns cancellation. The worker
receives one UTF-8 `molecular-preparation-request` schema 1 through standard
input and returns one `molecular-preparation-result` schema 1 through standard
output with exit status 0. An admitted failure returns a stable
`MSS-RDKIT-*` code on stdout with exit status 2. Other exits or incomplete JSON
belong to host process-failure handling. The existing development entry is
`python -m devtools.rdkit_adapter --stdio` and the input cap is 1,000,000
bytes. Pin the eventual installed companion and its Python/provider revision.

The web adapter binds its request and abort signal to the exact Sabueso job.
`MolecularSvgView.cancelPending()` retires pending replacements and restores
the accepted operation status. It preserves the SVG, selection and camera.
The pending promise resolves as superseded. The preparation callback keeps
its slot until the owner settles, and the host keeps its process slot until
the child has been reaped. A result is eligible for display after exact
request, occurrence and document validation.

The development host control loads the exact retained BTS source over
loopback into actual RDKit stdio. It verifies the 17 atoms and 18 bonds,
checks that a malformed request preserves the accepted view and selection,
and deliberately holds a response to verify explicit cancellation, late-result
retirement and subsequent recovery. The separate deadline control exercises
timeout preservation. The first Sabueso Card/Deck receiving run still needs
the actual job transport, occurrence change, missing companion and independent
dock lifetime. [Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Relocated private worker trial

The [private worker ZIP](https://git.uibcdf.org/attachments/82d90c97-2704-408e-bcd2-7ac31d93c764)
contains a Python zipapp for the existing single-request stdin/stdout CLI.
Its worker SHA-256 is
`7da6b4f45cff4ea20844a598a960610e3a8f62902921e6832a59b39d5e13764e`.
The outer ZIP and member digests are in the
[trial receipt](evidence/remote_review_and_worker_20261129.json). Run the
file with the selected Python that provides RDKit, ArgDigest, DepDigest
and SMonitor. The archive contains the preparing code and license. The
Python SDKs and native RDKit come from that interpreter's environment.

```bash
python devtools/stage-rdkit-worker.py "$worker_dir/molsyssketcher-preparer.pyz" > "$worker_dir/worker-manifest.json"
python -I -B "$worker_dir/molsyssketcher-preparer.pyz" --stdio < "$worker_dir/request.json"
```

The development import stage selects this route with the absolute
`MOLSYSSKETCHER_PREPARATION_ARCHIVE` path. Setting
`MOLSYSSKETCHER_PROVIDER_ROOT` to an empty separate directory exercises the
same isolated archive execution in Chromium and Qt. Independent invocations
produce byte-identical UTF-8 JSON for the exact retained BTS request.
Input errors return the existing codes. A missing core SDK returns
`MSS-RDKIT-MISSING` and exit 2.

Both development hosts received the archive with 17 BTS atoms and 18
bonds, typed malformed preparation, explicit cancellation and eventual recovery.
The application-owned job was subsequently received in a noneditable private
wheel built from a detached copy of the Sabueso working snapshot. All ten
relevant source files matched the owner development receipt. The worker and
the two-occurrence BTS Deck matched their archived digests. Native Qt checks
closed or timed out the exact child process, preserved selection and camera,
retired the old occurrence's job, and drew exact BTS from the second
occurrence. The independent 1TCD dock stayed live. A separate run with the
companion path unavailable preserved the existing drawing and exact source.
The later shared editable receiving records the development closure of P1.2.
[Installed working-copy receipt](evidence/installed_bts_worker_trial_20261130.json) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

Current development workers report JSON decoding failure as
`MSS-RDKIT-ARGUMENT` through both entry points. A 4,301-digit schema integer
in a request below the byte limit exposed an uncaught decoder `ValueError`.
The rebuilt archive returns exit 2 and the typed failure. Its exact BTS
response matches the earlier archive byte for byte
(`a114744a70e3f9629f97c7a20fb55e4d9ee27bd21ed5f03a8e2f52bdcac24260`).
The file control preserves a pre-existing accepted result. The 42 selected
RDKit tests pass through pytest-receptor. The historical Sabueso acceptance
uses the original archive digest listed above.
[Worker archive regression](../devtools/tests/test_rdkit_worker_archive.py)

### JSON request encoding and exact references

The worker decodes each request as UTF-8 and accepts an initial UTF-8 byte
order mark. JSON object names are unique at every depth, including names
that become equal after decoding escapes. The source, document and context
references require well-formed Unicode. The same rules apply to stdio and
file requests. [JSON encoding and object names](https://www.rfc-editor.org/rfc/rfc8259.html)

An earlier archive accepted UTF-16, UTF-32 and repeated request fields.
It also accepted a reference with an unpaired surrogate through stdio.
Writing that result through the file route stopped during encoding and
left an incomplete file. The updated worker returns exit 2 with
`MSS-RDKIT-ARGUMENT` for all these cases. The file route refuses the request
before creating an output. The exact valid BTS stdio response is identical
across builds and with a UTF-8 byte order mark. A separate control preserves
non-ASCII characters in a valid reference.

Chromium and Sabueso Qt receive the same relocated archive through the
bounded loopback route. They verify the typed HTTP refusal and subsequent
valid intake. The installed private Sabueso wheel pins the original worker
digest. Its BTS Card refuses the updated archive and preserves the drawing,
selection, camera and original source route. The same installation receives
the original worker through the full supervised job. The later shared
editable Explorer admits the updated worker digest.
[Executed receipt](evidence/rdkit_worker_envelope_20261130.json) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Current worker for Sabueso admission

The current [private worker ZIP](evidence/rdkit_worker_admission_20261130.zip)
contains the updated zipapp, its manifest and checksums, and the public BTS
request for an installation check. Use this bundle for the next admission.
Its ZIP SHA-256 is
`bad68f66352582b40319a19a72dbf1aba9afcad076de09a26057676bfcf5ba9d`.
The inner zipapp SHA-256 is
`3c57a3bb795cb5f0024b411efc884a80ee32d1969752040d4ec59be78b8774d3`.

Builds from `73f7324` and the current source produce the same zipapp and
manifest. Verify `SHA256SUMS` from the extracted directory and run the
included request with the host's provisioned Python using `-I -B`.
The selected development interpreter and the interpreter used for the earlier
noneditable Sabueso wheel both return the same exact BTS response with 17 atoms
and 18 bonds. Both return `MSS-RDKIT-ARGUMENT` with exit 2 for malformed JSON.
The wheel's direct loader stages the original admitted worker and refuses
the updated digest. The published source tag and later shared editable
receiving use the agreed updated digest.
[Companion admission receipt](evidence/rdkit_worker_admission_20261130.json) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

On 2026-12-02 Sabueso supplied a noneditable Linux diagnostic wheel. The
consumer verified the clean build checkout at
`4043ff26681e300a44bb59bbddebf5a59508bdf9`, tree
`a3602238799a0b13de5c78d79aef670fa7fb5448`. The wheel admits the updated BTS
worker and has SHA-256
`0f420b3132e3f23fbe32d2b406cc0c23db12ecdfc0fa036f71331ac6e2c36307`.
The consumer read back that digest, the repeated Deck and companion digests,
and the owner's 28 passing Qt controls for the linked 1BRS artifact
`1brs-native-controls@1`. The controls include exact reopen, preview close
and Deck return. The subsequent source tag and local checks record which
Sabueso host and companion bytes were received.
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Preliminary Conda receiving on Nauta

Sabueso supplied the preliminary Linux/Python 3.14 archive
`sabueso-0.16.0-py314_0.conda` from `463df2cb` with SHA-256
`1dd3c95ec924b7701d836ccc14a7ff6d49cde46df9372587e5e06c6554a778cb`.
The receiving run installs the original archive offline into a task-owned
prefix and checks all 1,940 member hashes. Sabueso imports from that prefix
in the separate Qt 6.11.2 runtime on Nauta.

The verified `3c57a3bb` worker produces the same bytes as the archived
BTS request response with RDKit 2026.9.2. The actual Card passes eight
checks with that worker and an independent 1TCD model. Cancellation and
timeout reap the owned process and preserve selection and camera. Leaving
the first Deck occurrence retires its job. Preparing in the second
occurrence reproduces the exact drawing with 18 bonds and keeps the
original independent dock live. The later D53 run receives the BTS job
directly in the shared development environment.
[Installed rehearsal](evidence/nauta_sabueso_conda_rehearsal_20261202.json) ·
[1BRS measurements](TESTS_AND_VALIDATION.md#prepared-reading-in-the-preliminary-sabueso-conda-build) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Optional RDKit worker runtime for Explorer

Sabueso runs `--sketcher-preparer` with its own Python via `-I -B`. Use
the [Linux/Python 3.14 worker specs](../devtools/conda-envs/rdkit-worker-linux-py314.txt)
when provisioning a dedicated Explorer prefix that offers **Prepare drawing**.
The file adds the verified RDKit, ArgDigest, DepDigest and SMonitor builds
to the Explorer installation. Pass it with `conda create --file` when
creating the prefix from the channel containing the selected Sabueso build
and the host's Qt dependencies. Resolve the worker packages from
`conda-forge` and `uibcdf`. The specs describe one received worker runtime.

Sabueso's preliminary installed writer uses SMonitor 0.17.0 and DepDigest
0.11.0. With RDKit present, the current worker exits during import with
SMonitor 0.17.0 because it needs `METADATA_ONLY`. With the other SDKs
held at their development revisions, DepDigest 0.11.0 fails to accept the
`conda_name` argument. These checks concern the optional preparation
worker. Sabueso's base writer has its own installed receipt.

Verify the worker ZIP checksum from the [admission receipt](evidence/rdkit_worker_admission_20261130.json).
Extract the bundle into a private directory and verify its `SHA256SUMS`.
Before selecting the worker in Explorer, run the included request using
the same interpreter that will launch Sabueso.

```bash
(cd "$worker_dir" && sha256sum -c SHA256SUMS)
"$sabueso_prefix/bin/python" -I -B "$worker_dir/molsyssketcher-preparer.pyz" --stdio \
  < "$worker_dir/bts-request.json" > "$worker_dir/bts-prepared.json"
printf '%s  %s\n' \
  a114744a70e3f9629f97c7a20fb55e4d9ee27bd21ed5f03a8e2f52bdcac24260 \
  "$worker_dir/bts-prepared.json" | sha256sum -c -
```

Pass the verified worker path to `--sketcher-preparer` when launching
Explorer. In the Nauta rehearsal, the official SDK archive members replace
the development SDKs in the isolated runtime. The worker returns the exact
BTS response and the malformed JSON control returns `MSS-RDKIT-ARGUMENT`
with exit 2. The preliminary installed Explorer passes all eight actual
Card checks with those SDK bytes. The exact source release now also receives
the worker in a fresh Conda-resolved prefix.
[Runtime compatibility receipt](evidence/sabueso_rdkit_worker_runtime_20261202.json) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Tagged Sabueso 0.16.0 diagnostic installation

Forgejo tag `0.16.0` resolves to `9d12db2bf03131a98eda47d03cb5ef5551863626`.
The released source receives the current BTS worker and 1BRS handoff. The
bounded source control runs the actual worker through the service, including
the 15-second timeout and retirement on Deck occurrence change. It also
opens the exact 1BRS source and verifies the link is scoped to its Deck
occurrence.

On Nauta, a fresh Conda solve installs all 137 dependencies, including the
five optional worker specs, and four verified PySide6 wheels supply Qt WebEngine
6.11.2. The local noneditable `sabueso-0.16.0-py3-none-any.whl` produced from
the exact tag has SHA-256
`9a97d8132e6cca6d75fa560dcc637a0c842f7ba6f02035d6b188b88695020e11`.
The Sabueso wheel guard passes. All 974 installed package members match the
wheel, and the five shipped Explorer assets match the tag. The same prefix's
Python produces the exact BTS response and the typed malformed-input refusal.

Outside the checkout, the Qt repetition passes all seven BTS Card controls
with the admitted worker. An altered worker is refused and the accepted
drawing, selection and source stay available. The first valid attempt
stopped at a Deck navigation wait. The repeat adds failure diagnostics
and retains the original Qt assertions. Sabueso classifies this wheel as
installed diagnostic receiving.
[Exact installation receipt](evidence/sabueso_0160_tag_receiving_20261203.json) ·
[Sabueso local wheel policy](https://git.uibcdf.org/MolI/sabueso/src/tag/0.16.0/devtools/conda-build/README.md#local-diagnostic-wheels) ·
[Source qualification #124](https://git.uibcdf.org/MolI/sabueso/issues/124) ·
[Worker #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

### Shared editable Sabueso receiving

D53 uses the existing shared `MolI_dev@3.14` Linux environment and
Sabueso's editable installation for development receiving and local
Forgejo tag validation. On Ixtlilton the imported Sabueso package resolved
to the working tree based on `7be8e899`. The receipt fingerprints the
Explorer files present during the run. The same Python 3.14.10 used by
Explorer executed the admitted worker under `-I -B`.

The direct worker check returns byte-identical BTS and the typed
`MSS-RDKIT-ARGUMENT` refusal. The real Explorer service supervises the
pinned worker and reproduces the 17-atom, 18-bond drawing in both exact
Deck occurrences. Cancellation, the normal 15 s timeout and changing
occurrence reap the owned worker. An altered archive is refused while
the accepted drawing and its original source stay available. The linked
1BRS Card retains its exact handoff and Source/Back route and leaves the
other occurrences outside that link.

These 11 service and worker controls, together with the prior Chromium and
connected Qt Card checks, complete P1.2 for the temporary development
profile. P5.1 retains the independent Orca walkthrough with the
announcement-enabled Explorer. P5.2 retains the connected Qt measurements
and workload budgets. Future package distribution follows its release gates.
[Executed receipt](evidence/sabueso_editable_receiving_20261203.json) ·
[Tagged Qt Card receiving](#tagged-sabueso-0160-diagnostic-installation) ·
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149)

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

## Native inspector announcements

Both HTML inspector factories accept `ViewInspectorOptions.announceSelection`.
The synchronous callback receives the exact changed status text, including
clear actions and a new diagram clearing its previous selection. Initial
rendering and unchanged text are quiet. A callback that accepts the message
returns `true`, which makes the host responsible for that announcement.
When it returns `false` or throws, the inspector uses the browser's
`ariaNotify()` or its polite live region. The status text, focus and
selection remain available in either mode.

The inspector submits each pending status once even if the callback refreshes
its picker synchronously. If the callback changes the current status or
disposes the inspector, the inspector drops the pending browser announcement.
The view's next update handles any new status.
An inspector whose status has left the document stays silent during the
view's final update. A workspace may retire the outgoing pair before the
host has disposed its inspector handles.
[Workspace receiving](TESTS_AND_VALIDATION.md#announcements-from-the-current-workspace)

```js
const inspectorOptions = {
  announceSelection(message) {
    if (!announcementEndpoint) return false;
    announcementEndpoint.announce(message);
    return true;
  },
};

createMolecularInspector(molecularControls, molecular, inspectorOptions);
createInteractionInspector(interactionControls, interaction, inspectorOptions);
```

The Qt trial supplied `announcementEndpoint` through QWebChannel after
initialization on the owned loopback document. Its native slot checked the
current page and dispatched the exact text on the accessible view with
`QAccessible.updateAccessibility(QAccessibleAnnouncementEvent(view, message))`.
The handler submitted plain text through Qt with polite priority. Ubuntu
PySide/Qt WebEngine 6.10.2 with an enabled AT-SPI bridge received this path.
The later connected Sabueso development trial uses the native endpoint
and an AT-SPI-enabled Qt build for both inspectors.
[Qt WebChannel](https://doc.qt.io/qt-6/qtwebchannel-javascript.html) ·
[Native announcement API](https://doc.qt.io/qtforpython-6/PySide6/QtGui/QAccessibleAnnouncementEvent.html) ·
[Receiving evidence](evidence/host_inspector_announcements_20261129.json)

### Linked 1BRS development inspector

Build `1brs-inspector-announcements@1` from the admitted
`1brs-native-controls@1` site and the installed D49 resource prefix.
The stage verifies the admitted manifest and Card/Deck binding. It carries
the exact prepared model, Viewer, structure frame and source assertion into
the new site. The binding records the new manifest SHA-256. The preview
mounts the interaction inspector after the diagram is ready and retires it
before the diagram is disposed.

The inspector dispatches `molsyssketcher-inspector-announcement` on its
own document with a string `detail`. A host that consumes the cancelable
event calls `preventDefault()`. When the event proceeds normally, the
inspector uses its browser announcement path. Sabueso's development
explorer receives the current frame's events under #152.

```bash
node devtools/stage-linked-inspector-handoff.mjs \
  "$admitted_site" "$d49_prefix" "$review_site"
node devtools/receive-linked-inspector.mjs chromium "$review_site" "$chromium_receipt"
PYTHONPATH="$sabueso" node devtools/receive-linked-inspector.mjs \
  qt "$review_site" "$qt_receipt" "$sabueso" --desktop
```

The standalone handoff passes nine Chromium and fifteen Qt checks, including
exact selection, a browser-available clear, diagram replacement and silence
after disposal. Sabueso's Forgejo development revision `52c51e8e` accepts the
handoff. Qt 6.11.2 on Nauta sends the six exact selection, clear and replacement
statuses through AT-SPI and Orca 50.3. Closing, reopening and returning to the
Deck yield no additional status. The private speech capture and stage receipt
identify the tested files and settings. Independent researcher review remains
under MolSysSketcher #22.

[Nauta Explorer and Orca receiving](evidence/sabueso_linked_inspector_orca_20261203.json) ·
[D49 resource identity](evidence/ixtlilton_candidate_qualification_20261203.json) ·
[Sabueso #152](https://git.uibcdf.org/MolI/sabueso/issues/152)

<a id="nauta-review-of-the-sabueso-0170-candidate"></a>

### Nauta review of the Sabueso 0.17.0 source tag

Sabueso published `0.17.0` on Forgejo on 2026-12-04. The annotated tag
resolves to `0dda8844`, the commit staged on Nauta. Its Explorer tree
matches the connected Orca run at `52c51e8e`. Ixtlilton matched the service,
Qt host and browser bundle byte for byte against the Nauta staging receipt.
It also verified the BTS drawing, linked 1BRS bytes, original source and
Deck return over loopback HTTP with both staged handoff variants. The second
occurrence of the same protein stayed outside the linked binding. Thirteen
focused Sabueso offline tests passed on the tagged source.
[Forgejo source tag](https://git.uibcdf.org/MolI/sabueso/src/tag/0.17.0) ·
[Executed source receipt](evidence/sabueso_0170_source_receiving_20261204.json)

Nauta loads the staged source with its existing Python 3.14.10 and Qt 6.11.2.
The local HTTP preflight loaded the three launch profiles, received the exact
1BRS model and original source, and returned to the Deck in each. The Orca
profile loaded the original BTS drawing. The prepared performance profile
opened 1TCD at its exact input file digest.
[Executed preflight and staged files](evidence/nauta_connected_review_preflight_20261203.json)

For the independent screen-reader review, start Orca in Nauta's active
Wayland session and open the Sabueso Explorer using the staged launcher.

```bash
review=/home/diego/.local/share/molsyssketcher/nauta-qt-6.11.2.5aDSoX/0170-connected-review.FGSd4j
"$review/handoff/run.sh" orca
```

1. Open the first Deck entry, the small molecule with InChIKey
   `XBNHRNFODJOFRU-UHFFFAOYSA-N` (BTS). In **Molecular inspector**, choose
   **Atom atom:0, C** and activate **Select target** from the keyboard.
   Orca should report the selected carbon. Activating the same selection
   again should leave the selection status quiet. **Clear selection**
   should read “No selection.”
2. Use **Return to Deck**, then open the first `P00648` entry, which is
   the second row of the original Deck. Activate **Open interaction
   preview**. In **Interaction inspector**, select the first hydrogen
   bond observation. Orca should identify occurrence 0 and the three
   roles. Clear it, choose observation 1 and check that Orca gives the
   new occurrence. The inspector supplies the exact status text.
3. Close the preview with a target selected, reopen it and return to the
   Deck. Check for any unexpected selection status from the closed
   preview. Record whether each action was accessible by keyboard and
   whether the spoken status identified the intended target.

[Independent review #22](https://git.uibcdf.org/MolI/molsyssketcher/issues/22)

Run the performance cases on the same connected display with the window
in the foreground. The two launches use separate bounded services. Each
receives two warm-ups and 24 timed Card/Deck cycles. The prepared run adds
the independent 1TCD dock. The verifier records the full Source/Back
interval and both primary-view DOM commit intervals.

```bash
"$review/handoff/run.sh" complete
"$review/handoff/run.sh" prepared
```

Each run writes `installed-linked-memory.json` under its own
`receipt/` directory. Each measured cycle checks the exact mapped
selection and source references. Each prepared cycle also checks the
independent dock. Nauta's locked session rejected all three graphical launches
during the preflight. On 2026-12-04 both connected lifetime runs passed the
functional checks and exceeded five diagnostic timing proposals. P5.2 retains
timing diagnostics, memory attribution and budget acceptance.
[Connected 0.17.0 evidence](TESTS_AND_VALIDATION.md#connected-sabueso-0170-card-and-deck-lifetime-on-nauta) ·
[Performance #23](https://git.uibcdf.org/MolI/molsyssketcher/issues/23)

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

## Actual consumer receiving — 2026-11-24

Sabueso confirmed the actual source-linked BTS journey at consumer commit
`94a90c847394ab08c6a34edc6ba0a08a17da96ba`, using exactly provider
`81520178b63dc035e4c515e43ba6b9733dc90476` and the original ZIP SHA256 above.
[The consumer-owned receipt](https://git.uibcdf.org/MolI/sabueso/src/commit/94a90c847394ab08c6a34edc6ba0a08a17da96ba/devguide/evidence/interactive_bts_sketcher_checkpoint_20261124.json)
records 16 actual Qt checks and 75 selected offline checks, fresh preparation
matching the artifact, the exact original Card/Deck member/source assertion,
pointer bond and keyboard atom selection, original-source/Back with selection
and camera, pinned-reference continuity, save/reopen with a fresh drawing and
retirement on leaving the occurrence. Its original public Card pin differs from
the earlier fixture-derived provider control; both exact identities retain their
own scope. No SMILES/index equality is used as a substitute.

The provider reviewed that saved receipt and source commit; these are dated
consumer-owned results, not new provider executions. The bounded BTS handoff
under #4 is complete. P4.3 becomes partial for this actual molecular consumer
journey; complex/interface consumers, researcher walkthrough and broader delivery
remain pending. P4.2 and both primary-view gates retain their remaining scope.
The route is available for the bounded independent BTS walkthrough.

The newer [shared camera navigation](INTERACTION_NAVIGATION_PROFILE.md) and its
current provider Qt receiving have separate source/runtime records. Sabueso's
received ZIP remains unchanged and is not implicitly upgraded. Public Conda
qualification, general preparation, exact CCD atom-name/3D correspondence and
production editing retain their own acceptance.

## Bidirectional consumer adoption

Sabueso integrated the optional linked preview into main at
`0eb48d7e53edd5ab84ff8c647f401bc9069d0fa5`. The consumer receipt records
55 Qt checks across prepared and complete reading, missing resources and an
incompatible manifest. A separate offline selection passed 51 tests. An audit
of the committed receipt matched all 12 listed consumer source digests.
The receipt SHA-256 is
`e8dc527aa9ba7de7350a04653740de0729f01b5c8f0bf98572d737013fc501b7`.
[Sabueso receipt](https://git.uibcdf.org/MolI/sabueso/src/commit/0eb48d7e53edd5ab84ff8c647f401bc9069d0fa5/devguide/evidence/interactive_linked_sketcher_20261125.json)

Both reading routes retain the exact Card, SourceAssertion and Deck occurrence.
Source/Back preserves the model and selection. The links map the original
1BRS source atom into the viewer and map the trusted reverse pick into its
native role. Owner focus preserves selection and changing frame retires the
current 2D selection. The separate 1TCD dock survives linked-pane closure.
Fallback keeps the original BTS Card readable from its verified ZIP.
[Sabueso #149](https://git.uibcdf.org/MolI/sabueso/issues/149#issuecomment-11849)

The 2026-11-30 installed receiving recovered the original Deck and binding
from the #21 review bundle and the pinned generic Conda resources from the
separate bidirectional delivery. The first rebuild with the recorded MolSysMT and
MolSysViewer revisions preserved the diagram, prepared source and exact atom
binding of the earlier review. The viewer's add-on discovery and lifecycle
summary differed. Both the older review's linked payload and the rebuilt
payload differ from the bidirectional digest. The installed wheel reported
the incompatible linked preview and received the ordinary 1BRS Card and
verified BTS drawing.
[Installed control and input identities](evidence/installed_bts_lifetime_20261130.json) ·
[Original bidirectional evidence](evidence/reverse_link_20261125.json)

The original linked payload has since been recovered by combining the archived
viewer add-on summary variants and checking the complete bytes against the
previously recorded SHA-256. The pinned profile was staged from the original
installed Conda resources and viewer runtime. All 67 entries matched the
manifest whose SHA-256 is already required by Sabueso. The three recovery
inputs `linked.json`, `handoff-manifest.json` and `sabueso-link.json` and their
checksums are preserved together.
[Recovered inputs](evidence/restored_linked_1brs_20261130.zip) ·
[Installed receiving](TESTS_AND_VALIDATION.md#installed-linked-1brs-carddeck-lifetime)

The executed provider input remains the private archive
`9dc48d2586b1799a91e2461523e35fa95ef2cd364a263777f41da6569c71b222`
at MolSysSketcher commit `81f76ea1465f739b5ba7ffd4bd36ebd4d706a76f`.
This is consumer evidence for that exact profile. Wider chemistry and
platform qualification, researcher review and public distribution retain
their respective gates. The native receipt tracks the camera replay notice
separately. [MolSysViewer #373](https://git.uibcdf.org/MolI/molsysviewer/issues/373)
