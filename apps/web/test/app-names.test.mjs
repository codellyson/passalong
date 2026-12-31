// What was called a project is an app to everybody who reads the hub, and a project is now a job the
// team finishes (docs/APPS.md, 2026-12-31). The code still says project for an app, so the word slips
// back in easily where an app is meant. GitLab's own projects keep theirs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { appInQuery } from "../app/utils/app-query.ts";

/** Pages and parts about projects themselves, where the word is the right one. */
const ABOUT = /pages\/hub\/projects\/|components\/hub\/Job[A-Z]/;
/** Everywhere else, only these: each was read and means the job. */
const MEANT = new Set([
  "pages/hub/apps/[id].vue: >\n            This became a project, <",
  "components/hub/CardDetail.vue: >Project <",
  "components/hub/RequestPage.vue: >Project<",
  'components/hub/RequestPage.vue:  label="Project"',
  'components/hub/Sidebar.vue:  label="Projects"',
  "pages/hub/new.vue: >Project<",
  "pages/hub/w/[id].vue: >Project<",
  'pages/hub/work.vue:  label="Project"',
]);
const at = (p) => new URL(`../app/${p}`, import.meta.url);
const pages = ["pages/hub", "components/hub"].flatMap((dir) =>
  readdirSync(at(dir), { recursive: true })
    .filter((f) => f.endsWith(".vue") && f !== "CodeConnect.vue")
    .map((f) => `${dir}/${f}`)
    .filter((f) => !ABOUT.test(f)),
);

test("no hub page calls an app a project between its tags", () => {
  const found = [];
  for (const p of pages) {
    const template =
      readFileSync(at(p), "utf8")
        .split(/^<template>/m)[1]
        ?.split(/^<\/template>/m)[0] ?? "";
    const words = template.replace(/<!--[\s\S]*?-->/g, "").replace(/\{\{[\s\S]*?\}\}/g, " ");
    for (const [text] of words.matchAll(/>[^<>]*\bprojects?\b[^<>]*</gi))
      found.push(`${p}: ${text}`);
    for (const [text] of words.matchAll(
      /\s(?:label|placeholder|title|aria-label)="[^"]*\bprojects?\b[^"]*"/gi,
    ))
      found.push(`${p}: ${text}`);
  }
  assert.deepEqual(
    found.filter((x) => !MEANT.has(x)),
    [],
  );
});

test("a link sent before the change still opens its app", () => {
  assert.equal(appInQuery({ app: "a1" }), "a1");
  assert.equal(appInQuery({ product: "p1" }), "p1");
  assert.equal(appInQuery({ app: "a1", product: "p1" }), "a1");
  assert.equal(appInQuery({ app: ["a", "b"] }), "");
  assert.equal(appInQuery({}), "");
  // /hub/projects is the Projects page now, so no rule may send it away. One project's page asks the
  // server, which knows an old address is an app's (apps/api/src/jobs.ts).
  const config = readFileSync(new URL("../nuxt.config.ts", import.meta.url), "utf8");
  assert.doesNotMatch(config, /\/hub\/projects/);
  assert.match(
    readFileSync(at("pages/hub/projects/[id].vue"), "utf8"),
    /path: `\/hub\/apps\/\$\{g\.app\}`/,
  );
});
