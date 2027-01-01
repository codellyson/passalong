// The hub's menu is drawn again by every page (HubShell), so it has to put itself back: the row that was
// pressed stays under the pointer, and with none the scroll is kept (2027-01-01).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

let arrive;
Object.assign(globalThis, {
  useRoute: () => ({ fullPath: "/hub" }),
  onMounted: (f) => {
    arrive = f;
  },
  watch: () => {},
});
const { useRailPlace } = await import("../app/composables/useRailPlace.ts");

/** A menu of rows 30px high, `lead` px down the list, in a box 100px down the screen. */
function menu(lead, hrefs) {
  const el = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 100 }),
    querySelectorAll: () => rows,
  };
  const rows = hrefs.map((href, i) => ({
    getAttribute: () => href,
    getBoundingClientRect: () => ({ top: 100 + lead + i * 30 - el.scrollTop }),
  }));
  const place = useRailPlace({ value: el });
  const press = (row) => place.onPress({ target: { closest: () => row } });
  return { el, rows, ...place, press, arrive };
}
const at = (row) => row.getBoundingClientRect().top;

test("the row pressed stays under the pointer, though a list above it folded", () => {
  const before = menu(300, ["/a", "/b"]);
  before.el.scrollTop = 250;
  before.onScroll();
  before.press(before.rows[1]);
  const was = at(before.rows[1]);

  const after = menu(300, ["/a", "/b"]);
  after.arrive();
  assert.equal(at(after.rows[1]), was);
  after.onScroll(); // its own scroll, told late by the browser
  const folded = menu(240, ["/a", "/b"]);
  folded.arrive();
  assert.equal(at(folded.rows[1]), was, "the list folded after the menu was drawn");
});

test("with nothing pressed since, the menu keeps its scroll", () => {
  const before = menu(300, ["/a"]);
  before.press(before.rows[0]);
  before.el.scrollTop = 120;
  before.onScroll();
  const after = menu(240, ["/a"]);
  after.arrive();
  assert.equal(after.el.scrollTop, 120);
  after.press(after.rows[0]);
  after.press(null); // folding a group by its name
  const folded = menu(180, ["/a"]);
  folded.arrive();
  assert.equal(folded.el.scrollTop, 120);
});

test("the part of the menu that scrolls is the part that is kept", () => {
  const rail = readFileSync(new URL("../app/components/hub/Sidebar.vue", import.meta.url), "utf8");
  assert.match(
    rail,
    /ref="places-box" class="rail-scroll [^"]*" @scroll\.passive="onScroll" @click\.capture="onPress"/,
  );
});
