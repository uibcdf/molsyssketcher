---
summary: Refuse measurements that can lose integer precision in a mixed column.
issue: https://git.uibcdf.org/MolI/molsyssketcher/issues/81
status: resolved
opened: 2026-12-28
closed: 2026-12-28
severity: medium
verification: reproduced
area: [interactions, quantities]
guard: tests/interaction-page.test.mjs
normative: devguide/INTERACTION_INVESTIGATION_PROFILE.md
blocked_by: []
supersedes: []
---

# Integer precision in a mixed measurement column

## What

At `71f61aa`, the Python verifier accepted a synthetic positive charge
column containing `[9007199254740993, 1.25]` against a record whose first
value was `9007199254740992.0`. The TypeScript reader also accepted the
rounded value after JSON parsing.

## How

In [the measurement tests](../../devtools/molsysmt_adapter/tests/test_measurements.py)
call `verify_request(_request("observed", "positive_charge", [2**53 + 1, 1.25], "e"))`.
NumPy chose a floating type for the mixed list before the integer check.
The host now checks each input number before conversion and checks the
decoded record independently. Both readers require an absolute magnitude
below 2⁵³ in the original unit.

## Why

Exact agreement after rounding concealed a difference in the input.
The [receipt](../evidence/integer_lengths_20261228.json) separates the
synthetic boundary tests from the checks on provider files.

## What was refuted

The failure reproduced with the old and corrected PyUnitWizard length
conversions. The charge comparison used the same unit on both sides.

## Scope and exclusions

This concerns native measurement columns. No affected experimental
result has been identified. The check leaves the source records and
the scientific cutoffs unchanged.

## Acceptance criteria

The [public reader](../../tests/interaction-page.test.mjs) and Python
verifier accept the largest safe integer of either sign and reject
unsafe inputs. The [host checks](../reporting_protocol.md#measurement-verification-on-both-hosts)
also require both selections to survive refused diagrams and workspaces.
