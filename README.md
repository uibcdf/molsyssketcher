# MolSysSketcher

[![MolSysSuite: Scientific Component](https://img.shields.io/badge/MolSysSuite-scientific%20component-0b7285?labelColor=24292f)](https://github.com/uibcdf/molsyssuite/blob/main/devguide/repository_badges.md#scientific-component)
[![MolSysSuite policy](https://github.com/uibcdf/molsyssketcher/actions/workflows/molsyssuite-policy.yml/badge.svg?branch=main)](https://github.com/uibcdf/molsyssketcher/actions/workflows/molsyssuite-policy.yml)
[![License](https://img.shields.io/github/license/uibcdf/molsyssketcher)](https://github.com/uibcdf/molsyssketcher/blob/main/LICENSE)

[Forgejo](https://git.uibcdf.org/MolI/molsyssketcher) is the working origin.
The [0.2.0 source milestone](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.2.0)
completes both views and the scoped editor for the accepted development
profiles. GitHub access, mirroring and new package publication remain paused.
The [0.3.0 development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0) pins `c0bdf4e`.
See the [checkpoint](devguide/CHECKPOINT.md#restart-from-here) for later
changes on `main` and the outstanding reviews.

**Try a contact.** Choose **1IEP · Hydrogen bonds** on the starting page
or open **1IEP · ligand STI** from **Examples**. Pressing Enter on the
starting page shortcut takes you straight to **Choose a role** above
the interaction drawing. Choose **Occurrence 3 · Acceptor** and then
**Occurrence 4 · Acceptor**.
Watch the donor, ligand atom and H ··· A distance change together.
**Select atom in Molecular View** highlights that atom in the left drawing.
The [illustrated walkthrough](devguide/WORKSPACE_DESIGN.md#read-a-contact)
also covers independent molecules and the two charged groups in 1BRS.

Open **Filter and export** below the interaction drawing to [find a
contact](devguide/WORKSPACE_DESIGN.md#find-and-share-a-contact).
Search for `atom:35` in 1IEP. Select the acceptor, then use **Show
listed only** to export that occurrence. The complete SVG prints the
visible roles and their atom identities.

To [annotate a contact](devguide/WORKSPACE_DESIGN.md#annotate-a-contact),
choose a role and expand **Author notes** within **Filter and export**.
Use **Add note** and **Save diagram** to keep the text with that page.
The SVG prints notes for visible contacts. Finish or cancel pending
labels and notes before saving the affected views. The
[snapshot profile](devguide/INTERACTION_SNAPSHOT_PROFILE.md#author-notes-on-a-retained-page)
explains exact participant bindings and how to recover older notes.

The [0.4.0 development plan](devguide/SYSTEMS_PLAN.md) covers prepared
systems and multiple structures. The [local Python inventory](devguide/SYSTEMS_PROFILE.md)
lists analyses saved in a trusted H5MSM file and distinguishes evaluated
structures with no observations from structures outside the evaluation.
Use [`--resolve`](devguide/SYSTEMS_PROFILE.md#resolve-a-prepared-system) to
check atom maps, structure indices and chemical states for a named analysis.
With [`--systems`](devguide/SYSTEMS_PROFILE.md#open-h5msm-in-the-workspace),
choose **Open H5MSM**, select an analysis and use **Open structure** in
the browser or the local Qt app. Browse verified observations by structure
in the Interaction View while keeping your molecule and draft open.
To draw a specific source, choose **Browse molecules**, search for a
name such as `STI` or `ASP D39`, and choose **Open in Molecular View**.
The [selection guide](devguide/SYSTEMS_PROFILE.md#select-a-molecule-chain-or-residue)
explains how to distinguish repeated names, check atom indices and
recognize a fragment with open covalent bonds.
The [navigation guide](devguide/SYSTEMS_PROFILE.md#navigate-a-structure)
explains source indices, chemical states, empty results and file limits.
You can [follow a role to its atoms](devguide/SYSTEMS_PROFILE.md#follow-roles-across-structures)
in a matching drawing or [compare two evaluated structures](devguide/SYSTEMS_PROFILE.md#compare-two-structures)
and inspect each occurrence with its original measurements. Choose a
role such as **donor [7]** to visit that source atom in its observation.
**Back to comparison** returns to the same role. Use
[Export comparison](devguide/SYSTEMS_PROFILE.md#share-a-structure-comparison)
to share the listed groups from both structures as CSV or SVG.
In the historical 1BRS H5MSM, [compare hydrogen bonds by row](devguide/WORKSPACE_DESIGN.md#compare-hydrogen-bonds).
The protein columns stay fixed. Arrows point to the acceptor. Choose
an atom to follow its exact role, or the number to select the whole
occurrence. Use **Go to diagram** to see the original drawing.
For the [4G0C water bridge](devguide/WORKSPACE_DESIGN.md#follow-a-water-bridge),
choose **Leg 1** or **Leg 2** to compare the five readings for each
part of the same occurrence.

In the interaction inspector, try [searching the indexed roles](devguide/SYSTEMS_PROFILE.md#find-a-participant-in-a-prepared-system)
for `OD1` in ionic 1BRS or `isotope 2` in 4G0C. The details distinguish
the analysis source from the prepared topology and any deposited map.
In the ASP D39 drawing, [search by index or ID](devguide/SYSTEMS_PROFILE.md#find-an-atom-by-index-or-id)
to distinguish OD1 from O. `deposited 2896` finds OD1, while
`deposited ID 2896` finds O. Entering just `2896` lets you choose.
If the mark is hard to find, press **Select target** and then
[Locate selection](devguide/WORKSPACE_DESIGN.md#locate-a-selection).
The drawing brings the atom or observation card into view and outlines
the chosen role. **Restore view** returns to your previous zoom and position.
Select a role or an observation and expand [Measurements](devguide/SYSTEMS_PROFILE.md#read-the-measurements-of-an-observation)
to see the original values and units. Choosing a hydrogen in 4G0C
highlights its leg of the bridge while keeping both legs visible.
The [structure labels](devguide/SYSTEMS_PROFILE.md#identify-the-structure-in-an-export)
beside each view and in the exported figure distinguish the analysis row,
source index, stored structure and chemical state. A partial interaction
figure also identifies the rows it retains from the original query.
Use [Filter and export](devguide/SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations)
to show one contact or compare several. Open **Export** to compare the
visible count with the page and the original query. For a figure, choose
**Export interaction SVG**. It prints the visible observations with
their occurrence and relation IDs, measured values and units.
**The SVG metadata and saved JSON include hidden observations on the page.**
To share only the visible rows, choose **Measurements CSV** or
**Participants CSV** in the same menu or beside the filter.
Under **Temporal presence**,
[export the accepted summary](devguide/SYSTEMS_PROFILE.md#export-a-temporal-summary)
as an SVG, a coverage CSV or a relations CSV. These files describe the
sample even when the current page shows a single observation.
The inspector and complete SVG show the [declared limits](devguide/SYSTEMS_PROFILE.md#compare-an-observation-with-its-declared-limits)
for ionic contacts, Baker–Hubbard hydrogen bonds and each leg of a water
bridge. The [Python host](devguide/WORKSPACE.md#measurement-readers) checks
the original records with PyUnitWizard 0.29.8 or newer and asks MolSysMT
to compare the readings with their declared limits.
For supported H5MSM pages, **Coordinates checked** means that MolSysMT
reproduced the measurements from the linked structure. In ionic 1BRS,
the [closest pair](devguide/SYSTEMS_PROFILE.md#check-a-measurement-against-stored-coordinates)
identifies NH2 and OD1 within their two charged groups.
To inspect the same structure in MolSysViewer, stage with `--systems --viewer`
and choose [Open in 3D](devguide/SYSTEMS_PROFILE.md#inspect-a-role-in-3d).
Choosing a role selects all its atoms. Picking a group in 3D lists the
matching roles when more than one fits. The workspace checks atom
identities before replacing a model. If a name or element is missing
in the source, follow the prepared indices in the interaction inspector.
For a multi-structure file, expand [Temporal presence](devguide/SYSTEMS_PROFILE.md#summarize-temporal-presence)
to request uniform and weighted results from MolSysMT. Preview each local
index and its weight before submitting. Check which structures
contributed to the denominator and open any original occurrence from the table.
To resume navigation later, choose [Save session](devguide/SYSTEMS_PROFILE.md#resume-a-system-session).
Keep the H5MSM file and any molecular draft separately. Choose **Open JSON**
and locate the original file or a renamed copy. When the matching file
is already open, choose **Use open H5MSM**. The host verifies the source
and measurements again and recomputes the
accepted sample before showing the session. If only the MolSysMT or
RDKit versions differ, you can [open a new session](devguide/SYSTEMS_PROFILE.md#when-software-versions-differ)
and save it separately.

An extensible scientific 2D component for molecular exploration and
molecular interaction diagrams. The workspace also provides a chemical
editor for a scoped set of molecular drafts.

The project direction is a framework-independent TypeScript component with its
own scene and interaction layer. RDKit and supported MolSysMT operations provide
chemical interpretation and calculation. SmilesDrawer, Ketcher and RDKit are
references for learning and evaluation; this description does not incorporate
their code or select their licenses for this repository.

Both primary views share scene primitives and scientific boundaries, and have
their own functional acceptance. Interaction diagrams include ligand-centered
and two-sided interface views. The editor retains the source workspace
while a separate draft is edited and validated.

The [69-step plan](devguide/IMPLEMENTATION_PLAN.md) is complete for the
documented development profiles. Chromium and Qt receive the workspace,
scientific figures and exact interaction records. Both views support
calibrated atom layers, and Molecular View accepts anchored labels, arrows
and regions. [Shared scientific gallery](devguide/MOLECULAR_SVG_PROFILE.md#anchored-annotations-and-calibrated-scales)

The reviewed editor supports neutral C, N and O drafts with implicit
hydrogens, RDKit validation, saved drafts, undo and redo, chemical exports,
and explicit topology handoff to MolSysMT. Sources with declared stereo stay
available for inspection and original-file export.
The development editor adds terminal replacement and neutral F, Cl, Br
and I with explicit draft versioning. [Development profile](devguide/EDITOR_SCOPE.md)
[Editor review](devguide/EDITOR.md#review-source-preservation-and-interaction-validity)

Published policy-v1.6.0 registers MolSysSketcher as an incubating TypeScript-first
scientific component. [Component #8](https://github.com/uibcdf/molsyssketcher/issues/8)
tracks engineering adoption and the remaining original artifact/profile receiving;
[MolSysSuite #199](https://github.com/uibcdf/molsyssuite/issues/199) owns the shared contract.

Start with the [developer guide](devguide/README.md), the
[current checkpoint](devguide/CHECKPOINT.md) and the
[implementation plan](devguide/IMPLEMENTATION_PLAN.md).

The [Linux desktop development app](desktop/README.md) opens the same two-view
workspace in its own Qt window. [Run it from source](desktop/README.md#try-the-current-source-on-a-linux-desktop)
or use `molsyssketcher` after installing the local development wheel.
Start with an empty workspace, then open a molecule,
an interaction diagram or both. Use **Open JSON** for any file created
by a **Save** action. A draft needs the editor and a system session
needs H5MSM support. Try the **1BRS** shortcut in the comparison gallery or
choose **Examples** and set **Open in** to the views you want.
Use **Layout** to resize or stack a pair.

With the editor enabled, try **Edit ethanol** from the starting page.
To use your own molecule, open **Import molecule**. Choosing a file
selects its format. Typing or pasting into **Source text** switches
back to text. Check the source and format shown before preparing it.
If the editor cannot preserve a declared feature such as an atom map,
the original remains available for export.

For a [supported molecule](devguide/EDITOR.md#basic-molecular-editing-in-the-workspace),
select an atom or bond in the original and choose **Edit molecule** above
the drawing. The draft opens at that target. Pick an atom on the draft
to remove it or attach a new atom. Pick a bond to change its order or
remove it. RDKit checks each edit and refreshes the drawing automatically.
Use **Validate with RDKit** to retry or validate a reopened draft. Use **Show original**
and **Go to draft** to compare the two. Inside the draft use Ctrl+Z to
undo and Ctrl+Shift+Z to redo (Cmd on macOS). **Discard draft** asks
before removing unsaved changes.

To resume editing later, choose
**Save draft with both views** or **Save draft with molecule**. Reopen
that file with **Open JSON**. **Save workspace (no edits)** keeps the
original pair. If a pair exceeds the combined file
limit, [save each view separately](devguide/SYSTEMS_PROFILE.md#save-a-large-pair).
If a file contains [two values for the same field](devguide/SYSTEMS_PROFILE.md#repeated-fields-in-a-saved-file),
the workspace points to both locations and keeps your current work open.
Use the [browser workspace](devguide/RESUMING.md#browser-workspace-for-remote-review)
for interactive remote reviews.

Develop with Node **24.22.1** and npm **11.19.1**:

```bash
npm ci
npm run check
npm run pack:check
npm run pack:conda:check
npm run example
```

The private ESM package includes TypeScript declarations and has no runtime
dependencies. Conda is the intended public distribution route. The versioned
resource recipe has built and tested a private archive, which also passes
independent installed visualization checks on Linux. npm is the
development/build boundary. Versions use exactly `X.Y.Z`. `0.0.0` is a
development placeholder. [Conda resource recipe](devtools/conda-build/README.md)

The supplied-input profile describes the implemented API and its limits.
The original example and synthetic contract tests do not
establish chemical or visual correctness. Real-provider preparation receiving
is described below. Licensed under MIT. [Supplied-input profile](devguide/SUPPLIED_INPUT_PROFILE.md)

For the selected RDKit source route in a provisioned Python environment, run
`npm run test:provider` and `npm run corpus:check`. The 12-case native corpus is
also received by the Node tests. These controls qualify the declared preparation
route and native chemical round trips.

For the first molecular SVG controls, run `npx playwright install --with-deps chromium`
and `npm run test:browser`. `npm run demo` prints a local comparison-gallery URL.
See the [molecular SVG profile](devguide/MOLECULAR_SVG_PROFILE.md) for the API,
actual browser/native drawing checks and remaining limits. This finite surface
does not complete either primary view or qualify Qt, a public package or all platforms.

The [source-linked BTS example](examples/SOURCE_LINKED_MOLECULE.md) now supplies
a retained declaration, exact mapped inspection and relocatable local assets.
It has provider-side QWebEngine receiving and separately pinned actual Sabueso
Card/Deck receiving; broader host qualification remains pending. See the
[consumer handoff](devguide/SABUESO_HANDOFF.md) for preparation and evidence.

The Molecular View also accepts declared SMILES, MOL and single-record SDF
through a host-supplied preparation callback. The local RDKit example exports the
original text, isomeric SMILES and MOL, and uses the same measured SVG view for
inspection. [Source import and export](devguide/RDKIT_PROVIDER.md#molecular-source-import-and-export)

The bounded RDKit profile preserves directed dative bonds from SMILES, V3000
MOL and single-record SDF. The Molecular View shows donor-to-acceptor arrows
and keeps their direction in inspection, saved views and complete SVG figures.
[Dative bond profile](devguide/MOLECULAR_SVG_PROFILE.md#directed-dative-bonds)

RDKit-read MOL and single-record SDF can carry explicitly unknown E/Z
stereochemistry. Both views draw the crossed bond and retain the declaration
in saved views and complete figures. The import route supplies a verified
MOL export and reports that ordinary SMILES would lose the declaration.
[Unknown stereochemistry profile](devguide/RDKIT_PROVIDER.md#explicitly-unknown-double-bond-stereochemistry)

The bounded RDKit profile also draws one or two unpaired electrons on the
exact mapped atom. Both views retain the declaration in inspection, saved
views and complete SVG figures. [Radical atom profile](devguide/RDKIT_PROVIDER.md#mapped-radical-atoms)

Select an atom in the workspace to see its local drawing, identity and
available properties below the full molecule. In the STI example, the
**Occurrences** buttons select the acceptor and its interaction together.
**Locate atom** and **Restore view** give a closer look in the original
drawing. [Try it with 1IEP](devguide/WORKSPACE_DESIGN.md#inspect-an-atom)

The Molecular View can save and reopen the prepared molecule with its exact
scientific layer and annotations. Complete SVGs in both views fit the drawing,
wrap the scientific legend at measured line breaks and retain the original
records in metadata.
[Files and figures](devguide/MOLECULAR_SVG_PROFILE.md#molecular-files-and-complete-figures)

For custom labels, `placeMolecularLabels(scene, [{ atomId, width, height }])`
uses measured sizes in drawing units. Keep a label in a separate key if
its placement is null. [Anchored annotations](devguide/MOLECULAR_SVG_PROFILE.md#anchored-annotations-and-calibrated-scales)

The built module exports `createMolecularInspector(container, view)` and
`createInteractionInspector(container, view)`. Mount either beside its view
to inspect and select drawing targets with a native HTML list and buttons.
Both inspectors follow the accepted scene and share the view's selection.
Pass `{ search: true }` to filter the inspector list by target labels and
source identities. The workspace example enables search in both panels.
Call the inspector's `dispose()` when removing its host controls.
[Keyboard and accessibility receiving](devguide/TESTS_AND_VALIDATION.md#html-view-inspectors)

Use `createSketcherWorkspace(container, options)` to host both views.
Use `workspace.views.molecular.replace(snapshot)` or
`workspace.views.interaction.replace(snapshot)` for a single saved view.
Use `workspace.replace(pair)` for a two-view file. A joint replacement publishes after both drawings
prepare successfully. The workspace can save both scientific inputs and capture
their complete figures together. Enable `rememberPrevious` to undo one
successful opening and restore the previous scientific inputs and presentation.
[Workspace file and host profile](devguide/INTERACTION_SNAPSHOT_PROFILE.md#joint-workspace-files)

The two panes can have different sources. In the guided 1IEP and 1BRS
files the workspace labels BTS **Independent reference**. **Diagram
participant** identifies an exact prepared molecule with a role in a
retained observation. The interaction panel names the analysis and
structure. [Source labels and matching rules](devguide/INTERACTION_SNAPSHOT_PROFILE.md#reading-the-two-sources)

In the [comparison gallery](devguide/WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery),
open **1IEP · independent BTS**. Choose **Pin reference**, then **Inspect
temporarily** beside STI. **Return to BTS** restores the camera, selection,
mass layer and annotations. Saving during a visit keeps the displayed pair.
The return point lasts for the current session.

To [inspect a property and annotate the figure](devguide/WORKSPACE_DESIGN.md#annotate-a-molecular-figure),
open **Reference atomic mass** below BTS. Enter `atom:0` and press
Enter to select the carbon at 12.01100 dalton. **Export listed CSV**
keeps the rows that match your search. Open **Annotate figure** to
add a label, arrow or region to the source drawing. **Save annotated
molecule** keeps the marks in a reopenable JSON file. **Export
molecular SVG** includes them in the complete figure.

To [follow a role to its atom](devguide/INTERACTION_SNAPSHOT_PROFILE.md#following-a-role-to-an-atom),
search for `acceptor` in the interaction inspector, choose occurrence 3
and press **Select target**. Use the action above the diagram to highlight
the nitrogen `atom:4` in STI. Repeat with occurrence 4 for the oxygen
`atom:35`. The donor and hydrogen roles explain why their receptor drawings
are unavailable.

In **1BRS · independent BTS**, select the negative role and choose OD1.
The inspector distinguishes carrier index 17, deposited index 2896 and
deposited ID 2899. Selecting an atom lists its matching roles, including
filtered occurrences. Choose a visible match to inspect the whole group.
**Automatic** stacks the drawings on smaller screens. Use **Expand** to
work with a drawing and its inspector, then **Both views** to return.
**Active inspector only** follows the pane you select.

The [combined workspace](devguide/WORKSPACE_DESIGN.md#review-on-nauta)
can import SMILES, MOL and single-record SDF with RDKit. The verification
label reports whether the host checked the current interaction page's
quantities with PyUnitWizard. Full interaction figures flag unverified
measurements. The [strict Qt build](desktop/README.md#verify-interaction-measurements)
and the strict browser host check each page again on open.
See the [0.3.0 plan](devguide/WORKSPACE_PLAN.md)
for the scope of the development checks.

The [internal edit/undo experiment](devguide/EDITOR.md#received-p25-experiment-2026-11-15)
receives the bounded P2.5 architectural checks with native RDKit fixtures and
actual browser restoration. `npm run demo` links to this development experiment.

The [first native interaction profile](devguide/MOLSYSMT_INTERACTIONS_PROFILE.md)
receives bounded MolSysMT pages with exact declared parent mappings,
role-bearing participants, native provenance and explicit coverage. In a
provisioned source environment, `npm run test:interactions` exercises actual
native calculations and Python quantity verification. TypeScript retains
quantity records opaquely; full interaction grammar and production transport
remain pending.

The public 1IEP example pages through native MolSysMT geometric contacts around
the prepared STI ligand. It shows the exact receptor endpoints, distance units,
and the evaluated-empty result at a stricter cutoff. [1IEP profile](devguide/PUBLIC_LIGAND_CONTACT_PROFILE.md)

The interface surface example displays BindingMT's owner-calculated area loss
for two exact participants. It preserves the probe and area records on Open and
keeps the completed zero-area case distinct from the contact window.
Its optional nonbonded mode displays MolSysMT's scoped OpenMM result for the
same source pair. [Interface surface profile](devguide/INTERFACE_SURFACE_PROFILE.md)

The [native participant topology](devguide/INTERACTION_TOPOLOGY_PROFILE.md)
now preserves compound rings, directed hydrogen bonds and one/two-water paths
through explicit reversible grouping. Each native observation remains distinct,
with complete roles, atom membership and source context. The first
[two-mode SVG composition](devguide/INTERACTION_SVG_PROFILE.md) reuses prepared
chemical fragments and offers native/chemical selection, exact context and
figure export. [Bounded routing and pins](devguide/INTERACTION_LAYOUT_PROFILE.md)
now avoid foreign panels, coordinate external routes and let users fix
whole-fragment/card positions. Role selection highlights complete connections;
crowded or limited layouts remain explicit and retain every native role.
`npm run demo` links to its gallery with movement/reset controls. Explicit fragment summaries and bounded route refinement now support reversible
chemical detail. The [validation guide](devguide/TESTS_AND_VALIDATION.md)
details the received host and scientific profiles. [Versioned diagram snapshots](devguide/INTERACTION_SNAPSHOT_PROFILE.md)
now retain the original scientific bundle, pins and detail for atomic reopen;
the interaction gallery supplies Save/Open controls.
[Whole-observation filters and figure context](devguide/INTERACTION_INSPECTION_PROFILE.md)
now retain source coverage, complete roles and opaque native quantities while
saving the displayed subset and exporting a matching SVG/JSON legend record.
[Source-summary panels](devguide/REAL_INTERFACE_PROFILE.md) now receive bounded
native pages from a declared prepared protein-interface control. MolSysMT computes
the observations; missing chemical detail remains explicit. The [real-interface profile](devguide/REAL_INTERFACE_PROFILE.md)
details the accepted preparations and their limits.

The interaction gallery can traverse the eight pages of the barnase–barstar
control and shows its loaded range alongside the native total and visible count.
See the [pagination profile](devguide/INTERACTION_PAGINATION_PROFILE.md).

Both SVG surfaces now share bounded camera input; Interaction View supports
pan/zoom/fit with exact native picking and viewport-aware export. The
[navigation profile](devguide/INTERACTION_NAVIGATION_PROFILE.md) records current
browser/Qt receiving. Sabueso has received the BTS and 1BRS journeys in its
[Card/Deck workspace](devguide/SABUESO_HANDOFF.md#bidirectional-consumer-adoption).

The [linked development example](devguide/LINKED_VIEW_PROFILE.md) projects
native interaction role selections into a live MolSysViewer model using exact
source atom and structure correspondence.
