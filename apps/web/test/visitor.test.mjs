import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf, timeIn } from "../app/utils/visitor.ts";

test("a chat's place reads as a city and country, or the country alone", () => {
  assert.equal(placeOf({ city: "Lagos", country: "NG" }), "Lagos, Nigeria");
  assert.equal(placeOf({ city: "", country: "NG" }), "Nigeria");
  assert.equal(placeOf({ city: "Singapore", country: "SG" }), "Singapore");
  assert.equal(placeOf({ city: "", country: "" }), "");
});

test("their time is the time now where they are", () => {
  const at = Date.parse("2026-12-24T13:52:00Z");
  assert.equal(timeIn("Africa/Lagos", at, "en-GB"), "14:52");
  assert.equal(timeIn("", at), "");
});
