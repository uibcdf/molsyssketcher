# Navigate a native interaction query

MolSysMT calculates the interactions and determines the native row order and
next offset. The host supplies a complete diagram for each requested page.
MolSysSketcher checks the transition and replaces the diagram atomically.
[Forgejo #19](https://git.uibcdf.org/MolI/molsyssketcher/issues/19)

```typescript
const accepted = view.state.accepted;
if (accepted) {
  const { nextOffset, limit } = getInteractionPageWindow(accepted.document.page);
  if (nextOffset !== null) {
    const diagram = await host.loadDiagramPage(accepted.document.page.analysis, {
      structureIndex: accepted.document.page.structureIndex,
      offset: nextOffset,
      limit,
    });
    await view.replacePage("next", accepted.documentGeneration, diagram);
  }
}
```

`getInteractionPageWindow` reads an admitted page and returns its offset, limit,
total, loaded count and nullable adjacent offsets. It uses the native next
offset. A preceding window of the current limit is available when it fits and
can end exactly at the current offset. Empty and count-only windows have neither
adjacent offset. Offsets count rows in the selected query, while occurrence IDs
identify observations in the complete native analysis.

Hosts must scope the analysis reference to the exact query and generation.
Current admission verifies the analysis reference, selected structure, native
source axes, method and criteria, coverage, evaluation scope, units, producer,
limit and total. The incoming range must be adjacent and its occurrence IDs
must be disjoint from the current page. Every source atom shared by the two
pages must keep its exact molecular context and atom identity. New and reordered
parent subsets can accompany the page through its explicit correspondence.

`replacePage` rejects invalid input, an outdated document generation, a pending
replacement, or a retired view before accepting the candidate. After admission
it uses the view's ordinary replacement path, which supplies a receipt for
layout success, failure or supersession. Hosts can fetch asynchronously and must
submit the generation captured before fetching. Missing or refused pages leave
the accepted diagram, selection, filters and viewport available. Successful
transition creates a fresh scene and fits the new page. Filters, pins and
selection belong to their own page. Saving a snapshot preserves that page and
its presentation. A host can supply its neighbors again once it has the query.

The gallery uses the [declared barnase–barstar control](REAL_INTERFACE_PROFILE.md)
and loads all eight native windows of two observations into its finite example
catalog. The generator follows MolSysMT's offsets through the end of the single
structure query. The UI shows the loaded range, the provider total and the
filtered visible count. Native coverage remains partial on individual windows,
including the final page. Earlier historical evidence used offsets 0, 2 and 14.

The [receipt](evidence/interaction_pagination_20261124.json) records the exercised
public module, fresh native query, browser and Qt development profiles. Original
scientific assumptions, missing chemical detail, later owner-managed reference
receiving, and actual complex application and 2D/3D integration still have their
separate acceptance. The active control retains the reference proposal under
[MolSysMT #662](https://git.uibcdf.org/MolI/molsysmt/issues/662).
