// The sentences the recap and the Monday letter are made of.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askedFor, clip, headline, standing, weekName } from "../src/sentences.ts";

test("the headline names up to three customers, and counts when it can't", () => {
  const day = (names, finished = 0, asked = false, when = "") =>
    headline(
      {
        said: names.map((name, i) => ({ who: `w${i}`, name })),
        finished: Array(finished).fill({}),
        asked,
      },
      when,
    );
  assert.equal(day(["Maya Lind"]), "Maya wrote in.");
  assert.equal(day(["Maya", "Tunde"], 1), "Maya and Tunde wrote in, and one thing got finished.");
  assert.equal(day(["A", "B", "C", "D"]), "Four customers wrote in.");
  assert.equal(day(Array(14).fill("")), "14 customers wrote in.");
  assert.equal(day([""]), "A customer wrote in.");
  assert.equal(day(["Maya", ""]), "Two customers wrote in.", "no name to give for one");
  assert.equal(day(["Maya A", "Maya B"]), "Two customers wrote in.", "two Mayas read as a slip");
  assert.equal(day([], 12), "12 things got finished.");
  assert.equal(day([], 0, true), "An agent has a question for you.");
  assert.equal(day([]), "Something new is waiting for you.");
  assert.equal(
    day(["Maya"], 2, false, " last week"),
    "Maya wrote in last week, and two things got finished.",
  );
  assert.equal(day([], 1, false, " last week"), "One thing got finished last week.");
  // It is the subject line, and the name is whatever a stranger typed.
  for (const typed of ["https://evil.test", "maya@x.test", "x".repeat(40), "\r\nBcc:", "<b>"])
    assert.equal(day([typed]), "A customer wrote in.", typed);
  for (const real of ["Ngọzi", "O'Brien", "Jean-Luc", "美咲"])
    assert.equal(day([real]), `${real} wrote in.`);
  assert.equal(day(["  Maya\n Lind "]), "Maya wrote in.");
  assert.equal(askedFor({ customers: 1, name: "Maya" }), "Maya asked for this.");
  assert.equal(
    askedFor({ customers: 5, name: "Chidi O" }),
    "Chidi and four other customers asked for this.",
  );
  assert.equal(askedFor({ customers: 1, name: "" }), "One customer asked for this.");
  assert.equal(clip("one two three", 9), "one two…");
  assert.equal(clip("short", 9), "short");
});

test("where customers stand counts each once, and somebody still waiting has no answer yet", () => {
  const say = (who, name, waits, answered) => ({ who, name, waits, answered });
  assert.deepEqual(
    standing([
      say("a", "Maya", true, false),
      say("a", "Maya", false, true), // answered once, waiting on another
      say("b", "Tunde", true, true),
      say("c", "", false, true),
      say("d", "Ola", false, false), // a request nobody has decided on
    ]),
    {
      names: ["Maya", "Tunde"],
      waiting: "Maya and Tunde are still waiting for a reply.",
      answered: "One other customer got an answer.",
    },
  );
  const told = (...said) => {
    const s = standing(said);
    return [s.waiting, s.answered];
  };
  assert.deepEqual(told(say("a", "Maya", false, true)), ["", "They got an answer."]);
  assert.deepEqual(told(say("a", "", false, true), say("b", "", false, true)), [
    "",
    "All of them got an answer.",
  ]);
  assert.deepEqual(told(say("a", "", false, true), say("b", "", false, false)), [
    "",
    "One customer got an answer.",
  ]);
  assert.deepEqual(told(say("a", "", true, false)), [
    "A customer is still waiting for a reply.",
    "",
  ]);
  assert.deepEqual(told(say("a", "Ola", false, false)), ["", ""]);
});

test("a week is named by its first and last day", () => {
  assert.equal(
    weekName("2026-12-21T00:00:00.000Z", "2026-12-28T00:00:00.000Z"),
    "21 to 27 December",
  );
  assert.equal(
    weekName("2026-12-28T00:00:00.000Z", "2027-01-04T00:00:00.000Z"),
    "28 December to 3 January",
  );
});
