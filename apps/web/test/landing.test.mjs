// The landing page's screenshots, its scroll entrances and what it says about support.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const page = read("app/pages/index.vue");
const reveal = read("app/composables/useReveal.ts");

/** Width and height of a lossless webp, from its header. */
function size(path) {
  const b = readFileSync(new URL(`../public/media/${path}`, import.meta.url));
  assert.equal(b.toString("latin1", 12, 16), "VP8L", `${path} is lossless`);
  const bits = b.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

test("every screenshot has a file drawn at each size it is offered in", () => {
  const list = (s) => s.split(",").map(Number);
  const small = /const SMALL = \{\s*w: (\d+),\s*h: (\d+),\s*at: \[([^\]]+)\]/.exec(page);
  const shots = [...page.matchAll(/shot: "(\w+)"/g)].map((m) => [
    m[1],
    +small[1],
    +small[2],
    list(small[3]),
  ]);
  for (const [tag] of page.matchAll(
    /<LandingShot[^>]*? name="\w+"[^>]*>|<LandingShot\s[^>]*?name="\w+"[^>]*>/g,
  )) {
    const of = (re) => re.exec(tag)[1];
    shots.push([
      of(/ name="(\w+)"/),
      +of(/:w="(\d+)"/),
      +of(/:h="(\d+)"/),
      list(of(/:at="\[([^\]]+)\]"/)),
    ]);
  }
  assert.equal(shots.length, 11);
  for (const [name, w, h, at] of shots) {
    assert.equal(
      at[0],
      w,
      `${name}: the smallest file is the size it is shown at, so nothing shrinks it`,
    );
    assert.ok(at.includes(w * 2), `${name}: a Retina screen has its own file`);
    for (const x of at)
      for (const theme of ["light", "dark"]) {
        const [fw, fh] = size(`${name}-${theme}-${x}.webp`);
        assert.equal(fw, x);
        assert.ok(Math.abs(fh - (h * x) / w) <= 2, `${name} ${x}: ${fh} tall`);
      }
  }
});

test("nothing on the landing waits to be seen without script, or with reduced motion", () => {
  assert.doesNotMatch(page.split("<style")[0], /data-seen/);
  assert.match(reveal, /prefers-reduced-motion: reduce\)"\)\.matches\) return/);
  assert.match(reveal, /rootMargin: "1000000px 0px -12% 0px"/);
  assert.match(page, /@media print \{\s*\[data-seen\] \{\s*opacity: 1/);
});

test("the public pages agree that customers can write in a chat, and that it is no helpdesk", () => {
  const learn = read("content/learn/track-customer-feature-requests.md");
  for (const text of [page, read("app/pages/faq.vue"), learn]) {
    assert.doesNotMatch(text, /no live chat/i);
    assert.match(text, /no shared email inbox/);
  }
  assert.match(page, /id="support"/);
});

test("the landing sets no inline style, which its policy refuses, and every turn has a rule", () => {
  const template = page.split("<style")[0];
  assert.doesNotMatch(template, /\sstyle="|:style=/);
  assert.match(template, /data-i=/);
  for (let i = 1; i <= 8; i++)
    assert.match(page, new RegExp(`\\[data-i="${i}"\\] \\{\\s*--i: ${i};`));
  const longest = [
    ...page.matchAll(/const (?:STEPS|KNOWS|SUPPORT|VERSUS|PLANS|FAQ)\b[^=]*= \[([\s\S]*?)\n\];/g),
  ].map((m) => [...m[1].matchAll(/^ {2}\{/gm)].length);
  assert.ok(longest.length >= 4 && Math.max(...longest) <= 8, String(longest));
});

test("the share picture says the landing's headline, at the size every page declares", () => {
  const headline = (s) =>
    /<h1>([\s\S]*?)<\/h1>/
      .exec(s)[1]
      .replace(/<br ?\/>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  assert.equal(headline(read("og/site.html")), headline(page));
  const png = readFileSync(new URL("../public/og.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
