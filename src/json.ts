import { SketcherError } from "./diagnostics.js";
import type { JsonValue } from "./types.js";

export const INPUT_LIMITS = Object.freeze({
  maxDepth: 32,
  maxNodes: 100_000,
  maxTextLength: 1_000_000,
  maxAtoms: 4_096,
  maxBonds: 8_192,
  maxParents: 64,
  maxAnalyses: 64,
});

// Track roots and nested documents that can be admitted again on their own.
// New outer values still count every nested occurrence.
const ownedJson = new WeakSet<object>();

// The largest file accepted by the gallery. Hosts check their byte limit
// before decoding. This also bounds callers that supply a string directly.
const MAX_JSON_FILE_LENGTH = 8 * 1024 ** 2;

function location(text: string, offset: number): string {
  let line = 1;
  let column = 1;
  for (let i = 0; i < offset; i++) {
    if (text[i] === "\r" || text[i] === "\n") {
      if (text[i] === "\r" && text[i + 1] === "\n") i++;
      line++;
      column = 1;
    } else {
      if (text.codePointAt(i)! > 0xffff) i++;
      column++;
    }
  }
  return `line ${line}, column ${column}`;
}

// JSON.parse checks the grammar but drops earlier occurrences of a field
// before even a reviver can see them. Walk only names in the validated text.
function requireUniqueNames(text: string, source: string): void {
  const objects: Map<string, number>[] = [];
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      if (objects.length > INPUT_LIMITS.maxDepth)
        throw new SketcherError(
          "input-limit",
          "Input traversal limit exceeded.",
        );
      objects.push(new Map());
    } else if (text[i] === "}") {
      objects.pop();
    } else if (text[i] === '"') {
      const start = i;
      let escaped = false;
      while (text[++i] !== '"') {
        if (text[i] === "\\") {
          escaped = true;
          i++;
        }
      }
      let next = i + 1;
      while (text.charCodeAt(next) <= 32) next++;
      if (text[next] !== ":") continue;
      if (++count > INPUT_LIMITS.maxNodes)
        throw new SketcherError(
          "input-limit",
          "Input traversal limit exceeded.",
        );
      const name: string = escaped
        ? JSON.parse(text.slice(start, i + 1))
        : text.slice(start + 1, i);
      const names = objects.at(-1)!;
      const first = names.get(name);
      if (first !== undefined) {
        const label = /^[A-Za-z_][A-Za-z_0-9.-]{0,63}$/.test(name)
          ? ` “${name}”`
          : "";
        throw new SketcherError(
          "invalid-input",
          `Repeated field${label} in ${source} at ${location(text, start)}. First occurrence at ${location(text, first)}. Reopen a copy with one value per field.`,
          "$.json",
        );
      }
      names.set(name, start);
    }
  }
}

/** Read UTF-8 file bytes or text into a bounded, immutable JSON value before
 * applying the document schema. Hosts enforce the byte limit for each format.
 * Repeated names are ambiguous even when their values agree. */
export function parseSketcherJson(input: string | ArrayBuffer): JsonValue {
  if (typeof input !== "string" && !(input instanceof ArrayBuffer))
    throw new SketcherError(
      "invalid-input",
      "Expected JSON text or file bytes.",
    );
  if (
    (typeof input === "string" ? input.length : input.byteLength) >
    MAX_JSON_FILE_LENGTH
  )
    throw new SketcherError("input-limit", "JSON file limit exceeded.");
  let text: string;
  try {
    text =
      typeof input === "string"
        ? input
        : new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    throw new SketcherError(
      "invalid-input",
      "Choose a JSON file saved in UTF-8.",
      "$.json",
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new SketcherError(
      "invalid-input",
      "Choose a complete JSON file saved by MolSysSketcher.",
      "$.json",
    );
  }
  requireUniqueNames(text, "the file");
  return snapshotJson(value);
}

/** Compare already admitted JSON with ordered arrays and unordered object keys. */
export function sameJson(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown) =>
    JSON.stringify(value, (_, item: unknown) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, (item as Record<string, unknown>)[key]]),
          )
        : item,
    );
  return canonical(left) === canonical(right);
}

/** Compare two bounded JSON values, ignoring object key order while preserving
 * array order and literal strings. Invalid inputs raise a SketcherError.
 * This compares data only. It does not verify a provider or a file digest. */
export function sameJsonValue(left: unknown, right: unknown): boolean {
  return sameJson(snapshotJson(left), snapshotJson(right));
}

/** Match an opaque provider JSON string to an admitted object without re-encoding it. */
export function matchesOwnerJsonText(
  text: unknown,
  expected: unknown,
): boolean {
  if (typeof text !== "string" || text.length > INPUT_LIMITS.maxTextLength)
    return false;
  let parsed: JsonValue;
  try {
    parsed = snapshotJson(JSON.parse(text));
  } catch {
    return false;
  }
  requireUniqueNames(text, "the embedded record");
  return sameJson(parsed, expected);
}

/** Take an owned immutable JSON snapshot with bounded traversal and text. */
export function snapshotJson(input: unknown): JsonValue {
  if (input && typeof input === "object" && ownedJson.has(input))
    return input as JsonValue;
  let nodes = 0;
  let textLength = 0;
  const ancestors = new Set<object>();
  const text = (value: string): string => {
    textLength += value.length;
    if (textLength > INPUT_LIMITS.maxTextLength) {
      throw new SketcherError("input-limit", "Input text limit exceeded.");
    }
    return value;
  };
  const visit = (value: unknown, depth: number): JsonValue => {
    if (++nodes > INPUT_LIMITS.maxNodes || depth > INPUT_LIMITS.maxDepth) {
      throw new SketcherError("input-limit", "Input traversal limit exceeded.");
    }
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "string") return text(value);
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "object" || value === null) {
      throw new SketcherError("invalid-input", "Expected finite JSON data.");
    }
    const prototype: unknown = Object.getPrototypeOf(value);
    if (
      !Array.isArray(value) &&
      prototype !== Object.prototype &&
      prototype !== null
    ) {
      throw new SketcherError("invalid-input", "Expected a plain JSON object.");
    }
    if (ancestors.has(value)) {
      throw new SketcherError("invalid-input", "Cyclic input is unsupported.");
    }
    ancestors.add(value);
    const entries: [string, JsonValue][] = [];
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === "length") continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== "string" || !descriptor || !("value" in descriptor)) {
        throw new SketcherError(
          "invalid-input",
          "Accessors and symbol keys are unsupported.",
        );
      }
      if (!descriptor.enumerable) {
        throw new SketcherError(
          "invalid-input",
          "Hidden input properties are unsupported.",
        );
      }
      entries.push([text(key), visit(descriptor.value, depth + 1)]);
    }
    ancestors.delete(value);
    if (Array.isArray(value)) {
      if (
        entries.length !== value.length ||
        entries.some(([key], i) => key !== String(i))
      ) {
        throw new SketcherError(
          "invalid-input",
          "Expected a dense JSON array.",
        );
      }
      const snapshot = Object.freeze(entries.map(([, item]) => item));
      if (depth === 0) ownedJson.add(snapshot);
      return snapshot;
    }
    const snapshot = Object.freeze(Object.fromEntries(entries));
    if (depth === 0 || Object.hasOwn(snapshot, "kind")) ownedJson.add(snapshot);
    return snapshot;
  };
  return visit(input, 0);
}
