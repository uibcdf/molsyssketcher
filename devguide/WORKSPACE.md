# Local source and tool map

The active workspace since 2026-11-20 is `repos@MolI/molsyssketcher`, using the
maintainer-selected `MolI_dev@3.14` environment. The old
`../../repos@uibcdf/molsyssketcher` clone was an integration input. It was
verified redundant and removed on 2026-11-20; it is no longer a development or
recovery dependency. Relative paths below start at this repository root. These
are development sources, not implicit runtime dependencies or supported public
installation routes.

| Local source | Use |
| --- | --- |
| `../MolI-git` | Canonical Forgejo operations, internal destinations and account-recovery procedure |
| `../molsysmt` | Molecular interoperability, supported chemistry and owner-native interaction results |
| `../molsysviewer` | Separate 3D view, current-model correspondence and host integration |
| `$HOME/repos@others/rdkit` | Chemical provider and prepared-depiction reference |
| `$HOME/repos@others/smilesDrawer` | Molecular drawing, typography and geometry reference |
| `$HOME/repos@others/ketcher` | Editing, document and interaction reference |
| `$HOME/repos@others/molstar` | 3D/scientific interaction implementation reference |
| `../pharmacophoremt` | Pharmacophore definitions, hypotheses and quantities |
| `../bindingmt` | Binding-specific analysis and characterization |
| `../topomt` | Pocket/topography and physical projection context |
| `../peptidemt` | Peptide-specific chemical/detail workflows |
| `../MolSysSuite` | Canonical governance, admission, reusable tooling and guide synchronization |

At the dated source review, the local RDKit, SmilesDrawer and Ketcher heads
matched its recorded commits. These sibling states were not freshly audited for
the pause handoff. Inspect actual local state before a new experiment after
resumption; do not change siblings/shared environments for checkpoint upkeep.
No third-party implementation was copied into this first increment.

## Required support boundaries

The maintainer requires using the supported libraries where their boundary
exists. Read their canonical `standards/*_GUIDE.md` before integration:

- `../pyunitwizard`: physical quantity validation, conversion and interchange;
- `../argdigest`: Python public argument contracts and normalization;
- `../smonitor`: structured diagnostics and preservation of application policy;
- `../depdigest`: selected optional dependencies and lazy loading;
- `../pytest-receptor`: `python -m pytest --receptor=llm` locally and the CI
  profile for hosted pytest;
- `../gh-run-receptor`: applicable first Actions inspection with native evidence
  fallback when information is incomplete.

The shipped web foundation is TypeScript. The separate RDKit source-development
adapter now uses ArgDigest, DepDigest and SMonitor plus pytest-receptor; local
controlled source versions and hosted installed SDK receiving are recorded
separately. The native MolSysMT source boundary now uses public PyUnitWizard
records with explicit Python field/unit verification and nondefault host-policy
controls. Drawing coordinates remain nonphysical and need no quantity conversion.
TypeScript retains physical records opaquely. The documented trusted Python host
route verifies candidate pages on Open under PyUnitWizard #82. No manufactured Python distribution or extra web runtime
dependency is introduced. Native Node/browser tests retain their selected tools.
See the [checkpoint](CHECKPOINT.md) for exact source/runtime/native-build identities.

Preserve sibling checkouts, shared environments and human work. Consult owning
instructions and supported APIs before proposing a provider change. Record exact
versions and source/artifact scope for each executed integration experiment.

## Environment and local dependency continuity

Tool sessions may inherit the old Conda prefix despite the caller's shell.
Activate `MolI_dev@3.14` explicitly and verify `sys.prefix`, interpreter/tool
versions and actual scientific/support import origins. Do not replace a shared
environment or copy its native binaries into this clone. This ESM component has
no Python distribution/import facade; `src/` builds to `dist/` and uses the
repository-local npm dependencies. The 705 dependency entries copied from the
legacy clone match the identical npm lock and were individually verified.
Regenerate `dist/` and `.experiment/`; exclude old bytecode and test/lint caches.
Details are recorded in the [migration receipt](evidence/forgejo_integration_20261120.json).

## Pause closure and retired clone

The [retirement audit](evidence/legacy_clone_retirement_20261120.json) verifies
all 494 old Git objects in a fresh independent Forgejo readback, the 705 copied
dependency entries and the absence of active links/editables into the old project.
The old directory and its dispensable caches were removed. Historical absolute
paths in original receipts remain provenance; do not rewrite them or treat them
as current import dependencies. The active `.git/objects` store is preserved.
The old Conda environment is no longer a development requirement; neither prefix
was deleted or altered in that task. Product work has resumed; the current
checkpoint owns its implementation and executed receiving state.
