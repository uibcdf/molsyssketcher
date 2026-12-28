# Reading molecules and interactions

Proposed development sequence · 2026-12-28 · [Forgejo #80](https://git.uibcdf.org/MolI/molsyssketcher/issues/80)

**Start with R1 in the live workspace.** Give a researcher one place to
see the selected role, how it relates to the open molecule, its measurement
and the scope of that measurement. Use the existing 1IEP pair as the
first comparison. Keep the editor at its [accepted scope](EDITOR.md)
while we test this change.

[Visual study and alternatives](pending_proposals/reading_workspace.md) ·
[Downloadable HTML](evidence/reading_20261228/study.html) ·
[Measured limits](evidence/reading_20261228/receipt.json)

![STI in context, with its selected acceptor and the other roles visible](evidence/reading_20261228/ligand.png)

The study answers a layout question with fixed examples. The six steps
below concern the application and library. **All six remain proposed.**
They have no assigned version. W14 on the [earlier candidate](WORKSPACE_DESIGN.md#review-on-nauta)
and S16 on [reopened sessions](RESUMING.md#prepare-the-system-session-review)
remain separate maintainer decisions.

## Implementation order

| Step | State | Change | Evidence needed |
| --- | --- | --- | --- |
| R1 | todo | Show the selected contact beside the existing drawing. Start with the live 1IEP gallery, then exercise ionic 1BRS. | Switch 3 → 4 → 3 by pointer and keyboard. See the selected acceptor, its parent, H ··· A distance, units and verification state together. Compare BTS and return. Check OD1 by index and ID. Refuse a file and keep both views. |
| R2 | todo | Reorganize the host around the drawings. Move controls into the task that uses them. | Repeat R1 with all real controls available in Chromium and standalone Qt. Save and reopen an unsaved draft through its own actions. Check navigation lock, both cameras, focus, error recovery and each view on its own. |
| R3 | todo | Improve molecular reading at fit. Try the local crop and collision-aware placement for labels and occurrence marks. | Inspect charged, isotopic, mapped and stereo labels, BTS mass and anchored marks, 69-atom STI and both open fragments. Compare the original chemical geometry, masks, mark anchors and picks. Check a crowded example outside the study. |
| R4 | todo | Offer a row comparison for two-sided source summaries and a leg selector for a water bridge. Keep the full diagram available. | Inspect all 16 historical occurrences, including reversed donors. Change pages and filters. Check all six water roles and ten values, the shared oxygen and the two isotope labels. Keep both legs visible. Locate and restore the full diagram with the same pins and filter. |
| R5 | todo | Exercise embedding and scientific output without requiring the application layout. | Mount either view on its own and together with a second instance. Check retirement, late replies, the Sabueso Card and the existing 3D link. Compare saved documents, figures, tables, verification and temporal scope before and after a change of presentation. |
| R6 | todo | Compare the current baseline and a named candidate on fresh tasks. | Record each first answer, assistance, misinterpretation and recovery. Include a new owner-backed case selected before tuning. Decide which changes to keep on the evidence of each view separately. |

R3 and R4 can proceed independently once R1 establishes the shared
selection behavior. Run the relevant R5 controls with each increment.
R6 is the human review of this proposal. Technical work can proceed
while screen reviews are deferred.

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

For R1, extract the existing selection presentation from
[`examples/workspace.mjs`](../examples/workspace.mjs) into a small host
module. Reuse the accepted view, exact scene generation,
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
records. The [three provider proposals](INTERACTION_INVESTIGATION_PROFILE.md#reusable-checks-proposed-to-the-providers)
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

Use fresh examples before showing the study or instructions. Alternate
which interface comes first. Record the starting viewport and input
method. Ask the researcher to explain one atom property, identify the
donor and acceptor of a contact, establish which structure supplied the
reading, and send a reproducible subset to a colleague. Include an
independent reference and a case where a full answer is unavailable.

Log the answer before providing help. Distinguish misread units, wrong
participant or preparation, false certainty and incomplete coverage from
slow navigation. A wrong scientific answer or loss of a saved result
requires investigation even if the task was faster. Recheck the failed
task after correction. Use results to decide whether this presentation
should become the default.
