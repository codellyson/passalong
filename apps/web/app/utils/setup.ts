/**
 * First-run setup's pure parts (pages/hub/start.vue): the steps in order, where to resume, and the
 * README written from a person's own answers. The server remembers only which steps are done or
 * skipped (apps/api/src/setup.ts); everything a step makes goes through the routes that already
 * exist.
 *
 * Imports nothing, so it runs under `node --test` without Nuxt.
 */
export type SetupStep = "team" | "people" | "groups" | "projects" | "know" | "inbox" | "agents";
export interface SetupState {
  done: SetupStep[];
  skipped: SetupStep[];
  dismissed: boolean;
  /** They chose "Finish later" without answering a step: stop sending them back, keep the register. */
  deferred: boolean;
}

/**
 * In order. Connecting an agent comes first (2026-11-07): it is what most people came for, and it
 * was last, after six steps about teams, groups, documents and email. What you work on comes before
 * who is on it, so a project's repo is set before any work is written, and What to know, which asks
 * the agent to write the project's documents, now comes after the agent is connected.
 */
export const STEPS: { id: SetupStep; name: string }[] = [
  { id: "agents", name: "Connect your agent" },
  { id: "team", name: "Bring your team" },
  { id: "projects", name: "Add what you work on" },
  { id: "know", name: "What to know" },
  { id: "people", name: "Bring your team in" },
  { id: "groups", name: "Who does what" },
  { id: "inbox", name: "Where work comes in" },
];

/**
 * The checklist (2026-12-17): the three steps that get someone to their first useful moment, each
 * with what it gets them and about how long it takes. Seven equal steps read as homework and people
 * left. Order matters: a project made before the team stays personal. The other four still have
 * their pages (`/hub/start?step=`) and turn up where they matter: What to know on a project with
 * no README, Who's on it and Who does what in Settings, Teams, and Where work comes in as a tip on
 * Home once work has arrived.
 */
export const CHECKLIST: { id: SetupStep; name: string; gain: string; time: string }[] = [
  {
    id: "agents",
    name: "Connect your agent",
    gain: "Your agent takes work and reads your projects.",
    time: "2 min",
  },
  {
    id: "team",
    name: "Bring your team",
    gain: "Hand work to anyone by their @name, and their agent picks it up.",
    time: "2 min",
  },
  {
    id: "projects",
    name: "Add what you work on",
    gain: "Work lands in the right project.",
    time: "1 min",
  },
];

export const NO_SETUP: SetupState = { done: [], skipped: [], dismissed: false, deferred: false };

/** Where to pick up: the first checklist step neither done nor skipped, else the first skipped one. */
export function resumeAt(s: SetupState): SetupStep {
  const open = CHECKLIST.find((x) => !s.done.includes(x.id) && !s.skipped.includes(x.id));
  return (open ?? CHECKLIST.find((x) => !s.done.includes(x.id)) ?? CHECKLIST[0]!).id;
}

/** Every checklist step answered, done or skipped. */
export const answered = (s: SetupState) =>
  CHECKLIST.every((x) => s.done.includes(x.id) || s.skipped.includes(x.id));

/** Checklist steps not done yet, in order. */
export const leftOf = (s: SetupState) => CHECKLIST.filter((x) => !s.done.includes(x.id));

/**
 * A README from the three questions, in the person's own words: each answer under its heading, the
 * words one per line as a list. An answer left empty leaves its section out rather than a heading
 * over nothing.
 */
export function readmeFromAnswers(
  title: string,
  a: { what: string; who: string; words: string },
): string {
  const words = a.words
    .split("\n")
    .map((w) => w.trim().replace(/^[-*]\s*/, ""))
    .filter(Boolean);
  const parts = [`# ${title}`];
  if (a.what.trim()) parts.push(a.what.trim());
  if (a.who.trim()) parts.push(`## Who uses it\n\n${a.who.trim()}`);
  if (words.length) parts.push(`## Words we use\n\n${words.map((w) => `- ${w}`).join("\n")}`);
  return `${parts.join("\n\n")}\n`;
}

/** What a person has typed for one project's README in setup, before it is saved. */
export interface KnowDraft {
  how: "questions" | "paste";
  what: string;
  who: string;
  words: string;
  pasted: string;
  /** The repo prompt was copied for their agent. */
  copied: boolean;
  /** The project has a README already, by anyone. */
  written: boolean;
}
export const newDraft = (): KnowDraft => ({
  how: "questions",
  what: "",
  who: "",
  words: "",
  pasted: "",
  copied: false,
  written: false,
});

/** Whether the way they chose holds anything to write. */
export const typed = (d: KnowDraft) =>
  d.how === "paste"
    ? Boolean(d.pasted.trim())
    : Boolean(d.what.trim() || d.who.trim() || d.words.trim());

/**
 * The README a draft writes, in the person's words; "" when there is nothing to write. "What is it?"
 * left empty opens with the line they gave the project, which is their words too.
 */
export function draftBody(title: string, d: KnowDraft, line = ""): string {
  if (!typed(d)) return "";
  if (d.how === "paste") return `${d.pasted.trim()}\n`;
  return readmeFromAnswers(title, { ...d, what: d.what.trim() || line });
}

/**
 * Someone with no team who never started, deferred or put away setup: they set up before anything
 * else. "Finish later" sets `deferred`, which is what makes that link leave — without it /hub sent
 * them straight back here and the only way out was to answer a step.
 */
export const needsSetup = (
  me: { teams: { role?: string }[]; setup?: SetupState } | null | undefined,
): boolean =>
  Boolean(
    me?.setup &&
      // No team, or only the Starter team made at sign-up (2026-12-17); someone invited is not sent.
      me.teams.every((t) => t.role === "owner") &&
      !me.setup.dismissed &&
      !me.setup.deferred &&
      !me.setup.done.length &&
      !me.setup.skipped.length,
  );

/**
 * A project's line colour picked as soon as it is named, and sent with it, so the mark shown while
 * typing is the one it keeps. Never coral (DESIGN.md, The Line Colour Rule).
 */
const TONES = ["amber", "green", "blue", "violet", "teal", "stone"] as const;
export function toneForName(name: string): (typeof TONES)[number] {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}
