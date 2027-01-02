import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import {
  inspectInteractionPage,
  interactionPageTarget,
} from "./interaction-page.js";
import { sameJson, snapshotJson } from "./json.js";

/** Author commentary on the retained page. A null participant addresses
 * the complete occurrence, including every leg of a mediated contact. */
export interface InteractionNote {
  readonly occurrenceIndex: number;
  readonly relationIndex: number;
  readonly participantIndex: number | null;
  readonly text: string;
}
export interface InteractionNotes {
  readonly target: ReturnType<typeof interactionPageTarget>;
  readonly notes: readonly InteractionNote[];
}

export function prepareInteractionNotes(
  input: unknown,
  document: InteractionDiagram,
): InteractionNotes {
  const owned = snapshotJson(input) as unknown as InteractionNotes;
  function fail(): never {
    throw new SketcherError(
      "invalid-input",
      "Supply one plain-text note per retained occurrence or participant on this page.",
    );
  }
  if (
    !owned ||
    typeof owned !== "object" ||
    Object.keys(owned).length !== 2 ||
    !sameJson(owned.target, interactionPageTarget(document)) ||
    !Array.isArray(owned.notes) ||
    !owned.notes.length ||
    owned.notes.length > 32
  )
    return fail();
  const { observations } = inspectInteractionPage(document.page);
  const seen = new Set<string>();
  for (const note of owned.notes) {
    if (
      !note ||
      typeof note !== "object" ||
      Object.keys(note).length !== 4 ||
      typeof note.text !== "string" ||
      !note.text.trim() ||
      note.text.trim() !== note.text ||
      note.text.length > 240 ||
      /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(note.text)
    )
      return fail();
    const observation = observations.find(
      (row) => row.occurrenceIndex === note.occurrenceIndex,
    );
    if (
      !observation ||
      observation.relationIndex !== note.relationIndex ||
      (note.participantIndex !== null &&
        (!Number.isSafeInteger(note.participantIndex) ||
          note.participantIndex < 0 ||
          note.participantIndex >= observation.participants.length))
    )
      return fail();
    const key = JSON.stringify([note.occurrenceIndex, note.participantIndex]);
    if (seen.has(key)) return fail();
    seen.add(key);
  }
  return owned;
}
