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

The source-development fixture invokes the public MolSysMT ionic method. It
receives two native observations in frame 0, evaluated-empty frame 1 and
unevaluated frame 2. The source-summary panels retain exact source atoms
and do not claim chemical preparation. The Python boundary verifies physical
records with PyUnitWizard and the receiver preserves each record.

The aggregate half of I3.2 awaits an owner-defined temporal or ensemble
projection with evaluated denominators, weights and duplicate-counting
policy. The gallery presents three single frames with their original
coverage. [MolSysMT #665](https://git.uibcdf.org/MolI/molsysmt/issues/665)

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
