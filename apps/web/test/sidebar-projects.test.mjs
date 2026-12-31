// A rail row is one line (DESIGN.md, the rail). A project's name used to wrap, so one long name
// — "Merchant payments: dedicated accounts & WhatsApp alerts (FR-03, FR-04)" — took three rows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const rail = readFileSync(new URL("../app/components/hub/Sidebar.vue", import.meta.url), "utf8");

test("a project's name in the rail is one line, cut with an ellipsis, whole on hover", () => {
  const at = rail.indexOf('<li v-for="p in listed"');
  const row = rail.slice(at, rail.indexOf("</li>", at));
  assert.match(
    row,
    /<span class="[^"]*\btruncate\b[^"]*"[^>]*:title="p\.title">\{\{ p\.title \}\}<\/span>/,
  );
  assert.doesNotMatch(row, /break-words/, "it never wraps");
  assert.match(row, /<span v-if="p\.open" class="shrink-0 /, "and the count is never squeezed");
});

test("top to bottom: the box, your places, then customers, projects and teams, scrolling as one", () => {
  const nav = rail.slice(rail.indexOf("<nav "), rail.indexOf("</nav>"));
  const order = [
    'to="/hub/new"',
    "rail-scroll",
    'to="/hub"',
    'to="/hub/needs"',
    "path: '/hub/work', query: { team: 'all' }",
    'id="rail-customers"',
    'id="rail-projects"',
    'id="rail-teams"',
  ];
  const at = order.map((x) => nav.indexOf(x));
  assert.ok(
    at.every((n) => n >= 0),
    "each is on the rail",
  );
  assert.deepEqual(
    [...at].sort((a, b) => a - b),
    at,
    order.join(" < "),
  );
});

test("what was hidden has its name on the rail", () => {
  for (const name of [
    "Inbox",
    "Requests",
    "Channels",
    "Website chat",
    "Connected apps",
    "Documents",
    "History",
    "Members",
  ])
    assert.ok(rail.includes(name), name);
  // Only the open project lists its pages, so the rail stays short however many there are.
  assert.match(rail, /<ul v-if="isProject\(p\.id\)"/);
});

test("a folded group keeps its count, and the server draws it folded", () => {
  const group = readFileSync(
    new URL("../app/components/hub/RailSection.vue", import.meta.url),
    "utf8",
  );
  assert.match(group, /useCookie<boolean>\(props\.id/);
  assert.match(group, /v-if="!open && count"/);
});
