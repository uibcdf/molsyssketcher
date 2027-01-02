# Reading molecules and interactions

Development sequence · 2026-12-28 · [Forgejo #80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80)

**5 of 6 steps done.** The [live workspace](WORKSPACE_DESIGN.md#read-a-contact)
shows the selected contact, groups the controls by task and adds a
[local view of an atom](WORKSPACE_DESIGN.md#inspect-an-atom) beside its
identity and properties. Readers can [compare hydrogen bonds](WORKSPACE_DESIGN.md#compare-hydrogen-bonds)
and [switch legs on a water bridge](WORKSPACE_DESIGN.md#follow-a-water-bridge).
[R5](#r5-in-the-library-and-hosts) checked independent embedding and
scientific output. [R6](#unguided-review) awaits readers.
Keep the editor at its [accepted scope](EDITOR.md).

[Visual study and alternatives](pending_proposals/reading_workspace.md) ·
[Downloadable HTML](evidence/reading_20261228/study.html) ·
[Measured limits](evidence/reading_20261228/receipt.json)

![The live 1IEP workspace with occurrence 3 and its acceptor selected](evidence/detail_20261228/1iep.png)

The study answers a layout question with fixed examples. The six steps
below concern the application and library. They have no assigned version.
W14 on the [earlier candidate](WORKSPACE_DESIGN.md#review-on-nauta)
and S16 on [reopened sessions](RESUMING.md#prepare-the-system-session-review)
remain separate maintainer decisions.

## Implementation order

| Step | State | Change | Evidence needed |
| --- | --- | --- | --- |
| R1 | done | Show the selected contact beside the existing drawing. | [Chromium and staged Qt](#r1-in-the-live-workspace) switched 3 → 4 → 3 by pointer and keyboard, displayed the acceptor, parent, H ··· A distance, unit and verification state, visited STI from BTS, resolved OD1 by index and ID and refused a replacement with both views intact. |
| R2 | done | Reorganize the host around the drawings. Move controls into the task that uses them. | [Chromium and staged Qt](#r2-in-the-live-workspace) repeated R1, opened each view independently, retained the cameras and keyboard focus across layout changes, rejected incorrect files and reopened a draft in fresh processes. |
| R3 | done | Improve molecular reading at fit. | [Chromium and staged Qt](#r3-in-the-live-workspace) checked mapped, isotopic, charged and stereo atoms, the BTS note and mass, the explicit H atoms of STI, both open fragments, crowded structures and keyed fallbacks. |
| R4 | done | Offer a row comparison for two-sided source summaries and a leg selector for a water bridge. Keep the full diagram available. | [Chromium and staged Qt](#r4-in-the-live-workspace) checked all 16 historical occurrences, reversed donors, pages and filters, six water roles, ten values, the shared oxygen and both isotope labels. Locating and restoring the original diagram preserved the filter, pins and exports. |
| R5 | done | Exercise embedding and scientific output without requiring the application layout. | [Independent instances](#r5-in-the-library-and-hosts) survived remount and late replies. The two application hosts preserved the records, table scope and 3D links. Sabueso received its pinned Card again. |
| R6 | todo | Compare the current baseline and a named candidate on fresh tasks. | Record each first answer, assistance, misinterpretation and recovery. Include a new owner-backed case selected before tuning. Decide which changes to keep on the evidence of each view separately. |

R3 and R4 share the selection behavior established in R1. Run the
relevant R5 controls with each increment.
R6 is the human review of this proposal. Technical work can proceed
while screen reviews are deferred.

## Returning from an atom to a contact

The [workspace walkthrough](WORKSPACE_DESIGN.md#read-a-contact) and
[round-trip checks](reporting_protocol.md#verify-the-contact-round-trip)
extend R1, R2 and R3. In 1IEP, the starting shortcut puts the role
picker in view for both input methods. Following an acceptor moves
focus to its matching role beside the drawing. Returning to that
reading preserves both picks and the filter. A separate return
restores a pinned molecular reference. The [technical receipt](evidence/contact_round_trip_20270101.json)
compares the 0.3.0 source with the new controls.

Both hosts went from 18 to 7 key presses from the focused shortcut
through occurrence 3, STI N atom:4 and back to the measurement.
At 390 CSS pixels the page still moves between the two drawings.
The receiver measures automation time and page positions, with
one run per condition. It cannot establish how quickly a reader
understands the evidence. Keep R6 and the reader audit under #85
on their own inputs and record first answers before giving help.

## R1 in the live workspace

[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace) ·
[Linux receipt](evidence/contact_20261228/receipt.json) ·
[Ionic 1BRS at 1024](evidence/contact_20261228/1brs.png)

The host now presents one active role from the visible scene. The
selector, diagram and searchable inspector agree on the visual ID.
Following a role remains explicit. The contact and inspector table use
the same visible observation from `view.inspect()`, including the full
value and unit. Changing a filter or replacing a scene retires the
old options and member actions. The helper in
[`workspace-contact.mjs`](../examples/workspace-contact.mjs) owns no
scientific document or independent subscription.

At 768 CSS pixels high, these are the vertical bounds of the reading
including coverage and verification, measured from the top of the page
with both views visible. Each role selector uses 14 CSS px and the
primary value uses 14.4 CSS px at the default font size.

| Width | STI acceptor in Chromium and Qt | ASP group in Chromium | ASP group in Qt |
| ---: | ---: | ---: | ---: |
| 1366 | 267–370 | 267–408 | 267–408 |
| 1140 | 275–377 | 275–436 | 275–436 |
| 1139 | 275–377 | 275–436 | 275–436 |
| 1024 | 290–429 | 290–451 | 275–436 |

The molecular drawing and selected interaction outline fit in these
viewports. At 390 the views stack. Scrolling to the interaction pane
brings the whole reading into view even with the root font enlarged
to 150%. At that size the ionic outline is further down the page.
The fitted diagram still has small embedded labels. The larger text
is in the host, outside the SVG. [R3](#r3-in-the-live-workspace)
later added the molecular detail and label placement.

## R2 in the live workspace

[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace) ·
[Linux receipt](evidence/controls_20261228/receipt.json) ·
[Layout menu](evidence/controls_20261228/layout.png) ·
[Editing ethanol](evidence/controls_20261228/editing.png)

The R2 build had **Open JSON** and **Open draft** in the header.
The [current workspace](#one-picker-for-saved-json) combines these actions.
An edited pair offered **Save workspace (sources only)** and
**Save draft**. The [current labels](#choosing-a-file-to-save-or-share)
identify the contents of each draft. A browser download request leaves the edits protected.
A standalone Qt save clears the warning after the write succeeds.
The editor groups history, atoms, bonds and
validation below the original molecule.

**Examples**, **Export SVG** and **Layout** opened over the page. At 1366
and at 390 with 150% root text, the first Tab reached the appropriate
control. Escape closed the menu and restored focus to its button.
The contact position, selection and cameras stayed fixed. A short file
refusal during the visit from BTS to STI also kept the diagram at the
same document coordinates in Chromium and Sabueso Qt.

The starting page and **Examples** now use the comparisons present in
the staged snapshots. Previously, a site built without Python from the
full gallery offered 1BRS but had no matching menu entry. Chromium opened
every shortcut in the full, partial and basic galleries and compared
both views with the corresponding source pair.

After reopening the draft and the saved pair, the four exported figures
matched the source identities, memberships and readings. Chromium and Qt
produced the same titles, descriptions and labels. Figure bounds and
the interaction routing scores differed. The [receipt](evidence/controls_20261228/receipt.json)
records these differences separately.

The automated Linux runs passed 853 checks across the recorded
journeys, including repeats in different hosts. Each host also reopened
five sessions written by the other. The independent readback checked
the accepted temporal sample, seven interaction figures, two molecular
figures and a separate draft with Pint under nm/ps and pm/fs.

At a height of 768 CSS px, both application hosts used a 50 px header
at the four desktop widths below. The fitted interaction diagram gained
52 px in height, from 333 to 385. Compare these contact bounds with
[R1](#r1-in-the-live-workspace).

| Width | STI acceptor in Chromium and Qt | ASP group in Chromium | ASP group in Qt |
| ---: | ---: | ---: | ---: |
| 1366 | 197–300 | 197–338 | 197–338 |
| 1140 | 188–291 | 188–349 | 188–349 |
| 1139 | 188–291 | 188–349 | 188–349 |
| 1024 | 203–342 | 203–364 | 188–349 |

At 390 the header wraps and scrolls away with the page. Reaching the
whole drawing still requires vertical scrolling with enlarged text.
These checks cover the working controls. R6 will test whether readers
can find the answers without guidance.

## R3 in the live workspace

The [author note controls](WORKSPACE_DESIGN.md#annotate-a-contact) let
readers distinguish a comment on a role from the measurement itself.
The [technical receipt](evidence/contact_notes_20270101.json) covers
the two staged hosts. Keep the R6 comparison files fixed.

The [contact list](WORKSPACE_DESIGN.md#find-and-share-a-contact) lets
readers find a participant by identity and inspect a hidden role. The
[printed key](INTERACTION_INSPECTION_PROFILE.md#visible-participants)
links each visible occurrence to its ordered atoms. Use the [technical run](evidence/contact_list_20270101.json)
for the current development workspace. The R6 files stay fixed.

The [property and annotation controls](WORKSPACE_DESIGN.md#annotate-a-molecular-figure)
extend R3 and R5 on development sources. The [technical receipt](evidence/molecular_figures_20261231.json)
separates the table, the marked source and the chemical draft.
Keep these controls outside the frozen R6 comparison.

[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace) ·
[Linux receipt](evidence/detail_20261228/receipt.json) ·
[BTS before](evidence/detail_20261228/bts-before.png) ·
[BTS after](evidence/detail_20261228/bts-after.png) ·
[STI at 1366](evidence/detail_20261228/1iep.png)

At 1366 × 768 in Chromium the BTS note went from crossing both strokes
of `bond:0` to clearing the ring. It stayed anchored to `atom:0`.
The entire accepted scenes, including masks, bonds and coordinates,
matched R2 for BTS, STI and both ionic 1BRS fragments. The BTS mass
still reads 12.01100 dalton. The shared [placement function](MOLECULAR_SVG_PROFILE.md#anchored-annotations-and-calibrated-scales)
reserves space around chemical labels and strokes. When ten notes competed
for the same carbon, two fit in the drawing. Both hosts gave the other
eight a Locate button and printed each atom ID and note in the figure
legend.
The workspace reuses the live SVG layers for the local view. Selecting a
number in the key follows one visible occurrence to its exact atom.
Filtering out occurrence 3 retired its action. The ionic 1BRS group
retained the member list and both fragments kept their two boundary bars.

The table gives the nominal font size of the selected STI nitrogen
after the SVG transforms, in CSS pixels. Each viewport was 768 px high.
The 390 px results also held with the root font enlarged to 150%.

| Width | Chromium fit | Chromium detail | Qt fit | Qt detail |
| ---: | ---: | ---: | ---: | ---: |
| 1366 | 12.25 | 28.80 | 12.10 | 28.80 |
| 1140 | 10.19 | 28.80 | 10.04 | 28.80 |
| 1139 | 10.18 | 28.80 | 10.03 | 28.80 |
| 1024 | 9.07 | 28.80 | 8.91 | 28.80 |
| 390 | 7.69 | 26.29 | 7.33 | 25.03 |

This second scale helps on dense drawings. In the small ASP fragment
at 1366 the full OD1 label already measured 39.86 px in Chromium and
39.37 px in Qt, above the 28.80 px in the detail. On narrow displays the
panels still stack. A reader can scroll between them.

The detail journey passed 46 checks in Chromium and 48 in staged Qt.
Actual pointer input selected STI hydrogen `atom:37`, its charged
nitrogen, both oxygens of the mapped SMILES and a carbon sharing map
7. The independent RDKit controls covered a ring with six hydroxyl
groups, polyphosphate, charged branches, a salt, carbon-13 and a
tetrahedral assignment. Selection and presentation changes preserved
the molecular geometry. The STI pair saved before and after selecting
both occurrences was byte-identical across selections and hosts.

The full set of workspace journeys passed 656 checks on one staged site,
including host repeats. Independent readback checked the native pages in
nm/ps and pm/fs and compared both complete figures before and after
locating a selection. These are technical checks. R6 still needs
first answers from readers.

## R4 in the live workspace

[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace) ·
[Linux receipt](evidence/comparison_20261228/receipt.json) ·
[4G0C at 390 px](evidence/comparison_20261228/narrow.png)

On the second page of historical 1BRS, the last two donors belong
to barstar. Keeping each protein in its own column makes the change
of direction visible. Each atom button uses the occurrence and role
in the accepted scene. The original number selects the observation.
Removing a row retires its actions. A failed page verification kept
the previous page and selection available.

![Barstar donates to barnase in occurrences 14 and 15, with ND2 2264 selected](evidence/comparison_20261228/reverse.png)

On 4G0C the two appearances of oxygen 32 lead to different targets.
Choosing a leg keeps the current role and shows the five readings for
that leg. The inspector retains all ten values. The full precision of
the second H ··· A distance matters near the 0.25 nm limit. A separate
three-leg example kept its full diagram and third acceptor.

![The second hydrogen in the 4G0C bridge, both isotope labels and the five measurements for leg 2](evidence/comparison_20261228/water.png)

Both comparisons fit at desktop widths of 1366, 1140, 1139 and 1024
CSS px at a height of 768 px with the H5MSM controls folded. These
bounds cover the comparison itself. The original diagram follows it
on the page. At 390 px, both hosts allowed vertical scrolling with
14 px role and distance text and with 21 px text at 150%. Neither
host needed horizontal page scrolling.

The [comparison controls](../examples/workspace-comparison.mjs)
read the visible records from the existing view. Both unfiltered
1BRS pages and the 4G0C bridge matched their parsed R3 snapshots.
All eight CSV downloads matched across hosts. The independent check
read the native pages and figures in nm/ps and pm/fs.

Saving the diagram before and during **Locate selection** gave
identical JSON within each host. The SVG comparison allowed fresh
generated IDs. Pins placed relative to the initial layout landed at
different drawing coordinates in the two hosts. With identical pins,
the two hosts wrote byte-identical JSON for each case. The only SVG
metadata differences were figure bounds and routing metrics.

The comparison journey passed 112 checks in Chromium and 114 in
staged Qt. These are included in the 882 checks across the recorded
workspace journeys, including repeats between hosts. R6 still needs
readers to interpret the arrows and shared atom without directions.

## R5 in the library and hosts

[Repeat the checks](reporting_protocol.md#independent-views-and-scientific-output) ·
[Linux receipt](evidence/embedding_20261228/receipt.json) ·
[Embedding example](INTEGRATION.md#embed-a-drawing-and-its-inspector)

An application can mount a molecule or diagram directly beside its own
inspector. In Chromium we opened a second instance of each kind, held
a preparation or verification reply and disposed of the first view.
Reusing the same slot, clicking an old control and returning the late
reply left the new drawing and the other instance intact. The two
diagram instances had different verification states. These controlled
callbacks exercise lifetime and isolation. Separate RDKit checks read
the geometry of 12 molecular drawings and 130 fragment presentations.

| Input | Change | Result in Chromium and standalone Qt |
| --- | --- | --- |
| 1BRS, historical page 9–16 | Switch the two filtered observations to the central column and back. | The old button stopped working. The new one selected acceptor 896. Only the presentation changed in the snapshot. Both CSV tables remained byte-identical. |
| Temporal presence | Filter to one occurrence, locate it and return. | The diagram retained both original occurrences. Its saved JSON and SVG scientific metadata survived the camera change. The separate summary SVG stayed byte-identical, with uniform 1/2 and weighted 2/3. |
| 4G0C | Select all six roles from the comparison and pick the water group in 3D. | Both oxygen roles reached atom 32 from source 4392. The role remained specific to the leg. A reverse pick kept the three-atom group and offered the role choice. |
| Ionic 1BRS | Follow the model in both directions. | The 2D figures preserved their scientific content through the 3D selections. |

The independent checks reopened the underlying files in nm/ps and
pm/fs. The [Sabueso Card](SABUESO_HANDOFF.md#bidirectional-consumer-adoption)
used its admitted assets in complete and prepared reading. That control
checks the existing integration. The current comparison and 3D controls
ran in the standalone application and browser.

## What belongs on screen

| Always visible during inspection | Available on request |
| --- | --- |
| Molecule name and relationship to the analysis, including independent, conflicting or historical context | Full source and preparation references, atom maps and boundary evidence |
| Structure, evaluation state, original query total, retained and visible counts | Catalogue, paging, filters, comparison, sample weights and temporal coverage |
| Selected role, mapped atom or source summary, measurement with units and verification scope | Original values, method, limits, all group members and explicit actions to visit another source or 3D |
| Drawing, visible selection, camera lock and way back to a pinned reference | Zoom, fit, locate, restore and panel sizing |
| Open, save and export entry points, progress, rejection and unsaved changes | Format-specific actions. Editing opens its own tools and keeps original chemistry visible. |

At first opening show the source and coverage even before selection.
The study opens on example answers for comparison. The application should
keep an empty selection until the user chooses. Treat an evaluated empty
page, an unevaluated structure and a filter hiding all rows as distinct
states. Never imply that a selected reference contributed to a different
analysis. Preserve the independent diagram if there is no matching molecule.

## Keep the library reusable

Use the selection presentation extracted from
[`examples/workspace.mjs`](../examples/workspace.mjs) in R1.
Reuse the accepted view, exact scene generation,
[`view.inspect()` and atom sources](../src/interaction-inspection.ts),
the [existing inspectors](../src/inspectors.ts) and
[workspace relationships](INTERACTION_SNAPSHOT_PROFILE.md#reading-the-two-sources).
Render the same selection in the drawing, keyboard controls and detail
area. Remove the superseded duplicate readout when the replacement
covers its cases. Disposing a pane must release subscriptions and invalidate
buttons belonging to the old scene.

Keep presentation state in the host. A row in the dense comparison must
refer back to an occurrence in the accepted scene. A visual crop, order
change or focused leg cannot change query membership, editing state,
quantities or the scope of an export. Use the existing full diagram to
inspect the complete topology. Preserve [selection and return](WORKSPACE_DESIGN.md#locate-a-selection)
and [visible exports](SYSTEMS_PROFILE.md#print-the-measurements-of-selected-observations).
Test an independent molecule against unrelated observations, even with
matching atom numbers.

Avoid introducing a second document, public schema or renderer for the
study. Use existing delegated chemistry, native observations and quantity
records. The [provider checks](INTERACTION_INVESTIGATION_PROFILE.md#reusable-checks-proposed-to-the-providers)
remain separate. If a reusable rendering primitive becomes necessary,
show its independent consumer and test it outside the workspace first.

## Proposed checks for the live candidate

- At 1366, 1140, 1139 and 1024 × 768 CSS pixels, keep the selected role,
  the matching atom or summary, first measurement, unit, verification
  state and coverage visible together without scrolling the page. Avoid
  moving the second view out of sight when the width changes by one pixel.
  Measure actual text after transforms. Try 14 CSS pixels for role and
  measurement text and 18 for the enlarged atom. These are trial targets.
- At 390 × 768 and with enlarged fonts, preserve normal vertical scroll,
  visible focus, an immediate selection summary and access to original
  precision. Reject horizontal document clipping. Check long identifiers,
  small screens and the locked wheel with a pointer inside each drawing.
- Keep marks clear of chemical labels, bond strokes, charge signs and
  open-bond bars. If a label cannot fit, fall back to a keyed list and
  explicit locate action. Preserve source geometry, user pins and authored
  annotations. Distinguish presentation suggestions from saved edits.
- Shortened numbers are for scanning. Keep the unit and offer the original
  value in the same view. Test a value that rounds to a declared limit.
  The recorded verification state and actual comparison must survive
  formatting, hidden rows, reopening and export.
- Compare against the [current checks](reporting_protocol.md#locating-a-selection-in-either-view).
  Include a changed seal, a late reply and a selection on a removed page.
  Keep the last accepted pair, draft and cameras after a refusal.

## Unguided review

Compare [ba58b538](https://git.uibcdf.org/MolI/molsyssketcher/commit/ba58b538e2a6d994616ee7ed148ac3e4b6ba206e)
with [295ff3b1](https://git.uibcdf.org/MolI/molsyssketcher/commit/295ff3b1f7a966e52201a3eabed1cad0b567f7b4).
The [two tasks](WORKSPACE.md#shared-development-data-on-ixtlilton)
were chosen before tuning either interface for them. They pair fresh
RDKit preparations with different filtered pages from a previously
checked owner analysis. Both revisions reopened and saved both tasks
on Linux. The [preflight](reporting_protocol.md#independent-views-and-scientific-output)
measures compatibility only.

Use one file per interface before showing the study or instructions.
Assign revision and file order in advance. Alternate which version
comes first and which file it receives across readers. Keep the
viewport and input method fixed within each comparison. Record them
with the host, order and any prior exposure. Use fresh tasks or new
readers for a second host to avoid treating recall as a first answer.

Ask the researcher to explain one atom property, identify the
donor and acceptor of a contact, establish which structure supplied the
reading, and send a reproducible subset to a colleague. Include an
independent reference and a case where a full answer is unavailable.

Log the answer before providing help. Distinguish misread units, wrong
participant or preparation, false certainty and incomplete coverage from
slow navigation. Record the exported file, what the reader believes
it contains and what the reopened file actually retains. Evaluate the
two views separately. A wrong scientific answer or loss of a saved result
requires investigation even if the task was faster. Recheck the failed
task after correction. Use results to decide whether this presentation
should become the default.

## Keyboard navigation before the audit

[Forgejo #86](https://git.uibcdf.org/MolI/molsyssketcher/issues/86) ·
[Linux receipt](evidence/keyboard_20261229/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

On 50b92633, pressing Enter on the 1IEP shortcut left the document
focused. Reaching the role picker took ten more Tab presses. The current
workspace focuses the picker with the role still empty. If the reader
moves to another control during opening, that control keeps focus.

| Control | Before in Chromium | After in Chromium and staged Qt |
| --- | --- | --- |
| [Molecular search at 1366 × 768](evidence/keyboard_20261229/search.png) | The field ended at y=768. The list began at 819. | The list occupies y=562–689. **Select target** ends at 760. |
| [1IEP at 390 × 768](evidence/keyboard_20261229/acceptor.png) with 150% root text | The first role's reading began at y=866. | The first reading ends at 513. For acceptor 4 the measurement, donor, oxygen and action fit together. |

In the narrow Qt window the native picker also clipped “Acceptor”.
With the scrollbar it had 317 px available. At the same font size,
using regular weight in narrow panels reduced the full width of the
1IEP choices from 332 to 300 px. The receiver checks the width of the
native control with all its choices.

The automated journey saved and reopened the pair, filtered each
inspector and checked both drawings and cameras. It also covered the
sticky header at 1024 × 640, one active inspector at 740 × 640 and a
short window at 580 × 320. The two frozen builds for R6 remain unchanged.
The following audit still needs observations from readers.

## One picker for saved JSON

[Forgejo #87](https://git.uibcdf.org/MolI/molsyssketcher/issues/87) ·
[Starting page](evidence/open_json_20261229/start.png) ·
[Linux receipt](evidence/open_json_20261229/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

On 93b40bb, choosing a draft with **Open JSON** required selecting the
same file again with **Open draft**. The current browser and Qt workspace
use **Open JSON** for every saved file. The opening screen lists the
formats available in that host. Saving still separates original sources
from edits. **Export for MolSysMT** produces a chemistry file. If you
choose it by mistake, the message directs you to the **Save draft** file.

Chromium and staged Qt recovered a renamed draft after rejecting an
unsupported version at the same path. A source named like a draft still
opened as a source. Both hosts accepted 6,500,000 bytes for a molecular
view and 6,600,000 for a draft. One extra byte in either file left the
selected diagram intact. An incomplete draft with a valid embedded
workspace left unsaved edits in place without a discard prompt.

The two hosts exchanged five system sessions in each direction.
Independent readback under nm/ps and pm/fs confirmed the temporal
summary, seven interaction figures, two molecular figures and a separate
draft. The initial combined run reached its time limit during the Qt
reader. A fresh Qt process completed all 29 checks on the same inputs.

## Choosing a file to save or share

[Forgejo #88](https://git.uibcdf.org/MolI/molsyssketcher/issues/88) ·
[Editing ethanol](evidence/save_export_20261229/editing.png) ·
[Export at 360 CSS pixels](evidence/save_export_20261229/export-narrow.png) ·
[Linux receipt](evidence/save_export_20261229/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

With an edited molecule, the [draft action](EDITOR.md#protect-a-modified-draft)
names the views it saves. The header, editor and replacement prompt use
the same label. An SVG of the molecular source still shows the original
molecule. Reopening the draft requires fresh validation to draw the edits.

On b279913, the interaction SVG warning directed the reader to **Filter
and export** below the drawing. The **Export** menu now offers both
visible tables beside the figure. It identifies hidden observations
in saved JSON and SVG metadata before download. The filter shortcuts
remain available at the end of a long page.

For historical 1BRS, the two routes produced identical tables in each
host. Occurrences 9 and 15 accounted for ten measurements and six
participant rows. Both the saved page and the SVG metadata retained all
eight observations. The original query had sixteen. Reopening the JSON
restored the filter and marked the page measurements unverified.

With the edited ethanol pair at 360 × 320 CSS pixels, Qt initially
placed the last CSV action below the window. Bounding the menu against
the viewport kept all four actions within reach of Tab in Chromium
and staged Qt. Both wrote the same draft bytes as Chromium on b279913
and preserved them after reopening and validating in fresh processes.
The [reader audit](#repeat-the-usability-audit) still needs first answers
about what each file contains.

## Starting a molecular draft

[Forgejo #89](https://git.uibcdf.org/MolI/molsyssketcher/issues/89) ·
[Before](evidence/editor_access_20261229/before.png) ·
[After](evidence/editor_access_20261229/after.png) ·
[Validated drawing](evidence/editor_access_20261229/validated.png) ·
[Linux receipt](evidence/editor_access_20261229/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

On 8aaec1d0, **Edit ethanol** opened the source pair. A second click
on **Edit molecule** revealed **Discard draft** above the editor. On
a laptop the fields were below the window. The shortcut now opens the
[draft](EDITOR.md#basic-molecular-editing-in-the-workspace) directly.
Opening a molecule through **Examples** still allows inspection first.

The table gives vertical positions from the top of the Chromium viewport
in CSS pixels, before → after. The first two columns of measurements
use the newly opened draft. The last uses the validated drawing after
removing `atom:0`. The gallery and RDKit version were identical.

| Viewport | Atom field, top | Validate, top | Draft drawing, bottom |
| --- | ---: | ---: | ---: |
| 1366 × 768 | 839 → 226 | 1058 → 398 | 971 → 624 |
| 1024 × 640 | 892 → 290 | 1208 → 580 | 687 → 496 |
| 390 × 700 | 591 → 193 | 926 → 520 | 747 → 517 |

Chromium and staged Qt opened a clean draft on the original oxygen or
the selected bond. On the keyboard path, removing the terminal carbon
returned focus to the atom field. After validation, **Show original**
and **Go to draft** preserved the edited drawing, export actions and
historical interaction warning. Discarding returned to the original.
Reopening a saved draft still required validation. In the browser,
canceling a pending opening ignored the delayed graph and moving focus
elsewhere kept it there. Whether readers find the controls unaided
remains part of the next audit.

## Editing from the draft drawing

[Forgejo #90](https://git.uibcdf.org/MolI/molsyssketcher/issues/90) ·
[New draft](evidence/draft_drawing_20261230/initial.png) ·
[Selected bond](evidence/draft_drawing_20261230/bond.png) ·
[Selected atom](evidence/draft_drawing_20261230/atom.png) ·
[Linux receipt](evidence/draft_drawing_20261230/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

On f45a6413 the first drawing appeared after validation. With the same
ethanol example, **Edit ethanol** now shows a selectable drawing as soon
as the prepared source and the graph agree. At 1366 × 768 the drawing
occupied y=246–447 in Chromium. The first click on a bond selects it.
The next click sets its order. Selection alone leaves the graph intact.

At 1024 × 640 and 390 × 700 the receivers clicked the middle of the
first bond and the terminal carbon. They changed the order, undid the
change, attached nitrogen by a single bond and validated the result.
One Undo restored the original three explicit atoms, two bonds and
the selected carbon. The ethanol–water observation stayed historical
after the first edit. Each host required fresh validation for exports.

The keyboard route selected the carbon on the drawing, removed it and
validated the result. Reopening a saved draft still requires validation
to display its graph. The next audit asks readers to find the action
and identify the molecule described by the observation.

## Consecutive edits on the drawing

[Forgejo #91](https://git.uibcdf.org/MolI/molsyssketcher/issues/91) ·
[Laptop](evidence/draft_refresh_20261230/laptop.png) ·
[Narrow window](evidence/draft_refresh_20261230/narrow.png) ·
[Linux receipt](evidence/draft_refresh_20261230/receipt.json) ·
[Repeat the checks](reporting_protocol.md#reading-a-contact-in-the-live-workspace)

Open **Edit ethanol**. Pick the oxygen on the draft and attach N.
Once RDKit has updated the drawing, click the midpoint of the first
carbon–carbon bond and choose **Double**. The result has four explicit
atoms, three bonds and a single O–N bond. The original ethanol–water
observation remains historical. On d96376b8 the drawing disappeared
after each edit. Both hosts needed two presses of **Validate with RDKit**
to complete this task with a current drawing. The automatic route
completed it with four clicks after opening and no manual validations.

Attaching N to the terminal carbon instead and then setting the C–C
bond to double introduces potential stereochemistry. RDKit refused this
graph. Selecting **Single** in the bond controls recovered the drawing
and exports. The browser also held a real response for a double bond
until the next single bond was accepted. The late reply left that
selection and drawing intact.

## Repeat the usability audit

[Forgejo #85](https://git.uibcdf.org/MolI/molsyssketcher/issues/85) · Planned after R6

The [technical preflight](evidence/lab_review_20261230.json) checked
contact reading and the filtered export paths in both hosts. It exposed
an immediate session opening during automatic draft validation in Qt.
The [corrected receiver](TESTS_AND_VALIDATION.md#recovering-a-session-with-different-software)
checked the version prompt, cancellation and four matching saved files.
Use fresh inputs and the revision selected after R6 for the reader audit.

The [second technical pass](reporting_protocol.md#protect-edits-reopen-a-source-and-share-a-sample)
covers file versus text input, draft shortcuts and cancellation, matching
an open H5MSM, and the distinction between proposed weights and exported
results. For the audit, ask readers to predict the active source, which
changes will survive, and the rows they expect to share. Record whether
the extra confirmation prevents unintended loss or interrupts a deliberate
discard. Keep the original R6 pair unchanged.

The [pair preflight](reporting_protocol.md#verify-a-structure-comparison)
adds a sharing task. Give a reader two evaluated structures with repeated
observations and a changed donor. Ask which occurrence they are looking
at and which observations a colleague would receive. Record whether
they distinguish a role filter from a diagram filter, absence from an
empty search and a comparison report from a saved session.

Capture the R6 first answers before showing these tasks to the same
readers. Then pin the current workspace revision and use new files.
Start with the empty workspace and give a research goal without naming
the controls. Cover the browser on a laptop and the local Qt application.

| Task | What to observe before giving help |
| --- | --- |
| Open one source and locate a specified atom | First file action tried, wrong picks, ability to distinguish the atom and its property at fit |
| Find a contact and report the evidence | Participant, preparation, original value and unit, interpretation of missing data |
| Attach nitrogen to oxygen, change the carbon–carbon bond and compare the draft with the source | First target, whether the reader uses the drawing or a list, whether they wait for validation, what the original contact describes, whether one Undo reverses the last edit |
| Resume work with a changed file, then with different software | What the reader expects to change, whether the previous selection and draft survive, which version the saved copy represents |
| Share a filtered result and reopen it | Predicted and actual contents of the chosen file, including observations hidden from the drawing |

Record the host, viewport, zoom, input method and file hashes. For each
task log the first answer verbatim, time to completion or abandonment,
wrong turns, help and recovery. Include keyboard focus, scrolling past
the canvas and reading at increased zoom. Check clipping and focus order
automatically before the reader session.

Prioritize lost work and incorrect scientific conclusions. For each
problem try removing a step or clarifying existing wording first.
Repeat the task with an equivalent unseen example and compare unaided
correctness and effort separately for each view. Record unresolved
findings and the decision on each change in #85.
