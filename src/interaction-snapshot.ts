import { prepareInteractionNotes } from "./interaction-notes.js";
import type { InteractionNotes } from "./interaction-notes.js";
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
import { prepareInteractionAtomLayers } from "./interaction-atom-layers.js";
import type { InteractionAtomLayers } from "./interaction-atom-layers.js";
import { prepareInteractionPharmacophore } from "./interaction-pharmacophore.js";
import type { InteractionPharmacophore } from "./interaction-pharmacophore.js";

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
    | {
        readonly schemaVersion: 4;
        readonly filter: InteractionDiagramFilter;
        readonly atomLayers: InteractionAtomLayers;
      }
    | {
        readonly schemaVersion: 5;
        readonly filter: InteractionDiagramFilter;
        readonly atomLayers: InteractionAtomLayers | null;
        readonly pharmacophore: InteractionPharmacophore;
      }
    | {
        readonly schemaVersion: 7;
        readonly filter: InteractionDiagramFilter;
        readonly atomLayers: InteractionAtomLayers | null;
        readonly pharmacophore: InteractionPharmacophore | null;
        readonly notes: InteractionNotes;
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
  if (root.kind === "interaction-diagram-snapshot" && root.schemaVersion === 6)
    throw new SketcherError(
      "unsupported-schema",
      "This diagram contains older notes without exact bindings. Review the original before recreating its notes.",
      "$.notes",
    );
  const fields = [
    "schemaVersion",
    "kind",
    "coordinateSystem",
    "routingAlgorithm",
    "document",
    "pins",
    "presentation",
  ];
  if ([2, 3, 4, 5, 7].includes(root.schemaVersion as number))
    fields.push("filter");
  if (
    root.schemaVersion === 4 ||
    root.schemaVersion === 5 ||
    root.schemaVersion === 7
  )
    fields.push("atomLayers");
  if (root.schemaVersion === 5 || root.schemaVersion === 7)
    fields.push("pharmacophore");
  if (root.schemaVersion === 7) fields.push("notes");
  if (
    Object.keys(root).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(root, key))
  )
    return fail();
  if (
    ![1, 2, 3, 4, 5, 7].includes(root.schemaVersion as number) ||
    root.kind !== "interaction-diagram-snapshot" ||
    root.coordinateSystem !== "nonphysical-drawing-units" ||
    root.routingAlgorithm !== DIAGRAM_ROUTING.algorithm
  )
    throw new SketcherError(
      "unsupported-schema",
      "The saved diagram schema, drawing coordinates or routing algorithm is not supported.",
    );
  const document = prepareInteractionDiagram(root.document);
  if (
    root.schemaVersion !== 4 &&
    root.schemaVersion !== 5 &&
    root.schemaVersion !== 7 &&
    (document.schemaVersion === 2) !== (root.schemaVersion === 3)
  )
    throw new SketcherError(
      "unsupported-schema",
      "Source-summary documents require snapshot schema 3; schemas 1/2 retain document schema 1.",
    );
  const base = {
    kind: "interaction-diagram-snapshot",
    coordinateSystem: "nonphysical-drawing-units",
    routingAlgorithm: DIAGRAM_ROUTING.algorithm,
    document,
    pins: prepareDiagramPins(root.pins, document),
    presentation: prepareDiagramPresentation(root.presentation, document),
  } as const;
  if (root.schemaVersion === 1)
    return Object.freeze({ ...base, schemaVersion: 1 });
  const filter = prepareDiagramFilter(root.filter, document);
  if (root.schemaVersion === 5 || root.schemaVersion === 7) {
    const layers =
      root.atomLayers === null
        ? null
        : prepareInteractionAtomLayers(root.atomLayers, document);
    if (root.schemaVersion === 7)
      return Object.freeze({
        ...base,
        schemaVersion: 7,
        filter,
        atomLayers: layers,
        pharmacophore:
          root.pharmacophore === null
            ? null
            : prepareInteractionPharmacophore(root.pharmacophore, document),
        notes: prepareInteractionNotes(root.notes, document),
      });
    return Object.freeze({
      ...base,
      schemaVersion: 5,
      filter,
      atomLayers: layers,
      pharmacophore: prepareInteractionPharmacophore(
        root.pharmacophore,
        document,
      ),
    });
  }
  if (root.schemaVersion === 4)
    return Object.freeze({
      ...base,
      schemaVersion: 4,
      filter,
      atomLayers: prepareInteractionAtomLayers(root.atomLayers, document),
    });
  return Object.freeze({
    ...base,
    schemaVersion: root.schemaVersion as 2 | 3,
    filter,
  });
}
