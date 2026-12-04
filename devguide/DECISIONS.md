# Decisions

Recorded: 2026-11-14. These entries describe maintainer-agreed project direction
and provisional engineering choices. Implementation and qualification stay in
the task ledger. Dated decision rows preserve the rationale and remaining scope
at the original increment; use [CHECKPOINT.md](CHECKPOINT.md) for current progress
and current operational state.

| ID | State | Decision and rationale | Reassessment |
| --- | --- | --- | --- |
| D01 | accepted direction | Keep reusable 2D exploration/editing in MolSysSketcher, separate from MolSysViewer's 3D core | Central ownership/admission under suite #199 |
| D02 | accepted direction | Build the document, scene and interaction in TypeScript, learning from SmilesDrawer, Ketcher and RDKit | P2 measures visual correctness and maintenance cost; existing tools remain alternatives |
| D03 | accepted direction | Delegate chemical interpretation, formats, chemical layout and scientific calculations to supported providers, with RDKit as initial reference | Actual provider route and capability inventory in P0.6/P1.2 |
| D04 | accepted direction | Keep the web core independent of React, Qt, notebooks and a particular desktop shell | Add thin consumer adapters only for concrete needs |
| D05 | accepted direction | Deliver viewer, exploration and scientific integration before production editing | Early editing-feasibility check P2.5; full editor P6 |
| D06 | provisional choice | Evaluate SVG as the first own renderer and RDKit depictions as references | P2/P5 correctness, quality and performance results |
| D07 | accepted boundary | Preserve original source declarations and distinguish layout, chemistry, calculated layers and drafts | Every document/provider/consumer contract change |
| D08 | accepted boundary | Require explicit model correspondence for coordinated 2D/3D selection | Actual provider receiving; absent mapping remains visible |
| D09 | accepted planning | Use stages/microsteps and evidence-based checkpoints; do not equate documentation with implementation | Every task closeout and milestone review |
| D10 | partially resolved | D19 selects license/toolchain/private package layout and D22 selects a first RDKit source route; production transport/adapter, actual platform claims and public release version remain open | P0.4/P0.6 and P5 |
| D11 | proposed refinement | Separate chemical interpretation, prepared depiction and scene with explicit generated/display mappings | P1.6; source basis in CONCEPTUAL_REVIEW.md |
| D12 | proposed refinement | One live-document writer, atomic candidate acceptance and independent lifecycle/document/request states | P1.1/P1.7 |
| D13 | proposed refinement | Use monotonic generations, destination intent and declared dependencies for async applicability, including undo | P1.4/P2.5 |
| D14 | proposed refinement | Declare per-operation feature/loss capabilities and geometry/stereo preservation rules | P0.6/P1.3/P2 |
| D15 | implemented profile, 2026-11-25 | Exact depiction and result references bind categorical and calibrated linear atom layers to an explicit field, unit, legend, missing reasons and opaque owner records. Comparable interaction parents share the producing method and scale | P3.3, I4.1 and [Forgejo #24](https://git.uibcdf.org/MolI/molsyssketcher/issues/24). Domain-specific I4 profiles retain separate receiving |
| D16 | accepted direction | Molecular representation and interaction diagrams are equal primary product pillars; the earlier optional-module framing is superseded | Maintainer instruction, 2026-11-14; formal suite admission remains separate |
| D17 | accepted planning | Reuse shared infrastructure while maintaining independent minimum profiles, evidence and readiness for both pillars | P0.6, I1-I5, joint P4/P5 |
| D18 | proposed detail | Interaction View supports ligand-centered and interface-centered composition, investigation and reproducible documents | Finite schemas, families and numerical budgets received in their owning tasks |
| D19 | accepted, 2026-11-15 | Maintainer selected MIT; first private package uses Node 24.22.1, npm 11.19.1, TypeScript 5.9.3, Prettier 3.6.2, native Node tests, ESM and declarations | Component #1; actual browser/provider/artifact milestones |
| D20 | bounded implementation | Start with supplied attributed documents, explicit bijective preparation and shared replacement/reference controls; no live engine is loaded implicitly | SUPPLIED_INPUT_PROFILE.md; extend using actual provider receiving |
| D21 | accepted direction, 2026-11-15 | Maintainer selects Conda distribution and exact X.Y.Z library versions without prefixes/suffixes; generic-resource recipe is provisional until suite profile and actual archive receiving | Suite #199 and P5.3/P5.4; no publication from the draft recipe |
| D22 | bounded implementation, 2026-11-15 | Receive explicit Python RDKit source preparation before an own scene: retain explicit H, disable generated chiral H, preserve actual origin maps and native references; refuse outside-profile chemistry | Component #2 and RDKIT_PROVIDER.md; production transport/adapter distribution and richer profiles remain pending |
| D23 | bounded implementation, 2026-11-15 | Use own immutable SVG primitives with actual generic sans-serif metrics, positive fit transforms and scoped semantic selection; receive actual DOM bond geometry through native RDKit independently of source style tags | Component #3 and MOLECULAR_SVG_PROFILE.md; crowded structures, pan/zoom, full accessibility, Qt and complete primary views remain pending |
| D24 | bounded implementation, 2026-11-15 | Keep viewport camera/hover separate from accepted chemistry and immutable scene; bounded positive pan/zoom/fit preserve identity, export records current crop, contextual hover retires with navigation/lifecycle | Component #4 and MOLECULAR_SVG_PROFILE.md; pinch, dense scenes, native interaction composition and complete host receiving remain pending |
| D25 | bounded implementation, 2026-11-15 | P2.5 uses unshipped typed native drafts; PreparedMolecule remains a read-only projection, native owners supply bond orders and recompute H/labels; generation-bound read-only selection permits host/history restoration | Component #5 and EDITOR.md; production graph/history/provider contracts remain P6 |
| D26 | bounded implementation, 2026-11-15 | Receive unchanged bounded MolSysMT native pages with caller-declared exact parent/source mappings; preserve producer separately from reader and verify explicit physical records in Python while TypeScript retains them opaquely | Component #7 and MOLSYSMT_INTERACTIONS_PROFILE.md; supported browser record reader is PyUnitWizard #159, diagram/transport receiving remains pending |
| D27 | bounded implementation, 2026-11-15 | Represent each native occurrence as an ordered role-bearing hyperedge; explicit whole-participant groups retain reversible constituents/images and exact context without merging observations or inferring chemical equivalence | Component #9 and INTERACTION_TOPOLOGY_PROFILE.md; positioned diagrams, graphical membership and full host receiving remain pending |
| D28 | bounded implementation, 2026-11-15 | Receive one atomic native-page/prepared-parent bundle; translate fixed chemical scenes into explicit two-mode lanes and retain complete role/constituent incidence inspection with nonphysical schematic geometry | Component #10 and INTERACTION_SVG_PROFILE.md; collision-aware routing, specialist/quantitative grammar, live invalidation and full host receiving remain pending |
| D29 | bounded implementation, 2026-11-15 | Keep whole-panel pins separate from scientific documents; deterministic rectilinear routes avoid foreign panels, conflicting positions refuse atomically, and only exact scientific/depiction contexts retain pins | INTERACTION_LAYOUT_PROFILE.md; route separation, solver comparison, broader continuity and dense/performance receiving remain pending |
| D30 | bounded implementation, 2026-11-23 | Extend the existing visual owner with separate parent ports and two bounded congestion-search orders, retain complete valid baseline paths, expose external-path quality and masked inspection traces without a layout dependency | [Forgejo #3](https://git.uibcdf.org/MolI/molsyssketcher/issues/3), INTERACTION_LAYOUT_PROFILE.md; residual crossings, internal leaders, solver comparison and dense/real-complex receiving remain pending |
| D31 | bounded implementation, 2026-11-24 | Persist complete supplied scientific diagrams and explicit pins/detail in an immutable, versioned snapshot; reuse existing validators and queued atomic replacement, regenerate live visual resources and never recalculate science on reopen | [Forgejo #15](https://git.uibcdf.org/MolI/molsyssketcher/issues/15), INTERACTION_SNAPSHOT_PROFILE.md; unsupported routing/schema refuses, while broader migrations, filters, consumer storage/Qt and researcher receiving remain pending |
| D32 | bounded implementation, 2026-11-24 | Share one private SVG camera/input/lifetime adapter over the existing pure viewport tools; preserve both scientific documents and independent view semantics, and keep camera ephemeral outside snapshot schema 1 | [Forgejo #16](https://git.uibcdf.org/MolI/molsyssketcher/issues/16), INTERACTION_NAVIGATION_PROFILE.md; new scene publication fits, failed replacement preserves camera, and broader interaction/host/human acceptance remains pending |
| D33 | accepted, 2026-11-24 | The maintainer chose the annotated Forgejo tag `0.1.0` for the development source checkpoint. The package keeps its private `0.0.0` version. Release creation and Conda publication are deferred | [Development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.1.0) and [Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1). Reassess when the maintainer selects a public candidate for P5.3/P5.4 |
| D34 | implemented profile, 2026-11-25 | Single-frame comparison preserves each native scope. Presence comparison requires a complete explicit map and evaluated same-analysis pages. Host revision notifications retire exact live generations and keep one historical inspection | [Forgejo #25](https://git.uibcdf.org/MolI/molsyssketcher/issues/25), I3.2/I3.3/I3.6. Native aggregation is owned by [MolSysMT #665](https://git.uibcdf.org/MolI/molsysmt/issues/665) |
| D35 | implemented profile, 2026-11-25 | An optional host-declared face supplies measured glyphs and masks. Opt-in fitting changes label placement or uniform size within a fixed budget and reports residual overlap. Exact generation-scoped notifications and descriptions expose live molecular inspection | [Forgejo #26](https://git.uibcdf.org/MolI/molsyssketcher/issues/26), P2.3/P3.1/P3.4. Spoken screen-reader and human acceptance remain P5.1 |
| D36 | implemented profile, 2026-11-25 | Preserve declared native atom-query scope and visibly distinguish page extent from display filtering. Read native numeric columns with their supplied units and retain sealed records opaquely. Save an active comparable layer in schema 4 and export a complete SVG with a visible legend | [Forgejo #27](https://git.uibcdf.org/MolI/molsyssketcher/issues/27), I1.4/I2.4/I2.6/I3.4/I3.5. Consumer storage and publication review remain open |
| D37 | implemented profile, 2026-11-25 | Reverse selection uses the exact viewer and diagram stamps. A native role needs all constituents. Multiple visible roles remain explicit choices, hidden roles stay unselectable, and periodic copies need a separate map. The viewer owns camera placement | [Forgejo #28](https://git.uibcdf.org/MolI/molsyssketcher/issues/28), I3.1/I5.3/P4.1/P4.2/P4.4. Product consumer adoption remains open |
| D38 | implemented profile, 2026-11-25 | A host-selected RDKit callback consumes one declared molecular source and returns an exact prepared document with independent owner exports. A successful replacement publishes source, native exports and SVG together. MOL/SDF input coordinates are retained in the original text and the drawing uses generated 2D coordinates | [Forgejo #29](https://git.uibcdf.org/MolI/molsyssketcher/issues/29), [molecular source profile](RDKIT_PROVIDER.md#molecular-source-import-and-export). Production consumer integration and wider scientific acceptance remain open |
| D39 | implemented profile, 2026-11-25 | Persist prepared source, exact layers and annotations in a versioned molecular view. Camera, transient targets and owner chemical exports remain live operations. Print a complete measured figure with a visible scientific legend through a separate operation | [Forgejo #30](https://git.uibcdf.org/MolI/molsyssketcher/issues/30) and [reference study](REFERENCES.md#source-review-for-molecular-files-and-figures). Consumer storage and wider scientific review remain open |
| D40 | implemented profile, 2026-11-25 | Receive atom-pair geometric proximity from MolSysMT on the pinned prepared 1IEP reference. Bind each endpoint to its original input axis. The ligand keeps measured RDKit geometry. Receptor summaries expose the exact retained endpoints and unavailable chemical detail | [Forgejo #31](https://git.uibcdf.org/MolI/molsyssketcher/issues/31) and [public ligand contact profile](PUBLIC_LIGAND_CONTACT_PROFILE.md). Classified real-complex interactions and broader scientific review remain open |
| D41 | implemented profile, 2026-11-25 | Receive two exact prepared surface sides from BindingMT and retain their original area records. The completed surface reports real zero independently of the native contact window. Print the method, probe, scale and side scope in complete figures | [Forgejo #32](https://git.uibcdf.org/MolI/molsyssketcher/issues/32) and [interface surface profile](INTERFACE_SURFACE_PROFILE.md). Wider pocket and physical projection profiles have their own acceptance |
| D42 | maintainer decision, 2026-11-28 | Postpone the full Ixtlilton candidate and package-validation turn indefinitely and withdraw the existing request. Scoped implementation and bounded local checks continue | P5.3/P5.4 keep their pending evidence. Resume the full validation with explicit maintainer direction and a fresh operator-confirmed turn. [Site coordination record](https://git.uibcdf.org/MolI/MolI-Infraestructura/issues/1#issuecomment-12153) |
| D43 | acceptance reconciliation, 2026-11-29 | Receive the P1.1 shared document foundation and I1.2 first owner-native reader against their original staged requirements. Use the executed editor experiment as evidence for the draft boundary and keep actual production editing in P6. Use the declared finite representation matrix for P2.2 independent review | [Foundation audit](CHECKPOINT.md#foundation-acceptance-audit--2026-11-29), [scientific review matrix](RDKIT_PROVIDER.md#scientific-review-of-the-finite-matrix). Scientific complex and host/artifact acceptance retain their existing gates |
| D44 | maintainer decision, 2026-12-01 | Accept P4.5 and I5.5 under Diego's supervision and confirmation of the bounded Molecular and Interaction View journeys on Nauta's connected display | [Nauta visual acceptance](TESTS_AND_VALIDATION.md#maintainer-acceptance-of-the-visual-journeys) · [Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46). Scientific, accessibility, performance and delivery gates keep their own acceptance |
| D45 | maintainer decision, 2026-12-01 | Accept I5.2 for the mapped 1BRS ionic control and the separate historical Baker–Hubbard control under Diego's scientific review on Nauta. The scientific claims follow the declared preparations and scopes | [1BRS scientific acceptance](TESTS_AND_VALIDATION.md#maintainer-acceptance-of-the-1brs-controls) · [Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46) |
| D46 | maintainer decision, 2026-12-01 | Accept I5.1 for the declared 1IEP directed, aromatic and evaluated-empty cation–π controls and the mapped 4G0C water bridge in both compositions. Diego confirmed the review on Nauta | [1IEP and 4G0C scientific acceptance](TESTS_AND_VALIDATION.md#maintainer-acceptance-of-the-1iep-and-4g0c-controls) · [Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46) |
| D47 | maintainer decision, 2026-12-01 | Accept P2.2 for the declared finite chemical representation profile. Diego confirmed the representative controls on Nauta and accepted the profile with the complete Chromium, Qt and native RDKit evidence | [Finite representation acceptance](RDKIT_PROVIDER.md#maintainer-acceptance-of-the-finite-representation-profile) · [Forgejo #46](https://git.uibcdf.org/MolI/molsyssketcher/issues/46) |
| D48 | maintainer decision, 2026-12-01 | Provide a first independent Linux desktop entry point for the two-view workspace and validate the installed file workflow under P5.3 | Share the TypeScript workspace, snapshots and exporters across hosts. Keep the native launcher and its Qt dependencies in the scoped development artifact. [Desktop launcher](../desktop/README.md) · [Forgejo #58](https://git.uibcdf.org/MolI/molsyssketcher/issues/58) |
| D49 | maintainer decision, 2026-12-02 | Resume the exact-source Ixtlilton validation and private Conda qualification deferred by D42 | Freeze `baf92f532f4bb44c1f9d29f3db37a4c7f1fb8e42` and request a separate site turn. The operator confirms the start and stop before P5.3/P5.4 execution. [Candidate scope](RESUMING.md#exact-candidate-validation-on-ixtlilton) · [Site queue](https://git.uibcdf.org/MolI/MolI-Infraestructura/issues/1) |
| D50 | maintainer decision, 2026-12-02 | Adopt Nauta's connected-display p95 limits and accept I5.4 for the reviewed native 1BRS profile | The exact first-changed-frame budgets are 25 ms for BTS hover or click, 30 ms for both 1BRS donor selections, 70 ms for column replacement and 80 ms for rail. Chromium and Qt pass all 12 repeated timing cells. The two intermittent selection misses and rare capture delays remain recorded for performance follow-up. [Nauta timing acceptance](TESTS_AND_VALIDATION.md#nauta-timing-acceptance) |
| D51 | maintainer decision, 2026-12-02 | Adopt p95 limits of 800 ms for workspace opening and 170 ms for the synthetic 48-role replacement on Nauta | The opening endpoint runs from document navigation through readiness of both views. The replacement endpoint runs from the trusted click to the first changed captured frame. Chrome and Qt meet both limits in the independent 40-opening and 48-replacement repeat. [Timing receipt](TESTS_AND_VALIDATION.md#independent-repeat-of-the-nauta-load-proposal) |
| D52 | maintainer decision, 2026-12-02 | Adopt the 40 ms p95 limit for direct 1BRS connector selection on Nauta and accept P0.6 for the documented finite feature and load matrix | The limit runs from trusted click to the first changed captured frame. All four fresh launches meet it. The accepted scope includes the molecular and native interaction controls, workspace file workflow, bounded intake and the Nauta timing limits. Performance #23 retains the earlier intermittent Qt miss. [Connector repeat and acceptance](TESTS_AND_VALIDATION.md#direct-connector-limit-repeat-on-nauta) |
| D53 | maintainer decision, 2026-12-03 | Continue development and Forgejo source tags in the shared Linux `MolI_dev@3.14` environment with Sabueso installed via `pip --editable`. Defer new Conda package builds and publication and macOS and Windows CI during the temporary operating period. | Use the applicable local Linux checks and record the actual source, runtime and scientific inputs. P1.2 receives the editable Explorer and worker. P5.2 requires connected-display measurements and budget acceptance. D54 updates the accessibility scope. [Shared development receiving](SABUESO_HANDOFF.md#shared-editable-sabueso-receiving) · [MolI interim validation policy](https://git.uibcdf.org/MolI/MolI/src/branch/main/devguide/policies/interim_linux_validation_and_conda.md) |
| D54 | maintainer decision, 2026-12-04 | Prioritize scientific and technical workflows and accept keyboard operation for the scoped visual profiles. Remove spoken reading from the code, acceptance criteria and future plan. | The two views retain keyboard navigation, visible inspection and exact scientific records. [Keyboard receiving](TESTS_AND_VALIDATION.md#native-accessibility-receiving) · [Accessibility #22](https://git.uibcdf.org/MolI/molsyssketcher/issues/22) |

## Consequences

Owning the scene gives the project direct control over scientific layers,
interaction and visual design. It also creates responsibility for chemical
drawing correctness, geometry, accessibility, lifecycle and maintenance.
Source access to reference projects does not transfer their correctness.

The accepted direction replaces the earlier local plan to begin with two
third-party interactive-engine prototypes. It does not claim that a custom
renderer has already outperformed those engines. Retain alternatives and
reconsider scope if P2 exposes unacceptable complexity.

There is no decision to implement chemical algorithms, replace MolSysMT,
rewrite MolSysViewer, require a new Rust kernel or publish a package.

The [conceptual review](CONCEPTUAL_REVIEW.md) refines the proposed contracts.
D11-D15 are requirements to receive during implementation; their detailed
API/schema and scientific behavior are not frozen or runtime-qualified.

## Future decisions

Record the question, considered alternatives, owner, evidence, result and
reassessment trigger. A decision to revisit later needs an owning issue.
Use suite #199 while establishing this cross-component proposal; create
component-local implementation issues when their work becomes actionable.

## Interaction-pillar adoption

The maintainer corrected the optional-extension framing. Interaction View has
its own work track and scientific/functional acceptance, alongside Molecular
View. Staged profile delivery remains necessary; it does not demote either
pillar or require all future scientific engines in the initial artifact.

The earlier assessment is retained in
[history](archive/interaction_diagrams_inclusion_assessment_20261114.md).
Current scope is [INTERACTION_DIAGRAMS.md](INTERACTION_DIAGRAMS.md) and the
living ledger. Chemistry/scientific authority stays with the existing owners.

## Source summaries and real-interface receiving — 2026-11-24

[Component #18](https://git.uibcdf.org/MolI/molsyssketcher/issues/18) receives
source contexts without a chemical graph when prepared detail is unavailable.
Do not depict cut residues as complete molecules by guessing caps, bond orders,
charges or stereo. Exact native bindings and explicit missing detail are useful
independently of later prepared depictions. Diagram schema 2/snapshot schema 3
make the extension explicit; original schemas retain their prior meaning.

MolSysMT owns every scientific calculation and chemistry preparation. The
[real-interface profile](REAL_INTERFACE_PROFILE.md) records the separately
declared, checksum-bound legacy-model control and its limited acceptance.
[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662) owns the missing
chemistry-ready reference/fragment route. The control cannot establish an
experimental state or a general migration algorithm; reassess it by 2026-12-01
or on provider receiving, retaining the original declaration and evidence.
