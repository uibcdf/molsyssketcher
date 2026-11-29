# Bounded interaction routing and pins

This I2.3 increment extends the [supplied SVG profile](INTERACTION_SVG_PROFILE.md).
MolSysSketcher owns visual placement and routing. It reuses the accepted molecular
scenes, native topology, browser measurements and atomic view publication; no
provider algorithm, chemistry preparation or quantity interpretation is added.

## Positions and exact context

`InteractionDiagramPin` identifies either a parent by `parentIndex` or an original
native observation by `occurrenceIndex`. `position: {x,y}` is the absolute panel
top-left in nonphysical drawing units. Coordinates must be finite and within
±8192; at most 16 distinct targets are accepted. The existing diagram/canvas
bounds also apply. Unknown/duplicate targets, extra fields and a pin on the
central ligand refuse. The central ligand retains its exact zero translation.
Other chemical scenes are translated as a whole: atoms, bond geometry, labels,
native constituent anchors and masks move together.

The pure scene builder takes an optional fourth argument containing the complete
pin list. It returns immutable `scene.pins` and `scene.routing` alongside the
existing scene. Supplying no pins retains the reproducible lane placements.

```javascript
const accepted = view.state.accepted;
const parent = accepted.scene.fragments.find(f => f.parentIndex === 1);
view.setLayoutPins([
  {kind: "parent", parentIndex: 1,
   position: {x: parent.box.x + 80, y: parent.box.y}}
], accepted.scene.generation);
// Empty pins deliberately restore the current document's automatic positions.
view.setLayoutPins([], view.state.accepted.scene.generation);
```

`setLayoutPins` replaces all pins synchronously and atomically. It requires the
exact current scene generation and a settled replacement; pending, stale and
disposed calls refuse. A failed layout leaves the document, scene, DOM,
selection and previous pins unchanged. A successful layout advances only the
scene generation, preserving document identity/generation and scientific data.
It retires old DOM events and clears native selection/focus; clearing an active
selection sends one null notification. Callback reentry retires the earlier
notification sequence. An SVG that owned keyboard focus retains it.

Replacement retains pins only for the same exact diagram ID, scientific page,
prepared molecules and composition. Object key order and parent-list order carry
no identity authority; parent indices do. Display labels and explicit summary
groups may change. A changed analysis/frame/page, parent context, depiction or
composition starts without old pins. This conservative compatibility test does
not infer correspondence across trajectories, new analyses or chemical edits.
Replaced titles may change automatic panel dimensions/positions; explicit pins
stay absolute or cause an atomic conflict refusal. Continuous positions for
unpinned nodes across different scientific snapshots remain pending.

## Initial connections and conflicts — 2026-11-15

The following describes the original obstacle baseline. The coordinated routing
section below supersedes its shared-path behavior; panel/pin contracts remain.

`rectilinear-obstacles@1` uses deterministic Manhattan A* on the grid formed by
panel obstacle edges and connection ports. Chemical/card bodies require a gap
of 28 drawing units. Routing obstacles include parent panels, observation cards
and summary chips, expanded by 10 units. Each row exits the left of its own card;
an anchor inside a participating parent enters through that parent's bottom.
Only those two terminal segments may traverse their owning panels. The shared
chemical-label mask remains active. Complete constituents and native images are
retained; no physical coordinate reconstruction occurs.

Conflicting bodies, obstructed ports, an anchor inside an unrelated panel or an
unsupported route refuse explicitly. Pins are never silently moved or discarded
to make a candidate fit. The finite diagram bounds limit the search inputs.
Routes can cross or share segments with other routes; crossings, edge separation,
minimum bends, chemical-bond crossings within the terminal parent, force solvers
and dense-interface readability are not optimized or qualified. Individual role
rows and keyboard targets retain access when lines overlap.

SVG figure metadata includes the full pins and routing declaration, in addition
to the original scientific context. It remains a figure receipt, not full native
analysis persistence/reopen. The separate [snapshot profile](INTERACTION_SNAPSHOT_PROFILE.md)
now receives the complete supplied diagram and explicit pins/detail for atomic
reopen. The local gallery supplies panel selection,
keyboard-accessible directional buttons (40 drawing units), visible conflict
feedback and explicit reset. Theme and summary changes preserve that gallery's
same-case pins. Drag gestures are not part of this increment.

## Initial receiving — 2026-11-15

Five added public-module Node controls cover all nine native cases, deterministic
obstacle avoidance, exact fragment translations, unsafe/conflicting pins,
CSS-scaled inspection and a synthetic eight-occurrence/48-role extent. The latter
is a presentation budget control, not a native detector result.

Browser controls receive atomic failure, retired events/generations, pending
replacement, conservative compatibility, reset after label changes, callback
reentry/disposal, independent instances, focus, gallery controls and export.
The nine real native cases are drawn in both automatic and pinned presentations:
52 DOM fragment drawings for the same 26 prepared parent fragments. The native
RDKit oracle receives their actual strokes and screen coordinates and refuses
missing/duplicate presentation IDs. The legacy 26-drawing artifact profile is
still readable explicitly. Native source/quantity controls retain their prior
scientific scope; pinning does not recalculate a result.

See the [local receipt](evidence/interaction_layout_20261115.json) for executed
counts, tool/source identities and delivery state. The existing CI jobs already
run these selectors and retain their browser evidence. At implementation time,
both connected GitHub and `gh api` returned HTTP 403, “Sorry. Your account was
suspended”; issue publication and exact-head hosted CI could not be received.
The receipt records the actual final commit/push disposition separately.

I2.3 remains partial: solver comparison, crossings/separation, broader stable
updates, dense/real-complex controls and accepted performance budgets remain.
Scientific quantities, richer grammar, filtering, full accessibility, Qt/3D,
production transport and actual Conda artifact receiving retain their own work.
Neither primary-view gate is complete; no public release is implied.

## Coordinated routes and inspection — 2026-11-23

The first `rectilinear-congestion@1` visual helper remained private behind
`buildInteractionDiagramScene` and `InteractionSvgView`. No external layout
engine, new dependency or scientific operation is introduced. Both diagram
modes use the same visual owner and unchanged native/provider boundaries.

Each participating parent receives separate bottom ports, ordered by anchor
coordinates and original incidence order. Ports occupy the panel width with
14-unit margins. The external path stays rectilinear; a terminal straight leader
inside its own parent joins the exact original anchor. That leader may be
diagonal and may cross bonds or other leaders. Complete chemical geometry,
constituents, opaque quantities and original native occurrences remain unchanged.

The router first computes complete independent obstacle paths using the new
ports. A shared grid adds 8-unit tracks outside expanded panel edges. Two
bounded A* passes consider forward and reverse incidence order, penalizing
shared/nearby path length, orthogonal contacts and bends. Incoming direction is
part of search state. Foreign panel interiors remain forbidden. The complete
independent candidate is always retained for comparison; a coordinated candidate
is accepted only with a strictly lower total quality score. This is a
deterministic heuristic, without a minimum-crossing or optimal-bend guarantee.

The shared grid is capped at 65536 nodes and each individual search at 4096
expanded states. There are at most two coordinated searches per incidence and
three whole-diagram candidates, including the independent baseline. A limited
search uses that incidence's already valid baseline route. An oversized grid
keeps the complete baseline. Limits never discard a role or observation. Invalid
panel geometry/ports still refuse atomically under the original contract.

Immutable `scene.routeQuality` and SVG metadata expose the following receipt:

| Field | Meaning |
| --- | --- |
| `scope` | `external-incidence-paths`; excludes row exits, parent gate/anchor leaders and all chemical strokes |
| `baseline`, `received` | Shared length, nearby length, crossings, total length, bends and score for independent and selected routes with the same separate ports |
| `status` | `clear`, `crowded` or `limited`; `clear` applies only to this external-path scope |
| `searchesLimited`, `candidates` | Number of limited incidence searches, and whole-diagram candidates considered |

All lengths are nonphysical drawing values. Nearby length is weighted by
`1 - gap/8` for distinct parallel paths less than 8 units apart. Crossings count
distinct orthogonal contact positions per route pair, including bends, except
convergence at both routes' endpoints. The score is `10*sharedLength +
2*nearbyLength + 64*crossings + 8*bends + 0.01*length`. Search costs use actual
edge length plus congestion/turn penalties; the final score compares whole
candidates. These diagnostics are presentation evidence, never scientific
measurements or a dense-readability qualification.

A crowded or limited scene adds a visible header and accessible description
directing readers to exact role rows. Selection/focus traces the complete
participant, observation or summary paths as well as constituent atoms. Traces
use the chemical-label mask and are removed from exported figures. Pointer
inspection chooses the nearest route centerline within six CSS pixels; exact
ties follow SVG paint order. Role rows and keyboard targets remain available
even at coincident paths. These finite controls do not establish full accessibility.

The public-module controls receive all nine native cases, independent geometric
trunk checks, distinct ports, nearest/tied CSS picks and synthetic scattered
eight-occurrence/48-role fallback. Browser controls receive full masked traces,
crowding notices, all 48 roles under search exhaustion and clean contextual
exports. Native DOM reconstruction receives the same 52 baseline/pinned chemical
drawings. Counts and identities belong to the
[current receipt](evidence/interaction_routing_20261123.json) and
[Forgejo #3](https://git.uibcdf.org/MolI/molsyssketcher/issues/3).

I2.3 remains partial. Residual crossings, parent-internal leader/bond overlap,
the dense presentation policy, solver comparison, broader stable updates and
real-complex/performance qualification remain pending. Both primary-view gates,
actual Conda publication and Qt/3D receiving retain their separate acceptance.

## Reversible parent detail and bounded refinement — 2026-11-23

[Forgejo #14](https://git.uibcdf.org/MolI/molsyssketcher/issues/14) receives the
next finite I2.3/I2.5 increment. The earlier congestion receipt above retains its
original source scope. Current `rectilinear-congestion@2` keeps the independent
baseline and the two coordinated passes, then tries at most four single-route
refinements against the other accepted paths. Highest-contribution paths are
considered first with deterministic ties. A refinement is accepted only if the
whole-scene score decreases and neither crossings nor shared length increases.
Search/grid bounds remain unchanged. Failed searches preserve the accepted
complete route and increment the limited-search count; no role is discarded.

`routeQuality.coordinated` retains the score/metrics before refinement;
`refinementAttempts` and `refinementsAccepted` record the actual bounded work.
There remain three full ordering candidates, plus up to four refinement trials.
This is a finite visual heuristic, not a minimum-crossing solver or accepted
whole-interface performance profile. External-path diagnostics continue to
exclude internal chemical leaders and bonds.

`InteractionDiagramPresentation` declares `collapsedParents`, a complete list of
explicit current parent indices. The scene builder accepts it as an optional
fifth argument; default empty detail preserves the original chemical display.
`scene.presentation` is immutable. Duplicate/unknown indices, getters, extra
fields and summarizing the fixed central ligand are refused.

```javascript
view.setPresentation({collapsedParents: [1]}, view.state.accepted.scene.generation);
view.setPresentation({collapsedParents: []}, view.state.accepted.scene.generation);
```

A summarized frame displays its supplied parent label, retained atom count and
number of whole native roles involving that parent. No residue, feature or
biological classification is inferred. Every observation and role row remains
visible. Full prepared chemical scenes, original native membership, source
contexts and quantities remain retained. Only chemical glyphs/atom anchors are
omitted from that parent; connections end at separate frame ports, outside the
summary text. Expansion restores the exact prepared chemistry.

`setPresentation` uses the same atomic publication boundary as pins: settled
replacement, exact current generation, retained document generation, immutable
pins, failed-candidate preservation, retired DOM events, cleared selection and
owned focus. A changed detail extent can conflict with existing pins; that
candidate refuses instead of moving or dropping them. Same-context replacement
retains detail and pins; changed scientific/depiction context resets both.

A `parent-summary` pick returns the exact parent index, source contexts, analysis,
frame and whole native memberships involving that parent. It introduces no
synthetic native observation or cross-model correspondence. Pointer and keyboard
selection reach these summaries; highlights outline hidden-detail frames and
trace complete selected roles without drawing hidden atom circles. SVG export
records the presentation alongside pins, routing and scientific context.

The gallery offers full/summarized detail, single-parent expansion and a separate
full-detail automatic-position reference. Summarizing is an explicit visual
choice: it can change or increase crossings and does not guarantee a smaller
canvas. Crowded/limited notices and role inspection remain available.

Three additional core controls receive exact reversible detail, invalid inputs,
pins, independent crossing counts and bounded refinement. Three browser controls
receive atomic/generation/lifecycle behavior, two-theme comparison and actual
pointer/keyboard summary selection in both modes. The native drawing oracle now
receives 78 drawings: all 26 prepared fragments in baseline, pinned and
summarized-then-restored presentations; 26/52 historical profiles remain readable.
The [current receipt](evidence/interaction_dense_20261123.json) retains actual
counts, metrics, runtime identities, figures and limitations.

I2.3 and I2.5 remain partial. Richer residue/feature presentation, real dense
complex/interface acceptance, solver comparison, broader stable updates and
accepted performance budgets remain pending. The next bounded priority is the
[Sabueso molecular handoff](SABUESO_HANDOFF.md), independently of those remaining
Interaction View requirements. Neither primary view, Qt/current-model 2D/3D or
public Conda publication is qualified by this increment.

## Destination-port order on dense source summaries

The matched trial used the two prepared barnase–barstar windows with 24 ordered
roles each. After the existing passes and refinement, the candidate tried one
additional order by destination x coordinate. It could replace the received
route only when the score decreased and crossings and shared length stayed at
or below the current counts.

| Host | Window offset | Crossings before → trial | Shared drawing length before → trial |
| --- | ---: | ---: | ---: |
| Chromium | 0 | 97 → 97 | 1257.54 → 1257.54 |
| Chromium | 8 | 80 → 78 | 324.19 → 260.12 |
| Sabueso Qt | 0 | 96 → 96 | 1472 → 1472 |
| Sabueso Qt | 8 | 67 → 67 | 454 → 454 |

Eight fresh-layout replacements per build and host reached a changed PNG
compositor frame. Chromium's median was 48.1 ms before and 46.4 ms in the
trial. Qt's median rose from 65.4 to 76.7 ms, and median DOM commit rose from
43.2 to 51.3 ms. The router retains the existing orders. Both builds passed
the trusted page, role, filter, export and reopen checks. Native readback
retained the exact page and quantities. The timings cover the bounded
development-host capture and leave physical-display budgets open.
[Measurements and trial patch](evidence/dense_destination_order_20261128.json) ·
[Forgejo #23](https://git.uibcdf.org/MolI/molsyssketcher/issues/23)

The two windows also received a trial that ranked the existing four refinements
by marginal crossing contribution, then by the current score and incidence
order. Chromium's first window rose from 97 to 99 crossings and from 1257.54
to 1273.54 units of shared path. Chromium's second window and both Qt windows
kept their crossing counts. The first Qt score rose even with the same crossing
count. Both builds passed the host controls and independently reopened all 48
native roles across the two windows. The existing refinement order stays in use.
[Crossing-priority comparison](evidence/dense_crossing_refinement_20261128.json)

## Observation column between source summaries

**Place observations between sources** is available for an interface with one
source summary on each side, no mediator or presentation group, and roles
whose constituents all belong to one parent. The host may check this with
`supportsSummaryLaneLayout` on the accepted diagram. The view accepts the
choice through `setPresentation` and its `observationLayout` field with value
`"between-source-summaries"`.

An unpinned scene places equal-width observation cards in a column and assigns
each role a port on the facing side of its exact parent. Port order follows the
native row positions. Separate rectilinear tracks carry each side's routes in
that order. The scene and the exported inspection report
`between-source-summaries@1` as the layout. Its route diagnostics measure the
single deterministic candidate, with zero refinement searches. An explicit
panel pin keeps the column and uses the bounded obstacle router from the actual
panel positions. Rejected collisions retain the last scene. Removing the pins
restores the ordered routes. Files and compatible adjacent pages retain the
layout choice. A saved presentation with only `collapsedParents` reads with
the original horizontal arrangement.

The two historical 1BRS windows receive zero external crossings and zero shared
external path with the column. The original layout has 97 and 80 crossings in
Chromium and 96 and 67 in Qt. Both hosts keep the 24 ordered roles per page,
trusted role and summary selection, the visual filter, the pin boundary and
the exact five native quantity columns through Save/Open and figure export.
The narrow corridor makes the drawing taller when all eight cards are shown.
The SVG zoom and role inspection remain available. Prepared fragments use the
established reversible chemical-detail controls.
[Forgejo #55](https://git.uibcdf.org/MolI/molsyssketcher/issues/55) ·
[Executed receipt](evidence/summary_lanes_20261128.json)

## Terminal connections inside chemical parents

The exact mapped 1BRS ionic figure exposes two contacts between the line linking a
native role to its anchor and the parent's painted chemistry. The negative role
crosses ASP D39's `bond:16`. The positive role passes within three drawing units
of ARG A83's `bond:7`.

For a terminal that approaches a painted bond or open covalent continuation,
the layout checks up to twelve single-bend paths between the existing port and
anchor. The selected path must touch fewer chemical marks, preserve every
previously clear mark and label mask, and add at most 35% to the direct length.
Scoring excludes the last seven drawing units around the intended anchor. A
terminal with no improvement keeps the direct path. The external routes and
their quality scores retain their existing definition. Source-summary and
collapsed parents reach their panel border as before.

In both Chromium and Sabueso Qt, independent SVG readback found the negative
crossing and the positive near contact in the baseline and neither after the
change. Readback compared the parent port, external polyline, role anchor,
chemical strokes and reopened scientific snapshot. A separate deterministic
public-module comparison retained all 24 roles and all routes in each of the
two historical dense 1BRS summary windows. Those historical windows contain
no prepared chemical strokes. I2.3 remains partial for wider dense layouts and
external congestion.

Compare the owner receiving exports with
`python -m devtools.check_ionic_terminal_routes BASELINE_EXPORT CANDIDATE_EXPORT`.
For timing, stage with `devtools/receive-frame-latency.mjs stage SITE
--ionic-reference INPUTS` and use `--scenario interaction --operations replace
--samples 12 --dense-profile control --fresh-layout` in each host. The profile
switches from the supplied evaluated-empty 1IEP page to the same mapped 1BRS
ionic figure in each build.

| Host | Median input to DOM commit, baseline → revised | Median input to changed PNG frame, baseline → revised |
| --- | --- | --- |
| Chromium | 18.70 → 19.50 ms | 35.50 → 31.25 ms |
| Sabueso Qt | 25.55 → 26.10 ms | 44.74 → 44.53 ms |

The twelve cold replacements per build and host retain one route digest within
each run. The timing distributions overlap. This scope covers captured frames
in the development hosts. Physical-display timing and accepted budgets remain
under [Forgejo #23](https://git.uibcdf.org/MolI/molsyssketcher/issues/23).

[Forgejo #53](https://git.uibcdf.org/MolI/molsyssketcher/issues/53) ·
[Executed host and geometry comparisons](evidence/ionic_terminal_routes_20261128.json)
