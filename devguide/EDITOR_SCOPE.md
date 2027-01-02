# Editing scope for 0.5.0

2026-12-31 · [Forgejo #92](https://git.uibcdf.org/MolI/molsyssketcher/issues/92)

D60 implements terminal atom replacement and neutral terminal F, Cl, Br
and I on the implicit-H C/N/O graph. The
[editor instructions](EDITOR.md#basic-molecular-editing-in-the-workspace)
describe the actions. The [provider probe](evidence/editor_scope_20261230.json)
records the baseline and the [development receipt](evidence/draft_profile_20261231.json)
records the later host checks. The version horizon remains provisional.

## Replacement and identity

With ethanol as the retained source, changing the element of `atom:2`
from O to N under the same ID raised `UnsupportedFeatureError`.
Replacing that atom and its incident bond with `draft-atom:1` and
`draft-bond:1` produced `CCN`. The baseline draft receiver transferred
the graph to MolSysMT and reopened the H5MSM 1.0 topology with both
new labels and zero structures. The two carbons and their bond retained
their IDs. This is a provider control for a proposed user action.

The editor records a single history entry for a terminal atom with one
single bond. The old atom and bond IDs retire, and the other endpoint
survives. In both hosts, Undo restored the oxygen and its selection.
Redo restored the nitrogen. Undo followed by a replacement with fluorine
allocated `draft-atom:2` and `draft-bond:2`. The original ethanol and
the historical interaction remained inspectable. RDKit controls validation
and the editor retains a correctable draft after a refusal.

## Chemical limits

The table describes the pre-extension provider probe.

The provider probe passes the original SMILES through RDKit, reads back
the MOL block, removes conformers, converts to MolSys, writes and reads
H5MSM 1.0 and returns to RDKit. It compares canonical isomeric SMILES
and ordered atom and bond attributes separately. The baseline editor
independently tries to open each original as a draft.

| Cases | Observed result | Proposed scope |
| --- | --- | --- |
| `CCO` | Draft admitted and native round trip passed | Control |
| `CCF`, `CCCl`, `CCBr`, `CCI` | Draft refused. Native chemistry and ordered attributes survived | Test terminal single bonds first |
| `[13CH3]CO`, `C[NH3+]` | Draft refused. Each native example survived | Require explicit isotope, charge and hydrogen handling before admission |
| `c1ccccc1` | Canonical SMILES survived. Ordered bond attributes changed | Require aromatic graph and depiction checks |
| `C[C@H](O)Cl`, `CC=CC` | Draft refused for stereo. Native SMILES survived | Require a separate decision on assigned and potential stereo |
| `[CH3:1]CO` | Atom map 1 disappeared on return from MolSys | Require an explicit owner contract for map numbers |
| Ethanol in MOL and single-record SDF | Both draft sources refused | Preserve original declarations and check source axes before expanding the input formats |

The mapped atom survived the RDKit MOL readback. The direct conversion
from RDKit to MolSys and back already changed `[1, 0, 0]` to `[0, 0, 0]`
before any H5MSM operation. [MolSysMT #828](https://git.uibcdf.org/MolI/molsysmt/issues/828)
classifies `atom_map` as unsupported source metadata. Map numbers do
not identify atoms on the native topology axis. The workspace keeps
mapped SMILES read-only and offers the original text. The
[handoff](../devtools/molsysmt_adapter/receive_draft.py) now requests
`msm.convert(..., strict=True)` before checking atom and bond correspondence.
If the provider refuses, the receiver reports `DraftTopologyError` with
the original cause. A matching topology alone cannot authorize the transfer.
[Mapped and unmodified controls](../devtools/molsysmt_adapter/tests/test_workspace_draft_handoff.py) ·
[Forgejo #96](https://git.uibcdf.org/MolI/molsyssketcher/issues/96)

## File compatibility

The two draft kinds, RDKit requests and results, and the validated owner
handoff use schema 2 if the source or the submitted graph contains F, Cl,
Br or I. C/N/O files retain schema 1. The original SMILES and prepared
context stay attached. Reopening restores the selection and requires
validation before exporting. The single-view control removes Cl from
`CCCl` and still uses schema 2.

The reader at `be8fcf5` accepted the version 1 nitrogen replacement and
refused the four version 2 pairs and the single-view file. Its MolSysMT
adapter refused the four version 2 handoffs. The new hosts produced
identical bytes for 13 of 18 file pairs. Each validation has its own
revision and each standalone import has its own generation. The comparison
checks these fields separately, verifies every received input digest and
compares the remaining declarations exactly.

For each halogen, RDKit read back the SMILES and MOL. MolSysMT revalidated
the owner file, wrote H5MSM 1.0 and reopened the exact atom and bond IDs,
types, endpoints and orders with zero structures. The chemistry remains
bounded to the documented profile. Explicit hydrogen declarations, isotope
labels, charges, maps, radicals, aromaticity and assigned or potential
stereo stay outside this editing scope.

Run the probe from the development checkout with the recorded providers
in a fresh disposable directory. Keep only the report and clean up the
generated topologies after checking them.

```bash
python -B -m devtools.editor_scope "$work/editor-scope"
```

## Draft integrity and response time

The [January receipt](evidence/draft_integrity_20270101.json) covers #125 through #134 on Linux.
The native worker now checks that a retained ID belongs to its source.
A new atom or bond must use its own `draft-atom:` or `draft-bond:`
namespace and a positive decimal ordinal without leading zeros. The
ordinal must leave room for the next safe integer. The workspace file
also checks the saved counters. A retained bond keeps its endpoints
while its order may change. The worker reads both exports and checks
the ordered native graph before returning them. The MolSysMT receiver
independently revalidates each submitted handoff.

The editor checks the response fields and the provider, then binds the
molecule, original MOL reference, chemical state, preparation and
depiction to the requested revision. It compares provider indices with
the submitted graph. When the graph is unchanged, a failed revalidation
preserves the accepted drawing and selection, with exports disabled.
A chemical edit immediately retires the previous drawing.

Chromium and Qt exchanged the version 1 nitrogen draft, all four version
2 terminal replacements and the single-view chlorine removal. Each
reopened file needed fresh validation. MolSysMT read the 12 handoffs
and reopened the corresponding H5MSM 1.0 topologies with zero structures.

The following medians are milliseconds for six substitutions and six
explicit checks per host in one staged run. The intervals start at
button activation, request submission and provider reply respectively.
The final interval includes checking the response and making the drawing
and exports ready.

| Host and action | Before submission | Host round trip | Reply to readiness |
| --- | ---: | ---: | ---: |
| Chromium replacement | 121.5 | 397.2 | 5.2 |
| Qt replacement | 122.1 | 381.0 | 7.8 |
| Chromium validation | 1.6 | 408.6 | 5.1 |
| Qt validation | 2.2 | 432.8 | 7.9 |

The automatic delay includes 120 ms for grouping edits. The host round
trip includes worker execution and communication. A separate control
used the exact same fluorine request. Three fresh source calls took
328–398 ms, and three archive calls took 334–348 ms. A diagnostic Python
process spent 40 ms starting, 124 ms importing and 120 ms on its first
preparation, including lazy imports. Three repeated preparations in
that process took 1.5–2.1 ms. All ten results matched byte for byte.
These were local controls for one small graph. Both hosts used
fresh workers in that run. The [repeat procedure](reporting_protocol.md#verify-draft-integrity-and-measure-preparation)
records the measurement boundaries.

## Reusing the draft worker

The [worker receipt](evidence/draft_worker_20270102.json) records
#135 through #144, with the staged Linux workspace and the same
editor profile. The loopback server and standalone Qt application
each retain one draft worker for up to 16 replies or 15 seconds of
inactivity. A request still carries its complete original source,
graph and revision. The worker validates each request separately.
Only the draft path uses the stream. Source preparation, page checks
and structure reading retain their own workers.

The private `--draft-stream` route accepts one base64-encoded request
per line and returns one JSON line. The 1,000,000-byte input limit
applies to the decoded bytes. The host limits each response to
2,000,000 bytes including the newline. This preserves the original
JSON for duplicate-member checks. Each job has a ten-second deadline.
Cancellation, timeout, a foreign revision or malformed output
retires the process. The next request starts fresh. The server
awaits worker exit on shutdown. Qt retains the existing one-reader
queue and retires its draft process on window close.

The comparison used eleven requests, including source openings,
nitrogen and the four terminal halogens, chlorine removal, two
refusals and a repeated nitrogen validation. The full replies matched
byte for byte between eleven separate archive invocations and each
of the two streams. The fresh calls totaled 3.39 s. The source stream
took 335 ms and the archive stream 343 ms. These times include starting
and exiting Python.

The [host procedure](reporting_protocol.md#verify-bounded-draft-worker-reuse)
measured six automatic substitutions and six explicit validations
per host. Median request times in milliseconds include the provider
and communication. The initial shortcut remains a fresh call.

| Host | First opening | Replacement | Explicit validation |
| --- | ---: | ---: | ---: |
| Chromium, fresh workers | 389.2 | 368.3 | 381.0 |
| Chromium, bounded reuse | 345.6 | 25.3 | 19.5 |
| Qt, bounded reuse | 460.0 | 8.6 | 9.9 |

The earlier Qt measurement above used fresh workers in a separate
run. The automatic path still waits about 120 ms after the edit.
The six replacements include the new worker after the first 16
replies. A single replacement then took 340 ms in Chromium and
372 ms in Qt. These staged samples describe one small-graph profile.
A physical workstation and a representative distribution remain
necessary for adopting a performance budget.

## Timings and installation

The December [profile selector](reporting_protocol.md#terminal-editing-and-file-compatibility)
ran three fresh processes per host in Ixtlilton with one CPU of quota.
Times in milliseconds include the automation, dialog handling and wait
for the resulting UI state. The replacement includes the automatic
120 ms quiet period. The explicit validation starts after reopening.
These are development measurements for small graphs.

| Action | Samples per host | Chromium median (range) | Qt offscreen median (range) |
| --- | ---: | ---: | ---: |
| Replace and refresh | 18 | 770.5 (658–1521) | 695 (640–1185) |
| Save paired draft | 12 | 155 (119–223) | 218 (188–275) |
| Reopen draft | 18 | 75 (31–105) | 236 (188–336) |
| Validate and enable owner export | 18 | 577 (491–686) | 638.5 (524–694) |

The refresh and validation paths accounted for the longest waits.
The January measurement above separates startup, preparation and drawing. The observed ranges include a first fluorine
replacement above one second in each host.

The development installation uses Node 24.22.1, npm 11.19.1 and
`MolI_dev@3.14` with the pinned provider revisions in the receipt.
A fresh offline install of the locked JavaScript dependencies passed
the clean package consumer. A private wheel built with `--editor --systems`
ran the same journey from outside the checkout using the shared Python
dependencies. Compare the installed tree with an independently staged
app from the same inputs, including the README. The manifest changes
when that file changes. This checks application reproducibility in the
provisioned Linux environment. The wider installation and performance
questions remain open.
