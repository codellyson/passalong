// A board card in full, floating beside it on hover (HubCardDetail).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPlace, ownSummary } from "../app/utils/card-detail.ts";

const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const detail = read("components/hub/CardDetail.vue");
const board = read("components/hub/Board.vue");
const view = { width: 1440, height: 900 };
const card = (left, top, w = 220, h = 90) => ({ left, top, right: left + w, bottom: top + h });

/** The box it can grow into, as window coordinates. */
const reach = (p, v) => {
  const top = p.top ?? v.height - p.bottom - p.maxHeight;
  return { left: p.left, right: p.left + p.width, top, bottom: top + p.maxHeight };
};

test("it sits beside the card, on the left only where the right has no room", () => {
  const first = detailPlace(card(260, 120), view);
  assert.equal(first.left, 488);
  const last = detailPlace(card(1200, 120), view);
  assert.equal(last.left + last.width, 1192);
});

test("it keeps the edge nearest the card, so it grows without moving", () => {
  const high = detailPlace(card(260, 120), view);
  assert.equal(high.top, 120);
  assert.equal(high.bottom, undefined);
  const low = detailPlace(card(260, 760), view);
  assert.equal(low.top, undefined);
  assert.equal(low.bottom, 50);
});

test("it is always in the window and never over its card, at any size", () => {
  for (const v of [
    view,
    { width: 1024, height: 700 },
    { width: 800, height: 600 },
    { width: 390, height: 800 },
  ])
    for (const w of [180, 300, v.width - 32])
      for (let left = 16; left + w <= v.width - 8; left += 40)
        for (let top = 60; top + 90 <= v.height; top += 60) {
          const c = card(left, top, w);
          const r = reach(detailPlace(c, v), v);
          const where = JSON.stringify({ v, c, r });
          assert.ok(r.left >= 0 && r.right <= v.width && r.top >= 0 && r.bottom <= v.height, where);
          assert.ok(r.bottom - r.top >= 200, `room to read: ${where}`);
          const apart =
            r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom;
          assert.ok(apart, `over its card: ${where}`);
        }
});

test("the summary is said only when it says more than the title", () => {
  assert.equal(ownSummary("Fix the login", "Fix the login."), "");
  assert.equal(
    ownSummary("Fix the login", " People are signed out hourly. "),
    "People are signed out hourly.",
  );
  assert.equal(ownSummary(null, undefined), "");
});

test("looking is not opening: the request is framed, never fetched as a pull or drawn as HTML", () => {
  assert.match(detail, /:src="`\/w\/\$\{encodeURIComponent\(w\.id\)\}\?embed=card`"/);
  assert.match(detail, /sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"/);
  // What it does, not what its opening comment says about it.
  const code = detail.slice(detail.indexOf("<script setup"));
  assert.doesNotMatch(code, /v-html|allow-scripts|markSeen|\/v1\/work/);
});

test("nothing floats up on a touch, or while the board is being worked", () => {
  assert.match(detail, /if \(e\.pointerType === "touch"\) return;/);
  assert.match(board, /<HubCardDetail :board="boardEl" :cards="allCards" :off="busy" \/>/);
  for (const what of ["lift", "menu", "givingTo", "renaming", "asking"])
    assert.match(
      board.slice(board.indexOf("const busy")).slice(0, 200),
      new RegExp(`${what}\\.value`),
      what,
    );
});

test("it scrolls with no scrollbar drawn, and does not repeat what the card has just said", () => {
  assert.match(detail, /overflow-y-auto [^"]*\[scrollbar-width:none\]/);
  const page = read("pages/w/[id]/[[key]].vue");
  assert.match(page, /label: "from", value: inCard\.value \|\|/);
  assert.match(page, /v-if="!inCard && list\(meta\?\.tags\)\.length"/);
});
