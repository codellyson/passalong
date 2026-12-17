// Renaming work from the hub, and the Notifications page (2026-12-16).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dayName, newsParts } from "../app/utils/news.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const index = read("../../api/src/index.ts");
const route = index.slice(
  index.indexOf('app.patch("/v1/work/:id/title"'),
  index.indexOf("const NOTE_MAX = 280"),
);

test("renaming is for whoever can read the work, and changes the document with the row", () => {
  assert.match(route, /readableWork\(c, c\.req\.param\("id"\)\)/);
  assert.match(route, /setField\(row\.markdown, "title", title\)/);
  assert.match(route, /if \(!title\) return err\(c, 400/);
  assert.match(
    route,
    /claims\.event\(c\.env\.DB, row\.id, "noted"/,
    "the thread says who renamed it",
  );
});

test("renaming finished work does not make it look newly finished", () => {
  assert.match(route, /CASE WHEN status = 'done' THEN updated ELSE \? END/);
});

test("a title is edited where it stands: on the page and on the card, never in the menu", () => {
  assert.match(read("../app/pages/hub/w/[id].vue"), /<HubTitleEdit v-if="renaming"/);
  assert.match(read("../app/components/hub/BoardCard.vue"), /<HubTitleEdit v-if="renaming"/);
  assert.doesNotMatch(read("../app/components/hub/CardMenu.vue"), /HubTitleEdit/);
  // Work sent to several people is several cards: only the one asked for is edited.
  assert.match(read("../app/components/hub/Board.vue"), /renaming === `\$\{t\.key\}:\$\{g\.id\}`/);
  const edit = read("../app/components/hub/TitleEdit.vue");
  // Bound with v-model: `:value` would be reset by every refetch while somebody types.
  assert.match(edit, /v-model="title"/);
  assert.match(edit, /isComposing/);
});

test("the sentence is taken apart without changing a word of it", () => {
  const said = 'Ada\'s agent has a question about "Say "hi": twice": Which one?';
  const p = newsParts({ said, title: 'Say "hi": twice', note: "Which one?" });
  assert.deepEqual(p, {
    before: "Ada's agent has a question about ",
    title: 'Say "hi": twice',
    after: "",
    quote: "Which one?",
  });
  assert.equal(
    newsParts({ said: "Ben joined Acme", title: "", note: "" }).before,
    "Ben joined Acme",
  );
});

test("news is under the day it happened", () => {
  const now = new Date(2026, 11, 16, 9).getTime();
  const at = (d, h) => new Date(2026, 11, d, h).toISOString();
  assert.equal(dayName(at(16, 1), now), "Today");
  assert.equal(dayName(at(15, 23), now), "Yesterday");
  assert.equal(dayName(at(14, 12), now), "Monday");
  assert.equal(dayName(at(2, 12), now), "2 Dec");
});

test("a phone has the bell in its top bar, and a way out of renaming without Escape", () => {
  assert.match(read("../app/components/hub/Shell.vue"), /to="\/hub\/notifications"/);
  for (const f of ["pages/hub/w/[id].vue", "components/hub/BoardCard.vue"])
    assert.match(read(`../app/${f}`), /aria-label="Keep the old title"[^>]*@pointerdown\.prevent/);
});

test("the rail leads to Notifications with its unread count, and deleted work is not a link", () => {
  assert.match(read("../app/components/hub/Sidebar.vue"), /to="\/hub\/notifications"/);
  const page = read("../app/pages/hub/notifications.vue");
  assert.match(page, /Boolean\(n\.work && n\.title\)/);
  assert.match(page, /Mark all read/);
});
