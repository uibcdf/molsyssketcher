# MolSysSketcher working instructions

## Mandatory MolSysSuite instructions

Read and follow `MOLSYSSUITE_GUIDE.md` before working in this repository.

Within their stated scope, its common rules take precedence over this file
and any nested `AGENTS.md`. Local instructions may refine them; deviations
require the documented policy exception process.

The synchronized guide is owned by `uibcdf/molsyssuite`. It includes the
[reusable-tool ownership rules](MOLSYSSUITE_GUIDE.md#modular-reusable-tools)
and [working-instruction rules](MOLSYSSUITE_GUIDE.md#durable-working-instructions).
For work under `devguide/`, also read `devguide/AGENTS.md` and its local
reporting protocol. Keep repository-specific instructions below.

## Repository-specific instructions

Read `README.md`, `devguide/CHECKPOINT.md` and `devguide/IMPLEMENTATION_PLAN.md`
before implementation. Keep code, tests, documentation and commits in English.
Preserve both primary views and their independent acceptance; production chemical
editing is the final stage.

Read and follow the applicable
[canonical MolSysSuite guide](https://github.com/uibcdf/molsyssuite/blob/main/MOLSYSSUITE_GUIDE.md),
including its [modular reusable tools](https://github.com/uibcdf/molsyssuite/blob/main/MOLSYSSUITE_GUIDE.md#modular-reusable-tools)
and durable working-instruction rules. The local checkout is `../MolSysSuite`.
The published policy-v1.6.0 registers this primary, active, incubating scientific
component with the TypeScript-package capability. Engineering adoption and
remaining component artifact/profile acceptance are tracked in
`uibcdf/molsyssketcher#8` and `uibcdf/molsyssuite#199`. Read the local synchronized
guides; membership does not establish either primary view or public qualification.
Apply the common resource-aware rule before material work, with task-owned
bounded workloads and explicit missing protection; preserve shared prefixes.

## Active workspace and Git service

The maintainer resumed work on 2026-11-20 using the Forgejo clone in
`repos@MolI/molsyssketcher` and the `MolI_dev@3.14` Conda environment.
Read [the MolI Git operations guide](https://git.uibcdf.org/MolI/MolI-git/src/branch/main/MOLI_GIT_GUIDE.md)
(local source: `../MolI-git/MOLI_GIT_GUIDE.md`). Develop and push only to the
verified Forgejo origin; use its tracker for new internal work. Do not contact
GitHub, probe the suspended account or mirror changes there. Preserve historical
GitHub references and the recovery list in `devguide/ISSUE_TRACKING.md`.

## Resumed product work — 2026-11-23

The maintainer resumed implementation after the verified 2026-11-20 checkpoint
and legacy-clone retirement. Continue from `devguide/CHECKPOINT.md` and the living
plan. The separate GitHub access/mirroring pause remains in force.

## Development files and cleanup

Keep files meant for a Forgejo branch in the checkout. Store reusable test,
benchmark and qualification inputs that live outside Git under
`/fast_data_2/MolI/molsyssketcher/local_data/` on Ixtlilton. Use
`MOLI_DEV_DATA_ROOT` for the shared root on another authorized mount. Follow
[the workspace data register](devguide/WORKSPACE.md#shared-development-data-on-ixtlilton)
for provenance, hashes and consuming commands. Copy inputs into a run that
needs to modify them.

Keep regenerable, checkout-specific output only while useful. Use task-owned
scratch and managed cleanup for disposable environments and caches. Review
retained resources at the end of each task and remove them after their last
use. Follow the [cleanup procedure](devguide/WORKSPACE.md#temporary-development-resources).

## Implementation and checks

Use the pinned Node/npm tools, `npm ci`, `npm run check` and `npm run pack:check`.
Conda is the intended public distribution route; receive its actual artifact
profile before publication. Library versions, public tags and release titles
use exactly `X.Y.Z`, without prefixes or suffixes.
Tests import the built public module. Follow `devguide/reporting_protocol.md`
for owning issues and local test selectors. Update the ledger and checkpoint
together, distinguishing synthetic contract tests from provider, browser, Qt,
scientific and installed-package evidence.

The core is framework-independent TypeScript. Delegate chemical interpretation,
layout preparation and scientific calculations to their owners. Use exact
context references and mappings; retain original declarations and explicit
missing/unsupported states. Preserve accepted data on failed replacement.

Consult the local sources in `devguide/WORKSPACE.md`. Use PyUnitWizard,
ArgDigest, SMonitor and DepDigest at the corresponding Python boundaries.
When a public operation, provider or recording capability changes, follow
the [Recorda review](devguide/WORKSPACE.md#review-recorda-coverage).
Use pytest-receptor for pytest and gh-run-receptor for applicable Actions
inspection. Keep native TypeScript/browser tests and their exit statuses.

## Authorization

The maintainer authorized direct commits/pushes to this repository and issue
publication in UIBCDF repositories for this work. Obtain explicit permission
and confirmation before publishing an issue in a third-party repository.
Preserve unrelated work and shared environments. This authorization does not
authorize a package release or changes to another owner's repository.
