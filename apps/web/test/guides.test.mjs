// /learn is what keeps a guide from going out with nothing linking to it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { GUIDE_GROUPS } from "../shared/guides.ts";
import { isPublic, PUBLIC_PAGES } from "../shared/pages.ts";

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => readFileSync(at(p), "utf8");
const listed = GUIDE_GROUPS.flatMap((g) => g.slugs);

test("/learn lists every live guide once, and only guides that exist", () => {
  const live = PUBLIC_PAGES.filter((p) => p.path.startsWith("/learn/") && !p.draft);
  assert.deepEqual(live.map((p) => p.path.slice("/learn/".length)).sort(), [...listed].sort());
  for (const slug of listed) assert.ok(existsSync(at(`content/learn/${slug}.md`)), slug);
});

test("/learn is live, linked from the footer, and runs no script", () => {
  assert.ok(isPublic("/learn"));
  assert.ok(PUBLIC_PAGES.find((p) => p.path === "/learn").footer);
  assert.match(read("nuxt.config.ts"), /"\/learn": \{ noScripts: true, headers: PUBLIC_HEADERS \}/);
});

test("the handoff guide is linked from the docs and from other guides", () => {
  assert.match(read("app/pages/docs/index.vue"), /href: "\/learn\/handoff-md"/);
  const from = listed.filter((s) => read(`content/learn/${s}.md`).includes("(/learn/handoff-md)"));
  assert.ok(from.length >= 5, `only ${from.join(", ")}`);
});

test("the landing's title fits in a search result and says what Passalong holds", () => {
  const title = /title: "([^"]+)"/.exec(read("app/pages/index.vue"))[1];
  assert.ok(title.length <= 60, `${title.length} characters`);
  assert.match(title, /^Passalong: .*customer requests/);
});
