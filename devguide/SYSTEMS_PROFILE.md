# Inspect a prepared system

[0.4.0 plan](SYSTEMS_PLAN.md) · [Forgejo #67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67) · [Inventory checks](evidence/system_inventory_20261212.json) · [Attachment checks](evidence/system_attachment_20261214.json)

## Start with one view

The browser workspace and local Qt app open empty. Use **Open JSON**
with a saved view or a pair. The same picker accepts a draft with
`--editor` and a system session with `--systems`.
To explore a prepared case, choose **Examples**, set **Open in** to
**Molecular View**, **Interaction View** or **Both views**, then press
**Open example**. With RDKit enabled, you can also
start by importing a SMILES, MOL or single-record SDF.

| Open views | Save action | JSON kind |
| --- | --- | --- |
| Molecule | Save molecule | `molecular-view-snapshot` |
| Interaction diagram | Save diagram | `interaction-diagram-snapshot` |
| Both | Save workspace | `sketcher-workspace-snapshot` |

Each active view has its own inspector and SVG export. Opening one
snapshot keeps the other view and its current selection. A refused
replacement preserves the prior drawing. A diagram can be inspected
independently. For a role with a prepared parent, **Show in Molecular
View** can open that molecule. An independent reference can also be
loaded alongside the diagram. Saved views use the [source comparison](INTERACTION_SNAPSHOT_PROFILE.md#reading-the-two-sources).
Live H5MSM selections use the [prepared atom maps](#follow-roles-across-structures).
**Undo opening** applies to joint replacements.

With the editor enabled, **Save draft with molecule** and **Save draft
with both views** write `molecular-draft.json`.
If only the molecule is present, its kind is `molecular-view-draft`,
schema version 1, with fields `molecular` and `draft`.
`prepareMolecularViewDraftSnapshot` checks the source, graph, semantic
IDs, selection, counters and chemical context. **Open JSON** restores
that molecular view, keeping any already open analysis. With both views
present the existing `sketcher-workspace-draft` format still applies.
Use **Validate with RDKit** again after reopening. A diagram opened
alongside an edited source is marked historical when their original
chemical contexts match. [Protect a modified draft](EDITOR.md#protect-a-modified-draft)

These entry points accept prepared view data.
[Chromium and Qt checks](evidence/workspace_start_20261212.json)

## Repeated fields in a saved file

A 1BRS file might contain two values for `distance_threshold`, 0.2 and
0.35 nm. The saved contact at 0.24972515 nm meets only the larger cutoff.
Opening that file would make the interpretation depend on which field
the reader kept. The workspace stops and shows both locations. Keep the
original file and request a fresh export from the source.

![The workspace reports both locations of distance_threshold and keeps the current views open](evidence/repeated_field_20261227.png)

Line and column numbers start at one. For **the embedded record**, count
from the start of that decoded record. Separate objects can reuse a name.
Reordering fields is fine. Repeating a name in one object is ambiguous
even when one spelling uses an escape or both values agree.

Hosts reading a saved file should enforce the byte limit for the chosen
format and pass the original UTF-8 bytes to
`parseSketcherJson(await file.arrayBuffer())` before calling the matching
snapshot reader. It also accepts JSON text and returns an immutable,
bounded value. If a host passes a previously parsed object, an earlier
field can already be lost. The format, source and measurement checks
still apply to a successfully parsed file.

## Save a large pair

Two independently accepted views can exceed the combined JSON text or
node limit. **Save workspace** and **Save draft** explain the problem
and offer individual files. Both drawings and edits stay open.

1. If a replacement is waiting, cancel it. Choose **Save molecule with
   draft** to retain edits, or **Save original molecule** to retain only
   the accepted source.
2. Choose **Save diagram separately**. Check both files on the client
   before leaving. A download request alone cannot confirm a file write.
3. Use **Open JSON** twice. Choose the molecular file first, then the
   diagram. The workspace checks the relationship and any historical
   context again.

The individual files must each fit their own limits. Splitting the
files preserves their identities and does not change either input.

## Open H5MSM in the workspace

Enable `--systems` on the [browser stage](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
or [local Qt build](../desktop/README.md#inspect-a-trusted-h5msm-file).
The browser server uses the development Python environment. Set
`MOLSYSSKETCHER_PROVIDER_ROOT` to the absolute checkout path before
starting the server. The switch can be combined with `--editor`.

1. Expand **Open H5MSM** and choose a trusted file up to 8 MiB. The
   browser picker sees files on the client. The selected bytes travel
   to the local server or through the active loopback tunnel to the
   Python host. The Qt app reads a file on its own workstation.
2. Choose **Analysis** to see the atom and structure counts for that
   name. The picker numbers multiple entries because native controls can
   collapse spaces. **Exact analysis name** preserves the full identifier,
   including repeated spaces. Both the Python inventory and the client
   accept up to 256 Unicode code points per name. The number in the menu
   has no scientific meaning. **File identity and reader** displays the SHA-256 and MolSysMT
   version. A missing interactions layer and a present layer with no
   analyses have distinct messages.
3. **Cancel reading** keeps the last accepted catalogue. A failed,
   timed-out or retired request cannot replace it. **Close catalogue**
   clears the catalogue. Both views, their selections, undo history and
   any draft remain independent.

Opening the catalogue alone reads header counts. A structure count
alone says nothing about evaluation or observed contacts. Use
**Open structure** to request the actual observations.

The browser sends binary data to a private same-origin POST endpoint.
Qt uses WebChannel and its own Python interpreter. Each host supervises
one inventory process at a time, limits its output to 2,000,000 bytes
and stops it after 10 seconds. The browser endpoint also allows up to
10 seconds to receive the request body. The interface cancels an open
catalogue read after 15 seconds including file reading and transfer. The Linux
worker caps its address space at 1,536 MiB or the lower inherited limit.
The parent owns and removes the staging directory after a normal exit,
refusal, cancellation or timeout. The client checks the digest against
the selected bytes and every analysis generation before replacing the
catalogue. Use trusted inputs only. Without this optional host, the panel
explains that file reading is unavailable and the prepared views still
work. [Host checks](evidence/system_catalogue_20261214.json)

## Select a molecule, chain or residue

1. Choose a named analysis and a zero-based **Structure** index. Press
   **Browse molecules**. You can do this before opening a diagram.
   The list uses membership from the prepared MolSysMT topology.
2. Enter a name or part of a label in **Find**. Options are sorted
   within molecules, chains and groups. Each shows the exact topology
   row and atom count. One match selects itself. For multiple matches,
   choose the row explicitly in **Source**. For example, `ASP` in the
   1IEP control returns twelve residues. Residue numbers can repeat and
   a group index is local to this file.
3. Choose **Open in Molecular View**. The host prepares just this
   drawing with RDKit. A missing mapping, unavailable chemistry or a
   canceled request leaves the previous drawing and selection in place.
   If you have a modified draft, you can cancel, save or discard it.
   The diagram and its selection stay independent.
4. Select an atom in the drawing or its inspector. Read the topology,
   analysis and analysis-source indices. A separate **deposited atom**
   value and **deposited ID** appear when the preparation report supplies
   that map. [Find an atom by index or ID](#find-an-atom-by-index-or-id)

| File | Search | What to check |
| --- | --- | --- |
| `1iep-cation-pi.h5msm` | `STI` | Molecule 1 has 69 atoms and 73 bonds. Atom `atom:4` maps to topology atom 4416. The ligand has no group assignment. The evaluated absence of a cation–π observation does not prevent a drawing. |
| `1brs-ionic.h5msm` | `ARG A83`, then `ASP D39` | Group 0 has 11 atoms and group 1 has 8. Each shows two covalent continuations. On OD1 the prepared and analysis-source indices are 17 and the deposited index is 2896. |
| `1brs-ionic.h5msm` | `chain 1` | The retained portion of chain D covers the same eight atoms as ASP D39. The source remains chain 1 in the title, JSON and SVG. |
| `4g0c-water-bridge.h5msm` | `AZM C302` | The saved chemistry is incomplete for an isolated drawing. The native bridge and its measured fields remain available via **Open structure**. |

The current drawing profile admits up to 256 atoms per selection.
For complete components the host checks connectivity, atom identities,
charges, hydrogen counts, radicals and chemical state. The topology and
chemical atom axes must align. MolSysMT converts the selected reference
state to RDKit without spatial coordinates. A checked V3000 block feeds
the existing 2D preparation route. It is an intermediate representation
generated from this selection. Declared stereochemistry outside this
route and bonds cut without evidence are reasons to refuse a drawing.

For open residues the supported input is the exact ionic carrier from
[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662).
The reader recovers the report from the saved preparation history,
checks the carrier, report and deposited BCIF digests and uses the
[open-fragment preparation](REAL_INTERFACE_PROFILE.md#mapped-1brs-ionic-residues).
The cut ends are drawing aids. Neither hydrogens nor radical electrons
are added to fill them. The four source bonds are 621, 633, 2947 and 2963.

**Save molecule** (or **Save workspace** with both views) and
**Export molecular SVG** retain the selected identity,
atom mappings, preparation and any continuations. Reopening a JSON
drawing checks consistency of the saved declaration. It does not read
the H5MSM file again. Open the original file to browse other selections.
Changing the structure in the Interaction View leaves this drawing at
its recorded frame. [Selection checks](evidence/system_molecular_selection_20261226.json)

## Navigate a structure

1. Choose the **Structure** index within the selected analysis. Indices
   start at zero. Press **Open structure** or Enter. The catalogue folds
   after the first successful read. Expand **Open H5MSM** again to change
   analyses, inspect the file identity or close the catalogue.
2. Read the line below the controls. **Source** is the original index
   reported by the analysis. **Stored structure** identifies the frame
   in the file's structures layer. **Chemical state** is the state resolved
   for that frame. These numbers can differ. None is a time or a deposited
   atom serial number.
3. Use **Previous structure** or **Next structure**. The temporal control
   has two observations at local index 0 (source 4). Index 1 (source 9)
   says **Evaluated · no observations**. Index 2 (source 18) says
   **Not evaluated**. Only the first two contribute to evaluated coverage.
   In the inspector, select an occurrence or participant to see its native
   role and measurements.
4. A page holds up to eight observations. Use **More observations** and
   **Previous observations** within a structure. The position line shows
   the range in the query. Observation IDs stay native. A new page retires
   the previous diagram's interactive selections.

The Interaction View shows indexed source summaries for the declared search
sides, topology groups or individual source atoms. This profile supports
two to eight summaries and at most 128 displayed atoms. For a search side
with more than 48 atoms it shows participating atoms, or one index for
identity when none participated. A summary alone cannot establish a chemical
drawing or a link to an open molecule. The Molecular View, its selection
and any edits remain available throughout. An analysis lacking a complete
prepared attachment stays in the catalogue.

The host reads the retained bytes with the exact analysis name and file
SHA-256. It compares the projected page to MolSysMT's original query.
The workspace checks the requested indices and preparation, then requires
PyUnitWizard to verify the original quantity records against the page
before replacing the diagram. The client allows 25 seconds for this
operation. **Cancel reading**, refusal and a late reply preserve the last
accepted view. Open a smaller supported analysis if the page exceeds the
limits below.

Ordinary view and workspace files preserve the diagram and its source
references. To verify these saved JSON pages again, start a host with
`--verify-quantities`. The default JSON reader checks the schema and
marks the page measurements as unverified. [Navigation checks](evidence/system_structure_navigation_20261226.json)

## Identify the structure in an export

Check the line below the analysis name in **Legend and source scope**.
For example, `Structure 0 · Source 4 · Stored structure 2 · Chemical state 0`
describes four zero-based indices in the synthetic paging control.

| Label | What it identifies |
| --- | --- |
| Structure 0 | First structure in this analysis |
| Source 4 | Original structure index reported by the analysis |
| Stored structure 2 | Row in the attached structure layer of this H5MSM |
| Chemical state 0 | Prepared chemical state for that row |

Read each view's label separately. Navigating the diagram can leave the
drawing on an earlier structure or a different chemical state. The workspace
only links participants across compatible contexts.

On a partial page, **Retained query rows** counts positions starting at one.
For example, **9–16 of 16** identifies the second page of historical 1BRS.
Filtering changes the visible count. It leaves the retained range, native
occurrence IDs and evaluation status intact. An evaluated page with zero
observations and a structure outside the evaluation can both show zero rows.
Check **evaluated-empty** or **unevaluated** to distinguish them.

If the saved summaries disagree with the page or their prepared contexts,
opening stops and the previous view stays available. Locate the original
H5MSM and open the analysis again. An ordinary diagram can establish internal
consistency. Even a successful measurement check alone cannot establish which
stored structure supplied the data. [Reopen the session](#resume-a-system-session)
with its original H5MSM to repeat that check.

## Print the measurements of selected observations

To compare two hydrogen bonds on the second page of historical 1BRS,
choose **More observations**. The page contains occurrences 8–15.
The retained query rows are numbered 9–16.

1. Search for `atom:896` in the interaction inspector and select the
   acceptor of occurrence 15. **Search targets** narrows the inspector list.
2. Expand **Filter and export** by the diagram. Choose **Show only
   occurrence 15** and check **Occurrence 9**. Each choice keeps all the
   participants of that observation together. A selected role remains
   selected while its occurrence stays visible.
3. Open **Export**. The menu reports 2 visible, 8 retained and
   16 in the query. The SVG metadata and saved JSON include the 6 hidden
   observations. For the two visible observations alone, choose
   **Measurements CSV** or **Participants CSV** here or under **Filter and
   export**. For the figure, choose **Export interaction SVG**.
   Read columns **Occurrence 9** and **Occurrence 15**. Each column
   identifies its native relation.
4. **Show all on page** restores the eight observations. Unchecking
   every box hides them all. The evaluation status stays the same.
   Saving a diagram or a session preserves the filter and the retained
   observations. Reopening ordinary JSON repeats only the checks
   available in that host.

![The second 1BRS page with occurrences 9 and 15 checked and keyboard focus on Participants CSV](evidence/export_filter_narrow_20261228.png)

![The five printed distances and angles for each of those two hydrogen bonds](evidence/1brs_table_20261228.png)

Use Tab to reach **Filter and export**, Enter to expand it and
Space to toggle a checkbox. The number in an observation card, for
example `Hydrogen bond · 15`, identifies its column in the table.

**Measurements CSV** writes one row per visible occurrence and native
field, including the original value and unit. **Participants CSV** writes
one row per atom of each ordered role. A shared atom can appear several
times. Keep the participant index and atom position when joining rows.
Each table carries the analysis owner, identifier and generation, local
and source structure indices, query offset, counts, occurrence, relation
and page quantity verification status. A historical draft context stays
marked as historical. Prepared summaries also supply the stored structure,
chemical state and available atom labels, indices and isotopes. An empty
cell means no value was supplied. Hiding all observations disables both
downloads. With no measurement fields only participants are available.

The files use UTF-8, comma separators and CRLF record endings. Import IDs
as text. To reduce spreadsheet formula interpretation, text starting with
a tab or line break, or with `=`, `+`, `-` or `@` after optional whitespace,
gets a leading apostrophe. Numeric values retain their sign. Keep the
original JSON and H5MSM for exact declarations and quantity records.

In a comparison or temporal summary, choosing a hidden occurrence adds
it to the current subset on the same verified page. Choosing a visible
occurrence keeps the subset. Visiting a different page uses that page's
own occurrences. A refused reread preserves the previous selection.

The printed table uses each original measurement and unit. The two
occurrences of the temporal example have separate columns for relation
0, even though they count as one presence in that structure. In 4G0C
the ten rows identify the leg of the water bridge. In D–H–A and H–D–A
the middle letter identifies the angle vertex. D is the donor, H the
hydrogen and A the acceptor.

![The 4G0C table in the exported SVG shows five readings on each leg](evidence/4g0c_table_20261228.png)

**Page quantities verified by host** applies to the quantity records.
For a check against the stored coordinates, consult the [live
inspector](#check-a-measurement-against-stored-coordinates). A figure
from an unverified page keeps the warning. The original records in
the SVG metadata include hidden observations on the page. The figure
legend flags them even when the filter hides every observation. In the
historical 1BRS example, hiding all eight observations leaves their
measurements and roles in the file. Export the other page separately
to share the remaining eight observations.

Long tables continue in blocks that repeat the field names and units.
The figure prints up to 128 values. If the complete table exceeds this
limit or its labels cannot fit unambiguously, the figure directs you
to the metadata. Try a smaller subset or inspect a single observation
in the workspace.

## Resume a system session

Use a browser workspace with the local Python service or a standalone
Qt app built with `--systems`. Start with a trusted H5MSM file.

1. Open a structure. Choose the observation page and filter. If you
   want a temporal summary, run **Summarize with MolSysMT**. The last
   successful request determines the sample, even if you have since
   typed different weights into the form.
2. Choose **Save session** before closing the catalogue. Keep
   `system-session.json` and the original H5MSM file. Use **Save draft**
   separately for edits. The session contains the original molecule.
3. In either host choose **Open JSON**, select
   the JSON file and use **Choose H5MSM**. When the open catalogue has
   the exact expected SHA-256, **Use open H5MSM** runs the same fresh
   checks on the bytes already in memory. Neither choice trusts an old
   verification badge. The prompt shows the expected name and SHA-256.
   You can move or rename the H5MSM file. A different file shows the
   [received name and digest](evidence/session_mismatch_20261231.png).
   Retry with another copy or cancel. A missing source
   leaves the current views available. If you see **Software versions
   differ**, [check the saved and current versions](#when-software-versions-differ)
   before continuing.
4. Check the selected structure, coverage and page. Expand **Temporal
   presence** if needed. For the reference sample `2,0,1,0` with weights
   `2,1,50`, the uniform result is 1/2 and the weighted result is 2/3.
   Follow structures 1 and 2 to distinguish zero observations from
   missing evaluation.
5. Use **Open JSON** again to recover edits from a saved draft. A single-molecule draft
   leaves the open diagram in place. A workspace draft reopens the pair
   saved in that draft and ends live navigation. Revalidate edits with
   RDKit before export. Use the two SVG buttons for separate figures.

The session format is `sketcher-system-session` version 1.
`prepareSystemSessionSnapshot` validates the saved intent. The H5MSM
filename is a hint. The host reads only a file explicitly chosen by the
user and checks its bytes against the stored digest. The digest identifies
the source and provides no guarantee about the author of either file.
The JSON limit is 6,500,000 bytes and the H5MSM limit is 8 MiB.

Reformatting the session JSON or sorting its object keys, for example
with Python's `json.dumps(session, sort_keys=True)`, preserves the
session when the parsed values stay the same. Preserve list order,
repeated indices and all string contents. In particular, keep the
original `quantityRecordsText` string intact. The H5MSM file must still
match the saved SHA-256 byte for byte.
[Reopening sorted sessions](TESTS_AND_VALIDATION.md#reopening-sessions-with-reordered-json-keys)

The interaction snapshot carries the exact analysis reference and native
query for one local structure, including the eight-observation window,
filter, pins and presentation. The frame retains its source index, stored
structure, chemical state and preparation. A molecular snapshot is optional.
The host prepares a catalogue drawing again at its own original structure
and checks the full result. An independent molecule stays independent.
A diagram-only session leaves an existing molecular view and draft in place.
The saved layout includes the pane mode, split, compact inspectors, active
pane and whether the temporal panel was expanded.

The summary stores the accepted local index list in order with repetitions
and the optional full weight vector. The host queries MolSysMT again and
checks the result against the reopened page. It compares the fresh frame
and prepared documents with the saved ones and requires PyUnitWizard to
verify the page measurements before publishing. A provider change that
alters these documents can prevent replay. Each file check has a 60-second
deadline before the draft prompt and final page verification. Canceling,
refusing or retiring a request preserves the previous pair and selections.

The file excludes H5MSM bytes, live handles, verification status, transient
selections, camera state, comparison history and edits. For a compatible
source choose **Open in 3D** again to create a new model and binding.
See the [cross-host controls](evidence/system_session_20261226.json).

If the dialog names a conflicting occurrence or relation, the fresh
page for the saved structure and the recalculated summary disagree.
The previous workspace remains open. Retry **Choose H5MSM** with the
original file after checking the source and reader. If the problem
persists, cancel and report the analysis name, file digest and index
shown in the warning.

### When software versions differ

The prompt lists the saved and current version of each changed tool.
`0+unknown` means the build could not be identified. A version label
alone cannot establish which source revision was used.

- To resume with the original software, choose **Cancel** and use the
  original environment. Your current views, selections and edits stay open.
- To continue here, choose **Open as new session**. The usual draft
  prompt and PyUnitWizard checks still apply. Use **Save session** and
  keep the suggested `new-system-session.json` separate from the original.
  The new file records the versions used for this run. Keep both files
  if you need the earlier version labels.

This choice appears only after the H5MSM bytes, frame and prepared
documents match apart from the MolSysMT reader version or the RDKit
version of a drawing regenerated from that system. The host repeats any
accepted sample with MolSysMT and checks its consistency with the page.
An independent molecule keeps its original provider. A change to a
drawing coordinate, the native software record, measurement text or a
participant prevents recovery this way. To investigate changed results,
open the H5MSM separately and start a new analysis.

## Find an atom by index or ID

In **Molecular View**, open ASP D39 from the ionic 1BRS file. Type
`2896` in **Search targets**. The file uses that number twice.

| Search | Atom | Prepared topology index | Deposited index | Deposited ID |
| --- | --- | ---: | ---: | --- |
| `deposited 2896` | OD1 | 17 | 2896 | `2899` |
| `deposited ID 2896` | O | 14 | 2893 | `2896` |

These two deposited searches also work on the [ionic gallery drawing](WORKSPACE_DESIGN.md#read-a-contact)
and its saved molecular JSON. The retained atom map supplies the
deposited index and ID. A gallery carrier index does not establish a
prepared topology index. Search by topology only when the drawing
provides that separate map.

The indices identify rows starting at zero. The ID is the original
identifier from the deposited file. Use its exact spelling. For a
numeric search with multiple results, choose a row in **Inspect target**
before pressing **Select target**. With the keyboard, press Tab from
the search field, use the arrow keys to choose, then Tab and Enter.
The active pick stays in place as you type. [Locate selection](WORKSPACE_DESIGN.md#locate-a-selection)
follows that pick.

![The two meanings of 2896 in the ASP D39 drawing](evidence/atom_search_oxygen_20261227.png)

Use the fields that the active view supplies.

| Search | Meaning |
| --- | --- |
| `topology 4416` or `prepared 4416` | Row 4416 of the prepared topology, shown as `atom:4` in the 1IEP STI drawing |
| `analysis 17` | Atom 17 on the analysis axis |
| `source 4076` | Source atom 4076 of the analysis, DN4 at prepared row 31 in 4G0C |
| `deposited 2896` | Atom at index 2896 of the deposited source |
| `deposited ID 2896` | Atom whose deposited identifier is exactly `2896` |
| `map 7` | Atoms carrying map number 7 in the molecular drawing. Numbers may repeat. |
| `isotope 2` | Atoms with declared mass number 2 |

In **Interaction View**, try `OD1 deposited 2896`. The inspector identifies
OD1 and **Select target** highlights the entire negative role. The search
`OD1 deposited 2897` returns no result because 2897 belongs to OD2. All
atom terms must match one member. The 1BRS system summary records deposited
indices only, so a search by deposited ID here returns no matches.

![OD1 matches in the three-atom negative role](evidence/atom_search_role_20261227.png)

## Find a participant in a prepared system

Open structure 0 and use **Search targets** in the interaction inspector.
Select a participant under **Participant roles** and press **Select target**.
The `atom:` label uses the analysis source index. **Prepared atom** gives
the topology row. A name, element or isotope appears only when the topology
supplies it. Clear the search to see the whole list again.

| Input | What to look for |
| --- | --- |
| `1iep-cation-pi.h5msm` | The empty result is evaluated. Read the model under the view title. The receptor has net formal charge +37 from RDKit PDB perception. STI retains the SDF charge +1. The result applies to this preparation. |
| `1brs-ionic.h5msm` | Search for `OD1` or `2896`. The negative ASP D39 participant includes OD1 at prepared index 17 and deposited index 2896. The [molecular drawings](#select-a-molecule-chain-or-residue) show both residues and their four peptide boundaries. |
| `4g0c-water-bridge.h5msm` | Search for `isotope 2`. The first hydrogen is D2 at prepared row 34 and source 4394. The second is DN4 at row 31 and source 4076. Both are element H, mass number 2. Select the observation to inspect all ten measurements. |
| `temporal-presence.h5msm` | The two observations have distinct native IDs. [Temporal presence](#summarize-temporal-presence) counts their structure once. |

The 1IEP model and ionic 1BRS map require the received file revisions.
The ionic map also requires the exact preparation report. A reused file
name or a historical record alone cannot identify current atoms. The
diagram JSON and SVG metadata keep these details in the indexed summaries.
Reopening a JSON document checks the declared correspondence. Reading the
original H5MSM is necessary to check the topology against its source.

### Read the measurements of an observation

Select an observation or one of its participant roles. Expand
**Measurements** below the inspector's selection. The heading gives the
local structure and native occurrence ID. Each row keeps the page's
value and unit. The distances come from the analysis. Zooming or moving
the drawing leaves them unchanged.

In `4g0c-water-bridge.h5msm`, search for `isotope 2`. Choose **leg 1
hydrogen** and press **Select target**. Five highlighted rows belong
to that leg of the bridge. Choose **leg 2 hydrogen** and select it.
The highlight moves to the other five rows. D, H and A in the angle
labels refer to the donor, hydrogen and acceptor. The middle letter is
the vertex. The hydrogen's isotope appears in the participant details.

![The 4G0C inspector shows the limits for each leg, all ten measurements and the five highlighted rows of leg 2](evidence/4g0c_limits_20261227.png)

**Clear selection** removes the table. If a new page fails verification,
the previous selection and readings remain available. **Host verified**
applies to that page. An ordinary JSON open without verification shows
**Unverified page measurements**. A [strict host](../desktop/README.md#verify-interaction-measurements)
can check the records, units, ranges and supported limits in a saved JSON
file. The original H5MSM supplies the coordinates for the additional check below.

If the host rejects a measurement, check the original analysis before
retrying. A geometric length cannot be negative. Positive and negative
centers must have the indicated charge signs. Check that both the
column and its record declare radians or degrees. A hydrogen bond angle
can reach 180°, while the supported ring plane and normal angles can
reach 90°. [Receiving rules](INTERACTION_INVESTIGATION_PROFILE.md#physical-domains-and-original-units)

### Compare an observation with its declared limits

In the [4G0C bridge](WORKSPACE_DESIGN.md#follow-a-water-bridge), choose
**DN4 31** in the second row or select **leg 2 hydrogen** in the
inspector and expand **Measurements**.
Read **Declared limits**, then compare the highlighted rows. In a narrow
inspector each label sits above its reading to keep the last digit and
unit together. Wider panels show both columns side by side.

- The hydrogen–acceptor distance is 0.24994569410173886 nm. It falls just
  below the strict 0.25 nm limit. The 0.3450967110825602 nm distance
  between the donor and acceptor has different endpoints.
- The D–H–A angle at the hydrogen is 2.605288168047515 rad. It must
  exceed 2.0943951023931953 rad. H–D–A has its vertex at the donor.
- Switch to **leg 1 hydrogen** to compare the other bond with the same
  limits. Every leg must satisfy both conditions.

For ionic 1BRS, the minimum distance of 0.24972514891376116 nm is within
the 0.35 nm maximum. Here the method includes equality. The legend also
reports the producer's allowance for rounding at the boundary.

The complete SVG shows the same limits. They describe the source analysis.
An unverified JSON can display them too. Check the verification message
before interpreting the measurements. If the host rejects a page, compare
the original analysis parameters, units and reference atoms with the
[supported profiles](INTERACTION_INVESTIGATION_PROFILE.md#checking-declared-limits).

### Check a measurement against stored coordinates

Open `1brs-ionic.h5msm`, choose structure 0 and select the negative
participant of ASP D39. In **Measurements**, the closest pair is
**NH2 (10) – OD1 (17)** and the distance is 0.24972514891376116 nm.
These are the stored atom indices. The deposited index of OD1 is 2896.
MolSysMT uses three nitrogen atoms from the positive center and two
oxygen atoms from the negative center to find the closest pair. The
inspector retains all seven atoms of the two groups.

![The measured ionic contact in 1BRS with the closest pair, the distance limit and both charges](evidence/1brs_limits_20261227.png)

**Coordinates checked** means MolSysMT reproduced this page's geometry
from the linked structure. For the ionic profile it also checked the
membership and formal charge of each center. On a water bridge each
leg retains its own donor, hydrogen, acceptor, three distances and two
angles. The host leaves the original readings unchanged.

**Records only** covers the synthetic examples, periodic observations
and methods outside the [coordinate profile](INTERACTION_INVESTIGATION_PROFILE.md#coordinate-checks-on-a-live-h5msm-page).
An empty page has no observation to check. The check applies to the
open page. Moving to another page or reopening a system session reads
the source again. The check does not travel with the saved JSON.

If a measurement disagrees, check which stored structure and chemical
state produced the analysis. A changed coordinate, an exchanged
hydrogen or an incomplete charged group can explain the refusal. A
separate message identifies unavailable coordinate or state data.
Keep the original analysis and coordinates together for comparison.

### Page through the historical 1BRS control

The [development recipe](reporting_protocol.md#executable-selectors) generates
`1brs-historical.h5msm` from the [legacy model](REAL_INTERFACE_PROFILE.md).
This 3,159-atom model has a separate preparation from the ionic file.
The control declares the existing edges covalent on a copy, assumes
complete connectivity and asks MolSysMT for Baker–Hubbard hydrogen bonds.
The H5MSM stores that declaration in preparation history.

Use [Compare hydrogen bonds](WORKSPACE_DESIGN.md#compare-hydrogen-bonds)
to see the donor change sides on the second page. The same roles are
available through the inspector.

1. Search for `atom:431` and select the donor in occurrence 0. The range
   reads **Showing 1–8**. The names of the search sides come from all
   selected topology rows, including atoms outside this page.
2. Choose **More observations**, then search for `atom:896`. The acceptor
   belongs to occurrence 15 in **Showing 9–16**. Display positions start
   at one. Native occurrence IDs in this query start at zero.
3. Use **Previous observations** to return. If the host returns overlapping
   pages, changes a shared atom or fails measurement verification, the
   previous page and selection remain available. Retry the same action.

[Chromium and standalone Qt results](evidence/system_interface_20261226.json)

## Follow roles across structures

1. Open structure 0 of `1brs-ionic.h5msm`. In **Browse molecules**,
   select **ASP D39** and open it in the Molecular View. Look for
   **Mapped to structure 0**.
2. Select the negative role of the ionic contact. The role contains
   CG, OD1 and OD2. Choose **OD1** to select that oxygen in the drawing.
   Its analysis index is 17 and its deposited index is 2896.
3. Use the **negative** button beside the drawing to return to that role
   in the diagram. The other five atoms in the drawing do not participate
   in this role. To inspect the positive group, open ARG A83.

The link requires a live drawing and page from the same analysis and
file, the same chemical preparation and exact atom maps. The host keeps
analysis, analysis-source, topology, chemical and stored atom indices
distinct. Every member of a role must resolve in the drawing. A filtered
role stays listed but cannot be selected until it is visible.

Changing structure keeps the original drawing and selection. The
workspace checks the new page before offering matches. A different
chemical state leaves the drawing independent. A modified draft keeps
the diagram in its original molecular context. Closing the catalogue or
reopening an ordinary workspace ends the live link. To restore it, open
the source file and both selections again or [resume a system session](#resume-a-system-session).

## Inspect a role in 3D

Stage the [browser](WORKSPACE_DESIGN.md#reproduce-the-comparison-gallery)
or [local Qt app](../desktop/README.md#inspect-a-trusted-h5msm-file) with
`--systems --viewer`. This adds the local MolSysViewer runtime to the
workspace. Use the same Python environment for staging and serving. The
3D panel needs WebGL. The two 2D views work independently with `--systems`
alone.

1. Open the ionic 1BRS file and choose **Open structure**. Draw ASP D39
   using **Browse molecules**, then choose **Open in 3D**. In the molecular
   inspector, [search by deposited ID and index](#find-an-atom-by-index-or-id).
   Selecting O with `deposited ID 2896` offers no ionic role. Selecting
   OD1 with `deposited 2896` offers **negative**. Choose that role to
   highlight CG, OD1 and OD2 (prepared indices 16, 17 and 18) in 3D.
   **Focus role in 3D** moves the camera on request.
2. Open the group list inside MolSysViewer and select ARG A83. The diagram
   selects the positive role. The 3D selection keeps all 11 residue atoms.
   Picking only part of a role cannot select that role.
3. In the [4G0C water bridge](WORKSPACE_DESIGN.md#follow-a-water-bridge),
   select the two hydrogens to follow source atoms 4394 and 4076 to model
   atoms 34 and 31. Choose **O 32** on the two rows. The same oxygen stays
   selected in 3D as its role changes from donor to acceptor.
4. Pick the DOD group in 3D. Three buttons distinguish its donor, hydrogen
   and acceptor roles by occurrence and participant index. Choosing a role
   highlights it in the comparison and keeps the group selected in 3D.

Studio and Add-ons open inside the 3D frame. With focus on a panel handle,
press **N** for Studio or **W** for Add-ons. Press the same key again
to close the panel. Scroll within Studio to reach the rest of its
controls. Below 612 CSS pixels of frame width,
an open panel needs horizontal scrolling to reach both handles. Closing
the panel restores the model to the available width and keeps the selection.
This requires the [panel notifications from MolSysViewer](LINKED_VIEW_PROFILE.md#prepared-system-workspace).

The three-structure temporal example has no recorded atom names or elements.
The 3D panel flags missing labels. Use the prepared atom indices in the
interaction inspector. A fresh MolSysViewer export must keep a missing
name or element as JSON `null`. An older exporter that substitutes text
for missing values cannot open that model. The 2D work remains available.

**Reload 3D** prepares a fresh model. A failed request leaves the previous
model available. If the Python host times out, retry with **Open in 3D**
or **Reload 3D**. **Close 3D** also cancels an opening in progress. A new
catalogue or diagram retires the link. If you move to another frame
inside MolSysViewer, use **Next structure** or **Previous structure** in
the workspace and reopen 3D for the intended diagram. The workspace
never moves an observation to a different structure. A saved 2D workspace
does not contain a live controller or an H5MSM file.

The [development profile](LINKED_VIEW_PROFILE.md#prepared-system-workspace)
requires a verified page, one chemical state, aligned topology, chemistry
and coordinate axes, and at most 8,192 atom–frame pairs. The reader's
serialized size and time limits also apply. A refused 3D model leaves both
2D views available.

## Compare two structures

1. Open structure 0 of `temporal-presence.h5msm`. Choose **Compare from
   structure 0**, then **Next structure**. Structure 0 (source 4) and
   structure 1 (source 9) were both evaluated.
2. The hydrogen bond appears once under **Present only in structure 0**.
   Its donor, hydrogen and acceptor have source indices 7, 8 and 12.
   Each occurrence shows its own hydrogen–acceptor distance of 0.19 nm.
   **Absent** has no measurement. For a contact with multiple columns,
   expand the measurement count beside its occurrence button.
   Use **Occurrence 0** and **Occurrence 1** to visit the original
   observations in the diagram. Returning to another page
   requires fresh verification. A failed read preserves the accepted pair.
3. Use **View structure 1** to revisit the evaluated empty page. Advance
   to structure 2 (source 18). It was never evaluated, so the comparison
   is unavailable. Go back one structure to restore the pair.
   **Clear comparison** releases the reference and leaves the current
   diagram open.

Comparison groups the same interaction type and ordered participant
roles using the native atom correspondence. It needs two complete,
evaluated pages with matching scope, criteria, preparation and full
atom coverage. A partial result, including a single page of a larger
query, cannot establish absence. You can still inspect its observations.
This comparison describes the two selected structures only. It computes
no temporal weights or aggregate. [Checks in Chromium and Qt](evidence/system_frame_comparison_20261226.json)

### Follow a participant across the pair

![Two occurrences in the reference, opposite the empty structure in the diagram](evidence/structure_pair_20261231.png)

The two headings identify the reference and the other page. **In diagram**
marks the page you are inspecting. The local, source and stored structure
indices can differ. Both columns include the chemical state index and the
complete evaluated count. **Swap reference** changes the comparison order
without changing the active drawing or selection.

- To see a donor with source index 7, choose **donor** in **Role** and
  enter `7` in **Source atom index**. An occurrence where 7 is the acceptor
  drops out. The index is exact. It refers to the source axis of this
  analysis, which can differ from a topology index or a deposited ID.
- **Show** limits the list to groups shared by both pages or present on just
  one specified structure. Swapping the reference keeps that structure
  selected in the filter. A search with no matches is distinct from an
  evaluated page with zero observations. **Reset filters** restores the
  groups without altering diagram visibility.
- Under **Occurrence 1**, select **donor [7]** with the pointer or Enter.
  The button visits that occurrence and its ordered participant. A
  participant with several atoms retains the full group. If that
  occurrence was hidden on the current page, only that occurrence is
  added to the drawing. **Back to comparison** returns focus to that
  participant. Selecting a different role in the diagram highlights its
  matching button when the group is listed.
- A visit to the other structure goes through fresh host verification.
  A failed read leaves the selection and pair intact. Clearing the
  comparison, swapping the reference or changing its filters cancels a
  pending comparison visit. Moving to a third structure compares it
  with the reference and starts with fresh filters.

### Share a structure comparison

Expand **Export comparison** and check the counts. The three files cover
the groups listed in the comparison, including their repeated occurrences.
Changing the diagram filter alone does not change that list. A group
removed by the comparison filters is omitted even from SVG metadata.
The two complete page totals remain available as context.

| File | What it contains |
| --- | --- |
| `comparison-evidence.csv` | One row per occurrence. A missing side of a listed group gets one **absent** row with empty occurrence, relation, evidence and participant fields. |
| `comparison-measurements.csv` | One row per original measured field, with its unit and occurrence. An absent side contributes no row. A measured zero remains zero. |
| `comparison.svg` | A standalone report with both frames, filters, roles, occurrences, measurements, absences and H5MSM digest. Its metadata includes the method, criteria, producer and evaluation scope. |

The tables include the named analysis, its H5MSM SHA-256 in `generation`,
both frames, the filter and the number of groups before and after filtering.
The `frames`, `filter`, `roles` and populated `participants` columns contain
JSON. Group numbers follow this comparison order. Identify original records
with the analysis, structure, occurrence and relation indices. Role order
and source atom indices distinguish changes of direction.

For the MolSysMT temporal reference above, the evidence table has three
rows. Two describe occurrences 0 and 1 in structure 0. The third records
absence in structure 1. The measurements table has two 0.19 nm readings.
Both structures were evaluated. Advancing to unevaluated structure 2
retires all three actions. Two evaluated empty structures can yield a
figure with no groups. The empty tables are disabled. An invalid index
or a filter with no matches on a populated pair disables all three files.

![Exported reference with two occurrences in structure 0 and an evaluated absence in structure 1](evidence/structure_pair_20261231.svg)

These reports describe the original H5MSM pages. A molecular draft cannot
recompute their interactions. [Save session](#resume-a-system-session)
restores the active page and any accepted temporal sample. To revisit the
comparison, use its reference and other structure indices on the same
source. [Checks and limits](reporting_protocol.md#verify-a-structure-comparison)

## Summarize temporal presence

Open a multi-structure H5MSM analysis with `--systems` in the browser
or standalone Qt. Expand **Temporal presence** below the navigation
controls. You can start here with both views empty.

1. Open `temporal-presence.h5msm` and leave both fields blank. Press
   **Summarize with MolSysMT**. All three structures are sampled with
   equal weights. Two were evaluated. The hydrogen bond was present in
   one of them, giving **1 / 2**.
2. Enter `2,0,1,0` in **Structure indices** and `2,1,50` in **Weights
   in local order**. Before submitting, check **Preview**. It should
   show `2 → 50 · 0 → 2 · 1 → 1`. This only describes your inputs.
   MolSysMT supplies coverage and frequencies after submission.
   Submit again. The sample follows first appearances,
   so the repeated 0 contributes once. The vector always addresses the
   local axis starting at 0. It must include every local structure,
   including those outside a chosen subset.

   | Local index in sample order | Source | Weight | Contribution |
   | --- | --- | --- | --- |
   | 2 | 18 | 50 | Never evaluated. Excluded from both sums. |
   | 0 | 4 | 2 | Two parallel occurrences. One presence adds 2 to both sums. |
   | 1 | 9 | 1 | Evaluated and empty. Adds 1 to the denominator. |

   The result is **1 / 2** with equal weights and **2 / 3** with the
   supplied weights. Try `1,2,0` with the same vector. The table follows
   the new order and the fractions stay the same.
3. Choose **Occurrence 0** or **Occurrence 1** for the original diagram,
   participant roles and verified measurements. The table folds. Expand
   **Temporal presence** again to return to the accepted summary. The
   highlighted row identifies the current structure. Use **View structure 1**
   and **View structure 2** to check the difference between an evaluated
   empty page and a structure outside the evaluation.
   When several relations are present, the occurrence buttons also show
   the native relation index. A subset can therefore start at relation 1.
4. Try weights `0,0,50`. The uniform result is still **1 / 2** and the
   weighted fraction is undefined because the evaluated weights sum to
   zero. Sampling only `2` leaves both denominators at zero. Sampling
   only `1` with equal weights gives an evaluated denominator of one
   with no observed relations. The table lists observed relations only.

### Export a temporal summary

Choose **Export accepted summary SVG** beside the sampling controls.
This works before opening any diagram. The figure describes the last
accepted sample, including its requested order and weights. Unsaved input
changes, refused requests and the current diagram filter leave it intact.
Changing the analysis retires all three exports.

Use **Export accepted coverage CSV** to trace each distinct sampled
structure in first-seen order. The table records its local, source and
stored indices, chemical state, weight and status. Pair each occurrence
with the relation at the same position in the two JSON arrays. For the
reference, occurrences `[0,1]` point to relations `[0,0]`. The status
distinguishes `evaluated_empty` from `unevaluated` even though both
rows have empty arrays.

Use **Export accepted relations CSV** for one row per observed relation.
It carries the original relation index, interaction type, ordered
participants with their role and atom indices, structures with presence,
numerators, denominators and fractions. A blank fraction is undefined.
With no observed relations only the coverage CSV and figure are offered.

Both tables carry the analysis identity, generation (file SHA-256),
source ID, method, evaluation mode, requested indices with repetitions
and the full local weight vector. Read list fields as JSON. In
`weights_by_local_index`, JSON `null` means uniform weighting. The
two denominators describe the accepted sample. For example, the
weighted denominator is 3 for the reference above. These exports are
independent of the [visible page tables](#print-the-measurements-of-selected-observations).

![Reference sample with two occurrences in one structure, an evaluated empty structure and one excluded structure](evidence/temporal_summary_20261228.svg)

Read each pair of bars against its printed numerator and denominator.
An undefined frequency has no filled bar and is labelled **undefined**.
The coverage table records excluded and evaluated empty structures
separately. It lists source and stored indices, chemical states and the
original occurrence indices. The SVG metadata carries the complete
MolSysMT summary, request, evaluation scope, frames and relation indices
in occurrence order. Use the printed H5MSM digest to identify the file.
To inspect individual measurements, open the occurrence and use the
[page exports](#print-the-measurements-of-selected-observations).

### Check whether the displayed structure contributes

The **Temporal presence** heading follows the diagram even when the
table is folded. For a subset it reports how many distinct structures
were sampled out of the whole analysis and how many of those were
evaluated. The message beside it refers to the displayed structure.

| Displayed structure | Uniform denominator | Weighted denominator |
| --- | --- | --- |
| Outside the sample | No contribution | No contribution |
| Sampled but never evaluated | No contribution | No contribution |
| Evaluated with zero weight | Counts once | Adds zero |
| Evaluated with positive weight, including an empty result | Counts once | Adds its weight once |

For example, keep structure 0 open and request just `1`. The heading
reads **1 of 3 sampled · 1 evaluated** and **Structure 0 is outside the
sample**. The two observations in the drawing belong to structure 0.
They do not contribute to this result. Filtering a drawing leaves the
summary unchanged.

If you edit the fields, **Restore sample and weights** brings back the
last accepted inputs without running a new query. **Save session**
records that accepted request even when you are looking at a structure
outside it. Reopening verifies the diagram and repeats the saved query.

### Interpret an occurrence or relation warning

An occurrence identifies a single observation. A relation can appear
in several structures with different observations and distances.
For example, **Relation 0** can have occurrences 0 and 1 in structure 0
and occurrence 2 in structure 1. Reusing occurrence 0 in structure 1,
or swapping the donor and acceptor of relation 0, would contradict the
first structure. Reversing the roles needs its own relation index.

The workspace compares new results with the displayed page, the other
side of a pinned comparison and the last accepted sample where available.
This includes a change of weights or sampling order. A conflict leaves
the accepted result in place and names the disputed index. Check the
original page and the participant list before retrying.
[How the indices are compared](INTERACTION_INVESTIGATION_PROFILE.md#check-the-original-occurrence-and-relation-indices)

### Limits of temporal presence

This is a summary over a sample of structures. It establishes neither
simultaneous contacts nor physical time, lifetime or binding probability.
The original pages retain the measured distances and angles. Saving or
exporting a diagram captures the current page. The sample and its links
remain in the live catalogue. A refused request preserves the previous
result. Changing the analysis or closing the catalogue clears it.

### Live query and limits

In Python, use the exact catalogue reference including the file digest.
With `payload` set to the bytes of the temporal reference, run the following.

```python
from devtools.molsysmt_adapter.system_inventory import inspect_h5msm

entry, = inspect_h5msm(payload, {})["analyses"]
sample = {"indices": [2, 0, 1, 0], "weights": [2, 1, 50]}
request = {"analysis": entry["analysis"], "presence": sample}
result = inspect_h5msm(payload, request)["window"]["presence"]
print(result["summary"]["report"]["relations"][0]["weighted"])
```

Use `None` for equal weights over the local axis.
The host calls `Interactions.temporal_presence` and joins the
original relation and occurrence indices from complete native queries.
Weights are finite, nonnegative and dimensionless. The browser checks
the requested order, both denominators, coverage, scope and atom maps.
Pages and summaries must agree on analysis identity, the four atom
maps, sampled source indices, evaluation scope, method, parameters,
software and units. These checks also apply outside the sample. The
displayed structure keeps its own preparation and observations.
Following a link to a sampled structure checks its frame, occurrences
and ordered participants. The host verifies the quantities again
before the diagram is replaced.
The existing 25-second client deadline, cancellation and stale-response
guards also apply to the summary request.

The current summary uses the [internal evaluation profile](INTERACTION_INVESTIGATION_PROFILE.md#checking-supplied-temporal-presence).
It requires a source ID, an explicit set of up to 4,096 evaluated atoms,
resolved prepared axes and one chemical state across evaluated structures.
Choose a compatible subset when the state changes. The profile accepts
up to 128 requested indices, 64 distinct structures, 256 relations and
256 occurrences per structure. It rejects truncated summaries. A source
link can open a later page of eight observations directly. Existing file,
request (4,096 bytes including the header newline), response and diagram
limits still apply. [Host results](evidence/system_temporal_presence_20261226.json)

## Inspect the saved analyses locally

Run the development helper in the Linux Python environment. It reads a
trusted local H5MSM file through the public MolSysMT interface. It is
available from this source checkout and supplies the workspace catalogue.

```bash
python -m devtools.molsysmt_adapter.system_inventory file.h5msm
```

Each catalogue entry names an analysis and the SHA-256 of the file
containing it. Use these two values together to ask for a window of
structures. The following self-contained example runs from the repository
root on Ixtlilton or a configured [shared mount](WORKSPACE.md#shared-development-data-on-ixtlilton).
It verifies the archive and copies a single member to temporary storage.

```bash
(
  set -euo pipefail
  data="${MOLI_DEV_DATA_ROOT:-/fast_data_2/MolI}/molsyssketcher/local_data"
  archive=native/structures-20261212/three-references.zip
  manifest="$PWD/devguide/shared-development-inputs.sha256"
  (cd "$data" && awk -v file="$archive" '$2 == file' "$manifest" | sha256sum --check --strict)
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  file="$work/temporal-presence.h5msm"
  unzip -p "$data/$archive" temporal-presence.h5msm > "$file"
  python -m devtools.molsysmt_adapter.system_inventory "$file"
  python -m devtools.molsysmt_adapter.system_inventory "$file" \
    --analysis temporal_presence_reference \
    --sha256 4659cbaaf14829d37fde9b55c5ccd725679dbae9f16b3550b465f399e3be7a6c \
    --offset 0 --limit 3 --resolve
)
```

| Analysis index | Source structure | Coverage | Occurrences |
| --- | --- | --- | --- |
| 0 | 4 | evaluated | 2 |
| 1 | 9 | evaluated-empty | 0 |
| 2 | 18 | unevaluated | 0 |

A zero occurrence count alone does not establish absence. The query
scope comes from the saved analysis. In this synthetic example the two
occurrences of the same relation in structure 0 count as one presence.
Structure 1 contributes to the denominator and structure 2 contributes
to neither sum. The owner report requests `[2, 0, 1, 0]`. MolSysMT samples
`[2, 0, 1]` in that order. Local weights `[2, 1, 50]` therefore appear as
`[50, 2, 1]` in the result. The uniform and weighted presence fractions
are 1/2 and 2/3. The [native comparison](../devtools/molsysmt_adapter/tests/test_system_inventory.py)
checks both with `Interactions.temporal_presence` and rereads the original
pages under Pint nm/ps and pm/fs. Ordinary inventory windows return
coverage and counts. The [explicit summary request](#summarize-temporal-presence)
asks MolSysMT for the aggregate.

## Other reference files

| File | Expected inventory and scientific scope |
| --- | --- |
| `1iep-cation-pi.h5msm` | 4,481 analysis atoms. One evaluated structure without observations under the stored charge model. The [directed hydrogen-bond page](PUBLIC_LIGAND_CONTACT_PROFILE.md) is a different analysis. |
| `1brs-ionic.h5msm` | 19 analysis atoms and one ionic occurrence. Inspect the [deposited map and four continuations](REAL_INTERFACE_PROFILE.md#mapped-1brs-ionic-residues) separately. The legacy 16 hydrogen bonds retain their own preparation. |
| `4g0c-water-bridge.h5msm` | 35 analysis atoms, one observation and ten measurement fields. The [bridge reference](PUBLIC_LIGAND_CONTACT_PROFILE.md#deposited-one-water-candidate-in-4g0c) preserves the experimental source axes and two deuteriums. |

## Resolve a prepared system

Add `--resolve` to the named window request as in the example above.
In Python use `inspect_h5msm(payload, request | {"resolve": True})`.
The additional `window.attachment` describes the relationship to the
prepared system in these exact bytes. The default request remains a
coverage query and works without any shared axes.

When `status` is `attached`, use the analysis atom index to look up
each of the four arrays in `atoms`. For instance, atom 2 in the temporal
example has source index 12 and occupies row 2 in topology, coordinates
and chemistry. These rows can have different orders in other files.

| Field | Meaning |
| --- | --- |
| `sourceIndices` | Original labels saved by the analysis. In 1BRS the OD1 entry is 17. Its deposited index 2896 requires the companion preparation report. |
| `topologyIndices` | Rows in the prepared topology. |
| `structureAtomIndices` | Rows on the atom axis of the structures layer. |
| `chemicalAtomIndices` | Rows on the atom axis of the chemical states layer. |

Each entry in `frames` carries the analysis, source and prepared
structure indices, the resolved chemical state and a preparation
reference. Structure 2 in the temporal example maps to source 18 and
prepared structure 2. It remains unevaluated even though its state is
known. `stateEvidence` distinguishes two cases.

- `explicit` means the structures layer declares a state link, as in
  1IEP and 1BRS.
- `implicit-single-state` means MolSysMT returned the only state through
  `msm.get(..., structure_chemical_state_index=True)` on a shared atom
  axis. The temporal example and 4G0C use this route. A declared unknown
  state cannot take this route.

The adapter reads MolSysMT's validated associations. The selected
analysis, structures and chemical states must each link their atom
axis to topology. The analysis must also link its structure axis to
the structures layer. Either direction works when the mapping is
unique for every needed index. Other direct declarations must agree.
The adapter checks every analysis atom and frame before returning a
window. A hole, ambiguous inverse or conflict with a declared analysis
state rejects the request even if the conflict falls on another page.

If a required axis or link is absent, `status` is `unattached` with a
`reason`. The original analysis reference, coverage and counts remain
available. Matching lengths and names carry no correspondence.
For an existing attachment, pass the selected frame's `preparation`
back alongside `resolve=True` to require the same state on every frame
in the requested window. Its owner is `MolSysMT`, its ID is
`chemical_states/<index>` and its generation is the file SHA-256.
A missing link, changed file or different state then rejects the request.
This identity only covers the stored preparation. Historical operation
indices, external models and molecular drawings need separate checks.

## Host contract and limits

Call `inspect_h5msm(payload, {})` with immutable bytes. The result has
`schemaVersion: 1`, kind `h5msm-analysis-inventory`, `fileSha256`,
`reader`, `interactionLayer` and `analyses`. The catalogue uses
`msm.h5msm.read_axis_sizes`. Only when no interaction axes exist does
it request the interactions layer to distinguish `absent` from `empty`.
A named analysis may itself contain no observations. Catalogue entries
are sorted by exact analysis name. This operation reads declared axes
and makes no claim about omitted payloads.

To select an entry, pass `{"analysis": entry["analysis"], "offset": 0, "limit": 2}`
as the second argument with the same file bytes. The reference carries
`owner`, `id` and `generation`. A private temporary file keeps discovery
and selection on the same bytes. The adapter restricts the interactions
read to the named analysis and checks the loaded axis sizes. Resolution
also requests associations and may query the stored chemical state. The
`window` reports the saved method, software, parameters, unit declarations,
evaluation scope, structure rows and `nextOffset` (null at the end).
Counts and coverage come from the native per-structure query with
`to_page(limit=0)`. Neither a coordinate array nor an occurrence table
is needed in this response. The reader can still materialize the selected
analysis in memory. A measurement unit declaration alone provides no
quantity verification.

For one resolved structure, include `"resolve": true`, `"limit": 1` and
`"pageOffset": 0` in the request. The optional `window.diagram` contains
the native page, correspondences, state evidence and original quantity
records. Use the native `next_offset` as the next `pageOffset` until it
is null. The browser and Qt send the structure request as one UTF-8 JSON
line of at most 4,096 bytes followed by the unchanged file bytes. Only
the file bytes contribute to its SHA-256.

For molecular selection use the same one-structure window. Replace
`pageOffset` with `"targets": true` to receive `window.targets` on an
attached analysis. Request a drawing with the chosen `target` (only
`kind` and `index`) and the exact `preparation` from the returned frame.
The client checks the original analysis, frame, target membership and
atom axes on receipt. An unavailable selection has a reason and no
document. A prepared document carries `provider.options.h5msm` version 1.
Its atom rows are keyed by semantic atom ID and include the analysis,
source, topology, chemical state and structure atom indices. Deposited
indices stay in the existing covalent continuation declaration.

For 3D, request `"viewer": true` and the same frame's `preparation` in
place of `target`. The response adds `window.viewer` with `runtimeSha256`,
`atomCount`, `structureCount` and the MolSysViewer `payload`. This
separate request can materialize the complete prepared model, up to
8,192 atom–frame pairs. The client creates a new binding from the
returned attachment only after checking the current verified page.

The development profile limits input to 8 MiB, catalogue size to 64
names, and selected axes to 8,192 atoms and 4,096 structures. A window
contains up to 64 structures. Resolution applies the same atom limit
to each prepared layer and a 4,096 limit to the structure and chemical
state counts. Serialized inventory output is limited to
1,000,000 ASCII bytes before optional pretty printing. A bad request,
unknown or stale reference, unsupported profile, missing dependency
or failed native read produces an error and no inventory. The CLI can
exit with status 2 for argument syntax or 1 for inspection failure.
These data bounds alone cannot constrain decompressed HDF5 allocation.
The separate process limits above apply to the supervised workspace
worker. Direct calls to the adapter run inside the caller's process.

## Connecting the views

The remaining design is provisional. A workspace should open with no
inferred relationship. An independent molecule is valid on its own.
For an attached analysis, first establish which system, preparation,
chemical state and source indices are involved. A relationship between
two equal-sized layers needs an explicit owner association. Distinguish
the index within an analysis, the source index and a deposited atom
index supplied by a preparation report. A frame number is not a time.

Use the existing [page](MOLSYSMT_INTERACTIONS_PROFILE.md),
[comparison](INTERACTION_INVESTIGATION_PROFILE.md#mapped-comparisons)
and [3D selection](LINKED_VIEW_PROFILE.md) contracts. Stage a change
against the accepted file generation, analysis and structure. Replace
views together only after validation. Keep the previous pair on failure.
A stale selection must never act on a replacement. A saved session
must retain source identities and presentation intent while acquiring
fresh verification and live model bindings when reopened.
