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

Native checks independently reconstruct distances from the ordered source
coordinates, compare the sealed records and exercise a different host unit
policy. Chromium and Qt receive seven
ligand SVG presentations each through the RDKit drawing oracle. The standalone
profile complements the analytical directional, compound and water-mediated
controls. Broader coverage of chemically classified interactions in real
complexes, receptor preparation and independent scientific review remain open.
[Executed receipt](evidence/public_ligand_contacts_20261125.json)
