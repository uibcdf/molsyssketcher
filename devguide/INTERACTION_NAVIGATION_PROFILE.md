# Interaction camera navigation

The bounded I2.6 navigation profile is owned by
[Forgejo #16](https://git.uibcdf.org/MolI/molsyssketcher/issues/16).
Both diagram modes share the existing pure viewport operations and a private SVG
input/lifetime adapter with Molecular View. No chemical interpretation, native
calculation, layout solver or external dependency is added.

```javascript
const view = createInteractionSvgView(mount, { instanceId: "diagram" });
await view.replace(suppliedDiagram);
view.zoomBy(1.5);                       // Relative to fitted bounds.
view.zoomBy(1.25, { x: 400, y: 300 });   // Anchor in client CSS pixels.
view.panBy(30, -15);                    // Move the drawing in CSS pixels.
view.fit();
console.log(view.state.viewport);       // Immutable { zoom, center }.
```

`viewport` is null before acceptance and after disposal. Navigation refuses
without an accepted live drawing. Zoom stays positive in `[0.25, 8]`; the camera
center stays within four fitted widths/heights of the scene center. Public pan
increments are finite and at most 16384 CSS pixels per axis. These are drawing
bounds, not physical distances or accepted performance budgets. Anchored zoom
uses the actual SVG screen transform; pan converts CSS displacement through its
inverse. The existing immutable pure `ViewportState` and `VIEWPORT_LIMITS` own
these rules.

## Locate the active selection

On an accepted view, `view.locateSelection()` brings the current target into
view. A legible small drawing stays fully visible. Larger drawings center
on the target within the zoom limits. A participant uses the observation
card so the title and adjacent roles remain together. The solid outline
identifies its exact row. Groups and source summaries use their own boxes.
For a molecular pick the camera frames the rendered atom marks. An empty
selection or hidden drawing returns `null`.

The method returns a one-use function that restores the original camera.
It returns `false` after use, scene replacement or disposal. A host can keep
the first return action across several locate calls. Drop the reference
when the scene changes. Neither operation changes the selection or filter.
The complete figure uses the full drawing. A viewport export continues to
honor the current camera.

Both HTML inspectors accept an optional `onLocate` callback. The
[workspace](WORKSPACE_DESIGN.md#locate-a-selection) uses it to show the
selected identity and manage the return button. The inspector enables
**Locate selection** for an active pick, independently of the search results.

## Input and ownership

A primary unmodified pointer drags after four CSS pixels. Pointer capture keeps
the gesture owned outside the surface. Drag completion suppresses its synthetic
click; ordinary clicks still inspect native roles and exact chemical targets.
Lost capture, pointer cancellation, blur, explicit/observed resize, scene
replacement and disposal cancel owned input. Old roots cannot navigate a new
scene; independent instances keep their own camera, capture, listeners and
resize observer.

Unmodified wheel zooms at the cursor, including pixel/line/page delta modes.
`+`/`=` and `-` zoom; `Home`/`0` fit; W/A/S/D pan. Arrow keys and Enter retain
native observation/role/summary focus and selection. Modified application/browser
shortcuts remain untouched; Shift is accepted only for `+`. Pinch/multitouch and
broader accessible navigation remain pending.

On an accepted view, `setPointerNavigation("disabled")` leaves wheel and touch
scrolling to the host and keeps the camera fixed during pointer drags.
`"primary"` supplies the default wheel zoom and primary-button panning.
`"primary-and-secondary"` also assigns the right mouse button to panning and
reserves its unmodified context gesture over that drawing. The mode belongs
to the view and carries across its scene replacements. It controls pointer
gestures independently of picking, keyboard navigation and the camera API.

The two-view workspace opens each figure with its **Explore drawing** toggle
closed. The wheel scrolls the page in this state. Open a figure's lock to
zoom with the wheel and pan by dragging. Closing it keeps that figure's
camera and selection. A refused file preserves both toggles. An accepted
workspace or Undo opens its figures with their locks closed.
[Forgejo #59](https://git.uibcdf.org/MolI/molsyssketcher/issues/59)

Camera changes preserve the accepted scientific document, prepared chemistry,
complete native roles, pins/detail, selection and document/scene generations.
They change only the root viewBox and ephemeral camera. Failed replacement
preserves that camera too. Successful document/snapshot replacement or
pin/detail relayout fits the newly published bounds and retires its old input.
Resize preserves the camera while cancelling a gesture. The
[snapshot schema](INTERACTION_SNAPSHOT_PROFILE.md) continues to exclude camera,
theme and host viewport state; reopening fits the saved scientific/layout data.

SVG export retains the current crop and viewport camera alongside the existing
scientific/layout context. Selection/focus indicators and transient input styles
are excluded. Source quantities remain opaque and keep their original units.
Nothing about a moved schematic is promoted to a physical measurement or a new
2D/3D correspondence.

## Receiving and reproduction

The gallery supplies **Fit diagram**, **Zoom in** and **Zoom out**, alongside
native inspection and Save/Open. A public-module control receives exact native
picking through camera transforms for all nine mapped sources. Four added browser
controls receive APIs, wheel/drag, keyboard, scaling, resize/capture cancellation,
retired roots, failed replacement, independent disposal, export and gallery
controls. The complete molecular browser selector receives the shared adapter's
existing navigation/hover contract. Native RDKit receives twelve molecular DOM
drawings plus reflection controls and 104 interaction drawings, including a
zoomed/panned reopen.

Both developer examples use the same staged asset/manifest/server and Qt
receiving operations. The existing Sabueso Qt window, CDP driver and owned-process
launcher are reused without editing that checkout:

```bash
npm run build
node devtools/stage-interaction-example.mjs /tmp/new-interaction-site
node devtools/receive-interaction-example-qt.mjs /tmp/new-interaction-site ../sabueso /tmp/new-interaction-qt
python -m devtools.check_interaction_svg /tmp/new-interaction-qt/drawings.json qt-navigation
```

Use new output directories and the resource-bounded provisioned environment.
Staging externalizes the gallery module to satisfy the private server's CSP;
script policy is not relaxed. The authenticated loopback server is developer
receiving, not production application transport or an installed companion.
Current BTS receiving uses the existing source-linked example and its original
preparation boundary. The [receipt](evidence/interaction_navigation_20261124.json)
records actual source/asset/runtime identities, counts, resources and limits.

These are finite source-development Chromium and Linux/Xvfb/QWebEngine profiles.
They do not establish all OS/browser support, actual interaction-complex Card
integration, current-model 3D, researcher acceptance or public Conda delivery.
The [separate consumer BTS receiving](SABUESO_HANDOFF.md) retains its pinned
provider artifact and exact consumer commit; it is not relabeled as a run of this
new navigation source. I2.6/P4.2 remain partial with filtering, broader usability,
composition, scientific and host qualification pending.
