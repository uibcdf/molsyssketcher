# Current checkpoint

Updated: **2026-11-15**, America/Mexico_City. **Work is paused at the
maintainer's request until the GitHub account suspension is resolved.**

This is the authoritative restart summary. The [living plan](IMPLEMENTATION_PLAN.md)
owns task states; [resuming work](RESUMING.md) gives the dormant restart sequence.
Earlier milestone prose is preserved in the
[archived checkpoint](archive/checkpoint_before_pause_20261115.md) and original
dated receipts. Do not read an old milestone's pending list as current status.

## Pause and authorization

The maintainer requested a local handoff and explicitly prohibited attempting
to upload changes to `origin`. Stop implementation after preparing this
checkpoint. During the pause, do not push, fetch, pull, poll remote access,
inspect Actions through GitHub, publish issues/comments or otherwise interact
with the suspended GitHub account/origin. Do not test whether access has returned.
Wait for the maintainer to resume work after resolution.

Existing authorization for direct commits/pushes to this component and issue
publication in UIBCDF remains recorded; it does not override this pause.
Third-party issue publication still requires explicit permission/confirmation.
No package release, registry upload, sibling-source change or shared-environment
change is authorized by this checkpoint. Local documentation commits are allowed.

## Local Git state and delivery

These facts were read from local Git only; no remote was contacted for this handoff.

| Item | Recorded identity / disposition |
| --- | --- |
| Branch | `main` |
| Last implementation | `d23556979ae889d2d6d5de9cbd2637a27b5dab5a` — bounded interaction routing and panel pins |
| Head before this checkpoint | `38d13e70f0bff5e6c1e9fde2a60124302e6f36f9` — actual failed-delivery receipt |
| Cached `origin/main` | `a769a740acb27bb6306fb41ef0dfe5d6b20399df`; not refreshed, so not a claim about the current server |
| Unpublished work | Two commits before the pause handoff, plus the local commit containing this checkpoint; inspect local `git log` for the final list |
| Prior push attempt | Failed for `d235569` with exit 128/account suspended; occurred before the maintainer requested this handoff |
| Current delivery | Remains local. No push/access attempt is part of the pause handoff |

There was no uncommitted product work when checkpoint preparation began. All
product code/tests/fixtures are committed; this handoff changes documentation,
working instructions and retained evidence only. The commit containing this file
is its final identity. Preserve all local commits; do not reset/reclone to the
cached remote branch and lose the unpublished increment.

The last **previously observed** successful hosted run was
[43799616525, attempt 2](https://github.com/uibcdf/molsyssketcher/actions/runs/43799616525),
head `a769a74`: foundation, RDKit and source-built MolSysMT jobs all succeeded.
That result qualifies the earlier first composition, **not** local routing/pins.
Issue publication, exact-head hosted CI and artifact inspection for `d235569`
remain unreceived. This handoff does not recheck any remote issue or run status.

## Product decisions and actual readiness

MolSysSketcher has two equally important primary capabilities: Molecular View
and Interaction View. Interface-centered diagrams do not require a central
ligand. Original TypeScript scenes/rendering are framework-independent; chemistry,
depiction preparation and scientific calculations belong to supported providers.
Presentation editing belongs to exploration; production chemical editing is last.

MIT is selected. Conda is the intended public distribution route. Own versions,
tags and release titles use exactly `X.Y.Z`; private `0.0.0` is a development
placeholder. The private ESM package ships declarations and no runtime dependencies.
No public package, qualified platform, production provider service or Qt/3D host
integration exists. Formal MolSysSuite admission remains pending.

The ledger has **69 microsteps: 7 done, 29 partial and 33 todo**. No task is
currently active; pausing work does not change a partial task into blocked/done.
Completed items are P0.1/P0.2/P0.3/P0.5/P0.7/P0.8 and the bounded P2.5 experiment.
No G-M/G-I/G-J/G-R/G-E delivery gate is complete.

| Area | Implemented finite scope | Remaining acceptance |
| --- | --- | --- |
| Shared foundation | Immutable supplied documents, exact owner/context/maps, atomic acceptance, bounded one-running/newest-queued replacement, retired/disposed guards | Full operation matrices, production provider/transport, host/artifact qualification and admission |
| Molecular View | Own measured SVG, chemical label masks, native drawings, pointer/keyboard selection, hover, bounded pan/zoom/fit/resize, contextual SVG export and owned disposal | Crowded chemistry, scientific layers, full accessibility, broader scientific/consumer/Qt receiving |
| Interaction source/topology | Native ionic, pi-pi, Baker-Hubbard H-bond and exact one/two-water pages; compound roles, repeated mediators, grouping, coverage, PBC images and explicit native/parent bindings | Real complexes/interfaces, more methods/coverage, live parent invalidation and production adapters |
| Interaction diagrams | Both modes, complete mapped fixed fragments, native role/observation/summary inspection, atomic view lifecycle, export; obstacle routes, exact panel pins and conservative compatible retention | Crossings/shared-route separation, dense policy, richer grammar, filtering/navigation/accessibility and real complex/host qualification |
| Editor | Unshipped P2.5 typed edit/undo feasibility with native validation and browser restoration | Production chemical editing remains P6 |
| Delivery | Offline packed consumer plus draft Conda prefix layout/relocation | Actual Conda archive/build/solve/install, public channel, suite admission and real consumer/Qt/3D |

Physical records are verified with PyUnitWizard in Python and retained opaquely
in TypeScript. A supported browser field/unit/seal reader is still tracked in
PyUnitWizard #159. Do not implement a private quantity decoder or interpret
schematic connection lengths as physical distances.

## Last completed increment: I2.3, still partial

`InteractionSvgView.setLayoutPins(pins, expectedSceneGeneration)` and the scene
builder's optional fourth argument accept whole parent/observation panel pins.
Their absolute top-left positions use nonphysical drawing units; they never edit
chemical coordinates. Ligand focus stays at exact zero translation. Conflicting
positions refuse atomically, preserving document, selection, DOM and old pins.
Layout advances scene generation independently of document generation and retires
old events. Pins survive only an exact scientific-page/depiction/composition match;
display titles and explicit summary groups may change.

`rectilinear-obstacles@1` routes around foreign parent/card/summary panels with
10-unit clearance and 28-unit body separation. Only terminal segments enter their
own card/participating parent. Routes may still cross/share segments; individual
role rows/keyboard targets preserve access. Source quantities and PBC images are
unchanged. The gallery supplies directional panel movement, conflict feedback,
reset, theme and summary controls. There is no drag gesture implementation.

Bounds remain 8 parents, 128 depicted atoms, 8 occurrences, 48 incidences and a
16384-unit canvas per axis; at most 16 pins with coordinates within ±8192.
These are finite refusal bounds, not accepted dense-interface/performance budgets.
See the [layout contract](INTERACTION_LAYOUT_PROFILE.md) and its
[implementation receipt](evidence/interaction_layout_20261115.json).

## Validation received before the pause

These are executed results for the implementation, not new runs during this
documentation handoff. Earlier receipt counts remain dated historical evidence.

| Boundary | Latest recorded result | Evidence |
| --- | --- | --- |
| Core Node / internal experiment | 65 + 6 pass; version, strict types, format and ledger checks pass | [Layout receipt](evidence/interaction_layout_20261115.json) |
| Native MolSysMT adapter | 41 pass with pytest-receptor, including fresh Python-to-built-Node transfer and nondefault unit policy | [Layout receipt](evidence/interaction_layout_20261115.json) |
| Browser | 28 pass in Chrome 157.0.8103.38; strengthened atomic control also passed separately | [Retained evidence](evidence/pause_20261115/README.md) |
| Interaction drawings | Nine native cases, 26 prepared fragments, automatic and pinned presentations: 52 actual DOM drawings received by RDKit | [Retained evidence](evidence/pause_20261115/README.md) |
| Molecular drawings | 12 drawings + 4 reflection/stereo controls received by RDKit | [Retained evidence](evidence/pause_20261115/README.md) |
| Prior RDKit preparation/editor Python | 44 pass at the earlier editor increment; not rerun for routing/pins | [Editor receipt](evidence/editor_experiment_20261115.json) |
| Independent packed consumer | 39 files, offline imports and readonly declarations pass | [Layout receipt](evidence/interaction_layout_20261115.json) |
| Draft Conda resources / examples | 39-file prefix layout, relocation/imports and supplied examples pass; no Conda archive built | [Layout receipt](evidence/interaction_layout_20261115.json) |

The recorded tarball hash belongs to the pre-pause implementation build. Editing
the shipped README changes later tarball bytes; do not attribute that old hash
to a newly packed checkpoint artifact. No full code suite is needed for this
documentation-only handoff. Its actual documentation/archive checks are recorded
in the [pause manifest](evidence/pause_20261115/manifest.json).

## Environment, retained data and code map

Node 24.22.1, npm 11.19.1, TypeScript 5.9.3, Prettier 3.6.2 and Playwright 1.57.0
are pinned. Local Python was 3.14.10; support libraries are controlled editables.
The [workspace map](WORKSPACE.md) records all maintainer-provided sibling/reference
sources. Preserve those sources and the shared environment.

Local MolSysMT source was clean at `6deb0200cd7e384128eded46caaf751a57e65bc6`,
but its pre-existing native/runtime stamp was `0.23.0+904.gff25f1202`. These are
different observations: do not restamp or infer the native binary from source HEAD.
The prior CI built that pinned source freshly and reported
`0.23.0+1002.g6deb0200c`. Exact binary hashes, SDK versions and origins are retained
in the [layout receipt](evidence/interaction_layout_20261115.json) and preserved
prior CI `origin.json`. Native CI is pinned to Ubuntu 24.04; local Chromium/browser
success does not establish Qt or a public OS support profile.

Both relevant evidence sets have been copied from temporary locations into
versioned local ZIPs with entry sizes and SHA256 hashes in the pause manifest.
They do not require `/tmp` or unexpired GitHub artifacts. The source corpora stay
under `tests/data/`; runtime/package payloads exclude the guide and evidence.

| Work | Main locations |
| --- | --- |
| Public API / immutable documents | `src/index.ts`, `src/types.ts`, `src/documents.ts`, `src/controller.ts` |
| Molecular scene / SVG / navigation | `src/scene.ts`, `src/svg.ts`, `src/view.ts`, `src/viewport.ts` |
| Native receiving / topology | `src/interaction-page.ts`, `src/interaction-topology.ts` |
| Diagram input / routing / view | `src/interaction-diagram.ts`, `src/interaction-layout.ts`, `src/interaction-scene.ts`, `src/interaction-svg.ts`, `src/interaction-view.ts` |
| Source-development adapters | `devtools/rdkit_adapter/`, `devtools/molsysmt_adapter/`; unshipped |
| Focused controls | `tests/interaction-layout.test.mjs`, `tests/interaction-diagram.test.mjs`, `tests/browser/interactions.browser.mjs` |
| Native drawing checks | `devtools/check_svg_chemistry.py`, `devtools/check_interaction_svg.py` |
| Demo / draft packaging | `examples/interaction-gallery.html`, `devtools/check-package.mjs`, `devtools/conda-build/` |

## Pending coordination and next work, after resumption

Last-known issue states below were received before suspension and are not
rechecked here. Component #10 closed the first composition; the local I2.3
increment has no published owning issue yet. Publish its scoped receipt and
update component #6 (Sabueso consumer) once resumed/access is restored. Keep #6
open for its real consumer/host journey. Component #8 and suite #199 own admission
and TypeScript/generic-resource governance. Sabueso #154 owns its source/Back
journey; MolSysViewer #368 owns supported current-model 3D work. PyUnitWizard #159
owns the supported browser quantity route. No provider source change is queued.

First reconcile the unpublished commits and receive exact-head CI/artifacts,
using the [restart sequence](RESUMING.md). The recommended next implementation
slice remains **I2.3 route separation/crossing controls and explicit dense policy**,
preserving exact pins, fixed chemical geometry, roles, mappings and atomic failure.
Use both diagram modes and actual browser/native drawing controls. Broader
continuity, force-solver comparison and measured budgets remain visible pending.

After that, continue finite scientific/accessibility/inspection controls, real
complex/interface corpora, native figure persistence/reopen and actual host/Qt/3D
receiving. Keep independent primary-view gates and production editing last.
No new implementation starts as part of this pause checkpoint.
