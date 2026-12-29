# Native frame investigation

The investigation gallery opens two independently mounted Interaction SVG
views. Each pane retains its exact native analysis, scientific criteria,
producer, frame, parent context, evaluation scope, coverage and figure
export. A pane can browse supplied frames and still inspect its latest
historical record. [Forgejo #25](https://git.uibcdf.org/MolI/molsyssketcher/issues/25)

## Frame navigation

`InteractionSvgView.replaceFrame(expectedDocumentGeneration, diagram)`
receives another frame of the exact current analysis and source axis. The
scope includes method, criteria, producer, units, evaluation selection,
chemical state and preparation for each parent. The source position,
layout, frame evaluation and occurrence list belong to each individual
page. The host selects and supplies the next page. The awaited replacement
publishes measured geometry and native data together, or preserves the active
frame on refusal. Successful navigation retains the outgoing historical
snapshot. `replacePage` continues to navigate native query windows within one
frame.

The gallery's structure selectors represent the accepted prepared frames.
If native verification refuses a frame, the selector keeps the prior
choice and leaves both panes and their comparison intact. A file accepted
through **Open diagram** is labeled **Opened diagram**, even when its native
structure index matches a prepared frame. Choosing a prepared frame from
that state opens it as its own analysis. Later changes within the prepared
analysis use ordinary sibling-frame navigation and preserve its history.

Chromium and Sabueso Qt verify refusal and recovery with the pinned Python
verifier. They also open the charge-defined 1IEP structure 0 from a file and
return to the prepared temporal structure 0 while the right pane stays
unchanged. [Frame choice receiving](evidence/investigation_frame_choice_20261130.json)

The source-development fixture invokes the public MolSysMT ionic method. It
receives two native observations in frame 0, evaluated-empty frame 1 and
unevaluated frame 2. The source-summary panels retain exact source atoms
and do not claim chemical preparation. The Python boundary verifies physical
records with PyUnitWizard and the receiver preserves each record.

The investigation also receives the owner-supplied three-structure aggregate
and its original pages in a separate panel. [MolSysMT #665](https://git.uibcdf.org/MolI/molsysmt/issues/665)

## Mapped comparisons

`compareInteractionDiagrams(left, right)` returns independently attributed
side descriptions. The caller can add an explicit `InteractionComparisonCorrespondence`
whose authority and two exact target references come with a one-to-one map of
native analysis-local atom indices. A map must agree with both source atom
bindings. The mapped result requires the same source and native analysis,
criteria, chemical states and preparation, complete evaluated pages and
correspondence over the entire represented atom axis.

The returned rows distinguish presence on the left, right or both sides.
Each row uses the native interaction type, ordered participant roles and exact
mapped constituent sets. Occurrence indices stay separate within each row,
including parallel occurrences. Unevaluated, partial and incompatible contexts
retain their side descriptions and have an unavailable presence comparison.
Comparisons concern native presence in the supplied frames. Each pane exports
its own original scientific figure context.

### Check the original occurrence and relation indices

MolSysMT assigns an occurrence index to one observation in the complete
analysis. Its relation index identifies the interaction type, ordered
participant roles and ordered constituent atoms. Several occurrences of
one relation can have different measurements, even in one structure.
The compact relation table on a page can put the same relation at a
different position. Join by its native index.

Use `getInteractionRecordConflict(left, right)` with two admitted pages,
two temporal summaries or one of each. Both must have the same analysis
owner, name and generation. A different analysis raises `invalid-input`.
The function returns `null` when the shared indices agree, or a frozen
`{ kind, index }` identifying the conflicting occurrence or relation.
For the same query, a shared occurrence must keep its row position
including the window offset. Separate queries may shift that position.
Each structure in a temporal summary describes its complete query.

An empty intersection supplies no evidence of absence. Callers still
check scope, source maps, coverage, chemical preparation and original
measurements. On a conflict, a mapped comparison reports
`unavailable`. The two independent descriptions remain available.
Frame and observation navigation reject a conflicting replacement
before publishing it. [Workspace checks](TESTS_AND_VALIDATION.md#native-records-across-structures)

## Host revision and history

`view.invalidate(notification)` accepts a frame event for the exact live
instance and scene generation. Parent and chemical-edit events also name the
affected parent index. It retires the active root, input handlers, queued
work and late candidates before the host opens a new result. The immutable
`state.historical` preserves one outgoing snapshot, inspection and scientific
layer bundle. The host can read or export that data as history, and supplies
fresh analysis data for subsequent live actions. Closing a view clears its
internal history while the other pane remains independent.

Hosts own the revision notifications and their ongoing provider requests.
The lifetime control retires a request pending on an already accepted scene
and receives a higher generation when the host supplies another frame. A
separate controller control exercises a still-running, aborted preparation
and a retired queued request.

## Receiving

```bash
npm run build
investigation_work=$(mktemp -d)
python -m devtools.molsysmt_adapter.investigation "$investigation_work/inputs.json"
node devtools/stage-interaction-investigation.mjs "$investigation_work/site" "$investigation_work/inputs.json"
node "$investigation_work/site/server.mjs"
```

The Chromium and Qt receivers use the same staged artifacts:

```bash
MOLSYSSKETCHER_BROWSER_EXECUTABLE=/usr/bin/google-chrome \
  node devtools/receive-interaction-investigation.mjs chromium \
    "$investigation_work/site" "$investigation_work/chromium"
PYTHONPATH="$sabueso_checkout" \
  node devtools/receive-interaction-investigation.mjs qt \
    "$investigation_work/site" "$investigation_work/qt" "$sabueso_checkout"
python -m pytest --receptor=llm devtools/molsysmt_adapter/tests/test_investigation.py
```

The receivers include a real native-role click, mapped and independent
comparison, sample coverage changes, exact history, stale and foreign
refusal, pending replacement retirement and independent disposal.
[Exact receiving evidence](evidence/interaction_investigation_20261125.json)

## Three owner reference analyses

The checksum-bound [MolSysMT archive](https://git.uibcdf.org/attachments/e4668de2-6c12-48c5-85ca-5ddf44df236e)
supplies three independent H5MSM 1.0 analyses and their owner reports.
The development receiver verifies the ZIP SHA-256 and all eleven member
digests. It reads the named analyses with the public H5MSM and native page APIs.
BindingMT's independent native receiving and the browser and Qt receiving
have separate scope. [MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662)

| Case | Observed in Chromium and Sabueso Qt | Remaining scope |
| --- | --- | --- |
| Temporal presence | The separate aggregate exposes uniform 1/2 and weighted 2/3, the weights 2, 1 and 50, and both parallel occurrences of structure 0. Structure 1 is evaluated and empty. Structure 2 stays unevaluated. The three original pages expose source structures 4, 9 and 18 and roles on source atoms 7, 8 and 12. | I3.2 is complete for this supplied-reference profile. MolSysMT retains the general aggregation API and policies for additional schemes. |
| 1IEP cation–π | Structure 0 is evaluated empty under the explicit RDKit receptor charge model. The native page keeps the 4,481-atom axis, evaluation selection, criteria and original charges' provenance. The ligand is the retained RDKit-prepared 69-atom STI depiction. | I5.1 retains broader chemistry and independent scientific review. The evaluated-empty result applies to this charge model. |
| 1BRS ionic | The native panel exposes one observation at 0.24972514891376116 nm. The positive role contains four atoms and the negative role three. The ARG A83 and ASP D39 drawings retain all 19 atoms and carry four mapped open covalent marks, also listed alongside the view. [Mapped profile](REAL_INTERFACE_PROFILE.md#mapped-1brs-ionic-residues) | I5.2 retains broader chemistry and independent researcher review. The two Gly fragments and 16 historical hydrogen bonds retain their separate source identities and preparations. |

The TypeScript package exports `prepareInteractionTemporalSummary` and
`renderInteractionTemporalSummary` for independent presentation of the
supplied native report. It preserves the immutable report and both axes.
The scientific aggregate is supplied by MolSysMT. The browser tables present
the owner values and the original pages preserve the recorded occurrences.

### Checking supplied temporal presence

The reference reader and summary table check uniform counts and weighted
totals against each structure's declared coverage. One structure contributes
its weight once per observed relation, even with parallel occurrences.
An evaluated empty structure contributes to the denominator. An unevaluated
structure contributes to neither total. For the supplied reference this
gives 1/2 and 2/3. A zero denominator displays as undefined.

For finite nonnegative weights the client checks binary64 sums with a
single rounding step, in agreement with MolSysMT's `math.fsum` profile.
The table retains the supplied results. These checks establish internal
consistency only. MolSysMT owns the original query and aggregation.

The [live H5MSM workspace](SYSTEMS_PROFILE.md#summarize-temporal-presence)
requests this report from MolSysMT. `inspectInteractionTemporalSummary`
returns the admitted immutable summary and both denominator checks,
including when the owner returned zero relation rows. The client matches
them against the explicit owner totals before it presents the table.
The table stays separate from the current source diagram.

### Trusted Python verification

Pass an `InteractionPageVerifier` as the third argument to
`createInteractionSvgView` or `createSketcherWorkspace` to require successful
host verification of the exact immutable candidate page. The verifier receives
the request scope and cancellation signal. Verification repeats when reopening,
including after loading a previously saved snapshot. The local example sends
the native columns and original record text to the trusted Python host.
PyUnitWizard checks the seal and verifies each expected field and dimension in
the declared receiver unit. The receiver compares each value with the native
column before accepting the replacement.

A refused verification preserves the accepted diagram, selection and camera.
The workspace also preserves the other pane. `pageVerifiedByHost` describes the
current in-memory acceptance. The [strict Qt build](../desktop/README.md#verify-interaction-measurements)
runs the Python verifier locally. A browser without a Python host retains
the original record text and native values. Independent browser seal verification
is outside the current scope. A possible first verified
browser profile would cover the native ionic columns `distance` in nm and
`positive_charge` and `negative_charge` in e, with finite one-dimensional
float64 including evaluated-empty columns.
[PyUnitWizard #82](https://git.uibcdf.org/MolI/pyunitwizard/issues/82#issuecomment-12214)

```bash
npm run build
python -m devtools.molsysmt_adapter.bindingmt_references VERIFIED_ZIP INPUTS
node devtools/stage-interaction-investigation.mjs SITE INPUTS --verify-quantities
node devtools/receive-owner-interactions.mjs chromium SITE CHROMIUM_EVIDENCE
node devtools/receive-owner-interactions.mjs qt SITE QT_EVIDENCE SABUESO_SOURCE
python -m devtools.check_owner_exports owner-references INPUTS EVIDENCE
```

The separate trust controls use
`python -m devtools.molsysmt_adapter.investigation INPUTS --verification-controls`,
the same staging flag, and `devtools/receive-quantity-verification.mjs` in both
hosts. They exercise an altered seal, a sealed distance with time dimensions,
a changed column and missing original record text. The rerun imported the
source archive of PyUnitWizard `3be57cecd12592884bca88b6ce54d5e1cbbaa744`
in both hosts and independently checked each native measurement in the saved
JSON and SVG under Pint pm/fs.
[Forgejo #51](https://git.uibcdf.org/MolI/molsyssketcher/issues/51) ·
[Executed receipt](evidence/owner_references_20261128.json)

### Physical domains and original units

`verify_quantity_records` receives one finite numeric scalar per native
occurrence and field. Every column, including an empty one, needs its
explicit native unit and original PyUnitWizard record. The reader checks
the seal, field identity and expected dimension. When the units coincide,
it compares the original values as well. It then extracts both columns
through `puw.get_value(..., to_unit=...)` with the same explicit target
and requires exact equality. Saved values and units remain unchanged.

A native measurement must be finite and its absolute value must be
less than 2⁵³ in the supplied unit. Above the safe integer limit a
JSON reader can silently change an integer. The TypeScript reader
checks the page even without a verifier. Python checks each item in
the input list before building a numeric array, then checks both
the page array and the decoded record before conversion. For values
outside this range, the producer must choose a suitable unit and
issue a matching record. [Mixed-column control](archive/mixed_measurement_range.md)

The [received method profiles](INTERACTION_TOPOLOGY_PROFILE.md) supply
the physical meaning. The following checks apply after conversion.

| Measured field | Accepted domain |
| --- | --- |
| Distances, offsets, heights and deviations | Nonnegative in nm |
| Positive center and cation charges | Greater than zero in e |
| Negative center charge | Less than zero in e |
| D–H–A and H–D–A angles, including every water bridge leg | 0 through π radians |
| Ring plane and normal angles for the supported least-squares profiles | 0 through π/2 radians |
| Potential energy | Either sign or zero in kJ/mol |

Pint admits conversion of dimensionless ratios to radians. The host
therefore checks both original angular units with PyUnitWizard. It accepts
radians and degrees, including aliases recognized by Pint. A percent or
bare ratio fails even if the values agree after conversion. The record
check alone cannot establish agreement with coordinates, check the
declared limits or identify the author of a file. A value in range can still
belong to the wrong source.
See the [cross-structure checks](#check-the-original-occurrence-and-relation-indices)
and the [measurement controls](TESTS_AND_VALIDATION.md#checking-the-physical-meaning-of-measurements).

### Checking declared limits

After the quantity checks, the Python host compares existing measurements
with the limits in the same native page. The strict JSON verifier and
the H5MSM reader use this check. For these methods a temporal request also
checks the complete occurrence set of each sampled structure before
asking MolSysMT for presence, including structures of zero weight.
Browsing the inventory alone does not verify the observations.

| MolSysMT profile | Accepted native declaration and comparison |
| --- | --- |
| Ionic minimum distance | A positive finite maximum in nm, `less_than_or_equal` and `one_float64_ulp`. Accept up to the next larger binary64 value after the maximum in nm. |
| Baker–Hubbard, nitrogen/oxygen | `baker_hubbard_hbond@1` with strict comparisons. H–A must be below the positive finite distance threshold in nm. D–H–A must exceed the finite angular threshold in [0, π] radians. |
| Indexed water bridge | One or two water molecules. The declared leg method and profile must match the nested Baker–Hubbard definition. Apply both comparisons independently to all two or three legs. |

The threshold records have fixed native units, `nm` and `radians`.
The measurement columns and their seals can use other compatible units.
After checking the original values in like units, the reader uses
PyUnitWizard for both conversions. With the corrected Pint length
path it passes the original integer columns through directly. The
host checks the bound in the original units too when they differ.
A conversion that rounds a boundary into the accepted
range cannot turn equality into a strict inequality. No coordinate
tolerance is applied to these tests. Empty pages still require valid
declarations, but have no measured rows to compare.

`describeInteractionLimits(page)` returns the source description for
these profiles or `null` when the declaration is unavailable or
unsupported. The inspector and SVG retain the threshold digits and the
comparison operators. This text does not certify a file. Other methods
retain their existing checks. Only MolSysMT determines which interactions
exist. These comparisons cannot establish completeness or recover a
missing observation.

### Coordinate checks on a live H5MSM page

Once the native page, record text and preparation agree, the inventory
worker takes the stored frame from the structure link and resolves each
native occurrence through its relation. It maps that relation's analysis
atoms onto the structure axis. Source IDs and deposited row numbers remain
available to the inspector. Only stored indices enter coordinate queries.
The geometry comes from the prepared H5MSM layer, which may differ from
the deposited structure. The reader never uses diagram positions.

For an observed page with explicit `pbc=False`, these profiles use public
MolSysMT operations on the stored frame.

| Received observation | Checks |
| --- | --- |
| Paired geometric contact or BindingMT Cartesian contact | Two single-atom roles and their paired distance via `structure.get_distances`. |
| Baker–Hubbard nitrogen/oxygen hydrogen bond | Three distinct atoms with the declared elements. Three paired distances and two ordered triplets via `structure.get_angles`, with H and D respectively at the vertex of D–H–A and H–D–A. |
| Water bridge with one or two mediators | Each directed leg as above. Consecutive legs must share one oxygen. A second mediator uses a distinct oxygen. The nested hydrogen-bond parameters must agree on state and periodicity. |
| Ionic contact from formal charges | `physchem.get_charge_centers` on the exact state supplies complete memberships, charges and geometry-reference atoms. `structure.get_minimum_distances` returns list positions that the reader maps back to stored atom indices. |

The owner operations standardize their output. A local Pint context
supplies nm, radians and elementary charges even when the caller only
configured length and time. The reader requests explicit target units,
leaves the original columns intact and restores the caller's policy.
The absolute tolerance for a fresh calculation is 10⁻¹² nm or 10⁻¹² rad
with zero relative tolerance. It covers floating-point roundoff. Charge
values and the original quantity record checks require exact agreement.
The reader refuses a mismatch before publishing the candidate.

The worker limits the materialized structure layer to 262,144 atom and
frame combinations. The ionic route also requires MolSysMT to load the
common topology, chemical state and coordinates as one aligned model.
Exceeding these limits prevents the check and the replacement. The
client matches the live result to its frame, method, native occurrence
and relation indices, roles, values and units before showing it.

This check covers the selected observations. It does not repeat the
interaction search, establish its completeness, infer missing chemistry
or check periodic images. Ring geometry, energies and the synthetic
presence examples keep their existing field and record checks. Session
files contain no coordinate verdict. The host reads the source again
on replay. [Executed controls](TESTS_AND_VALIDATION.md#matching-participants-to-stored-coordinates)

### Reusable checks proposed to the providers

The [workspace host](https://git.uibcdf.org/MolI/molsyssketcher/issues/67)
uses MolSysMT for detection, distances, angles, charge centers and temporal
presence. PyUnitWizard handles quantities and conversion. As of
2026-12-28 both MolSysMT proposals remain open. The PyUnitWizard
correction passed the [consumer checks](TESTS_AND_VALIDATION.md#integer-lengths-and-the-exact-range-of-measurements).

| Provider proposal | Current consumer work and condition for removal |
| --- | --- |
| [MolSysMT #787](https://git.uibcdf.org/MolI/molsysmt/issues/787) | [Compare saved measurements with the declared method](../devtools/molsysmt_adapter/_private/profiles.py). Replace the local comparisons when the provider can check bounded pages without coordinates and distinguish the four valid controls from the eight contradictions in the [limit checks](evidence/declared_limits_20261227.json). |
| [MolSysMT #788](https://git.uibcdf.org/MolI/molsysmt/issues/788) | [Assemble geometry queries by role](../devtools/molsysmt_adapter/_private/system_geometry.py). Delegate this step when an occurrence can be measured on the linked model with its original indices, chemical state and reference atoms. Repeat the [coordinate checks](evidence/stored_geometry_20261227.json), including changed coordinates and permuted axes. |
| [PyUnitWizard #95](https://git.uibcdf.org/MolI/pyunitwizard/issues/95) | Accepted on [3c23d7c](https://git.uibcdf.org/MolI/pyunitwizard/commit/3c23d7c8963802320223e3512dd8fc1af9dd588a) and [9438a91](https://git.uibcdf.org/MolI/pyunitwizard/commit/9438a918b25ea453e5ccfd63a9b161aa2bf9f1c7). The [adapter](../devtools/molsysmt_adapter/projection.py) checks once per process that an integer array containing 250 pm gives exactly 0.25 nm. Remove this check and the old length promotion when all supported host environments provide the fix. |

The first two questions are independent. For a 0.30 nm ionic observation
with a maximum of 0.40 nm, lowering the maximum to 0.20 nm creates a
contradiction even without coordinates. Linking the original observation
to atoms 0.32 nm apart passes the cutoff but fails the coordinate check.
For the unit case, the strict comparison must reject 250 pm at 0.25 nm.
Run the [measurement controls](../devtools/molsysmt_adapter/tests/test_measurements.py)
under both Pint policies before switching paths.

The MolSysSketcher maintainers own the remaining temporary paths.
Review them on 2027-01-27 or when a provider or host update arrives.
The host keeps source selection, verification of the original
records, display and recovery after refusal. Independent numerical
checks in test fixtures remain separate from application calculations.
