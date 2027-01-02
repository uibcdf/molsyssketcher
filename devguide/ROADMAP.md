# Roadmap

**2027-01-02** · [Current checkpoint](CHECKPOINT.md#restart-from-here)

## Accepted source milestone

[0.2.0](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.2.0)
completes the [69-step plan](IMPLEMENTATION_PLAN.md) for its documented
development profiles. The two views remain independently usable.

| Milestone | Accepted scope | Where to check |
| --- | --- | --- |
| M0, M1 | Products, finite corpus, documents, owner boundaries and mappings | [Decisions](DECISIONS.md), including D52 |
| M2-M, M3-M | Chemical depiction, interactive inspection, layers, annotations and export | [Molecular SVG](MOLECULAR_SVG_PROFILE.md) |
| M2-I, M3-I | Native observations, directed roles, ligand and interface diagrams, layout, inspection and pins | [Diagram profile](INTERACTION_SVG_PROFILE.md) |
| M4 | Joint files, linked Sabueso journeys and 2D/3D correspondence | [Consumer adoption](SABUESO_HANDOFF.md#bidirectional-consumer-adoption) |
| M5, M5-D | Finite scientific cases, temporal summaries, comparison, domain layers, host checks and performance | [Validation](TESTS_AND_VALIDATION.md), D49–D55 |
| M6 | Preserved originals, scoped drafts, validation, history and scientific handoff | [Editor](EDITOR.md), D56 |

D49 qualified an earlier frozen source and private Linux artifact. D53
sets the operating scope for source tags. Public distribution and broader
chemistry or platform support require separate evidence.

## First consumer target

Sabueso received the bounded BTS and 1BRS journeys. Its 0.17.0 connected Qt
repeat on Nauta met the adopted D55 budgets in both reading modes.
[Evidence](TESTS_AND_VALIDATION.md#connected-qt-repeat-and-separated-process-memory)
The host owns Card, Deck, source and return navigation. The stand-alone
workspace can run without a 3D runtime.

## Minimum versus full capability

The [0.3.0 development tag](https://git.uibcdf.org/MolI/molsyssketcher/src/tag/0.3.0) records the workspace at `c0bdf4e`
after the [Linux checks #114](https://git.uibcdf.org/MolI/molsyssketcher/issues/114). Its first research task remains the same.
Identify what the two panes show, inspect a participant in its exact
chemical context, return to a reference and save a reproducible result.
[Design](WORKSPACE_DESIGN.md) · [Steps and acceptance](WORKSPACE_PLAN.md)
The initial comparison uses existing owner inputs and both current views.

## Prepared systems and multiple structures

The [0.4.0 proposal](SYSTEMS_PLAN.md) builds on these views while the
0.3.0 physical display review remains open. The [client catalogue](SYSTEMS_PROFILE.md#open-h5msm-in-the-workspace)
lists H5MSM analyses in Chromium and standalone Qt. The Python reader
also resolves prepared axes, chemical states and evaluation coverage.
The automated journeys cover navigation, larger interfaces, weighted
summaries, mapped 3D targets and session recovery. S16 awaits interpretation
of reopened sessions by the maintainer.

## Next proposed priority

Make the existing science easier to read before extending chemical editing.
The [reading plan](READING_PLAN.md) has delivered a
[contact reading](WORKSPACE_DESIGN.md#read-a-contact),
[controls grouped by task](WORKSPACE_DESIGN.md#screen-and-controls),
[molecular detail](WORKSPACE_DESIGN.md#inspect-an-atom) and
[comparisons of hydrogen bonds and water bridge legs](READING_PLAN.md#r4-in-the-live-workspace).
[Independent embedding and scientific output](READING_PLAN.md#r5-in-the-library-and-hosts)
passed the Linux checks. Run the [unguided comparison](READING_PLAN.md#unguided-review)
before choosing the default. Run the [usability audit](READING_PLAN.md#repeat-the-usability-audit)
after R6, using the current source.
The [five-case study](pending_proposals/reading_workspace.md) is available
for design review. This proposal leaves W14 and S16 open and makes no
version commitment.

## Future scope

These are possible priorities for discussion. The versions are provisional.

| Horizon | Question to answer before expanding scope |
| --- | --- |
| 0.5.0 | [Development scope](EDITOR_SCOPE.md) for terminal atom replacement and neutral halogens. Review the new controls and compatibility boundaries before accepting the extension. |
| 0.6.0 | [Linux measurements](TESTS_AND_VALIDATION.md#first-pages-and-the-installed-workspace) cover prepared pages and the [editor](EDITOR_SCOPE.md#reusing-the-draft-worker). Repeat with representative input distributions before setting performance targets or expanding installation support. |

[First-page receiving](reporting_protocol.md#time-and-reopen-a-prepared-page)
now separates the five S12 catalogue and page actions, the host verification
round trip and the interval through two animation frames. The
[Linux comparison](evidence/receiving_20261231.json) also covers the installed
editor, sessions and separate Sabueso controls. Compare only runs within the
same profile. The earlier [S12](evidence/system_interface_20261226.json)
and [S14](evidence/system_session_20261226.json) observations have different
boundaries. Before adopting a performance target, agree on a representative
distribution of inputs and repeat on the intended physical workstation.

Additional scientific profiles such as ADMET or allostery need an owner,
defined semantics and reference data. Notebooks, reactions, Markush and
multi-molecule dashboards have no committed delivery date.

## Exact completion boundaries

The [delivery gates](IMPLEMENTATION_PLAN.md#delivery-gates-and-dependencies)
define the 0.2.0 molecular, diagram, joint, exploration and editor scopes.
Use the [workspace ledger](WORKSPACE_PLAN.md) and [systems ledger](SYSTEMS_PLAN.md)
for subsequent work.
