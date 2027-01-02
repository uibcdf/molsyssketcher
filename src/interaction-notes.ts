import { SketcherError } from "./diagnostics.js";
import type { InteractionDiagram } from "./interaction-diagram.js";
import {
  inspectInteractionPage,
  interactionPageTarget,
} from "./interaction-page.js";
import type {
  InteractionAtomBinding,
  InteractionPage,
} from "./interaction-page.js";
import { sameJson, snapshotJson } from "./json.js";

/** Author commentary on the retained page. A null participant addresses
 * the complete occurrence, including every leg of a mediated contact. */
export interface InteractionNote {
  readonly occurrenceIndex: number;
  readonly relationIndex: number;
  readonly participantIndex: number | null;
  readonly text: string;
  readonly bindings: readonly {
    readonly role: string;
    readonly atoms: readonly InteractionAtomBinding[];
    readonly image: readonly number[] | null;
  }[];
}

export interface InteractionNotes {
  readonly target: ReturnType<typeof interactionPageTarget> & {
    readonly query: InteractionPage["query"] | null;
    readonly parents: InteractionPage["document"]["parents"];
    readonly frames: InteractionPage["correspondence"]["frames"];
  };
  readonly notes: readonly InteractionNote[];
}

export function interactionNotesTarget(
  document: InteractionDiagram,
): InteractionNotes["target"] {
  const { page } = document;
  return {
    ...interactionPageTarget(document),
    query: page.query ?? null,
    parents: page.document.parents,
    frames: page.correspondence.frames,
  };
}

function fail(): never {
  throw new SketcherError(
    "invalid-input",
    "The note or its original participant bindings do not match this page.",
    "$.notes",
  );
}

type NoteKey = Pick<
  InteractionNote,
  "occurrenceIndex" | "relationIndex" | "participantIndex"
>;
function bindings(
  page: InteractionPage,
  observations: ReturnType<typeof inspectInteractionPage>["observations"],
  key: NoteKey,
): InteractionNote["bindings"] {
  const row = observations.findIndex(
    (o) => o.occurrenceIndex === key.occurrenceIndex,
  );
  const observation = observations[row];
  const index = key.participantIndex;
  if (
    !observation ||
    observation.relationIndex !== key.relationIndex ||
    (index !== null &&
      (!Number.isSafeInteger(index) ||
        index < 0 ||
        index >= observation.participants.length))
  )
    return fail();
  const native = page.native.page;
  const members = observation.participants.map(({ role, atoms }, i) => ({
    role,
    atoms,
    image:
      native.image_vectors === null
        ? null
        : native.image_vectors[native.image_offsets![row]! + i]!,
  }));
  return index === null ? members : [members[index]!];
}

/** Capture a new anchor from a live document. Never infer bindings on file admission. */
export function createInteractionNote(
  document: InteractionDiagram,
  key: NoteKey,
  text: string,
): InteractionNote {
  const { occurrenceIndex, relationIndex, participantIndex } = key;
  const note = {
    occurrenceIndex,
    relationIndex,
    participantIndex,
    text,
    bindings: bindings(
      document.page,
      inspectInteractionPage(document.page).observations,
      key,
    ),
  };
  return prepareInteractionNotes(
    { target: interactionNotesTarget(document), notes: [note] },
    document,
  ).notes[0]!;
}

export function prepareInteractionNotes(
  input: unknown,
  document: InteractionDiagram,
): InteractionNotes {
  const owned = snapshotJson(input) as unknown as InteractionNotes;
  if (
    !owned ||
    typeof owned !== "object" ||
    Object.keys(owned).length !== 2 ||
    !sameJson(owned.target, interactionNotesTarget(document)) ||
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
      Object.keys(note).length !== 5 ||
      typeof note.text !== "string" ||
      !note.text.trim() ||
      note.text.trim() !== note.text ||
      note.text.length > 240 ||
      /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(note.text)
    )
      return fail();
    if (!sameJson(note.bindings, bindings(document.page, observations, note)))
      return fail();
    const key = JSON.stringify([note.occurrenceIndex, note.participantIndex]);
    if (seen.has(key)) return fail();
    seen.add(key);
  }
  return owned;
}
