# Public 1IEP ligand contact profile

[Forgejo #31](https://git.uibcdf.org/MolI/molsyssketcher/issues/31) receives the
prepared 1IEP reference pair as a bounded ligand-centered diagram. MolSysMT
selects the atom pairs and measures their distances. RDKit prepares the ligand
drawing. PyUnitWizard verifies the physical values and units in Python.

## Source and scope

The inputs are the exact `1iep_ligand.sdf` and `1iep_receptorH.pdb` retained
under `tests/data/vina_torsions` in BindingMT. Its public preparation audit
records their upstream origin and the externally prepared state. The generator
verifies both source digests before reading them. The original files stay in
their owning checkout. [BindingMT preparation audit](https://git.uibcdf.org/MolI/bindingmt/src/commit/7294264f36d11fe27654cc35ef14a0915acd5a1e/devguide/validation/1iep_preparation_audit.md)

- MolSysMT merges frame 0 of the two inputs in the common prepared reference
  geometry. The calculation uses the 37 STI heavy atoms and 2,229 protein heavy
  atoms. The admission checks confirm the full merged coordinate order against
  the corresponding original coordinates before calculation.
- The native result carries 2,266 local atom indices. Each maps to the combined
  source axis of 69 original SDF atoms followed by 4,412 original PDB atoms.
  Receptor labels and provenance retain the associated chain, group, atom name,
  original atom ordinal and PDB atom ID.
- RDKit removes explicit ligand H atoms for the heavy-atom drawing, keeps the
  retained chemical state and verifies its 37-atom, 41-bond heavy graph. The
  native RDKit source route regenerates 2D coordinates. The recorded MOL
  declaration is the derived heavy-atom ligand. The original SDF identity is
  recorded by its digest.
- MolSysMT evaluates nonperiodic geometric proximity at 0.32 nm and 0.20 nm.
  `get_contacts` supplies the pairs, `get_distances` supplies the paired
  values, and `Interactions.from_records` retains both roles, scope and method.
  The development projection identifies this recipe as
  `molsyssketcher.geometric_contact.paired_heavy_atoms@1`. Its interpretation
  is geometric proximity between the selected heavy atoms.

The 0.32 nm query has ten distinct native contacts in four pages. Repeated
endpoints can participate in different contacts. The 0.20 nm control is
evaluated without contacts and still shows the ligand. Receptor panels show
only contact endpoints in the retained page. The provider supplies the
receptor geometry and labels. Prepared receptor chemical detail remains
unavailable for this profile.

## Inspection, storage and figures

The staged example displays the distance cutoff, native retained rows and
visible rows separately. Each contact has a **Geometric contact** glyph. Its
ligand and receptor roles can be picked independently. Receptor inspection
shows the exact mapped atom and source index, and prints the paired distance
with its native unit. Hiding contacts is a display filter on whole occurrences.
Page changes require the exact adjacent window of the same native query.
The example locks page controls while the native window is being replaced.

The existing diagram snapshot keeps the prepared ligand, receptor endpoint
declarations, retained observations, explicit filter and opaque quantity record.
A malformed binding or a page from a different query leaves the active drawing
and the independent Molecular View available. The complete SVG prints the
geometric criterion, unit, visible/retained counts and full query size. It keeps
measured chemistry in the ligand fragment and schematic routes to the receptor
panels. These route lengths are nonphysical.

## Observed ligand pharmacophore

The optional `--observed-features` route under
[Forgejo #33](https://git.uibcdf.org/MolI/molsyssketcher/issues/33) passes the
same original SD frame, with all 69 atoms and supplied hydrogens, to
`pharmacophoremt.modeler.capture_features`. `FeatureInventoryPayload` verifies
and seals this single-frame classical inventory. The captured result has three
donors, five acceptors, four aromatic rings and one positive charge. Negative
charge was evaluated and is empty. Hydrophobicity was unrequested. MolSysMT
continues to own the separate geometric-contact calculations.

`prepareInteractionPharmacophore` binds the observed inventory to an exact
ligand-centered page, focus context, source digest, frame and declared atom
axis. `setPharmacophore` takes the current scene generation.
`inspectPharmacophore` retains the native center, donor direction, ring
normal, charge, feature and geometry atom memberships, evaluation and
producer. Quantities are verified in Python by PyUnitWizard. The example
prints the provider-verified numbers and units for its exact staged payload.
The public TypeScript API receives the bounded native record structure and
leaves owner seal verification to PharmacophoreMT and PyUnitWizard. The
staged layer also preserves the exact canonical owner JSON text for native
rereading after browser serialization.

Marks use centers of the available RDKit drawing anchors. Dashed marks
indicate missing anchors. Each donor retains its explicit hydrogen in the
native record and shows which source atom lacks a drawing anchor. A feature
without any available anchor remains inspectable. The complete figure prints
the glyph key and evaluated-family coverage and retains the original 3D
geometry in SVG metadata. The classical inventory has no tolerance field.
Hypothesis geometry and tolerances require their own admitted owner profile.

Snapshot schema 5 retains the native feature record alongside the filter,
presentation, pins and optional atom layers. The example rebinds the same
author-supplied inventory on adjacent pages and on the evaluated-empty
contact control. Open restores only the saved feature visibility and record.
Failed Open preserves the exact accepted drawing. The core retires the
overlay when its diagram is replaced or disposed.

## Reference-ligand hypothesis and tolerances

The optional `--reference-hypothesis` route uses the same cached inventory.
PharmacophoreMT constructs and rereads a native JSON model with six spheres,
three directed spheres and four disks. Its public constructor keeps the
observed centers and source atom membership. Each shape in this control has
a positional tolerance of 0.12 nm. The model keeps the native essential flag
and weight for each site. [Forgejo #34](https://git.uibcdf.org/MolI/molsyssketcher/issues/34)

The angle policy is a separate, sealed PyUnitWizard record. PharmacophoreMT
validates the declared 25-degree threshold through the owner evaluator
configuration. Donor sites constrain the directed donor vector. Disks
constrain the unoriented normal of the ring plane. Ordinary spheres carry
only a positional criterion in this model. The example reads the cached model
and its criteria, with no pose evaluation or matching results in the diagram.

A version 2 pharmacophore layer binds the native hypothesis to the exact
observed payload and the ordered feature identities. Each native model site
maps to the same source atoms and frame as its observation. The layer retains
the native model JSON verbatim. The supported model profile receives spheres,
directed spheres and disks generated from the prepared reference inventory.
Other model shapes and independent site mappings require a separate profile.

The **Display** control switches between observations and hypothesis sites
without replacing the diagram. Corner marks identify the hypothesis even
in monochrome. Drawing anchors remain schematic. The hypothesis legend prints
the positional radii and identifies the two orientation semantics. The existing
snapshot schema 5 supports both pharmacophore layer versions. Save/Open
retains the selected display and native model, and the complete figure also
keeps the source inventory and angular criterion in its metadata.

## Native Baker–Hubbard hydrogen bonds

The optional `--native-hydrogen-bonds` route admits a separate MolSysMT
analysis of the same pinned SD and PDB bytes. The detector evaluates all 69
prepared ligand atoms and all 4,412 prepared protein atoms in source frame
0 with supplied explicit hydrogens. It evaluates the connectivity supplied
by the prepared input under the explicit `assume_complete_connectivity=True`
premise. The premise is visible in the selector journey and complete figure.
[Forgejo #38](https://git.uibcdf.org/MolI/molsyssketcher/issues/38)

The nitrogen/oxygen Baker–Hubbard criterion uses H–A < 0.25 nm and
D–H–A > 120 degrees. It produces five directed observations in two pages.
Three have a ligand donor, and two have a receptor donor and hydrogen.
The independent 0.10 nm query is evaluated and empty. MolSysMT remaps both
results to the complete retained ligand and the relevant receptor groups
while preserving all observations and original atom indices. The source
extent, original evaluation declaration and both file digests remain in
the retained analysis.

RDKit prepares the original ligand with its 69 atoms. The companion
source-only receptor panels list the exact participant identities. The
SVG and inspector retain all ordered donor/H/acceptor roles, field names,
explicit units and the native quantity text. File Open restores the exact
window, and the figure prints the criterion. Independent verification
compares the owner quantities against the original coordinate vectors,
rereads the two exported records and reconstructs the explicit-hydrogen
ligand from the painted complete figure. D46 accepts the declared 1IEP
controls under maintainer review.
[Scientific acceptance](TESTS_AND_VALIDATION.md#maintainer-acceptance-of-the-1iep-and-4g0c-controls)

## Native aromatic contact

The optional `--native-aromaticity` route receives the exact H5MSM supplied in
[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662#issuecomment-12089).
Use the `1iep-aromatic.h5msm` member of the
[owner attachment](https://git.uibcdf.org/attachments/fbf79f4c-6a92-4edd-8dc2-5eed01e1c45a).
The generator checks its digest, the preparation history, the two original
file digests, the ordered atoms and the source frame coordinates. It reads the
stored `1IEP_aromatic_ring_contact_control` analysis through the public
MolSysMT reader and retains the complete receptor-first 4,481-atom source map.
The `between` evaluation scope retains the owner's eligible subsets of 255
receptor atoms and 24 ligand atoms. The geometric and Baker–Hubbard profiles
have independent analysis identities and ligand-first axes.

The native result has one edge-to-face observation between TYR A253 and STI.
It retains two six-atom roles, a 0.5001547677136216 nm centroid distance and
seven other measurements with explicit units. The receiver independently
checks the eight values against positions and least-squares planes of the two
ordered rings. MolSysMT owns the stored membership, aromaticity assumptions
and classification. The ligand uses the prepared 69-atom drawing. Its receptor
partner retains a summary of six exact named atoms. The supplied receptor
aromaticity covers this profile; a prepared receptor drawing remains unavailable.

The public native page and Python projection admit up to 8,192 local source
indices. Native query size, explicit binding count, occurrence count and
drawable atom limits keep their separate budgets. The diagram and full figure
print the native ring criteria and connectivity premise. The saved file retains
the complete source map, evaluation scope and quantity seals. The SVG retains
the observed memberships, analysis and eight sealed records. Chromium and Qt
receive both role picks, Figure and Save/Open with a live independent Molecular
View. The receiver verifies the exported chemistry and quantities in Python.
[Executed receipt](evidence/1iep_aromatic_contact_20261126.json)

## Deposited one-water candidate in 4G0C

4G0C is a public neutron structure of human carbonic anhydrase II with
acetazolamide (AZM). The paper describes a water-mediated connection from the
acetoamido group to the Pro201 backbone carbonyl and labels its water W1120.
The measured candidate in the current mmCIF uses the deposited author group
DOD A1106. The paper label is retained separately from the measured atom IDs.
[RCSB PDB](https://www.rcsb.org/structure/4G0C) ·
[Fisher et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3524527/)

MolSysMT measures frame 0 without periodic images on the checksum-pinned
4,509-atom deposit. AZM A302 N4–DN4 to DOD A1106 O gives 0.2499456941 nm
from deuterium to acceptor and an angle of 149.2720 degrees. DOD A1106
O–D2 to PRO A201 O gives 0.1743339898 nm and 166.7611 degrees. Both geometric
legs satisfy the numerical Baker–Hubbard defaults. The alternative D1 leg
falls outside them. The repeated oxygen has native index 4392 and deposited
`atom_site.id` 4393.

The initial CIF probe stopped at partial connectivity in both bond-reading
modes. MolSysMT subsequently supplied an H5MSM 1.0 derivative of the complete
retained AZM, DOD and PRO201 covalent groups. The derivative preserves the
35 deposited atom IDs and coordinates and identifies two open peptide
continuations and the omitted AZM–zinc coordination. Its saved positive
bridge page retains six role memberships in source order
`4392, 4394, 3050, 4066, 4076, 4392`. Both participant deuteriums are
element H with isotope 2.
[Owner handoff](https://git.uibcdf.org/MolI/molsysmt/issues/662#issuecomment-12426) ·
[Owner ZIP](https://git.uibcdf.org/attachments/1abd283d-e5b9-4951-9a4f-cdb7e01175ca)

The Python receiver reopens the H5MSM under Pint nm/ps and pm/fs, compares
the complete native page and verifies its ten measured values and units.
Chromium and Sabueso Qt reopen identical diagram snapshots in both composition
modes, select both deuteriums and retain all six native roles. The separate
Molecular View reopens and selects both mapped isotope labels. The complete
figures and snapshots retain the source report and PyUnitWizard seals made
by the Python receiver from the delivered measurements. RDKit depicts the
retained AZM and DOD graphs. Pro201 uses a mapped source summary with the
recorded peptide boundaries. D46 accepts the declared 4G0C control in both
compositions under maintainer review.
[4G0C receiving evidence](evidence/4g0c_owner_20261129.json) ·
[Scientific acceptance](TESTS_AND_VALIDATION.md#maintainer-acceptance-of-the-1iep-and-4g0c-controls)

The [independent review ZIP](https://git.uibcdf.org/attachments/13a9fb54-7473-44b4-8ad8-593c7a73b33c)
contains the executed gallery assets, both reopenable diagrams and their SVG
figures. Its SHA-256 is
`158d2c14449ed8796d21968458cab0d35757a1fa6a1cdaa15c398a786715b365`.
Verify the 97 listed members with `sha256sum -c SHA256SUMS`. The guide
lists the exact deuterium and shared-oxygen indices, native readings and
source boundaries for the review in
[Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46).

### 4G0C role markers and isotope labels

In Chromium and Sabueso Qt, the corrected markers leave the measured element
and isotope glyphs clear in both diagram modes. Trusted keyboard input
visits all six native roles after Open. The static marker and the focus and
selection outlines use the same exact prepared atom. The two roles of the
shared oxygen remain individually selectable. The Pro201 role leads to its
source-summary outline. A trusted pointer pick on each deuterium still
reports its own source index and isotope 2.

The accessible focus and selection descriptions for the two native
hydrogen roles also give the element H and isotope number 2. They read the
declaration from the exact prepared constituent. Chromium and Sabueso Qt
verify both descriptions after reopening each mode. Each complete figure
keeps both the H and 2 glyphs bound to the exact role constituents, with
deuterium source indices 4394 and 4076.
[Isotope role descriptions](evidence/4g0c_isotope_role_descriptions_20261130.json)

The [role review supplement](evidence/4g0c_role_labels_20261130.zip) contains
the selected first-leg hydrogen in both diagram modes and hosts, complete
figures, reopenable diagrams and the exact updated gallery. Verify its
`SHA256SUMS` and run `node site/server.mjs` with Node 24 for local review.
The gallery serves the prepared cases without a Python provider. The
reopened native documents match the original 4G0C receiving.
[Executed receipt](evidence/4g0c_role_labels_20261130.json)

To reproduce both the initial deposit probe and the received H5MSM profile,
use the checksum-pinned public mmCIF and unpack the verified owner ZIP into
a new directory.

```bash
python -m devtools.molsysmt_adapter.ligand_water_probe "$work/4G0C.cif" "$work/4g0c-probe.json"
python -m devtools.molsysmt_adapter.diagram_corpus \
  --include-ionic --include-cation-pi --include-deuterated \
  --4g0c "$work/owner-delivery" "$work/4G0C.cif" --output "$work/diagrams.json"
node devtools/stage-interaction-example.mjs "$work/site" "$work/diagrams.json"
node devtools/receive-interaction-topology.mjs chromium "$work/site" "$work/chromium"
node devtools/receive-interaction-topology.mjs qt "$work/site" "$work/qt" ../sabueso
python -m devtools.check_owner_exports topology "$work/diagrams.json" "$work/chromium"
python -m devtools.check_owner_exports topology "$work/diagrams.json" "$work/qt"
```

[Original mmCIF](https://files.rcsb.org/download/4G0C.cif) ·
[Receiving evidence](evidence/deuterated_water_20261129.json)

## Reproduction

Use the bounded development route from the checkout with the provisioned
`MolI_dev@3.14` environment. The commands write to new task-owned directories.

```bash
npm run build
python -m devtools.molsysmt_adapter.ligand_contacts "$work/1iep.json"
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_ligand_contacts.py
node devtools/stage-ligand-contact.mjs "$work/site" "$work/1iep.json"
node devtools/receive-ligand-contact.mjs chromium "$work/site" "$work/chromium"
PYTHONPATH="$sabueso" node devtools/receive-ligand-contact.mjs qt "$work/site" "$work/qt" "$sabueso"
python -m devtools.check_svg_chemistry "$work/chromium/drawings.json" --ligand-contact
python -m devtools.check_svg_chemistry "$work/qt/drawings.json" --ligand-contact
```

For an interactive local run, start `node "$work/site/server.mjs"` and open
the URL in the reported access file locally. Stop the server after use.
Add `--observed-features` to the generator command for the feature controls in
both development hosts. The extra route requires the public PharmacophoreMT
capture and native-classical payload reader available in the active environment.
Use `--reference-hypothesis` on the generator to include the reference model.
For its two extra chemistry captures in each host, pass `--reference-hypothesis`
to the drawing oracle in place of `--ligand-contact`.
For the separate classified profile, generate with `--native-hydrogen-bonds`.
Use the same flag on the drawing oracle for that receiving run and run
`python -m devtools.check_owner_exports classified <inputs.json> <exports>`.
Use `--native-aromaticity "$work/1iep-aromatic.h5msm"` on the generator for the
aromatic profile and run `python -m devtools.check_owner_exports aromatic-contact
<inputs.json> <exports>` for each host. The two native options can be used together.

Native checks independently reconstruct distances from the ordered source
coordinates, compare the sealed records and exercise a different host unit
policy. Chromium and Qt receive seven
ligand SVG presentations each through the RDKit drawing oracle. The standalone
profile complements the analytical directional, compound and water-mediated
controls. Broader coverage of chemically classified interactions in real
complexes, receptor preparation and independent scientific review remain open.
[Executed receipt](evidence/public_ligand_contacts_20261125.json)
· [Observed feature receipt](evidence/observed_pharmacophore_20261125.json)
· [Reference hypothesis receipt](evidence/reference_hypothesis_20261125.json)
