import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the website chat's strings survive a page that names no charset", () => {
  const code = readFileSync(new URL("../public/chat.js", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line));
  assert.deepEqual(
    code.filter((line) => /[^\x20-\x7e\t]/.test(line)),
    [],
  );
});

test("every icon a row can have is drawn by the widget and offered in the hub", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const list = read("../../api/src/chat.ts").match(/ROW_ICONS = \[([^\]]+)\]/)[1];
  const names = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(names.length > 5);
  const [widget, hub] = [read("../public/chat.js"), read("../app/components/hub/ChatRows.vue")];
  for (const name of names) {
    assert.match(widget, new RegExp(`^ {4}${name}:`, "m"), name);
    assert.ok(hub.includes(`value: "${name}"`), name);
  }
});
