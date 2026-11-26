# BindingMT interface surface profile

[Forgejo #32](https://git.uibcdf.org/MolI/molsyssketcher/issues/32) receives one
owner-defined environment layer for two complete prepared participants. The
displayed quantity is the loss of solvent-accessible surface area for each
side. BindingMT owns the composition and method record. MolSysMT calculates the
isolated and joint Shrake–Rupley surfaces. PyUnitWizard verifies the recorded
probe and physical area fields. RDKit prepares the schematic monatomic
depictions.

## Received reference

The frozen four-ion `source.h5msm` from BindingMT's `examples/site_interface`
illustrates fixed-geometry software consistency. The recipe resolves the
candidate region using the source structure's associated chemical state and
the declared `formal_charge>0` selection. The partner uses `formal_charge<0`.
BindingMT retains the original source indices. The owner computes Cartesian
surfaces with a 0.14 nm probe, 240 sphere points, element-vdW radii and the
supplied atom inventory. The two selected participants define the environment.
[BindingMT walkthrough](https://git.uibcdf.org/MolI/bindingmt/src/commit/d333e97fe3461321c76e8119cd4d3bd143d83bc3/examples/site_interface/README.md)

| Structure | Associated state | Region atom | Partner atom | Native geometric contacts at 0.3 nm | Region area loss (nm²) | Partner area loss (nm²) |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 1 | 0 | 1 | 0.401981 | 0.509150 |
| 1 | 1 | 2 | 3 | 1 | 0.401981 | 0.509150 |
| 2 | 1 | 2 | 3 | 0, evaluated | 0 | 0 |

Changing from structure 1 to 2 preserves the participant and state axes. It
changes the source geometry, so the positive surface result from structure 1
is inapplicable. The zero areas come from a completed surface calculation.
The candidate region remains present while the owner-reported contact
footprint is empty. Contact count, area loss and graphical distance have
independent meanings.

## Public file and display contract

`InteractionAtomLayers` schema 2 retains the existing exact page target and
comparable layer list and adds `surface`. The new envelope binds the result to
the original source ID, source structure, associated state and both complete
prepared side axes. It exposes the declared probe, sample count and side
areas and retains the BindingMT record. Both participating atom layers carry
the exact owner atomic-loss quantity records. The browser validates the
declared BindingMT identifiers, context, numerical status and record
correspondence. The Python owner and PyUnitWizard receive the scientific
record and its seals.

The profile admits two prepared participants in an interface-centered diagram,
one on each side. The shared calibrated scale starts at zero. The finite
control uses a common 0–1 nm² scale for all three structures. Its numerically
usable positive and zero rows are present. The profile refuses mismatched
frames or states, wrong side axes, another result record and clamped or
unusable owner evidence. Additional clinical or topographic interpretations
require their own method and scope.

`InteractionSvgView.inspectSurface()` returns the immutable active surface or
`null`. Selecting a depicted atom exposes its mapped quantity and unit to the
accessible description. The separate pinned Molecular View can receive the
same atom layer for its exact prepared ion. Its lifetime remains independent.

Interaction snapshot schema 4 stores the nested atom-layer version unchanged.
Existing files with atom-layer schema 1 remain readable. A reader that supports
only the earlier nested schema rejects a surface file. Open restores the owner
record, calibration and fresh scene together. The complete figure prints the
probe, sample count, side totals, unit and original owner identity. The drawing
uses nonphysical coordinates and the side totals refer to the admitted model.

## Reproduction and scope

Run the native and host selectors in the provisioned development environment,
using an isolated output directory and the committed Qt development host.

```bash
npm run build
python -m devtools.molsysmt_adapter.interface_surface "$work/surface.json"
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_interface_surface.py
node devtools/stage-interface-surface.mjs "$work/site" "$work/surface.json"
node devtools/receive-interface-surface.mjs chromium "$work/site" "$work/chromium"
PYTHONPATH="$sabueso" node devtools/receive-interface-surface.mjs qt "$work/site" "$work/qt" "$sabueso"
```

Independent production consumer receiving, real binding-site surface accuracy,
physical projection and researcher review remain separate. Development evidence
and the status of the Ixtlilton validation turn appear in the
[receipt](evidence/interface_surface_20261125.json).
