// The sentence at the top of each page on a phone (utils/phone.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { counted, inWords, waitedFor } from "../app/utils/phone.ts";

test("a count is in words up to twelve, then digits, and agrees with its noun", () => {
  assert.equal(counted(1, "thing"), "One thing");
  assert.equal(counted(3, "thing"), "Three things");
  assert.equal(counted(12, "piece of work", "pieces of work"), "Twelve pieces of work");
  assert.equal(counted(1240, "thing"), "1,240 things");
  assert.equal(inWords(0), "no");
});

test("how long somebody has waited, in whole words, and never nothing", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const ago = (min) => new Date(now - min * 60_000).toISOString();
  assert.equal(waitedFor(ago(0), now), "1 minute");
  assert.equal(waitedFor(ago(42), now), "42 minutes");
  assert.equal(waitedFor(ago(61), now), "1 hour");
  assert.equal(waitedFor(ago(47 * 60), now), "47 hours");
  assert.equal(waitedFor(ago(49 * 60), now), "2 days");
});
