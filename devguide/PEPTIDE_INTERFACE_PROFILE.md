# Peptide interfaces and stored backbone detail

[Forgejo #39](https://git.uibcdf.org/MolI/molsyssketcher/issues/39) receives
I4.6 for a bounded, declared peptide profile. Both independent views use the
same prepared chemistry and source correspondence. MolSysMT owns stored
backbone recognition and geometric contact calculations. RDKit owns chemical
interpretation, 2D layout and stereochemical depiction. PyUnitWizard verifies
the physical distance records in Python.

## Received declarations

The analytical pair places modeled Ace–Pro–NME beside cyclo(Gly–Gly). The first
parent preserves its specified proline stereocenter, pyrrolidine side-chain ring
and two capped backbone ends. MolSysMT recognizes the second parent's
head-to-tail backbone cycle and returns an ordered pair of glycine groups
without endpoints. Named groups and atom membership are explicit declarations
on the native models. The authored placement is made by aligning the first
atom of each source in XY and placing the right-side first atom a further
0.22 nm along Z.

MolSysMT evaluates mutually disjoint heavy-atom sides on source frame 0 and
reference chemical state 0, with PBC disabled and a 0.26 nm cutoff. It returns
ten geometric contacts in windows of 4, 4 and 2. An independent coordinate
comparison checks every participant pair and native distance. These models
exercise geometric receiving and provide no binding or biological conclusion.

A second analytical placement uses the historical MolSysMT
`proline_dipeptide.h5msm` as its left side. The exact bytes are checked against
SHA-256 `c2c8ae1b6b5324185a94c16dfebb588d7abf6c7df08e4b111af7fa53cc69c03f`.
The source contains 26 atoms and 26 untyped stored bonds with no bond-order
column. MolSysMT recognizes both caps and evaluates one heavy-atom contact.
The view retains all 26 source bindings and shows an explicit source summary
with the missing order reason. The cyclic partner remains fully prepared.
An additional native control removes both declared inter-group links from
the cyclic model. Its one named chain is unassessed and carries the provider's
reason without endpoints or a chemical drawing.

## Document and figure contract

`InteractionDiagram.peptideDetails` is an optional version-1 addition for
the declared source. Its revision matches the analysis generation and
the native source-revision parameter. Frame, state, source ID and
MolSysMT version match the native page. Each described parent binds one
chain and its source groups to the complete declared parent atom inventory.
Source group positions and source atom indices remain separate axes.
Local drawing atom IDs are scoped to a parent. Chain/group duplicates,
missing/mismatched bindings, foreign axes and inappropriate endpoint fields
refuse before replacing the accepted diagram. The browser checks the
declaration's structure and relationships. The owner retains responsibility for
the chemical meaning of the inventory.

The linear finding preserves the two ordered endpoint group references and cap
flags. Cyclic and unassessed findings carry no endpoints. The unassessed variant
uses a source-summary parent. A recognized stored backbone may also accompany
a source summary when the stored chemistry cannot prepare a drawing.
`describeInteractionPeptides` produces the concise provider findings, and
`describeInteractionTarget` gives mapped atom names and source group/atom
positions for trusted chemical picks. The normal interaction inspection and
complete SVG metadata retain the exact report. Save/Open reuses existing
snapshot versions and retains the owner-native page, distance seals and
prepared declarations. The Molecular View can pin either prepared parent and
holds its independent lifetime across source changes and Open.

Wider modified-residue chemistry, dense layouts, scientific interpretation
review and real 1BRS chemical preparation remain tracked independently
under I2.2, I5.2 and [MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662).

## Local references and receiving

The local RDKit `Code/GraphMol/MolDraw2D/MolDraw2DUtils.cpp` routes native
wedging after coordinate preparation. SmilesDrawer's `src/SvgDrawer.js`
consumes prepared ring and bond state. Ketcher's
`polymer-bond-tool.spec.ts` exposes distinct peptide export journeys, including
a MOL format check. These paths informed the explicit chemical input, ring
representation and reopened-source checks. The executable chemistry provider
and the painted SVG oracle both use RDKit.

Use the pinned Node/npm tools and `MolI_dev@3.14`. Create a task-owned work
directory and pass it as `peptide_work`. Run each host in a bounded process
scope. The Qt invocation uses the explicitly pinned development checkout and
its required environment.

MolSysMT migrated the bundled example to H5MSM 1.0. For the historical
missing-order control, copy the exact earlier blob to the task directory.
The explicit source argument keeps that control bound to the original
checksum when the active provider's default has changed.

```bash
git -C ../molsysmt show '43c5bb18b^:molsysmt/data/h5msm/proline_dipeptide.h5msm' \
  > "$peptide_work/proline_dipeptide.h5msm"
npm run build
node --test --test-isolation=none tests/interaction-peptide.test.mjs
MOLSYSSKETCHER_TEST_LEGACY_PROLINE="$peptide_work/proline_dipeptide.h5msm" \
  python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_peptide_interface.py
python -m devtools.molsysmt_adapter.peptide_interface "$peptide_work/inputs.json" \
  --legacy-source "$peptide_work/proline_dipeptide.h5msm"
node devtools/stage-peptide-interface.mjs "$peptide_work/site" "$peptide_work/inputs.json"
node devtools/receive-peptide-interface.mjs chromium "$peptide_work/site" "$peptide_work/chromium"
node devtools/receive-peptide-interface.mjs qt "$peptide_work/site" "$peptide_work/qt" "$qt_checkout"
python -m devtools.check_owner_exports peptide "$peptide_work/inputs.json" "$peptide_work/chromium"
python -m devtools.check_owner_exports peptide "$peptide_work/inputs.json" "$peptide_work/qt"
```

The [checkpoint](archive/checkpoint_020_20261210.md#peptide-interface-receiving--2026-11-25) records
the actual host, source and validation evidence.
