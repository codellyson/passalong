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
