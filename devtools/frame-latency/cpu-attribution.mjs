import assert from "node:assert/strict";

export function attributeReplacementSamples(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map();
  for (const { id, children } of nodes.values())
    for (const child of children ?? []) parents.set(child, id);
  assert.ok(profile.samples?.length);
  assert.equal(profile.samples.length, profile.timeDeltas?.length);

  const stages = {
    validation: 0,
    snapshots: 0,
    construction: 0,
    routing: 0,
    renderSvg: 0,
    publishSvg: 0,
    garbageCollection: 0,
    idle: 0,
    other: 0,
  };
  const routing = {
    pairScoring: 0,
    search: 0,
    baselinePaths: 0,
    grid: 0,
    occupancy: 0,
    other: 0,
  };
  const routingFrames = new Map([
    ["interaction-routing.js:measureDiagramRoutes", "pairScoring"],
    ["interaction-routing.js:measureRouteSets", "pairScoring"],
    ["interaction-routing.js:search", "search"],
    ["interaction-layout.js:routeDiagramConnection", "baselinePaths"],
    ["interaction-routing.js:gridFor", "grid"],
    ["interaction-routing.js:occupy", "occupancy"],
  ]);
  const scoringCallersUs = {};
  for (const [index, id] of profile.samples.entries()) {
    const stack = [];
    for (
      let current = id;
      current !== undefined;
      current = parents.get(current)
    )
      stack.push(nodes.get(current).callFrame);
    const frames = stack.map(
      ({ url, functionName }) =>
        `${url.split("/").at(-1)}:${functionName.split(".").at(-1)}`,
    );
    const duration = profile.timeDeltas[index];
    if (frames.includes("interaction-routing.js:routeDiagramConnections")) {
      stages.routing += duration;
      const work =
        frames.map((frame) => routingFrames.get(frame)).find(Boolean) ??
        "other";
      routing[work] += duration;
      if (work === "pairScoring") {
        const scoringIndex = frames.findIndex(
          (frame) => routingFrames.get(frame) === "pairScoring",
        );
        const caller = stack[scoringIndex + 1];
        const location = `${frames[scoringIndex + 1]}:${caller.lineNumber + 1}`;
        scoringCallersUs[location] =
          (scoringCallersUs[location] ?? 0) + duration;
      }
    } else if (
      frames.includes("interaction-diagram.js:prepareInteractionDiagram")
    )
      stages.validation += duration;
    else if (
      frames.includes("interaction-scene.js:buildInteractionDiagramScene")
    )
      stages.construction += duration;
    else if (frames.includes("interaction-svg.js:renderInteractionDiagramSvg"))
      stages.renderSvg += duration;
    else if (frames.includes("interaction-view.js:#publish"))
      stages.publishSvg += duration;
    else if (frames.includes("json.js:snapshotJson"))
      stages.snapshots += duration;
    else if (frames[0] === ":(garbage collector)")
      stages.garbageCollection += duration;
    else if (frames[0] === ":(idle)") stages.idle += duration;
    else stages.other += duration;
  }
  assert.ok(stages.routing > 0 && routing.search > 0 && stages.validation > 0);
  return {
    sampleCount: profile.samples.length,
    stagesUs: stages,
    routingUs: routing,
    scoringCallersUs,
  };
}
