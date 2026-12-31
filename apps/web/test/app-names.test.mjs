// What was called a project is an app to everybody who reads the hub (docs/APPS.md, 2026-12-31). The
// code still says project, so the old word slips back in easily. GitLab's own projects keep theirs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { appInQuery } from "../app/utils/app-query.ts";

const at = (p) => new URL(`../app/${p}`, import.meta.url);
const pages = ["pages/hub", "components/hub"].flatMap((dir) =>
  readdirSync(at(dir), { recursive: true })
    .filter((f) => f.endsWith(".vue") && f !== "CodeConnect.vue")
    .map((f) => `${dir}/${f}`),
);

test("no hub page says project between its tags", () => {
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
  assert.deepEqual(found, []);
});

test("a link sent before the change still opens its app", () => {
  assert.equal(appInQuery({ app: "a1" }), "a1");
  assert.equal(appInQuery({ product: "p1" }), "p1");
  assert.equal(appInQuery({ app: "a1", product: "p1" }), "a1");
  assert.equal(appInQuery({ app: ["a", "b"] }), "");
  assert.equal(appInQuery({}), "");
  const config = readFileSync(new URL("../nuxt.config.ts", import.meta.url), "utf8");
  assert.match(
    config,
    /"\/hub\/projects\/\*\*": \{ redirect: \{ to: "\/hub\/apps\/\*\*", statusCode: 302/,
  );
});
