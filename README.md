# MolSysSketcher

[![MolSysSuite: Scientific Component](https://img.shields.io/badge/MolSysSuite-scientific%20component-0b7285?labelColor=24292f)](https://github.com/uibcdf/molsyssuite/blob/main/devguide/repository_badges.md#scientific-component)
[![MolSysSuite policy](https://github.com/uibcdf/molsyssketcher/actions/workflows/molsyssuite-policy.yml/badge.svg?branch=main)](https://github.com/uibcdf/molsyssketcher/actions/workflows/molsyssuite-policy.yml)
[![License](https://img.shields.io/github/license/uibcdf/molsyssketcher)](https://github.com/uibcdf/molsyssketcher/blob/main/LICENSE)

**Development workspace:** [MolI/molsyssketcher on Forgejo](https://git.uibcdf.org/MolI/molsyssketcher)
is the working origin. The maintainer resumed development in `MolI_dev@3.14` on
2026-11-20. GitHub access and mirroring remain paused. See the
[checkpoint](devguide/CHECKPOINT.md) and [workspace instructions](devguide/RESUMING.md).

**Implementation resumed (2026-11-23):** the reconciled Forgejo clone is the sole active
workspace. The verified redundant legacy project directory has been removed.
Product work continues from the
[checkpoint](devguide/CHECKPOINT.md), which records preservation and restart details.

An extensible scientific 2D component with two primary capabilities:
molecular representation/exploration and molecular interaction diagrams.
Chemical editing follows in a later stage.

The project direction is a framework-independent TypeScript component with its
own scene and interaction layer. RDKit and supported MolSysMT operations provide
chemical interpretation and calculation. SmilesDrawer, Ketcher and RDKit are
references for learning and evaluation; this description does not incorporate
their code or select their licenses for this repository.

Both primary views share scene primitives and scientific boundaries, and have
their own functional acceptance. Interaction diagrams include ligand-centered
and two-sided interface views. Production chemical editing comes last, with
an early feasibility check to protect that path.

**Current status:** an experimental TypeScript document/transaction foundation
accepts supplied prepared molecular data and exact interaction-result references.
An experimental read-only molecular SVG surface now renders prepared documents,
with measured labels, semantic selection/hover, pan/zoom, fit/resize and graphical export.
Both views receive calibrated scientific atom layers, and the Molecular View
also accepts anchored labels, arrows and regions. [Shared scientific gallery](devguide/MOLECULAR_SVG_PROFILE.md#anchored-annotations-and-calibrated-scales)
The first supplied interaction SVG surface now composes both diagram modes;
production provider/host adapters and full view qualification remain pending.
An explicit [RDKit source-development route](devguide/RDKIT_PROVIDER.md) now
prepares a finite real-provider corpus for this foundation; it is separate from
the shipped web runtime and the future production host adapter.
There is no published package, selected release version or qualified platform.
Published policy-v1.6.0 registers MolSysSketcher as an incubating TypeScript-first
scientific component. [Component #8](https://github.com/uibcdf/molsyssketcher/issues/8)
tracks engineering adoption and the remaining original artifact/profile receiving;
[MolSysSuite #199](https://github.com/uibcdf/molsyssuite/issues/199) owns the shared contract.

Start with the [developer guide](devguide/README.md), the
[current checkpoint](devguide/CHECKPOINT.md) and the
[implementation plan](devguide/IMPLEMENTATION_PLAN.md).

The [Linux desktop development app](desktop/README.md) opens the same two-view
workspace in its own Qt window. Use `molsyssketcher` after installing the
local development wheel to open or save workspace files and export both figures.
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

The Molecular View can save and reopen the prepared molecule with its exact
scientific layer and annotations. Complete SVGs in both views fit the drawing,
wrap the scientific legend at measured line breaks and retain the original
records in metadata.
[Files and figures](devguide/MOLECULAR_SVG_PROFILE.md#molecular-files-and-complete-figures)

The built module exports `createMolecularInspector(container, view)` and
`createInteractionInspector(container, view)`. Mount either beside its view
to inspect and select drawing targets with a native HTML list and buttons.
Both inspectors follow the accepted scene and share the view's selection.
Pass `{ search: true }` to filter the inspector list by target labels and
source identities. The workspace example enables search in both panels.
Call the inspector's `dispose()` when removing its host controls.
[Keyboard and accessibility receiving](devguide/TESTS_AND_VALIDATION.md#html-view-inspectors)

Use `createSketcherWorkspace(container, options)` to open a Molecular View and
an Interaction View together from a saved JSON file. Each pane remains
independently operable. A joint replacement publishes after both drawings
prepare successfully. The workspace can save both scientific inputs and capture
their complete figures together. Enable `rememberPrevious` to undo one
successful opening and restore the previous scientific inputs and presentation.
[Workspace file and host profile](devguide/INTERACTION_SNAPSHOT_PROFILE.md#joint-workspace-files)

The [internal edit/undo experiment](devguide/EDITOR.md#received-p25-experiment-2026-11-15)
receives the bounded P2.5 architectural checks with native RDKit fixtures and
actual browser restoration. `npm run demo` links to it. Experimental tooling is
excluded from distribution; production editing remains the final stage.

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
chemical detail. Richer dense-interface, quantitative grammar and consumer/Qt
receiving remain pending. [Versioned diagram snapshots](devguide/INTERACTION_SNAPSHOT_PROFILE.md)
now retain the original scientific bundle, pins and detail for atomic reopen;
the interaction gallery supplies Save/Open controls.
[Whole-observation filters and figure context](devguide/INTERACTION_INSPECTION_PROFILE.md)
now retain source coverage, complete roles and opaque native quantities while
saving the displayed subset and exporting a matching SVG/JSON legend record.
[Source-summary panels](devguide/REAL_INTERFACE_PROFILE.md) now receive bounded
native pages from a declared prepared protein-interface control. MolSysMT computes
the observations; missing chemical detail remains explicit. Full complex chemistry,
scientific/researcher and actual consumer acceptance remain pending.

The interaction gallery can traverse the eight pages of the barnase–barstar
control and shows its loaded range alongside the native total and visible count.
See the [pagination profile](devguide/INTERACTION_PAGINATION_PROFILE.md).

Both SVG surfaces now share bounded camera input; Interaction View supports
pan/zoom/fit with exact native picking and viewport-aware export. The
[navigation profile](devguide/INTERACTION_NAVIGATION_PROFILE.md) records current
browser/Qt receiving. Sabueso has received the pinned BTS artifact in its actual
Card/Deck workspace; broader consumer and primary-view qualification remains pending.

The [linked development example](devguide/LINKED_VIEW_PROFILE.md) projects
native interaction role selections into a live MolSysViewer model using exact
source atom and structure correspondence.
