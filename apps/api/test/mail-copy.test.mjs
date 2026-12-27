// Runs on Node 22.18+ with built-in type stripping (`node --test`). mail-copy.ts imports nothing,
// which is what makes the words of every mail testable — email.ts, which pours them into markup,
// is not importable here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  askedCopy,
  doneCopy,
  hubUrl,
  OPENED_SHOWN,
  openedCopy,
  openedManyCopy,
  plainMail,
  repliedCopy,
  sentToYouCopy,
} from "../src/mail-copy.ts";

const ID = "k3mq2xa7";
const URL_ = `https://passalong.dev/w/${ID}/dpmmerhnfh2faf9sceu58j`;
const HUB = hubUrl("https://passalong.dev");
const TITLE = "Add Paystack webhook verification";

const every = () => [
  sentToYouCopy({ fromName: "Hybee1", title: TITLE, id: ID, url: URL_, team: "Khaime" }),
  openedCopy({ byName: "Mark", title: TITLE, url: URL_, hub: HUB }),
  doneCopy({ byName: "Mark", title: TITLE, url: URL_, hub: HUB }),
];

test("every subject says who did what, by name", () => {
  assert.deepEqual(
    every().map((m) => m.subject),
    [`Hybee1 sent you "${TITLE}"`, `Mark opened "${TITLE}"`, `Mark is done with "${TITLE}"`],
  );
});

test("the preview starts with the person, and neither it nor the subject carries an id", () => {
  for (const m of every()) {
    assert.ok(m.preview.startsWith("Hybee1") || m.preview.startsWith("Mark"), m.preview);
    assert.ok(!m.subject.includes(ID), `an id in the subject: ${m.subject}`);
    assert.ok(!m.preview.includes(ID), `an id in the preview: ${m.preview}`);
    assert.doesNotMatch(`${m.subject}\n${m.preview}\n${m.eyebrow}`, /someone/i);
  }
});

test("the text half leads with opening the work, and a command is only a footnote", () => {
  const sent = every()[0].text;
  assert.equal(sent[0], `Hybee1 sent you "${TITLE}" in Khaime.`);
  assert.ok(sent.includes(`Open it: ${URL_}`));
  assert.match(sent.join("\n"), /Take it there/);
  const commands = sent.filter((l) => l.includes("passalong "));
  assert.deepEqual(commands, [`Using a terminal or an agent? passalong take ${ID}`]);
  assert.equal(sent.at(-1), commands[0], "the command is the last thing, not the first");
});

test("see everything points at the hub, never at a command", () => {
  assert.equal(HUB, "https://passalong.dev/hub");
  assert.equal(hubUrl("https://example.test/"), "https://example.test/hub");
  for (const m of every().slice(1)) {
    assert.ok(m.text.includes(`See everything in one place: ${HUB}`));
    assert.doesNotMatch(m.text.join("\n"), /passalong activity/);
  }
});

test("no mail mentions a retired verb or calls a real person someone", async () => {
  for (const file of ["../src/mail-copy.ts", "../src/email.ts"]) {
    const src = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(src, /passalong promote/, `${file} still sells promote`);
    assert.doesNotMatch(src, /passalong activity/, `${file} still points at activity`);
    assert.doesNotMatch(src, /"someone"|someone with the link/, `${file} names someone`);
    assert.doesNotMatch(src, /handed off|passed you/, `${file} uses the old words`);
  }
});

test("a question mail quotes the question and sends the reader to answer it, not to read a piece of work", () => {
  const c = askedCopy({
    byName: "Mark",
    title: TITLE,
    url: URL_,
    question: "Settings or the header?",
    hub: HUB,
  });
  assert.equal(c.subject, `Mark's agent has a question about "${TITLE}"`);
  assert.equal(
    c.preview,
    "Settings or the header?",
    "the inbox is where they decide whether to answer",
  );
  assert.match(c.text.join("\n"), /Answer it in the hub:/);
  assert.ok(!c.subject.includes(ID), "never an id");
});

test("a reply mail says it is waiting for the agent's next check-in, not for the reader", () => {
  const c = repliedCopy({ byName: "Bob", title: TITLE, url: URL_, body: "Settings.", hub: HUB });
  assert.equal(c.subject, `Bob replied to your agent on "${TITLE}"`);
  assert.match(c.text.join("\n"), /next time it checks in/);
});

test("markdown reaches a mail client as plain text", () => {
  const md = [
    "Hi **Sam**, it's _fixed_ now. See [the status page](https://status.example.com).",
    "",
    "![after the fix](https://passalong.dev/v1/shots/abc123def456)",
    "",
    "```",
    "export ok",
    "```",
    "Use `Download PDF` meanwhile \\[if needed\\].",
  ].join("\n");
  assert.equal(
    plainMail(md),
    [
      "Hi Sam, it's fixed now. See the status page (https://status.example.com).",
      "",
      "after the fix: https://passalong.dev/v1/shots/abc123def456",
      "",
      "export ok",
      "",
      "Use Download PDF meanwhile [if needed].",
    ].join("\n"),
  );
});

const opens = (n, byName = "Bamiboy") =>
  Array.from({ length: n }, (_, i) => ({
    byName,
    title: `Piece ${i}`,
    url: `https://passalong.dev/hub/w/w${i}`,
  }));

test("a burst of opens is one mail: how many, the first ten with links, and how many more", () => {
  const m = openedManyCopy({ list: opens(155), hub: HUB });
  assert.equal(m.subject, "Bamiboy opened 155 pieces of your work");
  assert.ok(m.preview.startsWith("Bamiboy"));
  assert.equal(`${m.eyebrow} ${m.heading}`, m.subject, "the two lines at the top say it once");
  assert.equal(m.shown.length, OPENED_SHOWN);
  assert.equal(m.more, 145);
  assert.ok(m.text.includes("- Piece 0: https://passalong.dev/hub/w/w0"));
  assert.ok(m.text.includes("and 145 more"));
  assert.equal(m.text.at(-1), `See everything in one place: ${HUB}`);
});

test("several people in one burst are named, and one piece they all opened is named once", () => {
  const two = openedManyCopy({ list: [...opens(2, "Bo"), ...opens(1, "Cy")], hub: HUB });
  assert.equal(two.subject, "Bo and Cy opened 2 pieces of your work");
  assert.ok(two.text.includes("- Piece 0 (Bo and Cy): https://passalong.dev/hub/w/w0"));
  assert.ok(two.text.includes("- Piece 1 (Bo): https://passalong.dev/hub/w/w1"));
  const same = ["Bo", "Cy", "Di"].flatMap((who) => opens(1, who));
  assert.equal(
    openedManyCopy({ list: same, hub: HUB }).subject,
    'Bo and 2 others opened "Piece 0"',
  );
});
