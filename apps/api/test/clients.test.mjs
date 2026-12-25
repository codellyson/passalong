// Which CLI is calling, and whether it is too old to serve. See src/clients.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_CLIENT, older, tooOld, writtenBy } from "../src/clients.ts";

test("older compares numbers, not strings, and never calls the unreadable old", () => {
  assert.equal(older("0.9.0", "0.12.0"), true, "9 is before 12, whatever the characters say");
  assert.equal(older("0.12.0", "0.12.0"), false);
  assert.equal(older("1.0.0", "0.12.0"), false);
  assert.equal(older("0.12.0-rc.1", "0.12.0"), false, "a prerelease counts as its release");
  assert.equal(older("banana", "0.12.0"), false);
});

test("below the floor is refused with what to run and who restarts it", () => {
  const said = tooOld("0.9.0", "0.12.0");
  assert.match(said, /passalong 0\.9\.0/);
  assert.match(said, /0\.12\.0 or later/);
  assert.match(said, /npm i -g passalong@latest/);
  assert.match(said, /\/mcp/);
  assert.match(said, /tell the person/);
  assert.equal(tooOld("0.12.0", "0.12.0"), "");
  assert.equal(tooOld(MIN_CLIENT), "", "the floor itself is served");
});

// Somebody's scheduled Node script was refused every minute as an old CLI, because Node's own fetch
// names itself "node" and so did a CLI from before the header.
test("a caller that states no version is a script, and is served", () => {
  for (const none of [undefined, null, "", " "]) {
    assert.equal(tooOld(none), "");
    assert.equal(writtenBy("token", none), "api");
  }
});

test("what wrote a piece of work: the surface from the credential, the CLI by the version it said", () => {
  assert.equal(writtenBy("internal", "0.13.0"), "mcp");
  assert.equal(writtenBy("session", "0.13.0"), "hub");
  assert.equal(writtenBy("token", "0.13.0"), "cli@0.13.0");
  assert.equal(writtenBy("token", "x".repeat(200)).length, "cli@".length + 32);
});
