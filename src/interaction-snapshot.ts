import { SketcherError } from "./diagnostics.js";
import { snapshotJson } from "./json.js";
import { prepareInteractionDiagram } from "./interaction-diagram.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import { DIAGRAM_ROUTING, prepareDiagramPins } from "./interaction-layout.js";
import type { InteractionDiagramPin } from "./interaction-layout.js";
import { prepareDiagramPresentation } from "./interaction-presentation.js";
import type { InteractionDiagramPresentation } from "./interaction-presentation.js";

import { prepareDiagramFilter } from "./interaction-filter.js";
import type { InteractionDiagramFilter } from "./interaction-filter.js";

/** Retained scientific inputs and explicit visual intent, independent of a live view. */
interface SnapshotInputs {
  readonly kind: "interaction-diagram-snapshot";
  readonly coordinateSystem: "nonphysical-drawing-units";
  readonly routingAlgorithm: typeof DIAGRAM_ROUTING.algorithm;
  readonly document: InteractionDiagram;
  readonly pins: readonly InteractionDiagramPin[];
  readonly presentation: InteractionDiagramPresentation;
}

export type InteractionDiagramSnapshot = SnapshotInputs &
  (
    | { readonly schemaVersion: 1 }
    | {
        readonly schemaVersion: 2 | 3;
        readonly filter: InteractionDiagramFilter;
      }
  );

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
  if (root.schemaVersion === 2 || root.schemaVersion === 3)
    fields.push("filter");
  if (
    Object.keys(root).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(root, key))
  )
    return fail();
  if (
    ![1, 2, 3].includes(root.schemaVersion as number) ||
    root.kind !== "interaction-diagram-snapshot" ||
    root.coordinateSystem !== "nonphysical-drawing-units" ||
    root.routingAlgorithm !== DIAGRAM_ROUTING.algorithm
  )
    throw new SketcherError(
      "unsupported-schema",
      "The saved diagram schema, drawing coordinates or routing algorithm is not supported.",
    );
  const document = prepareInteractionDiagram(root.document);
  if ((document.schemaVersion === 2) !== (root.schemaVersion === 3))
    throw new SketcherError(
      "unsupported-schema",
      "Source-summary documents require snapshot schema 3; schemas 1/2 retain document schema 1.",
    );
  return Object.freeze({
    ...(root.schemaVersion !== 1
      ? {
          schemaVersion: root.schemaVersion as 2 | 3,
          filter: prepareDiagramFilter(root.filter, document),
        }
      : { schemaVersion: 1 as const }),
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: DIAGRAM_ROUTING.algorithm,
    document,
    pins: prepareDiagramPins(root.pins, document),
    presentation: prepareDiagramPresentation(root.presentation, document),
  });
}
