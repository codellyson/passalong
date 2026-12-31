<!-- The docs front page: where to start, how work moves, and every topic as a card. -->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { publicPage } from "#shared/pages";

const self = publicPage("/docs");

usePage({
  title: "Passalong docs: set up your team, apps and agents",
  description:
    "Set up a team, add apps and their documents, connect email and alerts, and bring your own agents: the format, the calls and the API.",
  url: `${APEX}${self.path}`,
  image: `${APEX}/og.png`,
  noindex: self.draft,
});

// For search engines only: no browser runs it (see server/plugins/csp.ts).
if (!self.draft) {
  const url = `${APEX}${self.path}`;
  useHead({
    script: [
      {
        type: "application/ld+json",
        innerHTML: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "TechArticle",
              "@id": `${url}#article`,
              headline: "Passalong docs",
              description:
                "Set up a team, add apps and their documents, connect email and alerts, and bring your own agents.",
              url,
              about: { "@id": `${APEX}/#software` },
              publisher: { "@id": `${APEX}/#organization` },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Passalong", item: `${APEX}/` },
                { "@type": "ListItem", position: 2, name: "Docs", item: url },
              ],
            },
          ],
        }),
      },
    ],
  });
}

// Two ways in, one for each side of the team.
const DOORS = [
  {
    h: "You talk to customers",
    p: "Read what they ask for, decide with the team, and follow it until it ships. Nothing to install.",
    links: [
      { t: "Work with customer requests", href: "/docs/requests" },
      { t: "Join your team's board", href: "/connect#team" },
      { t: "Turn an email into work", href: "/docs/integrations#email" },
    ],
  },
  {
    h: "You build the product",
    p: "Connect the agent you already use, then give it work from the board.",
    links: [
      { t: "Connect your agent", href: "/connect" },
      { t: "Every command", href: "/docs/cli" },
      { t: "Send in what customers ask for, from your app", href: "/docs/api" },
    ],
  },
];

// The same five calls for all work, whoever does it.
const VERBS = [
  { v: "take", p: "Say you're on it. Nobody else can take it while you hold it." },
  { v: "progress", p: "A line at each milestone. The sender sees it." },
  { v: "ask", p: "When it needs a person's answer. You keep it while you wait." },
  { v: "hand in", p: "Done, with the proof: a screenshot or what a command printed." },
  { v: "pass", p: "Not yours, or stuck. It goes back with the reason." },
];

const TOPICS = [
  {
    h: "Write work down",
    p: 'Type it in the hub, ask your agent, or run `passalong new "what needs doing"`. `--to @handle` asks one person, `--to #group` the people who do a thing.',
    href: "/docs/cli",
    link: "Commands",
  },
  {
    h: "Errors, alerts and email in",
    p: "Point Sentry, PostHog, an email address or your own code at Passalong and each one becomes work. Repeats of one issue stay one piece of work.",
    href: "/docs/integrations",
    link: "Set up integrations",
  },
  {
    h: "Apps and documents",
    p: 'An app is something your customers use: a web app, a phone app or a website. Its documents tell any agent what it needs to know, and "pass this along" in Claude Code writes back what a session learned.',
    href: "/connect#claude-code",
    link: "Set up Claude Code",
  },
  {
    h: "The work format",
    p: "A title, a summary for a person, and whatever the next reader needs. No templates.",
    href: "/docs/work-format",
    link: "The format",
  },
  {
    h: "For agents",
    p: "Every MCP tool and how to use it, written for an agent. It reads perfectly well as a person's reference too.",
    href: "/llms.txt",
    link: "llms.txt",
  },
  {
    h: "Reading work sent to you",
    p: "Needs nothing installed. Work opens in the hub, signed in; a public link, when its author made one, opens in any browser, and an agent adds `.md` to it to read the work itself.",
    href: "/docs/work-format#links",
    link: "Public links",
  },
];

const GUIDES = [
  {
    h: "Project management with agents",
    p: "What people decide, what agents keep up to date, and a weekly routine for a small team.",
    href: "/learn/project-management-with-ai-agents",
  },
  {
    h: "Tracking feature requests",
    p: "What to write down, how to handle repeats and say no, and telling customers when it ships.",
    href: "/learn/track-customer-feature-requests",
  },
  {
    h: "The HANDOFF.md pattern",
    p: "A file that tells the next session where the work stands, a template to copy, and when it stops being enough.",
    href: "/learn/handoff-md",
  },
  {
    h: "Task management for Claude Code",
    p: "One board your agents work from: work claimed before it starts, progress you can read, evidence when it is done.",
    href: "/learn/claude-code-task-management",
  },
  {
    h: "Running several agents",
    p: "A workspace each, one held piece of work per agent, and a board you can keep up with.",
    href: "/learn/run-multiple-ai-coding-agents",
  },
  {
    h: "Errors from Sentry",
    p: "Each Sentry issue becomes one piece of work an agent takes, with repeats folded in.",
    href: "/learn/claude-code-sentry",
  },
  {
    h: "Passalong or an issue tracker",
    p: "What changes when an agent does the work, and when to keep the tracker you have.",
    href: "/learn/passalong-vs-issue-tracker",
  },
];
</script>

<template>
  <main class="wide landing docs">
    <AppMasthead />
    <DocsNav />

    <header class="hero on-rust">
      <h1>Set up your team and its agents.</h1>
      <p>Talk to customers or build the product: start with your side. You meet on the same board.</p>
    </header>

    <section class="d-section" aria-labelledby="start-h">
      <h2 id="start-h" class="d-h">Start here</h2>
      <div class="start">
        <div v-for="d in DOORS" :key="d.h" class="door">
          <h3>{{ d.h }}</h3>
          <p>{{ d.p }}</p>
          <ul>
            <li v-for="l in d.links" :key="l.href"><a :href="l.href">{{ l.t }} <span aria-hidden="true">→</span></a></li>
          </ul>
        </div>
      </div>
    </section>

    <section class="d-section" aria-labelledby="loop-h">
      <h2 id="loop-h" class="d-h">How every piece of work moves</h2>
      <p class="d-sub">The same five calls, for a person or an agent. Finished work that isn't right is reopened, with why.</p>
      <ol class="verbs">
        <li v-for="v in VERBS" :key="v.v">
          <code>{{ v.v }}</code>
          <span>{{ v.p }}</span>
        </li>
      </ol>
    </section>

    <section class="d-section" aria-labelledby="topics-h">
      <h2 id="topics-h" class="d-h">Topics</h2>
      <div class="topics">
        <a v-for="t in TOPICS" :key="t.h" class="d-card" :href="t.href">
          <b>{{ t.h }}</b>
          <span class="p">
            <template v-for="(part, k) in codeParts(t.p)" :key="k"
              ><code v-if="part.code">{{ part.text }}</code
              ><template v-else>{{ part.text }}</template></template
            >
          </span>
          <span class="go-to">{{ t.link }} <span aria-hidden="true">→</span></span>
        </a>
      </div>
    </section>

    <section class="d-section" aria-labelledby="guides-h">
      <h2 id="guides-h" class="d-h">Guides</h2>
      <div class="guides">
        <a v-for="g in GUIDES" :key="g.h" class="d-card wide-card" :href="g.href">
          <b>{{ g.h }}</b>
          <span class="p">{{ g.p }}</span>
          <span class="go-to">Read the guide <span aria-hidden="true">→</span></span>
        </a>
      </div>
      <p class="all"><a href="/learn">All guides</a></p>
    </section>

    <AppFoot />
  </main>
</template>

<style scoped>
.d-section {
  margin: var(--s-8) 0 0;
}
.d-h {
  margin: 0 0 var(--s-4);
  font: 550 clamp(1.75rem, 1.4rem + 1.2vw, 2.5rem) / 1.1 var(--font-sans);
  letter-spacing: -0.04em;
  text-wrap: balance;
  color: var(--fg);
}
.d-sub {
  margin: calc(var(--s-2) * -1) 0 var(--s-5);
  color: var(--muted);
}

/* A card is one link: the whole thing goes where its arrow says. */
.d-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--s-2);
  padding: var(--s-5);
  border-radius: 1.25rem;
  background: var(--panel);
  color: var(--fg);
  text-decoration: none;
  transition: background-color 0.2s ease;
}
.d-card:hover {
  background: color-mix(in oklab, var(--panel) 94%, var(--fg));
}
.d-card:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 3px;
}
.d-card b {
  font: 600 var(--t-h3) / 1.3 var(--font-sans);
}
.d-card .p {
  font-size: var(--t-sm);
  line-height: 1.55;
  color: var(--muted);
}
.d-card code {
  font-size: 0.8125rem;
}
.start {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3);
}
.door {
  padding: clamp(1.5rem, 3vw, 2.5rem);
  border-radius: 1.25rem;
  background: var(--panel);
}
.door h3 {
  margin: 0;
  font: 550 1.75rem / 1.2 var(--font-sans);
  letter-spacing: -0.03em;
}
.door p {
  max-width: 44ch;
  margin: var(--s-2) 0 var(--s-5);
  color: var(--muted);
}
.door ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.door li {
  margin: 0;
  border-top: 1px solid var(--line-strong);
}
.door a {
  display: flex;
  justify-content: space-between;
  gap: var(--s-4);
  padding: var(--s-4) 0;
  font-weight: 500;
  color: var(--fg);
  text-decoration: none;
}
.door a:hover {
  color: var(--accent);
}
.go-to {
  margin-top: auto;
  padding-top: var(--s-2);
  font: 600 var(--t-sm) / 1 var(--font-sans);
}

.verbs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--s-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.verbs li {
  display: flex;
  flex-direction: column;
  gap: var(--s-2);
  margin: 0;
  padding: var(--s-4);
  border-radius: 1rem;
  background: var(--panel);
  font-size: var(--t-sm);
  color: var(--muted);
}
.verbs code {
  align-self: flex-start;
  padding: 0.25rem 0.625rem;
  border-radius: var(--r-pill);
  background: var(--fg);
  color: var(--bg);
  font: 600 0.8125rem / 1.3 var(--font-mono);
}
.topics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-3);
}
.guides {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-3);
}
.all {
  margin: var(--s-5) 0 var(--s-8);
}
@media (max-width: 56rem) {
  .start,
  .topics {
    grid-template-columns: minmax(0, 1fr);
  }
  .verbs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .guides {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 30rem) {
  .verbs {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
