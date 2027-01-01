// The phone look (2027-01-01): a coral top that says what is going on, a folder tab, and a bar that
// floats at the bottom. Both apps draw it from the same two parts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const css = read("assets/css/styles.css");

test("the hub and superadmin share one top and one bar, and a laptop sees neither", () => {
  for (const shell of ["components/hub/Shell.vue", "components/superadmin/Shell.vue"])
    assert.match(read(shell), /<PhoneTop/, shell);
  assert.match(read("components/hub/Dock.vue"), /<PhoneDock/);
  assert.match(read("components/superadmin/Shell.vue"), /<PhoneDock/);
  assert.match(read("components/PhoneTop.vue"), /class="phone-top md:hidden"/);
  assert.match(read("components/PhoneDock.vue"), /md:hidden/);
});

test("the floating bar clears an iPhone's home line, and a page's foot clears the bar", () => {
  assert.match(css, /--dock-foot: max\(0\.875rem, env\(safe-area-inset-bottom\)\);/);
  assert.match(css, /--dock: calc\(3\.75rem \+ var\(--dock-foot\)\);/);
});

test("a page that titles itself on the coral hides its own title on a phone", () => {
  assert.match(read("pages/hub/index.vue"), /<h1 class="sr-only max-md:hidden">Home<\/h1>/);
});

test("a long name or email wraps on a phone in superadmin's lists", () => {
  for (const p of [
    "components/superadmin/AccountRows.vue",
    "pages/superadmin/teams.vue",
    "pages/superadmin/subscriptions.vue",
  ])
    assert.doesNotMatch(read(p), /class="block truncate (?!max-md:whitespace-normal)/, p);
});

test("a tab that isn't first curves on both sides, and the coral reaches an iPhone's clock", () => {
  // Seen on an iPhone: a looser selector lost, and the left curve was drawn on the right.
  assert.match(css, /\.phone-tab\[data-on\]:not\(:first-child\)::before \{\s*right:/);
  assert.match(read("components/PhoneTop.vue"), /class="phone-clock md:hidden" aria-hidden="true"/);
  // Safari skips a bar that takes no taps when it picks the colour.
  const clock = css.match(/\.phone-clock \{[^}]*\}/)?.[0] ?? "";
  assert.match(clock, /position: fixed;/);
  assert.doesNotMatch(clock, /pointer-events/);
});
