# First RDKit preparation route

Implemented under [component #2](https://github.com/uibcdf/molsyssketcher/issues/2).
The source-development Python adapter lives in `devtools/rdkit_adapter`. A local
example stages a bounded loopback service. The TypeScript runtime and Conda
resource payload remain independent of Python and RDKit.

## Executable boundary

`prepare_smiles(request)` returns a `prepared-molecule` document accepted by the
built TypeScript molecular controller, plus attributed owner-native isomeric
SMILES, MOL and SVG reference outputs. The CLI explicitly receives two paths:

```bash
python -m devtools.rdkit_adapter request.json prepared.json
```

The request has exactly `smiles`, `documentId`, `source` and `context`.
`source` is an owner/id/generation reference. `context` declares molecule,
chemicalState, structure and preparation using the same exact references as
the TypeScript profile. `request_for` in the corpus module provides complete
examples. Caller context is retained; names or canonical strings never create
cross-component identity. Corpus structure tokens explicitly indicate that no
physical structure was supplied.

The historical file route accepts one SMILES token of at most 4,096 characters, a
1,000,000-byte request JSON file and at most 256 parsed atoms. It performs no
networking or automatic engine substitution. The historical file route is serial. The local source example bounds intake
and execution in a separately owned process.
CLI output uses exclusive creation; a failed request leaves an existing output
artifact unchanged.

## Molecular source import and export

[Forgejo #29](https://git.uibcdf.org/MolI/molsyssketcher/issues/29) adds
`prepare_source(request)` and the `--stdio` source-development entry. Request
schema 1 carries `documentId`, exact `context` and `original` with declared
`format`, original `data` and source reference. The TypeScript
`prepareMolecularSourceRequest` snapshots the request. The selected owner returns
a `molecular-preparation-result` with the prepared document and opaque
`exports.smiles` and `exports.mol`. `receiveMolecularPreparation` validates
source, identity, context, depiction revision and correspondence before receiving
the exports. The CLI uses JSON on stdout and returns stable metadata-only failure
codes in stdio mode.

`createMolecularSvgView(container, options, prepareSource)` takes an optional
host callback for these requests. The same view still accepts supplied prepared
documents. `exportChemical("original")` returns the retained text. The
`"smiles"` and `"mol"` exports require a successfully received owner result.
SVG figure export continues through the existing method. The callback receives
an abort signal and exact request identity. A non-cooperative callback occupies
its slot until it returns. Late results and disposed mounts cannot publish.

Set `preparationDeadlineMs` on `MolecularSvgViewOptions` to bound the active
preparation interval. The deadline starts when the request occupies the slot.
A waiting request receives its own interval when it starts. Validation and
creation of the immutable accepted snapshot must also finish within that
interval. Timeout returns
`preparation-timeout` and signals the preparer to abort. The accepted scene
remains available and the slot stays occupied until the host callback settles.
Only the newest waiting request can run after that settlement. The same option
is available to a direct document controller.
[Validation deadline receipt](evidence/controller_validation_deadline_20261130.json) ·
[Forgejo #43](https://git.uibcdf.org/MolI/molsyssketcher/issues/43)

Call `view.cancelPending()` when the user cancels unpublished preparation.
A successful cancellation signals the host callback, preserves the accepted
drawing and selection, and resolves the pending request as superseded. The
host callback settles its owned work before another replacement can run.
[Sabueso preparation proposal](SABUESO_HANDOFF.md#proposed-production-preparation)

| Declared input | Native behavior |
| --- | --- |
| SMILES | One token with up to 4,096 UTF-16 code units. RDKit interprets it with the options below. |
| MOL | One complete V2000 or V3000 block with up to 131,072 UTF-16 code units. Strict RDKit parsing retains explicit H atoms. |
| SDF | One explicitly terminated record with the same size limit as MOL. Source text retains data fields and line endings. Derived chemical exports contain the molecular graph. |

RDKit regenerates drawing coordinates for all three formats. Input coordinates
remain in the original source. RDKit verifies the regenerated MOL through its
native parser and compares isomeric SMILES before returning it. The admitted
profile requires exact atom and bond bijections and refuses structure groups
with extra depiction semantics, unsupported stereo declarations, extra records and
unsupported features. The atom limit remains 256.

The local example provides text and UTF-8 file input plus three download
controls. Its staged loopback service uses a session-specific URL, a
1,000,000-byte JSON intake cap, one child process and a 10-second deadline on
intake and native execution. Provider output is capped at 2,000,000 bytes.
This route remains source tooling and needs the provisioned Python environment.
Production service deployment and companion packaging are tracked independently.
The [relocated private worker trial](SABUESO_HANDOFF.md#relocated-private-worker-trial)
executes the same CLI from an isolated zipapp using the provisioned Python.

To reproduce in `MolI_dev@3.14`, use new directories in task-owned scratch:

```bash
npm run build
python -m devtools.rdkit_adapter.import_controls "$work/controls.json"
node devtools/stage-molecular-import.mjs "$work/site" "$work/controls.json"
node devtools/receive-molecular-import.mjs chromium "$work/site" "$work/chromium"
PYTHONPATH="$sabueso" node devtools/receive-molecular-import.mjs qt "$work/site" "$work/qt" "$sabueso"
python -m devtools.check_svg_chemistry "$work/chromium/drawings.json" --import
python -m devtools.check_svg_chemistry "$work/qt/drawings.json" --import
```

To use the staged form interactively, start `node "$work/site/server.mjs"`
from the checkout. Open the URL in the server's reported access file locally.
Stop the server after use.

[Executed receipt](evidence/molecular_import_20261125.json)

### Directed dative import controls

The admitted RDKit `DATIVE` bond carries its native begin atom as the semantic
donor. Preparation checks that direction again on the drawing copy and binds
it to the mapped display ID. The native writer produces V3000 for this
coordination profile. The reread preserves the direction and isomeric
structure through the existing owner-export verification.

The four added controls cover two SMILES directions, V3000 MOL and a
single-record SDF. Copper, zinc and platinum controls include multiple donor
arrows and mixtures of ordinary and dative bonds. The SVG oracle reconstructs
direction from the observed shaft and arrowhead, then uses RDKit to compare
the reconstructed chemistry with the independent source reference. Broader
coordination encodings and stereo classes remain outside this receiving.
[Run receipt](evidence/dative_bonds_20261126.json) ·
[Forgejo #41](https://git.uibcdf.org/MolI/molsyssketcher/issues/41)

### Assigned double-bond stereochemistry

RDKit `AssignCIPLabels` assigns E, Z, e or z on an owned molecule copy for
double bonds with specified stereochemistry. The adapter labels only those bonds
and bounds the native operation at 100,000 recursive iterations. It retains the
assignment and method and verifies the same label and mapped endpoints on the
prepared graph and the native MOL reread. Carbonyl and explicitly unknown
double bonds carry no assigned descriptor. The supplied-document profile accepts
older documents without the optional `assignedDoubleStereo` field.
[RDKit CIP labeler](https://www.rdkit.org/docs/source/rdkit.Chem.rdCIPLabeler.html)

The six assigned controls include maleic acid (Z), fumaric acid (E), an
explicit isotope-bearing SDF, and a single record containing an assigned and
an explicitly unknown double bond. Native RDKit reconstructs the assignments
from actual SVG geometry and checks the original owner MOL output. The nested
fumaric-acid diagram also retains a separately calculated and sealed MolSysMT
distance from analytical positions. Both views inspect the same assigned bond,
reopen it and retain its assignment with their complete SVG figures.
[Receiving evidence](evidence/assigned_double_stereo_20261129.json) ·
[Forgejo #57](https://git.uibcdf.org/MolI/molsyssketcher/issues/57)

#### Pseudoasymmetric double bonds

The SMILES `e` control and single-record V3000 SDF `z` control each retain
their lowercase descriptor on `bond:2` between `atom:1` and `atom:3`. Native
RDKit readback verifies the separate absolute `R` and `S` centers and the
lowercase double-bond descriptor. Before the change, the owner MOL already
retained both lowercase labels while the prepared semantic bonds omitted them.
The original input and owner exports match the baseline for both new controls.
All 36 previous prepared controls retain identical provider results.

The live import matrix exercises both sources. The SDF case also receives
trusted selection and Save/Open in the standalone drawing and in a mapped
analytical interface. The complete figures carry the original descriptor
with its bond ID, and native readback verifies the nested fragment and sealed
0.22 nm contact. [Executed receipt](evidence/pseudoasymmetric_double_cip_20261130.json)

#### Double bonds in relative stereo groups

Two V3000 controls carry the same native enhanced-stereo CXSMILES and the
same two members of OR7. RDKit's CIP label on their stored representative
is `e` in one case and `z` in the other. The adapter now applies the same
relative-component rule to bond and atom descriptors. It retains the
prepared double-bond geometry, original declaration, enhanced group and
owner MOL export. Absolute bond descriptors in independent components
retain their ordinary receiving path.
Chromium and Sabueso Qt receive both V3000 controls in the live matrix.
RDKit independently reconstructs all 40 host drawings and confirms each
representative's geometry. [Focused validation](evidence/remote_acceptance_controls_20261130.json)

### Assigned tetrahedral CIP descriptors

RDKit assigns `R`, `S`, `r` and `s` on a copy of the interpreted graph,
with the same 100,000-iteration native limit. The optional
`assignedTetrahedralStereo` declaration binds the descriptor to the exact
semantic atom. The mapped wedge origin, prepared graph and owner MOL reread
receive independent correspondence checks. The SVG keeps the wedge geometry,
the exact atom and descriptor in figure metadata, and a visible explanation
of the provider assignment. Both views expose the descriptor in the
selection description. Older documents can omit the field.
[RDKit CIP labeler](https://www.rdkit.org/docs/source/rdkit.Chem.rdCIPLabeler.html)

The adapter limits these assignments to components with no `OR` or `AND`
group. This keeps a descriptor from depending on the stored representative
orientation of a relative center. Enhanced groups remain available for
inspection. A separate component with specified absolute stereochemistry
receives its own descriptors. The validator requires a mapped wedge and rejects a
simultaneous unknown declaration or relative membership on the exact atom.
[RDKit enhanced stereo](https://www.rdkit.org/docs/RDKit_Book.html#support-for-enhanced-stereochemistry)

The controls include the two alanine configurations, one record with
assigned and explicitly unknown centers, an isotope-dependent center and
both lowercase pseudoasymmetric descriptors. Chromium and Sabueso Qt reopen
and select the isotope-dependent center in the standalone drawing and in
a native analytical MolSysMT contact. Native readback reconstructs its painted
graph, rereads the owner MOL, and verifies the exact descriptor and sealed
contact record independently.
[Receiving evidence](evidence/assigned_tetrahedral_cip_20261129.json) ·
[Forgejo #57](https://git.uibcdf.org/MolI/molsyssketcher/issues/57)

### Explicitly unknown double-bond stereochemistry

The strict RDKit route admits a MOL or single-record SDF double bond when RDKit
reports potential double-bond stereochemistry with an explicit unknown
declaration. The semantic bond retains `unknownDoubleStereo: true` at its exact
mapped endpoints. The prepared drawing uses `crossed-double`. Unmarked stereo
potential, unsupported atom stereo, structure groups and query chemistry receive
an explicit refusal. The writer and native reread verify the same unknown bond
endpoints independently of the ordinary isomeric SMILES comparison.

An owner result for this profile sets `exports.smiles` to `null` and supplies a
verified MOL. The view reports `unsupported-feature` for SMILES. The example
offers MOL with an explanation, and the unchanged original is always available.
A saved view retains the native declaration and its drawing. It carries no
live owner-export payload. Existing complete owner results with SMILES and MOL
keep their existing behavior.

Controls cover V2000, V3000 and an SDF containing both an assigned and an unknown
double bond. Regenerate the staged host matrix with `--stereo-interface` on
`devtools.rdkit_adapter.import_controls` to include a native MolSysMT contact
control. The positions are analytical and independent of the 2D drawing.
`python -m devtools.check_owner_exports stereo-interface "$work/controls.json" "$work/chromium"`
reads the complete figures, both saved views, owner MOL and nested geometry.
Repeat the same readback for Qt.
[Forgejo #44](https://git.uibcdf.org/MolI/molsyssketcher/issues/44)

### Explicitly unknown tetrahedral stereochemistry

The RDKit adapter restores the MOL reader's bond directions on an owned copy
using `ReapplyMolBlockWedging`. It receives a wavy single bond when RDKit
identifies at least one endpoint as an explicitly unknown tetrahedral center.
`unknownTetrahedralAtoms` binds one or both exact semantic endpoint IDs to
that bond, independently of the depiction order. A wavy bond with no received
tetrahedral endpoint is refused by this chemical provider. Earlier supplied
documents can retain a wavy drawing without an explicit stereo declaration.

Separate native checks verify the original declarations, prepared maps and
owner MOL round trip. The standard SMILES operation reports unavailable when
an explicit unknown tetrahedral or E/Z declaration would be lost. Assigned
neighbors retain their stereochemistry. The controls cover V2000, V3000 and
single-record SDF, including shared endpoints and a record with both kinds of
unknown stereo. The same `--stereo-interface` selector receives the crossed
and wavy cases with separate MolSysMT contact records and exact distance seals.
The native drawing oracle reconstructs the marker from the wavy SVG geometry.
[Forgejo #47](https://git.uibcdf.org/MolI/molsyssketcher/issues/47) ·
[Run receipt](evidence/tetrahedral_stereo_20261127.json)

### Mapped radical atoms

The adapter receives the atom-level count from RDKit after parsing and checks
it against the exact atom map after drawing preparation and MOL readback.
The bounded profile admits one or two unpaired electrons per atom. Older
documents can omit `radicalElectrons`. A supplied declaration requires the
matching suffix of one or two dots on the mapped atom label. Both views draw
the measured dots with the other atom-label glyphs, include the count in atom
inspection, and preserve it in saved documents and complete figures.

The four controls cover isotope-labelled carbon in SMILES, a two-electron
carbon atom in V2000 MOL, an oxygen radical in V3000 MOL and a charged oxygen
radical in single-record SDF. The analytical interface control uses the same
isotope-labelled atom and a separately calculated MolSysMT geometrical distance.
The treatment of open covalent continuations remains detailed in the
[1BRS profile](REAL_INTERFACE_PROFILE.md#covalent-continuations-in-the-public-module).
[Forgejo #50](https://git.uibcdf.org/MolI/molsyssketcher/issues/50)

### Owner atom-map numbers

`SemanticAtom.atomMapNumber` carries the positive number read by the owner.
Unmapped atoms omit it. Each number follows its semantic atom through the
verified drawing correspondence, and multiple atoms may carry the same
number. Semantic IDs and provider indices still identify selection targets.
Both views include the exact number in atom inspection. Molecular SVG metadata
records `atomMapNumbers` as `{atomId, atomMapNumber}` rows, including inside
complete interaction figures.

V2000 has three columns for the number. A map above 999 selects the native
V3000 writer option, recorded in `provider.options.molBlockExport`. The adapter
compares the ordered map values after native MOL readback and checks that any
available mapped SMILES export reopens with the same isomeric graph.

The bounded controls cover an unmapped atom, repeated numbers on distinct
atoms, the 999 boundary and maps from 1000 to 2048 in SMILES, V2000 and V3000
MOL, and single-record SDF. The `--stereo-interface` selector also stages an
analytical MolSysMT contact with the mapped atom. Run the import receiver in
each host and use `python -m devtools.check_owner_exports stereo-interface
CONTROLS EVIDENCE` to read back each host's chemical exports, figure metadata
and sealed interaction quantity.
[Forgejo #54](https://git.uibcdf.org/MolI/molsyssketcher/issues/54)

### Enhanced tetrahedral stereo groups

V3000 MOL and single-record SDF can carry explicit `ABS`, `OR` and `AND`
collections. `PreparedMolecule.stereoGroups` records the kind, exact semantic
atom IDs and original number for `OR` and `AND`. Each member must have a mapped
tetrahedral wedge. A center belongs to one declared group. The bounded profile
admits atom-centered groups and keeps the original input text. Bond-centered
enhanced groups and CXSMILES input are outside this profile.
[RDKit enhanced stereochemistry](https://www.rdkit.org/docs/RDKit_Book.html#support-for-enhanced-stereochemistry)

RDKit verifies the group on the owned drawing copy. The V3000 writer forwards
the original numbers and native readback checks the exact member axis and
group kind again. The ordinary SMILES export is unavailable for these sources
because it would drop the enhanced declaration. Earlier files can omit the
optional field.

The two MOL controls cover a shared `OR7` and independent `OR3` and `OR9`
groups. The SDF control combines `ABS`, `OR5` and `AND8`. Both views expose
matching measured labels and exact selection descriptions. Complete figures
retain the labels and group inventory. The `--stereo-interface` input stages a
MolSysMT analytical contact to an `OR7` center. The `stereo-interface` export
reader reopens owner MOL and checks the separate native distance seal.
[Forgejo #56](https://git.uibcdf.org/MolI/molsyssketcher/issues/56) ·
[Run receipt](evidence/enhanced_stereo_20261128.json)

## Selected scientific policies

| Operation | Received API/policy |
| --- | --- |
| Interpret SMILES | RDKit `SmilesParserParams`: sanitize, retain explicit H atoms, disable name/CXSMILES interpretation; original text remains unchanged |
| Generate layout | `Compute2DCoords` with recorded options, RDKit forced explicitly regardless of global CoordGen preference |
| Prepare drawing | Owned `PrepareMolForDrawing` copy, kekulization/wedging enabled, chiral-H insertion disabled |
| Correspondence | Atom/bond origin properties carried through actual preparation, verified as complete bijections; endpoints checked against the original semantic bonds |
| Verify chemistry | Sanitize an owned verification copy with RDKit before comparing isomeric SMILES; drawing representation/ranking alone is not a chemical difference |
| Native MOL reference | RDKit writer with kekulization enabled on the verified copy; admitted cases round-trip through the native reader with explicit H retained |
| Native SVG reference | RDKit draws the already prepared copy with automatic drawing preparation disabled; this reference does not qualify our future renderer |

The engine version, its provider-reported build tag and every parser/layout/preparation option travel
in `document.provider`. Chemical fields/H counts come from RDKit. Plain supplied
label text is a first-profile label declaration; coherent typographic layout,
font metrics and hit geometry still belong to the future scene.

The inspected MolSysMT SMILES converter at
`6deb0200cd7e384128eded46caaf751a57e65bc6` uses RDKit's default parser policy;
no 2D drawing-preparation route was found in the inspected local source.
The chosen first route calls RDKit's supported public operations directly with
explicit H/parser/drawing policies. It does not implement another perception,
layout or scientific detector. MolSysMT integration and owner-native interaction
results remain separate pending work.

## Finite matrix and native evidence

Twelve synthetic SMILES controls cover methanol, benzene, disconnected charged
ions, an isotope, an explicit H atom, a tetrahedral stereo pair, an alkene
stereo pair, aromatic `[nH]`, fused rings and a macrocycle. Inputs and expected
atom/bond counts are in `tests/data/rdkit-corpus.json`; generated documents and
native reference figures are in `tests/data/rdkit-prepared.json`.
No private input or third-party implementation was incorporated.

The route refuses dummy/query atoms, atoms with more than two unpaired
electrons, non-admitted bond types,
non-tetrahedral atom stereo, unsupported or unmarked potential stereo, generated or
non-bijective drawing objects, names/CXSMILES and over-limit inputs. This is an
explicit first-profile limitation, not a claim that RDKit cannot handle them.
There is no silent chemical simplification to make an input drawable.

`npm run corpus:prepare` regenerates the attributed corpus deliberately;
`npm run corpus:check` executes the selected live RDKit version and checks every
recorded result, including native references. Generated data is excluded from
Prettier so its native output is preserved. A provider/version difference needs
review rather than blindly accepting a new snapshot.

The native MOL writer's aromatic policy matters: writing aromatic `[nH]` with
`kekulize=False` did not round-trip in the selected engine. The received route
uses the standard kekulized export and verifies all twelve round trips. This
is a route/option finding, not an asserted upstream defect.

### Scientific review of the finite matrix

P2.2 review covers the admitted depiction profile exercised in the
following records. The independent reviewer checks whether the drawing,
inspector and complete figure express the retained declaration and visible
limits. Existing native references identify the expected values and source
indices for each control.

| Representation | Finite review evidence |
| --- | --- |
| Ordinary acyclic, aromatic and disconnected charged compounds | Methanol, benzene, aromatic `[nH]`, fused rings, a macrocycle and the charged branches/polyphosphate controls. Check element, H count, charge and bond order and follow the exact atom and bond picks. [Native corpus](#finite-matrix-and-native-evidence) · [Label fitting](MOLECULAR_SVG_PROFILE.md) |
| Isotopes, explicit H, atom maps and radicals | Check the isotope labels, explicit H, and one- and two-electron marks. Use **Atom map** to locate a mapped atom by its number and semantic ID. [Import and export](#molecular-source-import-and-export) · [Radicals](#mapped-radical-atoms) |
| Direction and stereochemistry | Compare assigned E/Z and R/S or r/s, explicitly unknown crossed and wavy bonds, numbered enhanced groups and dative arrows with the owner reference. Check directed endpoints and the documented axis/reflection outcome. [Assigned CIP](#assigned-tetrahedral-cip-descriptors) · [Enhanced stereo](#enhanced-tetrahedral-stereo-groups) · [Depiction contract](DEPICTION_CONTRACT.md#stereo-and-transforms) |
| Native carried chemistry and supported limits | Inspect the open 1BRS ionic residues, the four recorded continuations and the capped and cyclic peptide controls. Verify the visible unsupported outcome for the original out-of-scope chemistry controls in the source import profile. [1BRS](REAL_INTERFACE_PROFILE.md#mapped-1brs-ionic-residues) · [Peptides](PEPTIDE_INTERFACE_PROFILE.md) |

Record which cases and host were inspected, whether the exact IDs and
values can be followed after reopening, and any unresolved drawing or
interpretation defect. Report the independent result in
[Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46).

The [remote review packet](evidence/scientific_review_20261130.zip) serves
both prepared views on loopback with Node 24. Its `REVIEW.md` gives separate
review routes for P2.2, I5.1 and I5.2. The molecular selector contains 59
cases, including the four recent controls for lowercase bond CIP and
enhanced OR stereo. The interaction selector has the 1BRS ionic reference,
all eight historical windows, the directed and evaluated-empty 1IEP
references, both 4G0C modes and the peptide controls. The instructions link
the earlier 1IEP compound aromatic profile separately. The archive also
contains the two native OR representative MOL files, saved diagrams,
complete figures and the preparation refusal archive.
[Integrity and executed receipt](evidence/scientific_review_20261130.json)

The updated Nauta gallery lists the same 59 molecular cases alphabetically
by label. BTS remains the opening case. The **Atom map** picker appears in
the inspector when the active molecule contains mapped atoms. Select a number
and semantic ID to highlight its exact atom in the drawing. Repeated map
numbers have distinct choices. The same prepared cases and installed modules
are used. The updated molecular reading selectors passed 15 checks in
Chromium and 21 in Qt.

#### Maintainer walkthrough of the double-bond controls

On 2026-12-01 Diego used the checksum-verified Molecular gallery on Nauta.
In `smiles-pseudoasymmetric-e` and `sdf-v3000-pseudoasymmetric-z`, he selected
the double bond `bond:2` between `atom:1` and `atom:3` and read the lowercase
assignments `e` and `z` in the inspector. In
`mol-v3000-relative-alkene-e` and `mol-v3000-relative-alkene-z`, he confirmed
the changed Br and I positions and the bond description without a CIP
assignment. The retained native declarations and exact round trips remain
in the Chromium and Qt evidence.

Diego also confirmed the N-to-Zn arrow and the directed bond description
in `smiles-dative-zinc-reversed`. In `mol-v3000-unknown-alkene` he confirmed
the crossed double bond and its explicitly unknown E/Z description. These
findings record the inspected subset of the representation matrix.

In `smiles-isotope-radical` and `mol-v2000-two-electrons`, Diego read isotope
13 and the declared one- and two-electron counts. In `smiles-atom-maps`, he
read number 1234 on the hydroxyl oxygen after inspecting the two oxygen
atoms. In the updated gallery he selected 1234 in **Atom map** and confirmed
that the same hydroxyl oxygen was highlighted and described.

In the basic controls Diego confirmed the oxygen and its attached hydrogen
in `native-methanol`, the alternating single and double bonds of the
six-membered `native-benzene` ring, and formal charge 1 on a nitrogen in
`charged-branches`.
[Review #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46)

#### Maintainer walkthrough of the peptide controls

On 2026-12-01 Diego confirmed the capped Ace–Pro–NME and cyclic Gly–Gly
representations in the staged Nauta gallery. The modeled pair identifies
both caps and the closed backbone. The repeated receiving passed 10 Chromium
checks and 16 Sabueso Qt checks. Python reread both the modeled and historical
reports and their sealed distances from the saved diagrams and SVG figures.
RDKit reconstructed the prepared peptide drawings from the painted SVGs.
[Peptide profile](PEPTIDE_INTERFACE_PROFILE.md) · [Review #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46)

#### Visible preparation refusals

The [refusal review files](evidence/molecular_refusal_review_20261130.zip)
include the valid isotopic `R` source, the repeated SDF input, on-screen
messages from both hosts, and the snapshot and figure produced by their
download controls. Verify `SHA256SUMS` in the extracted directory. The figures
and PNGs can be read directly. Use the staged live import form above to
reproduce the journey with the files and instructions in the archive.

After preparing `isotopic-R.sdf`, select the carbon at `atom:1` and pan the
view. Clear the chosen file before testing `C(` and `C*` as SMILES. The
malformed string receives “This source could not be prepared.” The dummy
atom and the two-record `multiple.sdf` receive “This chemical feature is
outside the preparation profile.” The accepted source, drawing, selection,
inspection text and camera stay in place through each refusal. The measured
outline leaves the isotope and element glyphs visible. Save and
reopen `molecule.view.json`, select `atom:1` again and verify the same
assigned `R` in the inspector and complete figure.

Append `--review-refusals` to either `receive-molecular-import.mjs` command
above to run this path alone. The selector uses the current form and native
loopback preparation, and collects the file payload from the actual Save
and Figure controls. It exercises a fresh reopen through the file input.
The technical receiving is tracked under
[Forgejo #57](https://git.uibcdf.org/MolI/molsyssketcher/issues/57).
[Executed receipt](evidence/molecular_refusal_review_20261130.json)

#### Maintainer acceptance of the finite representation profile

On 2026-12-01 Diego reviewed the three Chromium refusal captures on Nauta.
He distinguished the malformed SMILES message from the out-of-profile
messages for the dummy atom and the two-record SDF. He confirmed that the
same isotopic carbon remained selected in all three captures. The Chromium
and Sabueso Qt receiving verifies the live refusal, the accepted snapshot
and reopening, and the exact assignment in the exported figure.

Diego explicitly accepted P2.2 for the defined chemical profile. D47 uses
his representative Nauta walkthrough, his earlier mapped 1BRS review,
and the Chromium, Qt and native RDKit evidence for the complete finite
matrix. The technical evidence covers exact endpoint and axis handling,
explicit stereo and atom declarations, round trips and visible refusals.
The review applies to the chemical representations listed in this matrix.
[Decision D47](DECISIONS.md) · [Review #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46)

#### Explicit SMILES stereo declarations

After the strict native read, SMILES with atom or directional stereo
markers also receive an RDKit read before sanitization. The adapter checks
each atomic declaration against the interpreted tag on the same atom.
Each directional bond must neighbor an owner-assigned double bond on the
same atom axis. Redundant directional marks on the assigned double-bond
neighbors remain admissible. The atom-marker count detects a declaration
lost when the host's RDKit setting disables non-tetrahedral stereo.
[RDKit's SMILES stereo inputs](https://www.rdkit.org/docs/RDKit_Book.html#sources-of-information-about-stereochemistry)

The native controls refuse an explicitly declared allene, a tetrahedral
marker on an atom with identical substituents, a directional marker on
ethane or a terminal alkene, and a disconnected mixture with a valid
assigned alkene plus an unrelated directional bond. The accepted controls
retain explicit `@TH1`, E/Z and redundant alkene direction markers.

The live refusal route checks the allene, the discarded tetrahedral
marker and the disconnected mixture in both hosts. Each shows the
unsupported-chemistry message and leaves the accepted isotopic `R`
view, selection and camera available. The next Save and Open restore
the original accepted view and its figure retains the exact assignment.
[SMILES stereo intake receipt](evidence/smiles_stereo_intake_20261130.json)

#### Explicit MOL and SDF bond stereo

RDKit restores the bond marks read from a MOL block on an owned copy.
The adapter checks a solid or hashed wedge against an assigned
tetrahedral center at the source bond origin. Every restored crossed
double-bond mark must match an exact double bond that RDKit recognizes as
having unknown stereochemistry. The check uses the same bond axis as
preparation and its native MOL readback.
[RDKit MOL block wedging](https://www.rdkit.org/docs/source/rdkit.Chem.rdmolops.html#rdkit.Chem.rdmolops.ReapplyMolBlockWedging)

The file controls use V2000 MOL and V3000 SDF. They exercise a wedge in
ethanol, a dashed wedge in an ethanol component beside a valid tetrahedral
fragment, and crossed terminal alkenes in both encodings. The controls
used to produce ordinary bonds at those source marks. Both hosts now
show the unsupported-chemistry message, retain the accepted isotope
view after all four refusals, reopen its snapshot and export its figure
with the same `R` assignment. The existing positive crossed, wavy and assigned
stereo matrix receives its own figures and native readback.
[MOL and SDF stereo receipt](evidence/mol_sdf_bond_stereo_20261130.json)

## Support tools and qualification limits

ArgDigest declares the closed call and registered bounded request pipeline.
DepDigest checks only the selected lazy RDKit operation, distinguishing absence
from a broken import. SMonitor supplies catalog-backed diagnostics and scoped
metadata-only capture; provider registration preserves the application's policy.
Its source controls cover templates, all profiles, args/pickle reconstruction,
reserved attributes and a same-process support bundle. Configuration validation
invokes the installed SMonitor CLI entry from the source module context; it does
not claim an installed adapter wheel.

Drawing coordinates have no physical unit. PyUnitWizard conversion is therefore
not applicable to this data; a non-default host-unit-policy regression confirms
the adapter leaves it unchanged. Physical interaction measures will use the
provider's quantity boundary when implemented. No unused quantity dependency
is added to the web runtime or the adapter.

Local execution uses the existing verified Python 3.14 shared environment;
`devtools/conda-envs/rdkit-provider-py314.yaml` is a clean CI/bootstrap fixture,
not a second daily environment or a change to a shared prefix. It pins the
selected published RDKit/support/test tools. Local support libraries are
controlled editables; hosted installed-provider evidence is recorded separately.

```bash
npm run build
python -m pytest --receptor=llm devtools/tests
ruff check devtools/rdkit_adapter devtools/tests
ruff format --check devtools/rdkit_adapter devtools/tests
npm run corpus:check
npm run check
```

The original #2 increment received 40 Python tests and 23 Node tests. Later
P2.5 controls extend the preparation/editor Python selector to 44; other Node,
interaction and browser counts are recorded in the [current checkpoint](CHECKPOINT.md).
These original preparation controls receive actual
native preparation, its admitted chemical round trips, exact mappings and JSON
handoff into the built TypeScript boundary. They do not qualify another RDKit
version, a published companion/Conda archive, an own SVG renderer, actual browser/
Qt behavior, 3D correspondence, native interactions or upstream numerical science.
