# MolSysSketcher developer guide

Start with the [current checkpoint](CHECKPOINT.md#restart-from-here),
[restart commands](RESUMING.md) and [current work](ISSUE_TRACKING.md#draft-integrity-and-timing).
Forgejo is the working origin and `MolI_dev@3.14` the development environment.
D49 records the frozen-source Ixtlilton validation and private Conda
qualification. D53 describes the current shared Linux development profile.
GitHub access and mirroring remain paused.

[Project](PROJECT.md) defines two equally important views for molecular
exploration and interaction diagrams. The [0.2.0 plan](IMPLEMENTATION_PLAN.md)
records their independent acceptance, common delivery gates and the
completed editor review. The [retained evidence](evidence/pause_20261115/README.md)
preserves the pre-migration controls and source identities.

## Guide map

| Document | Question it answers |
| --- | --- |
| [Technical audit](TECHNICAL_AUDIT_20270101.md) | Which risks should we address before the next candidate? |
| [Recording review](WORKSPACE.md#review-recorda-coverage) | Who owns persistent decisions and which provider operations can be reopened? |
| [Project](PROJECT.md) | What are we building, for whom, and within which boundaries? |
| [Architecture](ARCHITECTURE.md) | How are the document, scene, interaction, chemistry and hosts separated? |
| [Conceptual review](CONCEPTUAL_REVIEW.md) | What did source inspection reveal, and which refinements need receiving? |
| [Final design review](FINAL_DESIGN_REVIEW.md) | Is the whole design ready for implementation, and which bounded consistency fixes were made? |
| [Document model](DOCUMENT_MODEL.md) | What must remain identifiable and reproducible across changes? |
| [Prepared depiction](DEPICTION_CONTRACT.md) | How does interpreted chemistry become a correctly mapped drawing? |
| [Chemical providers](CHEMISTRY_PROVIDERS.md) | Which chemistry is delegated, through which contracts? |
| [Rendering and interaction](RENDERING_AND_INTERACTION.md) | How should the viewer look and behave? |
| [Integration](INTEGRATION.md) | How do web, desktop, notebook and suite consumers connect? |
| [Interaction diagrams](INTERACTION_DIAGRAMS.md) | What does the second primary pillar do, and how is its scientific/visual scope received? |
| [Editing extension](EDITOR_SCOPE.md) | Which terminal edits and file versions work across the two hosts? |
| [Editor](EDITOR.md) | How do validated drafts preserve the source and its interaction records? |
| [Draft integrity](EDITOR_SCOPE.md#draft-integrity-and-response-time) | Where does validation take time and how are the original identities and exports checked? |
| [Workspace design](WORKSPACE_DESIGN.md) | How should a researcher move between a molecule and an observation? |
| [Reading study and plan](READING_PLAN.md) | How can a researcher keep the molecule, selected role and measurement in sight together? |
| [Workspace plan](WORKSPACE_PLAN.md) | What is the proposed 0.3.0 scope and what has been demonstrated? |
| [Prepared systems plan](SYSTEMS_PLAN.md) | How do we move from prepared H5MSM analyses to a multi-structure workspace in 0.4.0? |
| [System inventory](SYSTEMS_PROFILE.md) | Which structures were evaluated and how do the analysis atoms and frames map to the prepared system? |
| [0.2.0 plan](IMPLEMENTATION_PLAN.md) | What did the original 69 steps establish? |
| [Roadmap](ROADMAP.md) | What are the usable delivery milestones and future directions? |
| [Restart sequence](RESUMING.md) | How do we work in the recovered Forgejo clone and MolI_dev environment? |
| [Checkpoint](CHECKPOINT.md) | Where do we resume, and what has actually been verified? |
| [Partial history recovery](GITHUB_RECOVERY_PLAN.md) | How can verified local GitHub fragments support transitional Forgejo work and later reconciliation? |
| [Decisions](DECISIONS.md) | What has been agreed, and what remains provisional? |
| [Risks and open questions](RISKS_AND_OPEN_QUESTIONS.md) | Which uncertainties need an explicit decision or experiment? |
| [Tests and validation](TESTS_AND_VALIDATION.md) | What would establish chemical, interactive and integration correctness? |
| [Engineering](ENGINEERING.md) | How will tooling, dependencies, qualification and distribution be introduced? |
| [Supplied-input profile](SUPPLIED_INPUT_PROFILE.md) | What does the first executable foundation actually accept and guarantee? |
| [RDKit preparation](RDKIT_PROVIDER.md) | Which real chemical preparation route and native controls have been executed? |
| [Sabueso handoff](SABUESO_HANDOFF.md) | Which BTS and 1BRS workflows has the consumer received and how can they be repeated? |
| [Interaction layout](INTERACTION_LAYOUT_PROFILE.md) | Which bounded obstacle routes, panel pins and exact-context updates are received? |
| [Interaction snapshots](INTERACTION_SNAPSHOT_PROFILE.md) | How are original/native diagram inputs and visual intent saved and atomically reopened without scientific recalculation? |
| [Linked 2D/3D development example](LINKED_VIEW_PROFILE.md) | How does an exact native participant select atoms in a live MolSysViewer model? |
| [Interaction pagination](INTERACTION_PAGINATION_PROFILE.md) | How do hosts supply neighboring pages and preserve the accepted view on failure? |
| [Frame investigation](INTERACTION_INVESTIGATION_PROFILE.md) | How do hosts compare native frames, validate source correspondence and preserve history on revision? |
| [Interface surface profile](INTERFACE_SURFACE_PROFILE.md) | How does the diagram receive owner-calculated side areas, units and real zero? |
| [Public ligand contacts](PUBLIC_LIGAND_CONTACT_PROFILE.md) | How are the exact 1IEP source axes, native distances and prepared ligand received? |
| [Real-interface source summaries](REAL_INTERFACE_PROFILE.md) | How are real native context/roles received without inventing unavailable residue chemistry? |
| [Interaction inspection](INTERACTION_INSPECTION_PROFILE.md) | How do whole-observation filters retain native science and share reproducible SVG/JSON figure context? |
| [Interaction navigation](INTERACTION_NAVIGATION_PROFILE.md) | How are camera input, exact source picking and lifecycle shared across both SVG surfaces and received in browser/Qt? |
| [Interaction SVG](INTERACTION_SVG_PROFILE.md) | Which first two-mode composition, exact mapped fragments and browser/native drawing controls are received? |
| [Participant topology](INTERACTION_TOPOLOGY_PROFILE.md) | How do compound/directed/mediated participants retain complete native membership through reversible grouping? |
| [Native interaction inspection](MOLSYSMT_INTERACTIONS_PROFILE.md) | Which bounded native MolSysMT page, mapping, coverage and quantity handshakes have been received? |
| [Molecular SVG profile](MOLECULAR_SVG_PROFILE.md) | Which measured drawing, selection, export and actual-browser controls have been received? |
| [Local workspace](WORKSPACE.md) | Where are the maintainer-provided source references and support tools? |
| [Reporting](reporting_protocol.md) | Which owning issues and executable checks apply to current TypeScript work? |
| [References](REFERENCES.md) | Which sources and owning issues informed the design? |
| [Historical records](archive/README.md) | Which earlier scope/evaluation records have been superseded? |

## Document authority and maintenance

Project direction agreed with the maintainer is distinguished from provisional
technical choices, prospective APIs and executed results. An API illustrated in
this guide is a design requirement until implemented and tested.

MolSysSuite owns suite-member admission, shared engineering rules and
cross-member contracts. Read its
[canonical component guide](https://github.com/uibcdf/molsyssuite/blob/main/MOLSYSSUITE_GUIDE.md)
and [starter/admission route](https://github.com/uibcdf/molsyssuite/blob/main/devguide/new_component_starter_kit.md).
Published policy-v1.6.0 registers this incubating component; actual source adoption
and original artifact/profile acceptance are tracked in [component #8](https://github.com/uibcdf/molsyssketcher/issues/8).
Read the local [reporting protocol](reporting_protocol.md), generated
[bug](pending_bugs/README.md), [proposal](pending_proposals/README.md) and
[archive](archive/README.md) indexes. Registration alone does not qualify either view.

Keep this guide in English. Update the affected contract, task ledger, decisions
and checkpoint with the implementation that changes them. Record a result's
exact source/provider/artifact scope. Keep an unexecuted check pending.

This guide was established and conceptually reviewed on **2026-11-14**.
The checkpoint records documentation/review, executed contract work and the
remaining scientific/visual receiving separately.
