# Proposed editing scope for 0.5.0

2026-12-30 · [Forgejo #92](https://git.uibcdf.org/MolI/molsyssketcher/issues/92)

The first proposed operation replaces a terminal atom with a new atom
and a new bond in one edit. The first proposed chemical extension admits
neutral terminal F, Cl, Br and I on the existing implicit-H C/N/O graph.
The [current editor](EDITOR.md#basic-molecular-editing-in-the-workspace)
provides the baseline. The [provider checks](evidence/editor_scope_20261230.json)
measure finite examples for deciding what to implement.

## Replacement and identity

With ethanol as the retained source, changing the element of `atom:2`
from O to N under the same ID raised `UnsupportedFeatureError`.
Replacing that atom and its incident bond with `draft-atom:1` and
`draft-bond:1` produced `CCN`. The current draft receiver transferred
the graph to MolSysMT and reopened the H5MSM 1.0 topology with both
new labels and zero structures. The two carbons and their bond retained
their IDs. This is a provider control for a proposed user action.

Implement the action as a single history entry. Restrict it initially
to a terminal atom with one single bond. Retire the old atom and bond
IDs, preserve the other endpoint and allocate fresh IDs even after
Undo. Select the new atom. Reuse the graph edits and the existing
RDKit refresh. Check that one Undo restores the original drawing and
selection and that Redo restores the replacement. A dependent interaction
becomes historical at the edit. A refusal keeps the draft correctable.

## Chemical limits

The provider probe passes the original SMILES through RDKit, reads back
the MOL block, removes conformers, converts to MolSys, writes and reads
H5MSM 1.0 and returns to RDKit. It compares canonical isomeric SMILES
and ordered atom and bond attributes separately. The current editor
independently tries to open each original as a draft.

| Cases | Observed result | Proposed scope |
| --- | --- | --- |
| `CCO` | Draft admitted and native round trip passed | Control |
| `CCF`, `CCCl`, `CCBr`, `CCI` | Draft refused. Native chemistry and ordered attributes survived | Test terminal single bonds first |
| `[13CH3]CO`, `C[NH3+]` | Draft refused. Each native example survived | Require explicit isotope, charge and hydrogen handling before admission |
| `c1ccccc1` | Canonical SMILES survived. Ordered bond attributes changed | Require aromatic graph and depiction checks |
| `C[C@H](O)Cl`, `CC=CC` | Draft refused for stereo. Native SMILES survived | Require a separate decision on assigned and potential stereo |
| `[CH3:1]CO` | Atom map 1 disappeared on return from MolSys | Require an explicit owner contract for map numbers |
| Ethanol in MOL and single-record SDF | Both draft sources refused | Preserve original declarations and check source axes before expanding the input formats |

The mapped atom survived the RDKit MOL readback. The direct conversion
from RDKit to MolSys and back already changed `[1, 0, 0]` to `[0, 0, 0]`
before any H5MSM operation. The owner question is in
[MolSysMT #828](https://git.uibcdf.org/MolI/molsysmt/issues/828).

## Acceptance before extending the editor

1. Confirm the first operation and chemical scope with the maintainer.
   Keep each provider responsible for its own chemistry and conversion.
2. Check admission, graph editing, refresh, file replay and owner transfer
   for every proposed element. Include a refused second bond, a charged
   halide, a mapped atom, an isotope and a new potential stereocenter.
3. Verify old drafts and explicit refusal by earlier readers of any new
   declarations. Record the file contract decision before writing them.
4. Compare the retained source, selected target, identifiers, ordered
   endpoints, hydrogen counts and the actual chemical exports in both
   hosts. Reopen the transferred topology independently. Record any loss
   and keep that case outside the admitted profile.

Run the probe from the development checkout with the recorded providers
in a fresh disposable directory. Keep only the report and clean up the
generated topologies after checking them.

```bash
python -B -m devtools.editor_scope "$work/editor-scope"
```
