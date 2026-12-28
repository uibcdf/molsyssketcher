# Initial executable supplied-input profile

Implemented under [MolSysSketcher #1](https://github.com/uibcdf/molsyssketcher/issues/1),
2026-11-15. This experimental foundation accepts attributed, already prepared
JSON documents. The web runtime does not parse chemistry; its first
[molecular SVG surface](MOLECULAR_SVG_PROFILE.md) renders this prepared profile. The separate
[RDKit source route](RDKIT_PROVIDER.md) now prepares actual molecular controls
for this boundary. A separate [native ionic page route](MOLSYSMT_INTERACTIONS_PROFILE.md)
receives bounded interaction inspection. Subsequent
[two-mode SVG](INTERACTION_SVG_PROFILE.md) and [layout/pin](INTERACTION_LAYOUT_PROFILE.md)
profiles extend that foundation; full view/host qualification remains pending.
The original controls/counts below describe the first increment, not the current
whole repository; see [CHECKPOINT.md](CHECKPOINT.md). The private package's
`0.0.0` is a build placeholder, not a selected public release.

## Public surface and example

The package exports `prepareSuppliedMolecule`,
`prepareSuppliedInteractionDocument`, `sameMolecularContext`, `parseSketcherJson`, `sameJsonValue`,
`createMolecularController`, `createInteractionController`, `DocumentController`,
`SketcherError`, `INPUT_LIMITS` and their public TypeScript types. Run
`npm run example` for a complete synthetic example using the built exports.
The exact field definitions are in `src/types.ts`; the examples are maintained
in `tests/fixtures.mjs`. No consumer imports toolkit internals.

```typescript
import { createMolecularController } from '@uibcdf/molsyssketcher';

const controller = createMolecularController({ instanceId: 'host-view-1' });
const result = await controller.replace(suppliedPreparedDocument);
if (result.status === 'accepted') {
  inspect(result.snapshot.document, result.snapshot.generation);
}
controller.dispose();
```

Here `suppliedPreparedDocument` is an attributed JSON document satisfying the
profile, and `inspect` is host behavior. The core loads no provider or network
transport implicitly. Factories use the supplied validators; the generic
controller accepts an explicit validator and still snapshots its output.
Each mounted host instance must supply its own live `instanceId`.

Use `parseSketcherJson(input)` on the original UTF-8 `ArrayBuffer` or a
JSON string. The input limit is 8 MiB of bytes or 8,388,608 UTF-16 code
units respectively. Apply any smaller file limit before reading. The
result is an immutable JSON value subject to the normal traversal limits.
Pass it to the schema reader for the selected document type.
[Repeated names](SYSTEMS_PROFILE.md#repeated-fields-in-a-saved-file)
in a single object produce an `invalid-input` error at `$.json`.

Use `sameJsonValue(left, right)` to compare two parsed JSON values.
It returns a boolean. Object key order is immaterial at every depth.
Array order, multiplicity, value types and string contents are exact.
An absent property differs from a property with value `null`. Each
argument must fit the normal JSON input limits. Invalid data, including
an accessor or a nonfinite number, raises `SketcherError` with code
`invalid-input`. Exceeding a limit raises `input-limit`. This operation
compares parsed values only. Keep original measurement text, source
digests and host verification separate.

## Finite feature matrix

| Boundary | Accepted behavior | Explicit limitation |
| --- | --- | --- |
| Original declaration | Preserve nonempty text, declared format and exact source reference | No SMILES/MOL/SDF parsing or chemical export |
| Molecular context | Owner-scoped molecular and preparation references, chemical state and structure | No identity inference or 2D/3D mapping |
| Semantic projection | Stable atom/bond handles and unique provider indices, explicit bond endpoints, supplied element/isotope/charge/H fields | Structural checks do not establish chemical validity or source-to-graph chemical fidelity |
| Prepared depiction | `supplied-bijective@1`, separate display IDs, exact atom/bond bijections, finite drawing coordinates and explicit axes | Generated/condensed objects, other profiles and reflection conventions are refused |
| Bond presentation | Supplied single, symmetric double, crossed double, triple and wavy strokes, solid/hashed wedges and directed dative arrows. Wedges use a supplied origin. Dative direction binds to `dativeFrom`. A double bond can carry an `E`, `Z`, `e` or `z` descriptor in `assignedDoubleStereo`. The crossed style binds to `unknownDoubleStereo: true`. | Chemical interpretation belongs to the provider. The separate SVG profile receives finite drawing controls |
| Coverage | Complete versus partial preparation, with explicit missing information | Partial data is never promoted to complete preparation |
| Interaction document | Either mode label, exact immutable parents and owner-native analysis references | No contacts, participants, coverage query, side layout or result codec yet |
| Replacement | Immutable candidate/accepted snapshots, generations, latest intent, bounded queue and failure preservation | One destination; no edit history, independent scientific jobs or shared service scheduler |

This schema is an experimental view projection, not a substitute for CommonChem,
MolSysMT's molecular model or its native interaction-result persistence. An
analysis reference identifies a result; this increment does not claim it has
resolved or verified that result. User persistence and migrations remain pending.

Unknown schema versions, fields, styles, axes and mapping profiles fail
explicitly. Retain unsupported original material outside a failed replacement;
the previously accepted document remains available. There is no automatic
normalization or fallback provider.

## Transaction and scheduling contract

`replace` returns an accepted, failed, superseded or disposed result. Runtime
lifecycle, the accepted snapshot and latest operation status are independent.
An accepted generation advances only on successful acceptance; later equivalent
content receives a newer generation. Request identities never rewind.

Each controller permits one preparation call in flight and one newest queued
replacement. A newer request aborts the older signal and retires older intent;
the slot stays occupied until the call actually finishes. Superseded queued
promises settle immediately and their payloads are released. Disposal clears
accepted/queued data and prevents an eventual provider completion from committing.
Provider abort callbacks observe coherent state and may reenter safely.

This scheduler applies only to explicitly supersedable document replacement.
Future explicit scientific jobs keep their owner's lifecycle. A selected live
adapter still needs operation timeouts, process/service capacity and actual
provider residency receiving. A provider that ignores cancellation may occupy
its slot indefinitely; the core starts no second execution behind it.

## Bounds and corpus

The initial fixed ingress limits are 32 nesting levels, 100,000 visited JSON
nodes, 1,000,000 UTF-16 code units of accumulated text including object keys,
4,096 semantic/display atoms, 8,192 semantic/display bonds, 64 parents and
64 analysis references. These are admission limits, not measured scientific
scale or performance claims. Inputs must be plain JSON data with finite numbers;
cycles, accessors, symbols, sparse arrays and runtime objects are refused.

The synthetic corpus exercises reordered semantic/provider/display identifiers,
retained source newlines, explicit wedge origins,
missing mappings, partial preparation, stale structure/preparation references,
duplicate labels across owners, failed replacement, burst replacement,
uncancellable work, callback re-entry and independent instance disposal.
Synthetic labels and coordinates are not an RDKit or molecular-science oracle.

P0.6 still needs the production provider route, public complex/interface
corpora, chemical operation/loss matrices, browser/Qt scenarios and accepted
numerical performance budgets. Full native observations, both visual journeys,
save/reopen and both complete graphical journeys remain joint-slice work;
the molecular SVG profile now supplies a bounded first graphical export.
