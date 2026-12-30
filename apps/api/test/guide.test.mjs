// A document as a guide customers read: what reaches them, what never does, and what a search finds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { findGuides, readGuide } from "../src/guide.ts";

const US = "https://passalong.dev";
const read = (body, others = []) => readGuide("Refunds", body, others, US);
const one = (body, others) => read(body, others)[0].c;

test("notes to the team, HTML and Passalong's own addresses never reach a customer", () => {
  const all = JSON.stringify(
    read(`Hello

<!-- internal: refund limit is 900 -->

<div onclick="steal()">boxed</div>

![Dashboard](${US}/v1/projects/p/files/f) and [the board](${US}/hub/w/123)

[run](javascript:alert(1)) [data](data:text/html,x) [local](/hub/projects/p)`),
  );
  for (const never of [
    "internal",
    "900",
    "onclick",
    "boxed",
    "/v1/",
    "/hub",
    "javascript",
    "data:",
  ])
    assert.ok(!all.includes(never), never);
  for (const kept of ["Hello", "the board", "run", "local"]) assert.ok(all.includes(kept), kept);
});

test("links go to the web, to mail and to other guides", () => {
  assert.deepEqual(one("[a](https://x.example/y)"), [
    { t: "a", c: ["a"], href: "https://x.example/y" },
  ]);
  assert.deepEqual(one("[a](mailto:hi@x.example)"), [
    { t: "a", c: ["a"], href: "mailto:hi@x.example" },
  ]);
  const others = [{ id: "f", name: "Card fees" }];
  for (const to of ["card-fees.md", "./Card%20fees.md", "card_fees.md#top"])
    assert.deepEqual(one(`[a](${to})`, others), [{ t: "a", c: ["a"], guide: "f" }], to);
  assert.deepEqual(one("[a](other.md)", others), ["a"]);
  assert.deepEqual(one("![Chart](https://x.example/c.png)"), [
    { t: "a", c: ["Chart"], href: "https://x.example/c.png" },
  ]);
});

test("the guide's own name isn't repeated, and the rest keeps its shape", () => {
  assert.deepEqual(read("# refunds\n\n## When\n\nSoon"), [
    { t: "h4", c: ["When"] },
    { t: "p", c: ["Soon"] },
  ]);
  assert.equal(read("# Something else")[0].t, "h4");
  assert.deepEqual(read("3. a\n4. b"), [
    {
      t: "ol",
      c: [
        { t: "li", c: ["a"] },
        { t: "li", c: ["b"] },
      ],
      from: 3,
    },
  ]);
  assert.deepEqual(read("> [!WARNING]\n> Careful"), [
    { t: "blockquote", c: [{ t: "p", c: ["Warning: Careful"] }] },
  ]);
});

test("the widget draws every piece a guide can have", () => {
  const src = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const drawn = src("../../web/public/chat.js")
    .match(/const DRAWN = new Set\(\s*"([^"]+)"/)[1]
    .split(" ");
  const made = [...src("../src/guide.ts").matchAll(/(?:t: |[a-zA-Z]+: |\? )"([a-z0-9]+)"/g)]
    .map((m) => m[1])
    .filter((t) => t !== "a");
  assert.ok(made.length > 15);
  for (const t of made) assert.ok(drawn.includes(t), t);
});

test("a search finds other forms of a word, puts names first, and leaves the rest out", () => {
  const all = [
    { title: "Webhooks", body: "Set up and verify a webhook." },
    { title: "Verification", body: "Which documents we need." },
    { title: "Withdrawals", body: "Why one is pending <!-- verification --> [here](verify.md)" },
  ];
  const found = (q) => findGuides(all, q).map((g) => g.title);
  assert.deepEqual(found("verify"), ["Verification", "Webhooks"]);
  assert.deepEqual(found("veri"), ["Verification", "Webhooks"]);
  assert.deepEqual(found("Why is my withdrawal pending?"), ["Withdrawals"]);
  assert.deepEqual(found("document"), ["Verification"]);
  assert.deepEqual(found("giraffe"), []);
  assert.deepEqual(found("  ?! "), []);
  assert.deepEqual(found("(.*"), []);
});
