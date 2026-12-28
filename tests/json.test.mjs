import assert from "node:assert/strict";
import test from "node:test";
import { INPUT_LIMITS, parseSketcherJson } from "../dist/index.js";

const bytes = (text) => new TextEncoder().encode(text).buffer;

test("reports both positions of the same decoded field in a nested object", () => {
  const text = '{"🚀":{"distance":0.2,\r\n  "dista\\u006ece" \t:0.35}}';
  for (const input of [text, bytes(text)]) {
    assert.throws(() => parseSketcherJson(input), {
      code: "invalid-input",
      path: "$.json",
      message: /“distance”.*line 2, column 3.*line 1, column 7/,
    });
  }
});

test("refuses ambiguous fields independently of order, spelling and value", () => {
  for (const input of [
    '{"kind":"first","kind":"second"}',
    '{"kind":"second","kind":"first"}',
    '{"":0,"":0}',
    '{"a":[{"b":0,"b":0}]}',
    '{"x":[{"x":1}],"x":2}',
    '{"__proto__":1,"__proto__":2}',
    '{"🚀":0,"\\ud83d\\ude80":1}',
    '{"a\\"b":1,"a\\u0022b":2}',
    '{"a\\\\b":1,"a\\u005cb":2}',
  ])
    assert.throws(() => parseSketcherJson(input), /Repeated field/);
});

test("limits diagnostic text and keeps multiline keys out of the message", () => {
  const name = "private\n" + "x".repeat(400);
  const key = JSON.stringify(name);
  assert.throws(
    () => parseSketcherJson("{" + key + ":1," + key + ":0}"),
    (error) =>
      error.message.includes("Repeated field") &&
      error.message.length < 200 &&
      !error.message.includes("private"),
  );
});

test("accepts repeated labels in separate objects, exact Unicode names and quoted source data", () => {
  const source = {
    left: { field: 1 },
    right: [{ field: 1 }, { field: 2 }],
    field: 'text "}": {"a": 1, "a": 2}, \\\\',
    é: "field",
    "e\u0301": "different",
    ["__proto__"]: { constructor: "plain" },
  };
  const file = bytes("\ufeff" + JSON.stringify(source, null, 2));
  const read = parseSketcherJson(file);
  assert.deepEqual(read, source);
  assert.ok(Object.isFrozen(read.right[0]));
});

test("rejects damaged text and retains existing traversal and size limits", () => {
  assert.throws(
    () => parseSketcherJson(Uint8Array.of(34, 255, 34).buffer),
    /UTF-8/,
  );
  for (const text of ['{"a":', '{"a":"\\', "1e500", null])
    assert.throws(() => parseSketcherJson(text), { code: "invalid-input" });
  const limit = 8 * 1024 ** 2;
  assert.equal(parseSketcherJson("0".padEnd(limit)), 0);
  for (const text of [
    " ".repeat(limit + 1),
    new ArrayBuffer(limit + 1),
    JSON.stringify(Array(INPUT_LIMITS.maxNodes).fill(0)),
    "[".repeat(34) + "0" + "]".repeat(34),
    '{"f":'.repeat(34) + "0" + "}".repeat(34),
  ])
    assert.throws(() => parseSketcherJson(text), { code: "input-limit" });
});
