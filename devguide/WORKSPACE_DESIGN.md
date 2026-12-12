# The scientific workspace

Proposal for **0.3.0** · [Forgejo #66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66) · [Work plan](WORKSPACE_PLAN.md)

A researcher opens a saved experiment. Can they tell which molecules contributed
to an observation, follow an atom back to the source and save a figure that
another researcher can interpret? The first test is the moment 1IEP opens with
BTS on the left. Both drawings are valid. BTS is an independent reference and
has no role in that diagram. The workspace should say so without requiring a
click or prior knowledge of BTS.

The [0.2.0 contract](INTERACTION_SNAPSHOT_PROFILE.md#joint-workspace-files)
already permits both independent and matching documents. The review gallery
below uses that contract. W02 implements the [source labels and matching
rules](INTERACTION_SNAPSHOT_PROFILE.md#reading-the-two-sources). W04 adds
[draft protection](EDITOR.md#protect-a-modified-draft) to the editor. W05
implements [temporary visits](INTERACTION_SNAPSHOT_PROFILE.md#visiting-a-prepared-participant)
by molecule. W06 [follows a single-atom role](INTERACTION_SNAPSHOT_PROFILE.md#following-a-role-to-an-atom)
to its prepared drawing. Group inspection across views and navigating
back from molecular atoms remain proposed behavior.

## A working session

1. Open the directed 1IEP workspace. Read **Molecular View · BTS** with
   **Independent reference** above the molecule. The other pane shows
   **Interaction View · Hydrogen bond** and **1IEP/baker-hubbard/0.25nm**.
   Choose **Pin reference** and inspect occurrence 3. Its acceptor is a
   nitrogen in STI. Its donor and hydrogen belong to a receptor source summary.
2. Choose **Inspect temporarily** on the acceptor. Keep the observation,
   filter and layout in view. Identify the nitrogen both by highlight and by
   text. Choose occurrence 4 to inspect the oxygen. On the receptor side,
   show the supplied summary and the reason a drawing is unavailable.
3. Choose **Return to BTS**. Recover the original reference with its own
   annotations, mass layer, camera and selection. This action has a separate
   purpose from Undo open and Undo edit.
4. Open ionic 1BRS. Follow the two charged groups. Inspect OD1 within ASP D39,
   save the pair, reopen it in a fresh process and export both figures.
   A collaborator must be able to identify each source, the preparation,
   the measured distance and the meaning of the boundary marks.

## Screen and controls

Proposed wide layout after following the acceptor in step 2.

```text
Open workspace   Import molecule   Open draft     Save workspace   Export ▾
Molecular View               | Interaction View              | Inspector
STI · participant in 1IEP    | 1IEP · hydrogen bonds         | Occurrence 3
Return to BTS   Fit   Lock   | Filter    Fit    Lock         | Acceptor · STI
                             |                               | N · atom:4
        molecule             |         diagram               | Source details
                             |                               | Show in Molecular View
Edit molecule                |                               | Clear selection
```

Give drawings most of the height. Put source names and relationship in the
pane headers. Keep detailed IDs, units, original declarations and role lists
in the active inspector. Selecting a different pane changes the inspector
without losing either selection. Support an adjustable split, a single
enlarged pane and a stacked narrow layout. Preserve each viewport across
layout changes. The existing closed navigation lock lets the wheel scroll
the page. Clicking to select works while locked. Keep focus visible and
offer Tab, Enter and Clear selection for every participant action.

Choose **Pin reference** to keep an independent comparison while browsing
the right pane. The participant list offers molecules with visible roles and
prepared drawings. **Inspect temporarily** opens the chosen molecule.
Repeated visits keep the first reference. **Return to BTS** restores the
reference as it was when you left it. With the reference unpinned, **Show
in Molecular View** changes the displayed molecule without keeping a return
point. A successful new workspace replaces that session. Saved files contain
the displayed source pair.

## Scientific identity and interaction

Compute the relationship from the accepted documents on each open, replacement
and return. Resolve the native occurrence and role on the current page.
Use each binding's parent index and atom ID. Require one prepared parent,
`sameMolecularContext` including owner, identity, generation, chemical state,
structure and preparation, plus agreement with the exact prepared document
and its atom map. A repeated ID, index, name or position alone proves nothing.
Keep the owner record intact. Display local names alongside inspectable IDs.

| Situation | Observable behavior |
| --- | --- |
| Independent or pinned molecule | Both views work independently. Selecting a role cannot overwrite the molecule. |
| One exact prepared parent | Offer Show. Validate the replacement before committing it. Reuse an already matching document. |
| Group with multiple atoms | Identify every member. List members for individual inspection and retain the complete role. Never pick the first atom as a stand-in. |
| Molecular atom in several roles | List exact matches with occurrence and role. Let the researcher choose. Respect filters and explain hidden matches. |
| Summary, incomplete map or conflicting parents | Explain the limitation locally. Keep the accepted pair and its selections. |
| Retired page, invalid file or late provider response | Refuse or ignore it. Keep the newest accepted document, camera, inspector and draft. |
| Edited source with dependent observations | Keep the original observations visibly historical in the inspector and figure. Recalculation belongs to the provider. |

Use the workspace controller for atomic changes. Resolve picks against both
live view generations, invalidate old callbacks on replacement or disposal
and avoid reflecting a programmatic selection back to its sender. Keep the
independent view APIs usable. Reuse the role bindings and source metadata
already used for inspection. No inference from diagram distances or SVG
coordinates is needed.

## Reference cases

| Inputs | Required reading |
| --- | --- |
| 1IEP directed page | The retained STI SDF has 69 atoms with explicit hydrogens. The acceptor in occurrence 3 is N `atom:4`. In occurrence 4 it is O `atom:35`. MET A318 and ASP A381 have source summaries only. |
| Ionic 1BRS | Barnase ARG A83 has 11 prepared atoms and the positive group NE, CZ, NH1, NH2. Barstar ASP D39 has 8 and the negative group CG, OD1, OD2. OD1 is index 17 in the prepared carrier and 2896 in the deposited source. Preserve all four covalent continuations and the reported 0.24972515 nm contact at display precision. |
| Historical 1BRS | Keep the legacy hydrogen-bond preparation separate. Show 2 visible, 2 retained and 16 in the original query for the first window. |
| Independent BTS | Its 17 masses and three annotations belong to BTS. Switching to STI or a protein fragment must leave them behind. Returning recovers them. |

[Source and boundary controls](REAL_INTERFACE_PROFILE.md) ·
[Guided inputs](evidence/guided_workspace_review_20261201.json)

## Opening, editing and saving

- **Open workspace** restores the displayed source pair. Show who checked
  the page. A browser with schema checks alone says **Schema checked**.
  A configured Python host must verify the original seal and units with
  PyUnitWizard on every open before accepting the pair. A stored badge
  cannot confer trust. Keep the accepted pair on failure.
- **Import molecule** reuses the [molecular importer](../examples/molecular-import.mjs)
  for pasted SMILES, MOL or a single SDF record. Identify the declared
  format and available RDKit preparation service. Preserve the diagram and
  derive the new relationship. Importing a structure creates no observations.
- **Edit molecule** follows the [accepted editor profile](EDITOR.md).
  Neutral implicit-H C/N/O drafts retain the existing size and chemistry
  guards. Preserve unsupported stereo declarations for inspection and
  original export. Require renewed validation after reopening a draft.
- **Save workspace (sources only)** keeps the original views.
  **Save draft** includes the source workspace, draft graph and selection.
  Before replacing a modified draft the editor offers save, discard or
  cancel. Cancellation, refusal and failed writes preserve the draft.
  The standalone Qt app can confirm a completed write. A browser user
  verifies the downloaded copy before continuing.
- **Export** names the target pane and file type. Keep figure source,
  role, scope, units, missing values and historical warnings visible even
  when the figure is read without its companion.

Use the local Qt application on a workstation and the browser for remote
sessions. The browser's file chooser sees the client filesystem. Both hosts
share the interaction model. The [development plan](WORKSPACE_PLAN.md)
separates local host checks, scientific readback and maintainer review.

## Reproduce the comparison gallery

From the repository root with [pinned tools](RESUMING.md), run `npm ci` and
`npm run build` in a disposable working copy. The following extracts only
the three immutable inputs and stages the **current** code. The temporary
directory belongs to this session and disappears when the server exits.

```bash
(
  set -eu
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  archive=devguide/evidence/workspace_visual_review_guided_20261201.zip
  printf '%s  %s\n' 40345cea1e2cb5bfac859e0e49f55041418c91224854a8549537ffbc234f1c80 \
    "$archive" | sha256sum -c
  unzip -q "$archive" site/samples.json cases/1iep-directed.workspace.json \
    cases/1brs-ionic.workspace.json -d "$work"
  node devtools/stage-workspace.mjs "$work/preview" --snapshots "$work/site/samples.json" \
    --participant-review "$work/cases"
  node "$work/preview/server.mjs"
)
```

Read the private access file and use [loopback forwarding](RESUMING.md#browser-workspace-for-remote-review)
if needed. In **Example**, choose each entry under **Compare prepared
workspaces** and press **Open example**. Compare BTS with STI, then BTS
with ARG and ASP. Save ASP, undo the opening and reopen the saved file.
These are five preassembled pairs. Only the three matching pairs should
show **Diagram participant**.

To test the live controls, open **1IEP · independent BTS**. Select
`Atom atom:0, C` in the molecular inspector and press **Select target**.
Zoom in and choose **Pin reference**. In the right pane, choose **Inspect
temporarily** beside STI. Check that the left pane shows STI without the
BTS mass layer. Choose **Return to BTS** and check the zoom, the selected
carbon at 12.011 dalton and all three annotations. In **1BRS · independent
BTS**, pin BTS and visit ARG and ASP in succession before returning to BTS.

For the live atom check, open **1IEP · independent BTS** again. Click
the acceptor row of hydrogen bond 3 in the diagram. Under **Interaction
inspector**, check **N atom:4** and press **Show in Molecular View**.
Check the highlighted nitrogen and the molecular inspector text.

In **Search targets** on the interaction side, type `acceptor`. Use Tab
to reach the list, End for occurrence 4 and Tab then Enter on **Select
target**. Tab past **Clear selection** and press Enter on **Select atom
in Molecular View**. The same STI drawing now highlights **O atom:35**.
Clear the search and select the donor or hydrogen of each occurrence.
Read the MET 318 and ASP 381 source summaries. STI keeps its oxygen
selected. With **Pin reference** enabled before the first visit, the
first action is **Inspect temporarily** and **Return to BTS** is available.
