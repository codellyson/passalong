import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const folder = read("../app/components/hub/ProjectFolder.vue");
const list = read("../app/pages/hub/projects/index.vue");
const css = read("../app/assets/css/styles.css");

test("the Projects page draws each project as a folder", () => {
  assert.match(list, /<HubProjectFolder v-for="p in projects" :key="p\.id" :project="p"/);
});

test("a folder's papers are its documents: three at most, and none when it has none", () => {
  assert.match(folder, /Math\.min\(props\.project\.documents, 3\)/);
});

test("the last change is said to a screen reader, not only shown on a paper", () => {
  assert.match(folder, /class="sr-only">Last change/);
});

test("a folder opens for the keyboard as it does for the pointer, and holds still when asked", () => {
  for (const on of [".folder:hover", ".folder:has(:focus-visible)"])
    for (const part of [".folder-front", ".folder-paper"])
      assert.ok(css.includes(`${on} ${part} {`), `${on} ${part}`);
  assert.match(css, /reduce\) \{\s*\.folder-front,\s*\.folder-paper \{\s*transition: none;/);
});

test("every project colour colours a folder", () => {
  for (const tone of ["amber", "green", "blue", "violet", "teal", "stone"])
    assert.ok(css.includes(`.folder[data-tone="${tone}"] {`), tone);
});
