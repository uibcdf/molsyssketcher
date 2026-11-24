import { SketcherError } from "./diagnostics.js";
import { snapshotJson } from "./json.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { DIAGRAM_ROUTING, prepareDiagramPins } from "./interaction-layout.js";
import type { InteractionDiagramPin } from "./interaction-layout.js";
import { prepareDiagramPresentation } from "./interaction-presentation.js";
import type { InteractionDiagramPresentation } from "./interaction-presentation.js";

/** Retained scientific inputs and explicit visual intent, independent of a live view. */
export interface InteractionDiagramSnapshot {
  readonly schemaVersion: 1;
  readonly kind: "interaction-diagram-snapshot";
  readonly coordinateSystem: "nonphysical-drawing-units";
  readonly routingAlgorithm: typeof DIAGRAM_ROUTING.algorithm;
  readonly document: InteractionDiagram;
  readonly pins: readonly InteractionDiagramPin[];
  readonly presentation: InteractionDiagramPresentation;
}

/** Validate retained inputs without contacting providers or measuring a new scene.
 * Actual layout conflicts are checked atomically when a view reopens the snapshot. */
export function prepareInteractionDiagramSnapshot(
  input: unknown,
): InteractionDiagramSnapshot {
  const owned = snapshotJson(input);
  const fail = (): never => {
    throw new SketcherError(
      "invalid-input",
      "Supply a complete saved interaction diagram.",
    );
  };
  if (!owned || typeof owned !== "object" || Array.isArray(owned))
    return fail();
  const root = owned as Record<string, unknown>;
  const fields = [
    "schemaVersion",
    "kind",
    "coordinateSystem",
    "routingAlgorithm",
    "document",
    "pins",
    "presentation",
  ];
  if (
    Object.keys(root).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(root, key))
  )
    return fail();
  if (
    root.schemaVersion !== 1 ||
    root.kind !== "interaction-diagram-snapshot" ||
    root.coordinateSystem !== "nonphysical-drawing-units" ||
    root.routingAlgorithm !== DIAGRAM_ROUTING.algorithm
  )
    throw new SketcherError(
      "unsupported-schema",
      "The saved diagram schema, drawing coordinates or routing algorithm is not supported.",
    );
  const document = prepareInteractionDiagram(root.document);
  return Object.freeze({
    schemaVersion: 1,
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: DIAGRAM_ROUTING.algorithm,
    document,
    pins: prepareDiagramPins(root.pins, document),
    presentation: prepareDiagramPresentation(root.presentation, document),
  });
}
