// Every field somebody types in shows an example of a good answer before they start (DESIGN.md, Fields).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const APP = new URL("../app/", import.meta.url);
/** Chosen or pressed, never typed in. */
const NOT_TYPED = /(?<![:\w-])type="(?:checkbox|radio|file|hidden|color|range|submit|button)"/;
/** The fields of our own that somebody types in, and the browser's. */
const FIELDS =
  /<(input|textarea|(?:Lazy)?HubWriter|SuperadminPersonPicker)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

/** Where each field without a placeholder is, in one file's markup. */
function missing(file, markup) {
  return [...markup.matchAll(FIELDS)]
    .filter(([, , has]) => !NOT_TYPED.test(has) && !/\sreadonly\b/.test(has))
    .filter(([, , has]) => !/[\s:]placeholder="[^"]+"/.test(has))
    .map((m) => `${file}:${markup.slice(0, m.index).split("\n").length} <${m[1]}>`);
}

test("every field has a placeholder", () => {
  const files = readdirSync(APP, { recursive: true }).filter((f) => f.endsWith(".vue"));
  assert.ok(files.length > 100);
  const bare = files.flatMap((f) => missing(f, readFileSync(new URL(f, APP), "utf8")));
  assert.deepEqual(bare, [], "give each an example of a good answer (DESIGN.md, Fields)");
});

test("the check sees a bare field, however it is written", () => {
  const bare = (markup) => missing("x.vue", markup).length;
  assert.equal(bare('<input v-model="a" required />'), 1);
  assert.equal(bare('<textarea\n  v-if="a > 1"\n  rows="2"\n/>'), 1);
  assert.equal(bare('<LazyHubWriter v-model="a" label="Body" />'), 1);
  assert.equal(bare('<input placeholder="" />'), 1);
  assert.equal(bare("<input :placeholder=\"a ? 'b' : 'c'\" />"), 0);
  assert.equal(bare('<input type="checkbox" />'), 0);
  assert.equal(bare("<input :type=\"shown ? 'text' : 'password'\" />"), 1);
});
