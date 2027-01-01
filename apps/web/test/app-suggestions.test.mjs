import assert from "node:assert/strict";
import { test } from "node:test";
import { appSuggestions } from "../app/utils/app-suggestions.ts";

const apps = [
  { id: "1", title: "Customer Storefront", team_slug: "acme" },
  { id: "2", title: "Storefront", team_slug: "acme", archived: "2026-12-01" },
  { id: "3", title: "Store admin", parent_id: "2", archived: "2026-12-01" },
  { id: "4", title: "Résumés (beta)" },
  { id: "5", title: "Restore" },
  { id: "6", title: "E-shop" },
];
const ids = (typed) => appSuggestions(apps, typed).map((a) => a.id);

test("suggests apps by any word of their name, names that start with it first", () => {
  assert.deepEqual(ids("s"), ["2", "1", "6"]);
  assert.deepEqual(
    ids("store"),
    ["2", "1"],
    "not Restore, nor one that comes back with its parent",
  );
});

test("says which are archived and whose they are", () => {
  assert.deepEqual(appSuggestions(apps, "storef")[0], {
    id: "2",
    title: "Storefront",
    archived: true,
    space: "acme",
  });
});

test("nothing typed suggests nothing, and odd characters are read as typed", () => {
  assert.deepEqual(ids("  "), []);
  assert.deepEqual(ids("resu"), ["4"]);
  assert.deepEqual(ids("beta)"), ["4"]);
  assert.deepEqual(ids("e-s"), ["6"]);
  assert.deepEqual(ids("-.*"), []);
});

test("suggests six at most", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ id: String(i), title: `Shop ${i}` }));
  assert.equal(appSuggestions(many, "shop").length, 6);
});
