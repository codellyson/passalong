import assert from "node:assert/strict";
import { test } from "node:test";
import { columnPatch, columnsOf } from "../src/columns.ts";

test("a column takes a new name, and an empty one gives it its own back", () => {
  assert.deepEqual(columnPatch({ todo: "  Up \n next " }, {}), { todo: "Up next" });
  assert.deepEqual(columnPatch({ todo: "" }, { todo: "Up next" }), { todo: null });
  assert.deepEqual(columnPatch({ todo: "Ready" }, { todo: "Up next" }), { todo: null });
});

test("two columns never share a name, but two may swap", () => {
  assert.match(columnPatch({ todo: "done" }, {}), /can't both be/);
  assert.match(columnPatch({ todo: "" }, { todo: "Next", draft: "Ready" }), /can't both be/);
  assert.deepEqual(columnPatch({ todo: "Done", done: "Ready" }, {}), {
    todo: "Done",
    done: "Ready",
  });
});

test("what isn't a name is refused, and an unreadable row is the original names", () => {
  for (const bad of [null, [], {}, { __proto__x: "a" }, { todo: 4 }, { todo: "x".repeat(25) }])
    assert.equal(typeof columnPatch(bad, {}), "string");
  assert.deepEqual(columnsOf("nope"), {});
  assert.deepEqual(columnsOf(undefined), {});
});
