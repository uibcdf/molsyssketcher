---
summary: Keep the selected participant, its chemical context and its measurement readable together.
issue: https://git.uibcdf.org/MolI/molsyssketcher/issues/80
status: active
opened: 2026-12-28
closed:
verification: measured
area: [workspace, molecular, interactions]
guard:
normative:
blocked_by: []
supersedes: []
---

# Reading a contact without losing the molecule

[Forgejo #80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80) · [Implementation plan](../READING_PLAN.md) · [Offline study](../evidence/reading_20261228/study.html) · [Measurement record](../evidence/reading_20261228/receipt.json)

## What

In 1IEP, which ligand atom accepts the hydrogen bond from MET A318? A
scientist should be able to point to N on STI, read the hydrogen–acceptor
distance, and tell how much of the query is on screen. In the baseline
the diagram repeats a smaller STI beside the molecular drawing. The
measurements can be a page away. Locating a role can take the ligand
out of the frame.

**Live follow-up, 2026-12-28.** [R1](../READING_PLAN.md#r1-in-the-live-workspace)
now shows the contact above the existing diagram and keeps the full
precision in view. See the [application walkthrough](../WORKSPACE_DESIGN.md#read-a-contact)
and [host checks](../evidence/contact_20261228/receipt.json).
[R2](../READING_PLAN.md#r2-in-the-live-workspace) groups the live controls
by task and keeps the draft actions in the workspace header.
[R3](../READING_PLAN.md#r3-in-the-live-workspace) adds a crop and
numbered marks for unambiguous single-atom matches. In the application
use the corresponding buttons under the molecule.
[R4](../READING_PLAN.md#r4-in-the-live-workspace) adds selectable
rows above the existing 1BRS and 4G0C diagrams. The live comparisons
retain the full recorded values.
[R5](../READING_PLAN.md#r5-in-the-library-and-hosts) checked embedding,
role links and scientific output. Two files are ready for the
[unguided review](../READING_PLAN.md#unguided-review). The drawings
in the study remain proposals.

**Try the proposal.** Download the [single HTML file](../evidence/reading_20261228/study.html)
and open it locally. It needs no server or network. Choose occurrence 4,
then the numbered 3 on the drawing. Compare BTS and return to STI.
Try **Full precision** and **Source details**. The top buttons switch
between five fixed examples. The actual application's menus, cameras,
editor, file operations and 3D viewer are outside this study.

![The whole STI ligand with the nitrogen enlarged, the selected hydrogen bond and its readings](../evidence/reading_20261228/ligand.png)

## How

Use a single drawing of the current molecule at the largest useful scale.
Keep the exact atom and a small crop beside the selector. A separate
interaction area presents the ordered participants and original readings
of the selected contact. Its text remains readable when the drawing fits
a smaller surface. Numbered marks refer to native occurrences. A role
on a different source never highlights the independent molecule.

| Try in the study | Scientific question | Detail to preserve |
| --- | --- | --- |
| [BTS alone](../evidence/reading_20261228/bts.png) | Which atom has the indicated mass? | Pick the carbon drawn at a vertex, then an oxygen. Atom 0 has 12.01100 dalton. The color scale and the three annotations have different meanings. |
| [1IEP ligand](../evidence/reading_20261228/ligand.png) | Does the same atom accept both contacts? | Occurrence 3 maps to N `atom:4`, occurrence 4 to O `atom:35`. The receptor has source summaries. The JSON has two retained observations out of five. Quantities are unverified. |
| [1BRS ionic contact](../evidence/reading_20261228/ionic.png) | Is the inspected atom part of the closest pair? | Switch among all seven group members. The minimum remains NH2 (10) to OD1 (17). The deposited **index** of OD1 is 2896 and its **ID** is 2899. Atom O has ID 2896. Blue bars mark open peptide bonds. |
| [1BRS historical interface](../evidence/reading_20261228/reverse.png) | Which protein donates in occurrence 14? | Keep Barnase and Barstar in fixed columns. Reverse the direction for occurrences 14 and 15. Each page shows eight of sixteen. This is a separate preparation from the ionic control. |
| [4G0C water bridge](../evidence/reading_20261228/water.png) | Is this one observation or two? | Both legs of one bridge share oxygen 32. D2 and DN4 are separate H atoms with mass number 2. Changing the leg changes the five detailed readings. |

![Two fixed protein columns, the last two contacts pointing left, and the three roles of occurrence 14](../evidence/reading_20261228/reverse.png)

### Lessons from other tools

These are design references. No third-party code or artwork was taken.

| Source | What to borrow as a design idea | Boundary here |
| --- | --- | --- |
| [RDKit drawing options](https://www.rdkit.org/docs/source/rdkit.Chem.Draw.rdMolDraw2D.html) and [earlier SmilesDrawer inspection](../REFERENCES.md#source-review-for-molecular-files-and-figures) | Consider label scale, masks and highlights together. | Measure what reaches the screen. Enlarging the atom in a separate crop preserves the supplied coordinates. |
| [Ketcher](https://lifescience.opensource.epam.com/ketcher/) | Separate embedded use, authoring and figure output. | Keep editing an explicit action. An embedded molecule should need neither the application header nor the interaction panel. |
| [PoseView](https://proteins.plus/help/poseview) and [PoseEdit](https://link.springer.com/article/10.1007/s10822-023-00522-4) | Choose a ligand visually or by identity. Synchronize the selected object across representations. | Preserve exact source maps, alternative preparations and the protein interface without a central ligand. |
| [Mol* selections](https://molstar.org/viewer-docs/making-selections/) and [measurements](https://molstar.org/viewer-docs/managing-the-display/) | Make the level of a selection visible and offer relevant controls. | Show the atom, whole role, or group explicitly. The stored analysis defines the measurement even when another group member is inspected. |

## Why

Chrome on Ixtlilton reproduced the [#80 baseline](https://git.uibcdf.org/MolI/molsyssketcher/issues/80)
on [ba58b53](https://git.uibcdf.org/MolI/molsyssketcher/commit/ba58b538e2a6d994616ee7ed148ac3e4b6ba206e).
At 1366 × 768, the 1BRS ASP page has 46 controls including disabled
ones, a document height of 1635 CSS pixels and an interaction inspector
starting at y = 861. Reducing width from 1140 to 1139 moves the second
drawing from y = 368 to y = 1346. In the baseline 1IEP example the
interaction inspector starts at y = 841.

The read-only study makes room by omitting other tasks. In the following
1IEP measurements the first reading is the H ··· A distance in the
inspection table. All dimensions are CSS pixels at default zoom.

| Width × height | Molecular drawing, top to bottom | First reading, top to bottom | First molecular label | Label in crop | Role text |
| --- | --- | --- | ---: | ---: | ---: |
| 1366 × 768 | 186–563 | 543–561 | 13.70 | 23.14 | 14 |
| 1140 × 768 | 181–563 | 543–561 | 13.01 | 23.14 | 14 |
| 1139 × 768 | 181–563 | 543–561 | 13.00 | 23.14 | 14 |
| 1024 × 768 | 180–563 | 543–561 | 11.69 | 23.14 | 14 |
| 390 × 768 | 302–505 | 1040–1055 | 7.39 | 20.57 | 13 |

At 390 the overview alone is too small for close reading. A short
selection line at y = 559–596 keeps the chosen acceptor and distance
together. The full table requires vertical scrolling. The design still
needs a way to navigate dense chemistry at a readable scale.

## What was refuted

- A global change of routing is insufficient. For the same eight historical
  contacts, the existing central column removed the 97 external crossings
  recorded in #80 but shrank donor text from 4.6 to 3.6 CSS pixels. The
  row comparison in this proposal loses the spatial overview. Keep the
  full diagram available for shapes, pins, filters and figure review.
- Additional labels can conceal chemistry. The first occurrence 3 marker
  obscured an explicit H. The existing BTS “Reading anchor” box intersects
  a line of `bond:0`. Moving that box below the ring in the study clears
  the bond while keeping the anchor. Both numbered badges now clear the
  ligand label masks and bond centerlines. These placements are specific
  to the study. [R3](../READING_PLAN.md#r3-in-the-live-workspace) records
  the separate placement checks in the live workspace.

## Scope and exclusions

The [receipt](../evidence/reading_20261228/receipt.json) identifies the source,
tools, shared inputs, generated historical file, captures and artifact hashes.
The study embeds fixed extracts of the current scenes and inspection data.
It preserves chemical line endpoints, label positions and masks. It adds
element color, selection marks and a crop. The interaction diagrams are
alternative visual summaries. They cannot serve as scientific exports.

The gallery supplies STI and BTS. The [prepared system controls](../reporting_protocol.md#executable-selectors)
supply the two ionic fragments, historical pages and 4G0C. Capture used
`desktop/build.py --stage-only --systems --editor --viewer` and
`devtools.system_catalogue_inputs --linked --interface` with the pinned
inputs. A fresh historical file can differ in byte identity. Browser
inspection used `view.inspect()`, `interactionAtomSource`, the accepted
molecular scene and its SVG. The full-precision readings come from each
selected source occurrence. The [closest pair](../SYSTEMS_PROFILE.md#check-a-measurement-against-stored-coordinates)
comes from the earlier coordinate control. The study performs no scientific
calculation or verification.

## Acceptance criteria

The [reading plan](../READING_PLAN.md) defines the implementation and
comparison. Close #80 only after the real controls, verification states,
checked documents, keyboard paths and independent views coexist with the
readable selection. Record the candidate, automated results, errors and
unguided human observations separately. W14 and S16 retain their own scope.
