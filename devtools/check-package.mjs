import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { molecule, interaction } from "../tests/fixtures.mjs";

const root = resolve(import.meta.dirname, "..");
const nativePage = JSON.parse(
  readFileSync(join(root, "tests/data/molsysmt-interactions.json")),
).cases[0].projection;
const participantPage = JSON.parse(
  readFileSync(join(root, "tests/data/molsysmt-participants.json")),
).cases.find((c) => c.id === "two-water").projection;
const diagramInput = JSON.parse(
  readFileSync(join(root, "tests/data/interaction-diagrams.json")),
).cases[0].input;
const temporary = mkdtempSync(join(tmpdir(), "molsyssketcher-consumer-"));
try {
  const [artifact] = JSON.parse(
    execFileSync(
      "npm",
      [
        "pack",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        temporary,
        "--cache",
        join(temporary, "cache"),
      ],
      { cwd: root, encoding: "utf8" },
    ),
  );
  const files = artifact.files.map((item) => item.path);
  assert.ok(files.includes("dist/index.js"));
  assert.ok(files.includes("dist/index.d.ts"));
  assert.ok(files.includes("LICENSE"));
  assert.ok(
    !files.some((path) => /editor|experiment/.test(path)),
    "The internal experiment must remain unshipped.",
  );
  assert.ok(
    files.every(
      (path) =>
        path.startsWith("dist/") ||
        ["LICENSE", "README.md", "package.json"].includes(path),
    ),
  );
  writeFileSync(
    join(temporary, "package.json"),
    JSON.stringify({ type: "module", private: true }),
  );
  execFileSync(
    "npm",
    [
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-package-lock",
      "--cache",
      join(temporary, "cache"),
      join(temporary, artifact.filename),
    ],
    { cwd: temporary, stdio: "pipe" },
  );
  writeFileSync(
    join(temporary, "consumer.mjs"),
    `
import assert from 'node:assert/strict';
import { createMolecularController, createInteractionController, createInteractionPageController, inspectInteractionPage, buildInteractionTopology, inspectInteractionTopology, findInteractionParticipantNode, createMolecularSvgView, MolecularSvgView, prepareMolecularSourceRequest, prepareMolecularViewSnapshot, receiveMolecularPreparation, prepareMolecularAtomLayer, prepareMolecularAnnotations, prepareInteractionAtomLayers, compareInteractionDiagrams, buildMolecularScene, hitTestMolecularScene, fitViewport, zoomViewport, prepareInteractionDiagram, buildInteractionDiagramScene, createInteractionSvgView } from '@uibcdf/molsyssketcher';
assert.equal(typeof createMolecularSvgView, 'function');
assert.equal(typeof prepareMolecularAtomLayer, 'function');
assert.equal(typeof prepareMolecularAnnotations, 'function');
assert.equal(typeof prepareInteractionAtomLayers, 'function');
assert.equal(typeof compareInteractionDiagrams, 'function');
assert.equal(typeof MolecularSvgView.prototype.setAtomLayer, 'function');
assert.equal(typeof MolecularSvgView.prototype.describeSelection, 'function');
assert.equal(typeof MolecularSvgView.prototype.subscribeInteraction, 'function');
assert.equal(typeof MolecularSvgView.prototype.exportChemical, 'function');
assert.equal(typeof MolecularSvgView.prototype.exportSnapshot, 'function');
assert.equal(typeof MolecularSvgView.prototype.exportFigureSvg, 'function');
assert.equal(typeof prepareMolecularViewSnapshot, 'function');
assert.equal(typeof prepareMolecularSourceRequest, 'function');
assert.equal(typeof receiveMolecularPreparation, 'function');
const molecular = createMolecularController({ instanceId: 'clean-molecule' });
const diagram = createInteractionController({ instanceId: 'clean-diagram' });
const moleculeResult = await molecular.replace(${JSON.stringify(molecule())});
const diagramResult = await diagram.replace(${JSON.stringify(interaction())});
assert.equal(moleculeResult.status, 'accepted');
assert.equal(moleculeResult.snapshot.document.original.data, 'CO\\n');
const scene = buildMolecularScene(moleculeResult.snapshot.document,
  (text, size) => ({x:0, y:-size, width:text.length * size / 2, height:size}),
  {instanceId:'clean-scene', generation:1});
assert.equal(hitTestMolecularScene(scene, scene.atoms[0].position).semanticId, scene.atoms[0].semanticId);
assert.equal(zoomViewport(scene.bounds, fitViewport(scene.bounds), 2).zoom, 2);
assert.equal(diagramResult.status, 'accepted');
assert.equal(diagramResult.snapshot.document.parents.length, 2);
const native = createInteractionPageController({instanceId:'clean-native'});
const nativeResult = await native.replace(${JSON.stringify(nativePage)});
assert.equal(nativeResult.status, 'accepted');
assert.equal(inspectInteractionPage(nativeResult.snapshot.document).observations.length, 2);
native.dispose();
const participantKey={occurrenceIndex:0,participantIndex:2};
const topology=buildInteractionTopology(${JSON.stringify(participantPage)}, {instanceId:'clean-topology',generation:1,
  groups:[{id:'water',label:'Mediator',members:[participantKey,{occurrenceIndex:0,participantIndex:3}]}]});
const node=findInteractionParticipantNode(topology,participantKey);
assert.equal(inspectInteractionTopology(topology,node.id).memberships.length,2);
assert.equal(topology.observations[0].participants.length,9);
assert.equal(typeof createInteractionSvgView,'function');
const {prepareInteractionDiagramSnapshot,inspectInteractionDiagram,getInteractionPageWindow,getInteractionPageStatus,getInteractionObservationMeasurements,getInteractionRecordConflict,InteractionSvgView}=await import('@uibcdf/molsyssketcher');
assert.equal(typeof InteractionSvgView.prototype.replaceFrame, 'function');
assert.equal(typeof InteractionSvgView.prototype.invalidate, 'function');
assert.equal(typeof InteractionSvgView.prototype.exportFigureSvg, 'function');
assert.equal(typeof InteractionSvgView.prototype.inspectSurface, 'function');
const {mapViewerSelectionToInteractionRoles}=await import('@uibcdf/molsyssketcher');
const diagramDocument=prepareInteractionDiagram(${JSON.stringify(diagramInput)});
const numericalPage=diagramDocument.page;
assert.equal(getInteractionPageStatus(numericalPage),'observations');
assert.ok(getInteractionObservationMeasurements(numericalPage,numericalPage.native.page.occurrence_indices[0]).length);
const diagramScene=buildInteractionDiagramScene(diagramDocument,
  (text,size)=>({x:0,y:-size,width:text.length*size/2,height:size}),{instanceId:'clean-diagram-scene',generation:1});
const viewerTarget={model:{owner:'offline-host',id:'view',generation:'1'},structureIndex:0,atomCount:12};
assert.deepEqual(mapViewerSelectionToInteractionRoles(diagramScene,{target:viewerTarget,instanceId:diagramScene.instanceId,sceneGeneration:1,atomIndices:[]},null,viewerTarget),{status:'unavailable'});
assert.equal(diagramScene.fragments.length,2);
assert.equal(diagramScene.incidences[0].atoms.length,6);
const parent=diagramScene.fragments[1];
const pinnedScene=buildInteractionDiagramScene(diagramScene.document,
  (text,size)=>({x:0,y:-size,width:text.length*size/2,height:size}),{instanceId:'clean-diagram-scene',generation:2},
  [{kind:'parent',parentIndex:parent.parentIndex,position:{x:parent.box.x+500,y:parent.box.y-60}}]);
assert.equal(pinnedScene.pins.length,1);
assert.equal(pinnedScene.fragments[1].offset.x,parent.offset.x+500);
assert.equal(pinnedScene.routing.algorithm,'rectilinear-congestion@2');
assert.equal(pinnedScene.routeQuality.scope,'external-incidence-paths');
assert.ok(pinnedScene.routeQuality.received.score<=pinnedScene.routeQuality.baseline.score);
const summarized=buildInteractionDiagramScene(diagramScene.document,
  (text,size)=>({x:0,y:-size,width:text.length*size/2,height:size}),{instanceId:'clean-summary',generation:1},[],{collapsedParents:[1]});
assert.equal(summarized.fragments[1].summary!==null,true);
const nativeMembers=s=>s.incidences.map(({member:{nodeId,...native}})=>native);
assert.deepEqual(nativeMembers(summarized),nativeMembers(diagramScene));
assert.notEqual(summarized.incidences[0].nodeId,diagramScene.incidences[0].nodeId);
const saved=prepareInteractionDiagramSnapshot({schemaVersion:1,kind:'interaction-diagram-snapshot',
 coordinateSystem:'nonphysical-drawing-units',routingAlgorithm:summarized.routing.algorithm,
 document:summarized.document,pins:summarized.pins,presentation:summarized.presentation});
const received=prepareInteractionDiagramSnapshot(JSON.parse(JSON.stringify(saved)));
assert.deepEqual(received.document,diagramScene.document);
assert.deepEqual(received.presentation,{collapsedParents:[1]});
const filtered=buildInteractionDiagramScene(diagramScene.document,(t,s)=>({x:0,y:-s,width:t.length*s*.55,height:s}),
 {instanceId:'installed-filter',generation:1},[],{collapsedParents:[]},{occurrenceIndices:[]});
assert.equal(filtered.observations.length,0);
assert.deepEqual(filtered.document,diagramScene.document);
const filterSaved=prepareInteractionDiagramSnapshot({...saved,schemaVersion:2,filter:filtered.filter});
assert.deepEqual(filterSaved.filter,{occurrenceIndices:[]});
const inspection=inspectInteractionDiagram(filtered);
assert.equal(inspection.display.status,'filtered-empty');
assert.equal(inspection.display.retainedCount,1);
assert.deepEqual(inspection.quantities.records,diagramScene.document.page.native.quantityRecords);
const realInput=${JSON.stringify(JSON.parse(readFileSync(join(root, "tests/data/real-interface.json"))).cases[0].input)};
const real=buildInteractionDiagramScene(realInput,(t,s)=>({x:0,y:-s,width:t.length*s*.5,height:s}),{instanceId:'installed-real',generation:1});
assert.ok(real.fragments.every(f=>f.scene===null && f.summary));
assert.equal(inspectInteractionDiagram(real).pagination.total,16);
assert.deepEqual(getInteractionPageWindow(real.document.page),{offset:0,limit:2,total:16,count:2,previousOffset:null,nextOffset:2});
assert.equal(getInteractionRecordConflict(real.document.page, real.document.page),null);
assert.equal(typeof InteractionSvgView.prototype.replacePage,'function');
const realSaved=prepareInteractionDiagramSnapshot({schemaVersion:3,kind:'interaction-diagram-snapshot',coordinateSystem:'nonphysical-drawing-units',routingAlgorithm:real.routing.algorithm,document:real.document,pins:real.pins,presentation:real.presentation,filter:real.filter});
assert.deepEqual(realSaved.document,realInput);
molecular.dispose(); diagram.dispose();
assert.equal(molecular.state.accepted, null);
`,
  );
  execFileSync(process.execPath, ["consumer.mjs"], {
    cwd: temporary,
    stdio: "inherit",
  });
  writeFileSync(
    join(temporary, "consumer.ts"),
    `
import { inspectInteractionDiagram, createMolecularController, createMolecularSvgView, prepareMolecularSourceRequest, prepareInteractionPage, buildInteractionTopology, inspectInteractionTopology, buildInteractionDiagramScene, createInteractionSvgView, type InteractionAtomLayers, type InteractionInvalidation, type HistoricalInteractionView, type MolecularAnnotations, type MolecularAtomLayer, type MolecularInteractionEvent, type MolecularPreparationRequest, type MolecularSourcePreparer, type MolecularViewSnapshot, type PreparedMolecule, type ScenePick } from '@uibcdf/molsyssketcher';
const diagramView=createInteractionSvgView(document.createElement('div'),{instanceId:'typed-diagram'});
diagramView.fit(); diagramView.zoomBy(1.25,{x:100,y:200}); diagramView.panBy(10,-5);
if (diagramView.state.viewport) {
  // @ts-expect-error The diagram camera remains immutable.
  diagramView.state.viewport.center.x = 1;
}
const savedDiagram=diagramView.exportSnapshot();
diagramView.replace(savedDiagram);
// @ts-expect-error Saved scientific provenance is immutable.
savedDiagram.document.page.analysis.generation='changed';
// @ts-expect-error Saved pins are immutable too.
savedDiagram.pins.push({kind:'parent',parentIndex:1,position:{x:0,y:0}});
// @ts-expect-error Saved detail is immutable too.
savedDiagram.presentation.collapsedParents.push(1);
diagramView.setFilter({occurrenceIndices:[]},1);
const participantLayers: InteractionAtomLayers | null = diagramView.state.atomLayers;
diagramView.setAtomLayers(participantLayers,1);
const burial = diagramView.inspectSurface();
if (burial) {
  const probe: number = burial.probeRadiusNm;
  void probe;
  const [side] = burial.sides;
  if (side) {
    // @ts-expect-error Each received source side remains immutable.
    side.sourceAtomIndices.push(0);
  }
}
const cause: InteractionInvalidation = {kind:"edit", parentIndex:0, instanceId:"typed-diagram", sceneGeneration:1};
const historical: HistoricalInteractionView = diagramView.invalidate(cause);
void historical.inspection;
void diagramView.replaceFrame(1, historical.snapshot.document);
const inspection=diagramView.inspect();
// @ts-expect-error Figure context observations are immutable.
inspection.observations[0].participants.pop();
// @ts-expect-error Visible occurrence indices are immutable.
inspection.display.visibleOccurrenceIndices.push(1);
// @ts-expect-error Opaque quantities are immutable too.
inspection.quantities.records.changed = null;
if (savedDiagram.schemaVersion===2) {
  // @ts-expect-error Schema-2 filter indices are immutable.
  savedDiagram.filter.occurrenceIndices?.push(1);
}
diagramView.subscribeSelection(pick=>console.log(pick?.kind));
diagramView.setLayoutPins([{kind:'parent',parentIndex:1,position:{x:500,y:0}}],1);
diagramView.setPresentation({collapsedParents:[1]},1);
const diagramScene=buildInteractionDiagramScene({},(text,size)=>({x:0,y:-size,width:text.length*size,height:size}),{instanceId:'typed-diagram-scene',generation:1});
// @ts-expect-error Composed fragment geometry is read-only.
diagramScene.fragments[0].offset.x=99;
// @ts-expect-error Layout pins are immutable presentation snapshots.
diagramScene.pins.push({kind:'parent',parentIndex:1,position:{x:0,y:0}});
// @ts-expect-error Pin positions are immutable too.
diagramScene.pins[0].position.x=99;
// @ts-expect-error Chemical-detail summaries are immutable too.
diagramScene.presentation.collapsedParents.push(1);
// @ts-expect-error Routing diagnostics are immutable too.
diagramScene.routeQuality.received.crossings=0;
// @ts-expect-error Native scientific context is read-only.
diagramScene.document.page.analysis.generation='changed';
const parent=diagramScene.document.parents[0];
if ('summary' in parent) {
  // @ts-expect-error Source summary atom membership remains readonly.
  parent.summary.atomIds.pop();
  // @ts-expect-error Source provenance remains readonly.
  parent.summary.provenance.changed = null;
}
const chemical=diagramScene.fragments[0].scene;
if (chemical) {
  // @ts-expect-error Prepared chemical geometry remains readonly when available.
  chemical.atoms[0].position.x = 1;
}
const page = prepareInteractionPage({});
const topology=buildInteractionTopology(page,{instanceId:'typed-topology',generation:1});
// @ts-expect-error Native compound constituents are read-only.
topology.nodes[0].memberships[0].atoms.pop();
const pick=inspectInteractionTopology(topology,'visual-id');
if(pick) {
  // @ts-expect-error Exact parent context is read-only.
  pick.parents[0].structure='mutated';
}
// @ts-expect-error Native provenance is read-only.
page.native.page.method = 'changed';
// @ts-expect-error Participant membership is read-only.
page.correspondence.atoms[0].atomId = 'changed';
const mount = document.createElement('div');
const surface = createMolecularSvgView(mount, {instanceId:'typed-surface', fontFamily:'Host Serif', labelLayout:'fit'});
const callback: MolecularSourcePreparer = async (request, context) => {
  context.signal.throwIfAborted();
  // @ts-expect-error The provider receives immutable original text.
  request.original.data = 'mutated';
  return {};
};
const importer = createMolecularSvgView(mount, {instanceId:'typed-importer'}, callback);
const request: MolecularPreparationRequest = prepareMolecularSourceRequest({});
void importer.replace(request);
const molExport: string = importer.exportChemical('mol');
void molExport;
// @ts-expect-error SDF is retained through the original export format.
importer.exportChemical('sdf');
const savedMolecule: MolecularViewSnapshot = importer.exportSnapshot();
void importer.replace(savedMolecule);
const fullFigure: string = importer.exportFigureSvg();
void fullFigure;
// @ts-expect-error Saved annotation input is read-only.
savedMolecule.annotations = null;
// @ts-expect-error The saved view preserves its original source.
savedMolecule.document.original.data = 'changed';
const stop = surface.subscribeInteraction((event: MolecularInteractionEvent) => {
  if (event.kind === 'atom-layer') console.log(event.layer?.quantity.unit);
  if (event.kind === 'focus' && event.pick) console.log(surface.describeSelection(event.pick));
  // @ts-expect-error Live interaction scope is immutable.
  event.sceneGeneration = 2;
});
stop();
surface.subscribeSelection((pick: ScenePick | null) => console.log(pick?.context));
surface.subscribeHover((pick: ScenePick | null) => console.log(pick?.context));
surface.fit(); surface.zoomBy(2); surface.panBy(5, 10);
surface.setSelection(null, 1);
const atomLayer: MolecularAtomLayer | null = surface.state.atomLayer;
surface.setAtomLayer(atomLayer, 1);
const annotations: MolecularAnnotations | null = surface.state.annotations;
surface.setAnnotations(annotations, 1);
if (atomLayer) {
  // @ts-expect-error Layer-to-source correspondence is immutable.
  atomLayer.atoms[0].providerIndex = 0;
}
surface.subscribeSelection(selection => {
  if (!selection) return;
  const inspection = surface.inspectSelection(selection);
  console.log(inspection.original.source, inspection.depiction.id);
  // @ts-expect-error The original declaration remains read-only.
  inspection.original.data = 'changed';
  // @ts-expect-error The selected semantic identity remains read-only.
  inspection.semantic.id = 'changed';
  if (inspection.kind === 'bond') console.log(inspection.semantic.atoms);
});
if (surface.state.viewport) {
  // @ts-expect-error Camera state is read-only.
  surface.state.viewport.center.x = 2;
}
if (surface.state.accepted) {
  // @ts-expect-error Accepted scene geometry is read-only.
  surface.state.accepted.scene.atoms[0].position.x = 7;
}
const controller = createMolecularController({ instanceId: 'typed-consumer' });
const result = await controller.replace({});
if (result.status === 'accepted') {
  const document: PreparedMolecule = result.snapshot.document;
  const original: string = document.original.data;
  console.log(original);
  // @ts-expect-error Accepted source data is read-only.
  document.original.data = 'mutated';
}
`,
  );
  execFileSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "--strict",
      "--noEmit",
      "--module",
      "NodeNext",
      "--target",
      "ES2022",
      "consumer.ts",
    ],
    { cwd: temporary, stdio: "inherit" },
  );
  console.log(
    `Clean consumer passed: ${artifact.filename}; ${files.length} files; integrity ${artifact.integrity}`,
  );
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
