// Runs on Node 22.18+ with built-in type stripping (`node --test`).
import assert from "node:assert/strict";
import { test } from "node:test";
import { displayName, KINDS, line, summary, told } from "../src/notify.ts";

test("a person is named by their name, then their handle, then their account id", () => {
  assert.equal(displayName({ id: "acc_1", handle: "mark", name: "Mark Taylor" }), "Mark Taylor");
  assert.equal(displayName({ id: "acc_1", handle: "mark", name: "  Mark  " }), "Mark");
  // A name that is only spaces is not a name.
  assert.equal(displayName({ id: "acc_1", handle: "mark", name: "   " }), "@mark");
  assert.equal(displayName({ id: "acc_1", handle: "mark", name: null }), "@mark");
  assert.equal(displayName({ id: "acc_1", handle: "", name: "" }), "@acc_1");
  assert.equal(displayName({ id: "acc_1", handle: null, name: null }), "@acc_1");
  // A real account is never "someone": that word is kept for a reader with no account at all.
  assert.doesNotMatch(displayName({ id: "x", handle: "", name: "" }), /someone/);
});

test("a notification carries the actor and the team as a person reads them", () => {
  const named = summary(row({ actor_real: "Bob Marley", team_name: "Khaime" }));
  assert.equal(named.actor_name, "Bob Marley");
  assert.equal(named.actor, "bob", "the handle stays for anything that already reads it");
  assert.equal(named.team_name, "Khaime");
  assert.equal(named.team, "khaime");
  assert.equal(summary(row({ actor_real: "" })).actor_name, "@bob");
  assert.equal(summary(row({ actor: "", actor_real: "" })).actor_name, "@acc_bob");
  // Nobody at all: an anonymous share-link reader has no name to give.
  assert.equal(summary(row({ actor_id: "", actor: "", actor_real: "" })).actor_name, "");
});

const row = (over = {}) => ({
  id: 1,
  kind: "pulled",
  work_id: "k3mq2xa7",
  actor_id: "acc_bob",
  team_id: "t1",
  at: "2026-09-04T10:00:00.000Z",
  times: 1,
  read_at: "",
  note: "",
  title: "Add Paystack webhook verification",
  actor: "bob",
  team: "khaime",
  ...over,
});

test("every kind renders a sentence naming who did what", () => {
  // Except one. `stalled` is the only event nobody caused, so it is the only sentence that does
  // not open with an actor — see the case in line().

  const seen = KINDS.map((kind) => line(row({ kind })));
  assert.deepEqual(seen, [
    '@bob sent you "Add Paystack webhook verification" in khaime',
    '@bob shared "Add Paystack webhook verification" with khaime',
    '@bob passed on "Add Paystack webhook verification"',
    '@bob opened "Add Paystack webhook verification"',
    '@bob archived "Add Paystack webhook verification"',
    '@bob reopened "Add Paystack webhook verification"',
    "@bob joined khaime",
    "@bob made you an admin of khaime",
    "@bob removed you from khaime",
    '@bob\'s agent took "Add Paystack webhook verification"',
    '@bob\'s agent finished "Add Paystack webhook verification"',
    '@bob took "Add Paystack webhook verification" back from your agent',
    '@bob gave "Add Paystack webhook verification" to someone else',
    '"Add Paystack webhook verification" has gone quiet: nobody has heard from whoever holds it',
    '"Add Paystack webhook verification" went back to Draft because nobody took it',
    '"Add Paystack webhook verification" is still a draft. Nobody can take it until you mark it Ready',
    '"Add Paystack webhook verification" went quiet, so it is back in the queue for anyone to take',
    '"Add Paystack webhook verification" has gone quiet more than once and needs someone to step in',
    'Nobody has taken "Add Paystack webhook verification" yet. Give it to someone, take it, or archive it',
    "@bob is using pieces of work on the free plan",
    "@bob has used their free try, so they can't send anything new. Premium for khaime would cover everything they send",
    "khaime's Premium plan ends and won't renew. After that, the team can't take new work",
    'Passalong couldn\'t sort "Add Paystack webhook verification" by itself',
    'Work made from "Add Paystack webhook verification" is done',
    '"Add Paystack webhook verification" is done: its change merged',
    '"Add Paystack webhook verification" is back In progress: its change was closed without merging',
    '"Add Paystack webhook verification" has been In review for 3 days: its change is still open',
    '"Add Paystack webhook verification" is finished and waiting for review',
    '@bob sent back "Add Paystack webhook verification"',
    'A change for "Add Paystack webhook verification" merged',
    '@bob\'s agent has a question about "Add Paystack webhook verification"',
    '@bob replied to your agent on "Add Paystack webhook verification"',
    '@bob wrote to the team on "Add Paystack webhook verification"',
    'The agent holding "Add Paystack webhook verification" is stuck on you',
    "@bob signed up",
    "Two subscriptions are paying for one plan. Refund one in Bachs",
    "Settings are half set on this deployment. See /health and docs/DEPLOY.md",
    "Passalong stopped emailing someone for up to an hour, after too many emails",
    // Both actorless: a machine sent them, so neither names a person.
    'An email became "Add Paystack webhook verification"',
    "A new sender wants to email you work. Allow or block it in Settings",
    '"Add Paystack webhook verification" came in from a webhook',
    'A customer asked for "Add Paystack webhook verification"',
    'A customer replied on "Add Paystack webhook verification"',
  ]);
});

test("a person's name and a team's name win over their handle and slug", () => {
  const named = (over) => line(row({ actor_real: "Hybee1", team_name: "Khaime", ...over }));
  assert.equal(
    named({ kind: "sent_to_you" }),
    'Hybee1 sent you "Add Paystack webhook verification" in Khaime',
  );
  assert.equal(named({ kind: "joined" }), "Hybee1 joined Khaime");
  assert.equal(named({ kind: "passed" }), 'Hybee1 passed on "Add Paystack webhook verification"');
  assert.equal(named({ kind: "archived" }), 'Hybee1 archived "Add Paystack webhook verification"');
});

test("a room is never told 'you': work sent there says who it went to", () => {
  const text = line({
    kind: "sent_to_you",
    actor_name: "Hybee1",
    title: "Add Paystack webhook verification",
    team_name: "Khaime",
    to: "Mark",
    times: 1,
  });
  assert.equal(text, 'Hybee1 sent "Add Paystack webhook verification" to Mark in Khaime');
  assert.doesNotMatch(text, /\byou\b/);
  assert.equal(
    line({ kind: "shared", actor_name: "Hybee1", title: "X", team_name: "Khaime", times: 1 }),
    'Hybee1 shared "X" with Khaime',
  );
});

test("a reopen carries its reason into the line", () => {
  const r = row({ kind: "reopened", note: "toggle does nothing on Safari" });
  assert.equal(
    line(r),
    '@bob reopened "Add Paystack webhook verification": toggle does nothing on Safari',
  );
  assert.equal(summary(r).note, "toggle does nothing on Safari");
  // A reason is the point of reopening; without one the line still reads.
  assert.doesNotMatch(line(row({ kind: "reopened" })), /:\s*$/);
});

test("an anonymous share-link reader is the only 'Someone'", () => {
  assert.equal(
    line(row({ actor: "", actor_id: "" })),
    'Someone opened "Add Paystack webhook verification"',
  );
  // An account with no handle and no name is still an account, and is named by its id.
  assert.equal(line(row({ actor: "" })), '@acc_bob opened "Add Paystack webhook verification"');
});

test("repeat opens read as one line that says how many times", () => {
  assert.equal(line(row({ times: 4 })), '@bob opened "Add Paystack webhook verification" 4 times');
  assert.doesNotMatch(line(row({ times: 1 })), /times|×/, "a single event carries no count");
  // Only opens repeat in practice; sending says nothing about how many times it was addressed.
  assert.doesNotMatch(line(row({ kind: "sent_to_you", times: 3 })), /times|×/);
});

test("a piece of work that has since been deleted still reads", () => {
  assert.equal(line(row({ title: "" })), "@bob opened untitled work");
});

test("no sentence uses the words the product retired", () => {
  const everything = KINDS.flatMap((kind) => [
    line(row({ kind })),
    line(row({ kind, note: "why", times: 3 })),
  ]).join("\n");
  for (const word of [/pulled/, /consumed/, /handed/, /verified/, /promote/, /×/, /someone with/]) {
    assert.doesNotMatch(everything, word);
  }
});

test("summary carries the rendered line and the read flag", () => {
  const s = summary(row({ read_at: "2026-09-04T11:00:00.000Z" }));
  assert.equal(s.work, "k3mq2xa7");
  assert.equal(s.read, true);
  assert.equal(s.text, line(row()));
  assert.equal(summary(row()).read, false);
});

test("a decline carries its reason, because that is the whole point of saying no", () => {
  const r = row({ kind: "passed", note: "no context on the payments side" });
  assert.equal(
    line(r),
    '@bob passed on "Add Paystack webhook verification": no context on the payments side',
  );
  assert.equal(summary(r).note, "no context on the payments side");
});

test("a deleted work takes its unread feed rows, keeps what was read, and says who may have heard", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { forgetWork } = await import("../src/notify.ts");
  const dir = new URL("../migrations/", import.meta.url).pathname;
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(dir).sort()) sql.exec(readFileSync(join(dir, f), "utf8"));
  const db = {
    prepare(q) {
      const stmt = sql.prepare(q);
      const bound = (args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args) }),
        run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
      });
      return { ...bound([]), bind: (...args) => bound(args) };
    },
  };
  const T = "2026-10-30T00:00:00.000Z";
  for (const a of ["mark", "brian", "kate", "sam"])
    sql
      .prepare("INSERT INTO account (id, token_hash, created) VALUES (?, ?, ?)")
      .run(a, `retired:${a}`, T);
  const add = sql.prepare(
    "INSERT INTO notification (account_id, kind, work_id, actor_id, at, read_at, emailed_at) VALUES (?, ?, ?, 'mark', ?, ?, ?)",
  );
  add.run("brian", "sent_to_you", "g1", T, "", T); // mailed and pushed
  add.run("kate", "sent_to_you", "g1", T, T, ""); // read already: kept
  add.run("sam", "said", "g1", T, "", ""); // neither mailed nor a pushed kind
  add.run("brian", "sent_to_you", "g2", T, "", ""); // another work: untouched
  const { told } = await forgetWork(db, "g1");
  assert.equal(told, 2, "brian and kate may have heard; sam's kind is never pushed or mailed");
  const left = sql
    .prepare("SELECT account_id, work_id FROM notification ORDER BY work_id, account_id")
    .all();
  assert.deepEqual(
    left.map((r) => `${r.work_id}:${r.account_id}`),
    ["g1:kate", "g2:brian"],
  );
});

test("time to pay is said to the person who can pay, in their terms", () => {
  const me = (over) =>
    line(row({ actor_id: "", actor: "", team_id: "", team: "", team_name: "", ...over }));
  assert.equal(
    me({ kind: "near_limit", note: "20 of 25" }),
    "You're using 20 of 25 pieces of work on the free plan. Choose a plan before it fills up",
  );
  assert.equal(
    me({ kind: "at_limit", note: "1 of 1" }),
    "You've used your free try. New work waits until you choose a plan",
  );
  assert.equal(
    me({ kind: "plan_ending", note: "in 7 days, on 10 Nov" }),
    "Your Solo plan ends in 7 days, on 10 Nov, and won't renew. After that, new work past the free limit waits",
  );
  // A Starter team's own count: the team, and no one person (2026-12-17).
  const starter = (over) => line(row({ actor_id: "", actor: "", ...over }));
  assert.equal(
    starter({ kind: "near_limit", note: "80 of 100" }),
    "khaime is using 80 of 100 pieces of work on Starter. Premium takes as much as you like",
  );
  assert.equal(
    starter({ kind: "at_limit", note: "100 of 100" }),
    "khaime has made all of Starter's work. New work waits until its owner chooses Premium",
  );
  // An owner hears a teammate's limit, named, and what they can buy to lift it.
  assert.equal(
    line(row({ kind: "at_limit", note: "1 of 1" })),
    "@bob has used their free try, so they can't send anything new. Premium for khaime would cover everything they send",
  );
  assert.equal(
    line(row({ kind: "plan_ending", note: "tomorrow, on 4 Nov" })),
    "khaime's Premium plan ends tomorrow, on 4 Nov, and won't renew. After that, the team can't take new work",
  );
});

test("what reaches one person ends in what to do next; the team channel's line does not (DESIGN.md §9)", () => {
  const asked = row({ kind: "asked", note: "Settings?" });
  assert.equal(
    line(asked),
    '@bob\'s agent has a question about "Add Paystack webhook verification": Settings?',
  );
  assert.equal(told(asked), `${line(asked)} Reply and it carries on.`);
  assert.equal(summary(asked).text, told(asked));
  const passed = row({ kind: "passed", note: "not my service" });
  assert.equal(told(passed), `${line(passed)}. Give it to someone else, or do it yourself.`);
  // An event that asks nothing of anyone is said as it happened.
  assert.equal(told(row()), line(row()));
});
