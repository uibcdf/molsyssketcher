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
to its prepared drawing. The [integrated checks](evidence/workspace_integrated_20261211.json)
cover the layouts, molecular groups, reverse navigation, source import,
verification and file round trips. The [maintainer walk](#review-on-nauta)
remains open.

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

## Read a contact

Open **1IEP · Hydrogen bonds** from the starting page or choose
**1IEP · ligand STI** under **Examples**. The two drawings start with
no selection. Above the diagram, read the analysis name, structure,
visible count, retained count and original query total.

1. In **Choose a role**, select **Occurrence 3 · Acceptor**. The donor
   is MET 318 on chain A. The acceptor is N `atom:4` of STI. Read the
   hydrogen–acceptor distance of 0.19556027203908244 nm.
2. Press Tab and Enter on **Select atom in Molecular View** to mark the
   nitrogen. Beside the drawing, **Return to acceptor · occurrence 3 ·
   participant 2** returns focus to the same role and measurement.
   Press Enter to use this action directly after following the atom.
   If the atom was outside the camera, use **Restore view** to recover
   the previous zoom and position. Change the role to **Occurrence 4 ·
   Acceptor**. ASP 381
   on chain A donates to O `atom:35`, with a distance of
   0.19644004174302146 nm. The molecular selection stays on the
   nitrogen until you explicitly follow the oxygen. A blue action
   indicates the member currently selected in the matching drawing.
3. Click a role row in the diagram or use **Select target** in the
   inspector. All three paths share the same selection. Expand
   **Measurements** in the inspector for all values and declared limits.
   **Clear selection** retires the reading. Filtering a contact out
   removes its role choices.

![Occurrence 3 on STI with its donor, hydrogen–acceptor distance and the nitrogen selected in both views](evidence/detail_20261228/1iep.png)

For a comparison, open **1IEP · independent BTS** and pin the reference.
Select the same acceptor. **Inspect temporarily** opens STI and selects
its nitrogen. The return beside the atom leads to the reading.
**Return to BTS** restores the independent drawing. Even
if BTS also has an `atom:4`, that number alone cannot connect it to STI.

In **1BRS · barstar ASP D39**, choose **Occurrence 0 · Negative**.
The listed members are CG, OD1 and OD2. Select OD1, then OD2. The
reported minimum distance of 0.24972514891376116 nm belongs to the
two charged groups and stays fixed. A checked H5MSM structure can
also identify the closest pair by stored index. The ordinary gallery
JSON leaves the quantities unverified. The [index and ID guide](SYSTEMS_PROFILE.md#find-an-atom-by-index-or-id)
explains why searching for `2896` finds two different oxygens.

![Ionic 1BRS with OD1 selected, the three group members and the group minimum distance](evidence/controls_20261228/1brs.png)

## Find and share a contact

Open **1IEP · independent BTS** and expand **Filter and export** below
the interaction drawing. Each entry shows its measurements in the
declared units and the roles in native order. The status above the list
reports whether the host verified the page quantities.

1. Enter `atom:35` in **Find contacts**. Occurrence 4 contains the STI
   acceptor. Search also accepts an occurrence number, a parent label,
   a role such as `acceptor` or an interaction type. For a prepared H5MSM
   page try `OD1`, `prepared 17` or `deposited 2896` on ionic 1BRS.
   Use `native 17` for a page atom index and `source 17` for the source axis.
   A bare number matches an occurrence exactly. Numeric atom IDs and
   qualified indices match exactly. Other terms match part of a label.
2. Press Down to focus the first **Inspect** button. Use Up, Down,
   Home and End between contacts. Enter inspects the focused contact.
   Enter in the search field inspects a single match. Choose a role button
   to inspect its exact participant. **Find selected** returns to the
   selected contact and clears the list filters if it was outside them.
3. Search and **Visible** or **Hidden** narrow the list. Use **Show
   listed only** to apply a nonempty list to the drawing. Individual
   checkboxes toggle whole contacts. Inspecting a hidden role adds its
   occurrence to the visible set and selects that role. **Undo filter**
   restores the previous set once. A role that stays visible keeps its
   selection. A hidden selection clears.
4. Use **Measurements CSV**, **Participants CSV** or **Export interaction
   SVG**. The two tables and the printed key follow the visible set.
   **Save workspace** preserves the filter and both sources. Opening the
   file resets search, selection and filter history. The independent BTS
   reference stays available.

The [ionic figure](evidence/ionic_roles_20270101.svg) shows the three
atoms of the negative group in order. The [technical checks](reporting_protocol.md#verify-the-contact-list-and-printed-roles)
also cover the two deuteriums in the 4G0C bridge and page changes in
historical 1BRS.

## Annotate a contact

Open **1IEP · independent BTS**. Under **Filter and export**, expand
**Author notes**. Each note belongs to the current retained page.

1. Use **Inspect** on occurrence 3 to comment on the whole hydrogen bond.
   To comment on its acceptor, choose the acceptor button instead. Check
   the target above the text field. Type a single line and press Enter or
   **Add note**. The target stays fixed while typing.
2. Use **Edit** to revise the text and **Update note** to commit it.
   Escape in the field or **Cancel** abandons the entry. **Remove** deletes
   the note. **Undo note** and **Redo note** track up to 32 changes on
   this page, independently of the chemical draft and visibility history.
3. Add a note to the acceptor of occurrence 4. Select occurrence 3 and
   choose **Show only occurrence 3**. The note list keeps the hidden
   entry. Its **Show** button adds occurrence 4 to the drawing and
   selects the original role. **Undo filter** restores the previous
   visible set.
4. Commit the text before saving. **Save diagram** saves just this view.
   **Save workspace**, **Save draft** and **Save session** include the
   committed notes when they include the diagram. The [example figure](evidence/1iep_notes_20270101.svg)
   prints two notes on occurrence 3. The hidden note on occurrence 4
   remains in SVG metadata. Check the file before leaving.

Opening another page or replacing the diagram asks about changed notes.
**Keep editing** cancels the change. Reopening starts a fresh note history.
A successful page change retires the notes from the previous page.

Finish or cancel any text in the views you are saving. The workspace
blocks a save or SVG export that would omit unfinished text and names
the affected field. A diagram-only save can proceed during a molecular
label edit. A pinned visit asks before leaving an unfinished label.
**Keep editing** preserves the text and anchor. **Leave drawing**
allows the change. The [snapshot profile](INTERACTION_SNAPSHOT_PROFILE.md#author-notes-on-a-retained-page)
explains recovery of older notes.

## Inspect an atom

Select an explicit H in STI. The strip below the molecular drawing
shows that atom and its immediate surroundings at a second scale.
The atom ID stays next to the detail. Charge, isotope, atom map,
assigned tetrahedral descriptor and scientific value appear when
declared. **Locate atom** changes the main camera. **Restore view**
returns to its previous zoom and position.

In **Occurrences**, choose **3 N atom:4** or **4 O atom:35**. Each
button selects the role and its matching atom. The numbers on the
drawing indicate the native occurrence. Use the buttons below to act
on them, so clicking a bond or atom still selects the chemistry.
Filtering hides the excluded numbers and retires their buttons.

The workspace offers this shortcut for up to eight occurrences with a
unique single-atom role on the displayed molecule. A group measurement,
a second matching role or an unrelated molecule would make the shortcut
ambiguous. Use **Choose a role** for those cases. If an annotation is
already present or a number would cover chemistry, the button still works
without a mark. The detail and occurrence numbers stay out of saved
documents and figures.

In **1IEP · independent BTS**, choose the carbon at the
right tip of the ring, `atom:0`.
The **Reading anchor** note sits below the ring. The detail shows the
mass in dalton. For an [annotation](MOLECULAR_SVG_PROFILE.md#anchored-annotations-and-calibrated-scales)
that cannot fit locally, use the named **Locate** button under the
drawing. Its text and atom ID also appear in the complete SVG legend.

![BTS with the selected carbon, its reference mass and an unobstructed ring](evidence/detail_20261228/bts.png)

## Annotate a molecular figure

Open **1IEP · independent BTS**. The molecular drawing is BTS. Its
measurements and marks belong to that reference throughout this example.
The other view retains the 1IEP page.

### Find a property

1. Expand **Reference atomic mass** below the molecule. All 17 atoms
   have a value in dalton. Expand **Source** for the original field,
   result ID and generation. Opening checks that each row maps to the
   exact drawing. Use the provider to verify the quantity record.
2. Type `atom:1` and press Enter. This selects a single carbon. The
   search also accepts a complete display ID, a provider index or an
   element such as `O`. Availability and search apply together. Use
   Down from the search field to enter the list, the arrow keys or
   Home and End to browse, and Enter to select. **Find selected atom**
   returns to the row, clearing the filters if needed.
3. Use **Export listed CSV** to share just those rows. Choose **Show all**
   for the full list. Changing this list leaves the drawing, the complete
   figure, the other view and saved documents intact. The
   [file profile](MOLECULAR_SVG_PROFILE.md#property-tables) explains
   the retained indices and display precision.
4. For an example of missing values, use **Missing mass demonstration**.
   Its 17 rows give the reason for the dashed outlines. An ordinary
   molecule without a property layer has no property table.

### Add and revise marks

Expand **Annotate figure**. Choose atoms on the drawing, in the property
list or with **Inspect target** and **Select target**.

| Mark | How to place it |
| --- | --- |
| Label | Select an atom, enter text and press Enter or **Add label**. Both new labels and **Edit text** keep their original atom even if you select another. |
| Arrow | Choose the tail and press **Set start**. Select a different atom and press **Draw arrow**. |
| Region | Use **Include atom** on each of two or more atoms. Click a pending atom to remove it. Press **Draw region** to enclose the remaining anchors. |

Use the atom buttons next to each mark to revisit its anchors.
**Remove**, **Undo mark** and **Redo mark** affect only the marks.
Up to 32 changes remain available on the current drawing. A new edit
clears redo. A failed edit preserves the marks, history, camera and
selection. A crowded label can appear in the key. If the label exceeds
the drawing, shorten the text and try again.

**Save annotated molecule** downloads the original molecule with its layer
and marks. Use **Save workspace** for both views, or **Save draft** to
include chemical edits. Removing an atom from a draft leaves its source
label on the original drawing. **Export molecular SVG** includes the
complete source figure and the declared anchors. A region may enclose
other atoms. Only the listed anchors define it.

In the [exported BTS example](evidence/annotated_bts_20261231.svg),
the curved blue arrow leaves both strokes of the double bond visible.
If an arrow would cover chemistry on every route tried, use **Locate
tip of arrow** below the drawing. Its direction stays in the legend.
The string `C <1> & α` exercises literal text in a label.

The workspace asks before leaving a drawing whose marks differ from the
ones opened. Download requests alone do not confirm a write. Check your
copy before choosing **Leave drawing**. **Keep editing** and Escape cancel
the opening. A pinned return restores the marks, camera and selection.
Return to the pinned molecule to save its changes. Reopening or returning
starts a new mark history. Only committed marks travel with the file.

## Compare hydrogen bonds

Open `1brs-historical.h5msm` with **Open H5MSM**, then choose **Open
structure**. The [development recipe](reporting_protocol.md#reading-a-contact-in-the-live-workspace)
prepares this file and the 4G0C example below. The historical file uses
a different preparation from ionic 1BRS. The shorter example under
**Examples** retains only part of the original query.

1. Read **Compare hydrogen bonds**. Barnase stays on the left and
   barstar on the right. The arrow points from the donor and its
   hydrogen to the acceptor. **H ··· A** gives the hydrogen–acceptor
   distance. The numbers beside atom names are prepared indices.
2. Choose **More observations**. The range **Showing 9–16** corresponds
   to native occurrences 8–15. Look for the two arrows pointing left.
   In row 14, select **ND2 2264**. Barstar donates through **HD22 2266**
   to barnase **O 1563**. The distance is 0.19818877602984777 nm.
   Select **14** to inspect the whole observation.
3. Filter the page to two observations. Their original numbers stay
   with them. The counts above the table distinguish the visible
   observations, the eight retained on this page and the 16 in the query.
4. Use **Go to diagram** to focus the original drawing at its current
   magnification. To bring the selected target into view, use **Locate
   selection** and then **Restore view**. The filter and pins stay in
   place. Choose **Compare hydrogen bonds** again to fold the table.

The comparison needs two source summaries on opposite sides and one
atom per donor, hydrogen and acceptor, with a recorded H ··· A distance
for each visible bond. A page with no visible rows keeps its coverage
message. The diagram and inspector remain available for other layouts.

## Follow a water bridge

Open structure 0 of `4g0c-water-bridge.h5msm`. The two rows under
**Water bridge · Occurrence 0** belong to a single observation.

1. Choose **Leg 1**. With no previous role this selects **D2 34**.
   Choose **Leg 2** to follow the same role to **DN4 31**. Both
   hydrogens have the source label **H · isotope 2**.
2. Compare the three distances and two angles for the active leg.
   The second H ··· A distance is 0.24994569410173886 nm. Read the
   [declared limit](SYSTEMS_PROFILE.md#compare-an-observation-with-its-declared-limits)
   alongside the ten original readings in the inspector.
3. Select **O 32** on each row. The same water oxygen (`atom:4392`)
   donates on the first leg and accepts on the second. The diagram
   highlights a different role each time.

Both rows stay available while changing roles. Narrow screens place
the distance under each row. Enlarged text may require vertical scrolling.
The comparison needs one visible two-leg bridge with both distances and
one shared indexed endpoint. Longer paths use the original diagram.
Opening a saved diagram through **Open JSON** restores the recorded
values with **Unverified** status. Reopen the H5MSM to verify its page.

## Screen and controls

The starting page offers shortcuts to the available sources. Choose
**Examples** to see the full list and pick which views to open. The
header stays in reach as you scroll on screens at least 1024 × 640 CSS
pixels. **Export** offers a complete figure for each open view.
For a filtered interaction diagram, check the number of hidden
observations in the SVG metadata before downloading. The two CSV
tables in the same menu include only visible observations. The same
actions are available under [Filter and export](SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations).
Use Tab to move through a menu and Escape to close it and return to its
button. The drawings stay in place as you browse the controls.

With both views open, **Layout** sets their arrangement.
**Automatic** shows two drawings side by side from 1024 CSS
pixels and stacks them below that width. **Layout** also offers **Split**,
**Stacked**, **Molecular only** and **Interaction only**. **Molecular width** ranges
from 32 to 68 percent for the molecular pane. At 740 CSS pixels or less a
manual split also stacks.

The row below the header shows progress, verification, unsaved edits and
file errors. Long text can wrap. The [participant visit checks](evidence/controls_20261228/receipt.json)
record the document coordinates and size of the interaction drawing at
1240 and 1280 CSS pixels. Visiting STI from BTS, refusing a file and
returning to BTS preserve its position, selection, filter, camera and pin.

**Expand** shows one drawing and its inspector. At 1080 CSS pixels and
above they sit side by side. **Both views** restores the previous two-view
layout. A separate caption keeps participant names, coverage and the
schematic-length reminder readable independently of the scale of the SVG.
**Active inspector only** keeps one inspector visible. Click
or focus the other pane or use **Inspect** to change it. Layout and
focus changes preserve both drawings, selections and cameras. At narrow
widths read long list entries in the text immediately below the list.

Press Enter on a starting page shortcut to focus **Choose a role**.
**Edit ethanol** opens a draft and focuses **Atom** instead.
Use the arrow keys in **Choose a role**
to inspect a participant. In either inspector, Tab to **Search targets**
and type to narrow the list. The page scrolls to keep the field, results
and next action together when they fit. On shorter screens the focused
field takes priority. Filtering the list leaves the selection unchanged.

With navigation locked, the wheel scrolls the page and a click selects
a target. Enlarge a drawing or unlock it to zoom in on the smallest
labels. Tab to the inspector, choose a target and press Enter on
**Select target**. Each inspector has its own **Clear selection**.

Choose **Pin reference** to keep an independent comparison while browsing
the right pane. The participant list offers molecules with visible roles and
prepared drawings. **Inspect temporarily** opens the chosen molecule.
Repeated visits keep the first reference. **Return to BTS** restores the
reference as it was when you left it. With the reference unpinned, **Show
in Molecular View** changes the displayed molecule without keeping a return
point. A successful new workspace replaces that session. Saved files contain
the displayed source pair.

## Locate a selection

Use **Select target** to highlight a row without moving the drawing.
If the mark is outside the pane or hard to distinguish, press **Locate
selection**. You can also select directly in the drawing and use the same
button. The button follows the active selection even if you change the
search or move to a different list entry. Press **Select target** again
to switch to the new entry.

Try these examples in the current workspace.

- With RDKit available, import `[OH:1234][C:999](=[O:7])[CH2:7]N` as
  SMILES. In **Molecular View**, search for `map 1234`, select the oxygen
  and locate it. The mark surrounds OH. Search for `map 7` to see the
  other oxygen and a carbon. They share a map number and have distinct
  atom IDs. Choose one of the two rows to enable **Select target**.
  The [index and ID examples](SYSTEMS_PROFILE.md#find-an-atom-by-index-or-id)
  cover the prepared systems.
- In the first historical 1BRS page, select the donor for occurrence 0.
  **Interaction View** frames the observation card and outlines the donor
  row. The caption identifies BARNASE, NZ and `atom:431`. The connector
  can extend outside the enlarged pane.
- In 4G0C, search for `isotope 2`. Follow each hydrogen in turn. The card
  keeps both legs visible. The caption uses source atom IDs. The first
  hydrogen is D2 (`atom:4394`) and the second is DN4 (`atom:4076`).
  Their prepared atom indices in the inspector are 34 and 31 respectively.

![The six 4G0C roles with the second hydrogen selected and DN4 identified below the drawing](evidence/selection_bridge_20261227.png)

**Restore view** below the drawing returns to the zoom and position before
the first locate action. With the keyboard, press Enter on **Locate
selection** and then Enter again to restore. You can locate several targets
before returning. Clearing a selection leaves the return action available.
Replacing the drawing retires it. A refused replacement keeps it.

Each pane keeps its own camera and wheel lock. A saved workspace or complete
figure omits this temporary framing and the selection marks. See the
[host checks and examples](TESTS_AND_VALIDATION.md#locating-a-selection-in-either-view).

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

- **Open JSON** restores a saved view or source pair. The same picker
  opens edits from **Save draft** in the editor profile and session files
  in the systems profile. A failed open keeps both views. The default
  browser and desktop stages say **Schema checked · page quantities
  unverified**. A server or local Qt app staged with `--verify-quantities` checks the
  current page's original qrec/0.3 records on each open. PyUnitWizard
  must accept the seal and units before either view changes. A missing
  record text also fails, including older examples without those bytes.
  Verification covers the interaction page only. The JSON carries no badge.
  If a page contains unverified measurements, the complete SVG carries
  a visible warning in its legend and a copy in the figure description.
- **Import molecule** in the `--editor` stage accepts pasted SMILES, MOL
  or one SDF record through the RDKit preparation service. A file with a
  known extension selects the corresponding format. Check the active
  source and adjust its format if needed. Typing or choosing **Use text
  instead** clears the file selection and restores the text format.
  **Cancel import** retires a late file read or preparation. The diagram
  stays open and its source relationship updates. Importing a
  structure creates no observations.
- **Edit molecule** follows the [accepted editor profile](EDITOR.md).
  Select an atom or bond on the original before opening the draft to
  start on that target. Use **Show original** and **Go to draft** to
  compare the source with the validated drawing without losing edits.
  Pick an atom or bond in the draft to reveal its actions. A change
  retires the drawing while RDKit checks the new graph automatically.
  Neutral implicit-H C/N/O drafts retain the existing size and chemistry
  guards. Preserve unsupported stereo declarations for inspection and
  original export. Require renewed validation after reopening a draft.
- **Save workspace (no edits)** keeps the original views.
  **Save draft with both views** includes the source workspace, draft graph and selection.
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
if needed. In **Examples**, choose each entry under **Compare prepared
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

## Review on Nauta

For W14 use the physical display with either the local Qt editor build
or a browser. For the browser, use the [gallery recipe](#reproduce-the-comparison-gallery)
above and add `--editor` after `--participant-review "$work/cases"`.
Start the server with the development Python environment and set
`MOLSYSSKETCHER_PROVIDER_ROOT` to the absolute path of this source copy.
Use the new access file for this session. The browser opens and saves
files on the workstation where it runs. Keep the downloads together.

1. Open **1IEP · independent BTS**. Identify the independent reference.
   Select the BTS carbon and pin the reference. Follow the two acceptors
   as above. Return to BTS and check the carbon, mass and annotations.
2. Open **1BRS · independent BTS** and pin BTS. In **Interaction inspector**
   select the positive and negative roles in turn. Inspect the member
   buttons and choose OD1 in the negative group. Read its two indices.
   Choose the negative match below the molecular inspector and check that
   it selects the whole group. Try changing the layout and scrolling.
   Export both SVGs before returning to BTS. In the files identify the
   ASP source, the ionic contact, its units and the meaning of the four
   boundary marks in the diagram.
3. Open **Ethanol · water hydrogen bond**. Choose **Edit molecule**,
   remove C `atom:0`, then **Save draft**. Reopen the downloaded
   `molecular-draft.json` with **Open draft** on the pinned W14 build
   (**Open JSON** in the [current workspace](#opening-editing-and-saving)). If asked
   about unsaved edits, check the downloaded file before discarding
   the in-memory edit. Check the historical warning, validate again
   with RDKit and export the interaction SVG. Explain which molecule
   the old observation describes. In **Missing mass demonstration**,
   export the molecular SVG and compare missing values with the BTS mass.

Record the host, source revision, observations, defects and scope accepted
by the maintainer in [#66](https://git.uibcdf.org/MolI/molsyssketcher/issues/66).
Update the ledger and checkpoint together after that decision.
