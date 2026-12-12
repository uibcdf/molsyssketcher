# Inspect a prepared system

[0.4.0 plan](SYSTEMS_PLAN.md) · [Forgejo #67](https://git.uibcdf.org/MolI/molsyssketcher/issues/67) · [Executed receipt](evidence/system_inventory_20261212.json)

## Inspect the saved analyses locally

Run the development helper in the Linux Python environment. It reads a
trusted local H5MSM file through the public MolSysMT interface. It is
available from this source checkout. Browser and Qt file import are
planned in S08.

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
    --offset 0 --limit 3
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
pages under Pint nm/ps and pm/fs. The inventory itself returns coverage
and counts, leaving aggregation to MolSysMT.

## Other reference files

| File | Expected inventory and scientific scope |
| --- | --- |
| `1iep-cation-pi.h5msm` | 4,481 analysis atoms. One evaluated structure without observations under the stored charge model. The [directed hydrogen-bond page](PUBLIC_LIGAND_CONTACT_PROFILE.md) is a different analysis. |
| `1brs-ionic.h5msm` | 19 analysis atoms and one ionic occurrence. Inspect the [deposited map and four continuations](REAL_INTERFACE_PROFILE.md#mapped-1brs-ionic-residues) separately. The legacy 16 hydrogen bonds retain their own preparation. |
| `4g0c-water-bridge.h5msm` | 35 analysis atoms, one observation and ten measurement fields. The [bridge reference](PUBLIC_LIGAND_CONTACT_PROFILE.md#deposited-one-water-candidate-in-4g0c) preserves the experimental source axes and two deuteriums. |

These controls verify the inventory. They do not reopen the full
molecular drawings or certify atom correspondence to another layer.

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
and selection on the same bytes. The adapter requests only the named
analysis through `read_layers` and checks the loaded axis sizes. The
`window` reports the saved method, software, parameters, unit declarations,
evaluation scope, structure rows and `nextOffset` (null at the end).
Counts and coverage come from the native per-structure query with
`to_page(limit=0)`. Neither a coordinate array nor an occurrence table
is needed in this response. The reader can still materialize the selected
analysis in memory. A measurement unit declaration alone provides no
quantity verification.

The development profile limits input to 8 MiB, catalogue size to 64
names, and selected axes to 8,192 atoms and 4,096 structures. A window
contains up to 64 structures. Serialized inventory output is limited to
1,000,000 ASCII bytes before optional pretty printing. A bad request,
unknown or stale reference, unsupported profile, missing dependency
or failed native read produces an error and no inventory. The CLI can
exit with status 2 for argument syntax or 1 for inspection failure.
These bounds apply to trusted inputs and do not constrain decompressed
HDF5 allocation. The adapter is local to Python. Exposing it to other
clients requires the supervised job and failure controls in S08.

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
