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

## Connections and conflicts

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
analysis persistence/reopen. The local gallery supplies panel selection,
keyboard-accessible directional buttons (40 drawing units), visible conflict
feedback and explicit reset. Theme and summary changes preserve that gallery's
same-case pins. Drag gestures are not part of this increment.

## Executed receiving and remaining work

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
