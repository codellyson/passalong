<!-- The landing page says one thing: support, product and development share one board. The four steps show how work moves on it, one section speaks to each of the three groups, and the rest is proof and price. It never names the tools it replaces. -->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { AGENT_TILES, SOURCE_TILES } from "~/utils/landing-logos";

usePage({
  title: "Passalong: one board for customer requests, bugs and plans",
  description:
    "Support, product and development on one board. Customers write in, you decide what gets built, and your team and its agents ship it. Free for a team of two.",
  image: `${APEX}/og.png`,
  url: `${APEX}/`,
});

useSiteChat();

const PRICING = {
  team: 20,
  teamYear: 200,
  seats: 10,
  contact: "contact@passalong.dev",
};

// What a search engine is told, as JSON-LD: a data block, not script, so the CSP is untouched.
const STRUCTURED = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${APEX}/#organization`,
      name: "Passalong",
      alternateName: "passalong.dev",
      url: `${APEX}/`,
      logo: `${APEX}/icon-512.png`,
      description:
        "One board for a small team's customer requests, bugs and plans, shared by the people who talk to customers, the people who decide what to build, and the people and agents who build it.",
      email: PRICING.contact,
      sameAs: [
        "https://www.npmjs.com/package/passalong",
        "https://github.com/codellyson/passalong",
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${APEX}/#website`,
      name: "Passalong",
      alternateName: "passalong.dev",
      url: `${APEX}/`,
      publisher: { "@id": `${APEX}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${APEX}/#software`,
      name: "Passalong",
      url: `${APEX}/`,
      // The landing's own words (usePage above and the hero), so every listing says one thing.
      description:
        "Plans, bugs and customer requests reach one board. Your agents take the work, report on it and finish it with proof. Any agent that speaks MCP can take work. Passalong never runs it for you.",
      applicationCategory: "BusinessApplication",
      operatingSystem: "macOS, Linux, Windows",
      publisher: { "@id": `${APEX}/#organization` },
      offers: [
        {
          "@type": "Offer",
          name: "Starter",
          description: "A team of two and 100 pieces of work, every feature, to try Passalong.",
          price: 0,
          priceCurrency: "USD",
        },
        {
          "@type": "Offer",
          name: "Premium",
          description: `Covers all the work sent to a team of up to ${PRICING.seats} people.`,
          price: PRICING.team,
          priceCurrency: "USD",
        },
        {
          "@type": "Offer",
          name: "Premium, paid yearly",
          description: `A year of Premium for a team of up to ${PRICING.seats} people.`,
          price: PRICING.teamYear,
          priceCurrency: "USD",
        },
      ],
    },
  ],
};
useHead({ script: [{ type: "application/ld+json", innerHTML: JSON.stringify(STRUCTURED) }] });

const tile = (key: string) => [...AGENT_TILES, ...SOURCE_TILES].find((t) => t.key === key);
const WORKS = [
  {
    label: "Takes the work",
    tools: [
      { name: "Claude Code", tile: tile("claude") },
      { name: "Codex", tile: tile("openai") },
      { name: "ChatGPT", tile: tile("openai") },
      { name: "Claude", tile: tile("claude") },
    ],
  },
  {
    label: "Sends work in",
    tools: [
      { name: "Your app" },
      { name: "Email" },
      { name: "Sentry", tile: tile("sentry") },
      { name: "Webhooks" },
    ],
  },
];

const STEPS = [
  {
    name: "Plan",
    who: "You",
    line: "Write what needs doing in plain words, or press Build this on a customer's request. Send it to someone, or leave it for whoever is free.",
    shot: "plan",
    alt: "A piece of work in Ready: Remind customers before an invoice is due, sent to Rui Costa, with the buttons I'll do this and Give to.",
  },
  {
    name: "Take",
    who: "An agent",
    line: "It reads what your team already knows, then starts. Everyone sees who has it, so nobody starts the same work twice.",
    shot: "take",
    alt: "Work in progress: an agent has taken Sign in with Face ID and says it is testing the fallback.",
  },
  {
    name: "Ask",
    who: "An agent, then you",
    line: "When it needs a decision it asks and waits. Reply, and it carries on.",
    shot: "ask",
    alt: "An agent asks whether two seconds for the first load is fine, with a box to answer it.",
  },
  {
    name: "Finish",
    who: "An agent, then you",
    line: "It comes back with proof: a screenshot, or the command it ran and what came back. Approve it, or send it back with a reason.",
    shot: "proof",
    alt: "Work in review: the agent's note, the test command it ran and six passing tests, with the buttons Approve and Send back.",
  },
];

const KNOWS = [
  { title: "Read first", line: "An agent that takes work gets the project's README with it." },
  {
    title: "Kept up to date",
    line: "What it learned goes back into the documents, for whoever is next.",
  },
  { title: "Yours to correct", line: "Edit any page in the hub. Every version is kept." },
];

// Only what Requests and the website chat do today (docs/REQUESTS.md, §0 and §4c). It is not a helpdesk.
const SUPPORT = [
  {
    title: "One line of code, or just a link",
    line: "Put the chat on your website, or share its link on WhatsApp or as a QR code.",
  },
  {
    title: "They can close the tab",
    line: "If they leave an email, your reply reaches their inbox. They can answer from there.",
  },
  {
    title: "Nobody is left waiting",
    line: "After five minutes with no one on it, your team gets an email.",
  },
  {
    title: "They hear when it ships",
    line: "Press Shipped, and everyone who asked for it is told.",
  },
];

// The two halves of the team, side by side and the same size.
const SIDES = [
  {
    title: "If you talk to customers",
    shot: "inbox",
    alt: "The Requests list: Dark mode, asked for by three customers, then a feature, two questions and a bug from the website chat. Two need a reply.",
    has: [
      {
        title: "Hear it once",
        line: "Requests from your app and your chat arrive sorted, and repeats are pointed out.",
      },
      {
        title: "Answer in one place",
        line: "Your reply reaches their chat, their inbox or your app.",
      },
      { title: "See it built", line: "Follow it on the board, without asking a developer." },
      {
        title: "Tell everyone who asked",
        line: "Press Shipped. They hear in the chat, or through your app.",
      },
    ],
  },
  {
    title: "If you decide what gets built",
    shot: "request",
    alt: "A request for dark mode from three customers, and the buttons Build this, Same as another and Not now.",
    has: [
      {
        title: "See how many asked",
        line: "Join repeats into one request, and read what each customer wrote.",
      },
      {
        title: "Say yes, or not now",
        line: "Build this puts it on the board. Not now tells the customer why.",
      },
      {
        title: "Plan before anyone starts",
        line: "Keep work in Draft until it is ready to be taken.",
      },
      {
        title: "Check what comes back",
        line: "Look at the proof, then approve it or send it back.",
      },
    ],
  },
  {
    title: "If you build the product",
    shot: "needs",
    alt: "The Needs you page: two agents wait for a reply, and finished work waits for a review.",
    has: [
      {
        title: "One list of what needs you",
        line: "Questions, work sent to you, and work that went quiet.",
      },
      {
        title: "It follows your code",
        line: "An open pull request holds work in In review. Merging it finishes the work.",
      },
      {
        title: "Server errors become work",
        line: "Straight from your server, or through Sentry. Repeats join the open work, and an agent can take the fix.",
      },
      {
        title: "Your words for the columns",
        line: "Rename them to match how your team already talks.",
      },
    ],
  },
];

// shortcut: placeholder words, so the section shows in dev only. Put in real quotes, with each
// person's OK, then drop the `import.meta.dev` check.
const SAID = import.meta.dev
  ? [
      {
        quote:
          "A customer wrote in about a broken export on Monday morning. By lunch an agent had fixed it, and I could tell them so without asking anyone.",
        name: "First Last",
        role: "Customer support, Company",
      },
      {
        quote:
          "I stopped chasing people for updates. The board already says who has what, and how far it has got.",
        name: "First Last",
        role: "Founder, Company",
      },
      {
        quote: "My agent starts with what the last one learned. I only step in when it asks.",
        name: "First Last",
        role: "Developer, Company",
      },
    ]
  : [];

const VERSUS = [
  {
    on: "Who keeps it up to date",
    two: "A person, when they remember",
    one: "Agents, as they work",
  },
  { on: "How you know it's done", two: "Someone moved the card", one: "The proof is on the work" },
  {
    on: "How the product is built",
    two: "In a wiki, or in someone's head",
    one: "In the project, read before work starts",
  },
  {
    on: "What customers ask for",
    two: "Copied from one tool to the next",
    one: "Joins the board with one decision",
  },
  {
    on: "What you pay",
    two: "A subscription for each",
    one: `$${PRICING.team} a month for the whole team`,
  },
];

const yearly = ref(false);
const PLANS = computed(() => [
  {
    name: "Starter",
    price: "$0",
    line: "For a small team getting started.",
    has: ["Up to 2 people", "100 pieces of work", "Every feature, Requests included"],
    cta: { label: "Start free", href: "/hub" },
  },
  {
    name: "Premium",
    price: `$${yearly.value ? PRICING.teamYear : PRICING.team}`,
    per: yearly.value ? "a year for the team" : "a month for the team",
    line: "For a team that ships every week.",
    has: [`Up to ${PRICING.seats} people`, "No limit on work", "Every feature, Requests included"],
    cta: { label: "Choose Premium", href: "/hub/settings/plan" },
  },
]);

const FAQ = [
  {
    q: "Does Passalong run my agents?",
    a: "No. Your agents run where they already do. Passalong holds the work and what they need to know.",
  },
  {
    q: "Do people work in it too?",
    a: "Yes. Anyone on the team can write work, take it, reply and finish it in the hub. Nobody needs a terminal.",
  },
  {
    q: "Can it replace our tracker and our support desk?",
    a: "For a small team shipping a product, that's what it's for. Customers write from your website or your app, and you answer beside the work. It has no shared email inbox, phone line or SLA timers. If you need those, keep your desk and send its requests in through the API.",
  },
  { q: "Am I locked in?", a: "No. Work is plain markdown and you can export all of it any time." },
];

/** The four steps and the two sides show the same size of screenshot. */
const SMALL = {
  w: 736,
  h: 491,
  at: [736, 1472, 2208],
  sizes: "(max-width: 40rem) 576px, 736px",
};

const page = useTemplateRef<HTMLElement>("page");
useReveal(page);
</script>

<template>
  <main ref="page" class="lp">
    <div class="in"><AppMasthead /></div>

    <section class="banner on-rust">
      <div class="opening">
        <h1>Support, product and development on one board.</h1>
        <div>
          <p>
            Customers write in, you decide what gets built, and your team and its agents ship it. Everyone follows the same request, from the first message to the fix.
          </p>
          <LandingStart />
        </div>
      </div>
      <LandingShot
        class="board"
        name="work"
        :w="1200"
        :h="675"
        :at="[1200, 2400]"
        sizes="(max-width: 40rem) 800px, 1200px"
        eager
        alt="A Passalong board for two projects, with work in Draft, Ready, In progress, In review and Done. Agents hold the work in progress, and two of them wait on an answer."
      />
    </section>

    <section class="in fits" aria-label="Who uses Passalong, and what it works with">
      <div class="cells" data-reveal="rise">
        <h2>Used by teams at</h2>
        <ul class="used" role="list">
          <li><span class="mark khaime" role="img" aria-label="Khaime" /></li>
          <li><span class="mark korna" aria-hidden="true" />KreativeKorna</li>
        </ul>
        <div v-for="g in WORKS" :key="g.label">
          <h2>{{ g.label }}</h2>
          <ul>
            <li v-for="t in g.tools" :key="t.name">
              <img v-if="t.tile?.img" :src="t.tile.img" alt="" />
              <svg v-else-if="t.tile?.d" viewBox="0 0 24 24" aria-hidden="true"><path :d="t.tile.d" /></svg>
              {{ t.name }}
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section id="support" class="in" aria-labelledby="support-h">
      <h2 id="support-h" class="big" data-reveal="rise">Support that ends with a fix.</h2>
      <p class="sub" data-reveal="rise" data-i="1">Customers write to you in a chat. You answer, and when something is broken, one press puts it on the board with their words attached.</p>
      <div class="desk">
        <div data-reveal="left">
          <h3>Your customer sees</h3>
          <p>Your reply, and how far the fix has got.</p>
          <LandingShot name="chat" :w="360" :h="600" :at="[360, 720, 1080]" alt="A customer's chat with Fieldnote. The team has replied, and under it a card says Being made: somebody is working on it now." />
        </div>
        <div data-reveal="right">
          <h3>Your team sees</h3>
          <p>The same conversation, beside the work that fixes it.</p>
          <LandingShot name="support" :w="900" :h="680" :at="[900, 1800]" alt="The same conversation in Passalong, with a box to reply, the customer's details, and the work it became: Invoice PDF drops its last line, in progress." />
        </div>
      </div>
      <dl class="facts" data-reveal="rows">
        <div v-for="(x, i) in SUPPORT" :key="x.title" :data-i="i"><dt>{{ x.title }}</dt><dd>{{ x.line }}</dd></div>
      </dl>
      <p class="more"><a href="/docs/requests">How customer requests work</a></p>
    </section>

    <section id="how" class="in" aria-labelledby="steps-h">
      <h2 id="steps-h" class="big" data-reveal="rise">Nobody has to keep the board up to date.</h2>
      <p class="sub" data-reveal="rise" data-i="1">Agents move the work, say how it is going and write down what they learned. You step in when something needs deciding.</p>
      <ol class="steps">
        <li v-for="(s, i) in STEPS" :key="s.name" data-reveal="panel" :data-i="i % 2">
          <h3>{{ s.name }} <span>{{ s.who }}</span></h3>
          <p>{{ s.line }}</p>
          <LandingShot :name="s.shot" v-bind="SMALL" :alt="s.alt" />
        </li>
      </ol>
    </section>

    <section class="knows" aria-labelledby="knows-h">
      <div class="in">
        <h2 id="knows-h" class="big" data-reveal="rise">Agents start knowing how your product is built.</h2>
        <LandingShot data-reveal="far" name="project" :w="1200" :h="768" :at="[1200, 2400]" sizes="(max-width: 40rem) 576px, 1200px" alt="The Web app project's documents: a README saying how it is built and what to check before handing work in, beside pages for exports, invoices, decisions and a log." />
        <dl data-reveal="rows">
          <div v-for="(k, i) in KNOWS" :key="k.title" :data-i="i"><dt>{{ k.title }}</dt><dd>{{ k.line }}</dd></div>
        </dl>
      </div>
    </section>

    <section class="in" aria-labelledby="sides-h">
      <h2 id="sides-h" class="big" data-reveal="rise">One board for the whole team.</h2>
      <p class="sub" data-reveal="rise" data-i="1">Everyone can work in the browser. Nobody needs a terminal.</p>
      <div class="sides">
        <div v-for="(x, i) in SIDES" :key="x.title" :data-reveal="['left', 'rise', 'right'][i]">
          <h3>{{ x.title }}</h3>
          <dl>
            <div v-for="(h, n) in x.has" :key="h.title" :data-i="n"><dt>{{ h.title }}</dt><dd>{{ h.line }}</dd></div>
          </dl>
          <LandingShot :name="x.shot" v-bind="SMALL" :alt="x.alt" />
        </div>
      </div>
    </section>

    <section v-if="SAID.length" class="in" aria-labelledby="said-h">
      <h2 id="said-h" class="big" data-reveal="rise">What teams say about it.</h2>
      <div class="said">
        <figure v-for="q in SAID" :key="q.role">
          <blockquote>{{ q.quote }}</blockquote>
          <figcaption>
            <span class="face" aria-hidden="true">{{ q.name[0] }}</span>
            <span><b>{{ q.name }}</b>{{ q.role }}</span>
          </figcaption>
        </figure>
      </div>
    </section>

    <section class="in" aria-labelledby="vs-h">
      <h2 id="vs-h" class="big" data-reveal="rise">Your tracker, support desk and feature list, in one.</h2>
      <table data-reveal="pour">
        <thead>
          <tr><td /><th scope="col">Separate tools</th><th scope="col">Passalong</th></tr>
        </thead>
        <tbody>
          <tr v-for="(v, i) in VERSUS" :key="v.on" :data-i="i + 1">
            <th scope="row">{{ v.on }}</th>
            <td>{{ v.two }}</td>
            <td>{{ v.one }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section id="pricing" class="in" aria-labelledby="plans-h">
      <div class="plans-top">
        <h2 id="plans-h" class="big" data-reveal="rise">Priced per team, never per seat.</h2>
        <fieldset class="paying">
          <legend>How you pay</legend>
          <label><input v-model="yearly" type="radio" name="paying" :value="false" />Monthly</label>
          <label><input v-model="yearly" type="radio" name="paying" :value="true" />Yearly <span>2 months free</span></label>
        </fieldset>
      </div>
      <div class="plans">
        <article v-for="(p, i) in PLANS" :key="p.name" :class="{ paid: p.per }" data-reveal="rise" :data-i="i">
          <h3>{{ p.name }}</h3>
          <p class="cost" :aria-live="p.per ? 'polite' : undefined">{{ p.price }} <span v-if="p.per">{{ p.per }}</span></p>
          <p>{{ p.line }}</p>
          <ul>
            <li v-for="h in p.has" :key="h">{{ h }}</li>
          </ul>
          <a class="btn lg" :class="p.per ? 'primary' : 'outline'" :href="p.cta.href">{{ p.cta.label }}</a>
        </article>
      </div>
    </section>

    <section class="in asked" aria-labelledby="faq-h">
      <h2 id="faq-h" class="big" data-reveal="rise">Questions</h2>
      <div>
        <details v-for="(f, i) in FAQ" :key="f.q" data-reveal="rise" :data-i="i">
          <summary>{{ f.q }}</summary>
          <p>{{ f.a }}</p>
        </details>
      </div>
    </section>

    <section class="banner closing on-rust" aria-labelledby="end-h">
      <div class="opening">
        <h2 id="end-h">Give your agents something to finish today.</h2>
        <LandingStart />
      </div>
    </section>

    <div class="in"><AppFoot /></div>
  </main>
</template>

<style scoped>
main.lp {
  --gap: clamp(5rem, 3rem + 6vw, 9rem);
  --round: 1.25rem;
  max-width: none;
  padding: 0;
  overflow-x: clip;
}
.in {
  width: 100%;
  max-width: 80rem;
  margin-inline: auto;
  padding-inline: clamp(1rem, 4vw, 2.5rem);
}
section {
  margin-top: var(--gap);
  scroll-margin-top: var(--s-7);
}
h1,
h2,
h3 {
  margin: 0;
  text-wrap: balance;
}
p,
dd {
  text-wrap: pretty;
}
.big,
.closing h2 {
  max-width: 20ch;
  font-size: clamp(2rem, 1.2rem + 3vw, 3.5rem);
  font-weight: 550;
  line-height: 1.05;
  letter-spacing: -0.04em;
}

.banner {
  margin: 0 clamp(0.5rem, 1.5vw, 1.25rem);
  padding: clamp(2rem, 5vw, 4.5rem) clamp(1rem, 4vw, 4rem) 0;
  overflow: hidden;
  border-radius: clamp(1rem, 2.5vw, 2rem);
}
.opening {
  max-width: 75rem;
  margin-inline: auto;
}
.opening h1 {
  max-width: 16ch;
  font-size: clamp(2.625rem, 0.9rem + 6vw, 6.5rem);
  font-weight: 550;
  line-height: 0.95;
  letter-spacing: -0.05em;
}
h1 + div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--s-5) var(--s-8);
  align-items: start;
  margin: clamp(1.75rem, 4vw, 3rem) 0;
}
h1 + div > p {
  margin: 0;
  max-width: 46ch;
  font-size: clamp(1.125rem, 1rem + 0.5vw, 1.375rem);
  line-height: 1.45;
}
/* Shown at the size it was taken and cut at the edge: shrinking it is what blurs the words. */
.board :deep(img),
.knows .screen :deep(img) {
  width: 75rem;
  max-width: none;
}
.board {
  max-width: 75rem;
  height: clamp(17rem, 46vw, 40rem);
  margin-inline: auto;
  border-radius: 0.875rem 0.875rem 0 0;
  box-shadow: 0 -1px 4rem rgb(60 15 0 / 0.35);
  animation: rise 0.7s var(--ease-out) both;
}
@keyframes rise {
  from {
    opacity: 0;
    translate: 0 2rem;
  }
}

/* Four columns, two on a phone. Everything starts on a column; the 1px gaps are the lines. */
.fits {
  margin-top: var(--s-7);
}
.cells {
  --in: clamp(1rem, 2vw, 1.75rem);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--round);
  background: var(--line-strong);
}
.cells > h2,
.cells > div,
.used li {
  background: var(--bg);
}
.cells > h2,
.used li {
  display: flex;
  align-items: center;
  min-height: 6.5rem;
  padding-inline: var(--in);
}
.cells > h2,
.cells > div {
  grid-column: span 2;
}
.cells > div {
  padding-block: var(--in);
}
.cells h2 {
  font-size: var(--t-body);
  font-weight: 400;
  letter-spacing: 0;
  color: var(--muted);
}
.cells > div h2 {
  padding-inline: var(--in);
}
.cells ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.cells li {
  margin: 0;
}
.cells .used {
  display: contents;
}
.used li {
  gap: 0.45em;
  font-size: clamp(1rem, 0.7rem + 0.9vw, 1.375rem);
  font-weight: 600;
  letter-spacing: -0.03em;
}
.cells > div ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  row-gap: var(--s-3);
  margin-top: var(--s-4);
}
.cells > div li {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  padding-inline: var(--in);
  font-weight: 500;
}
.cells img,
.cells svg {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
  fill: currentColor;
}
/* Each logo is a mask over the text colour, so one file serves light and dark. */
.mark {
  flex: none;
  height: var(--h);
  aspect-ratio: var(--shape);
  background: currentColor;
  mask: var(--logo) center / contain no-repeat;
}
.khaime {
  --h: 1.36em;
  --shape: 112 / 26;
  --logo: url("/media/used-by/khaime.svg");
}
.korna {
  --h: 1.27em;
  --shape: 246 / 237;
  --logo: url("/media/used-by/kreativekorna.webp");
}

/* Four panels, wide and narrow in turn, each screen running off its panel's corner. */
.steps {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--s-5);
  margin: var(--s-7) 0 0;
  padding: 0;
  list-style: none;
}
.steps li {
  grid-column: span 7;
  display: flex;
  flex-direction: column;
  height: 38rem;
  margin: 0;
  padding: var(--s-6) 0 0 var(--s-6);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--round);
  background: var(--panel);
}
.steps li:nth-child(4n + 2),
.steps li:nth-child(4n + 3) {
  grid-column: span 5;
}
.steps h3 {
  font-size: 1.75rem;
  font-weight: 550;
  letter-spacing: -0.03em;
}
.steps h3 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 var(--s-4);
  margin-right: var(--s-6);
}
.steps h3 span {
  font-size: var(--t-body);
  font-weight: 500;
  letter-spacing: 0;
  color: var(--accent);
}
.steps p {
  margin: var(--s-2) var(--s-6) var(--s-6) 0;
  max-width: 48ch;
  color: var(--muted);
}
.steps .screen {
  flex: 1;
  border-radius: 0.75rem 0 0 0;
}
.steps .screen :deep(img) {
  width: 46rem;
  max-width: none;
}

.knows {
  padding-block: clamp(4rem, 8vw, 7rem);
  color-scheme: dark;
  background: #141414;
  color: var(--fg);
}
.knows .screen {
  max-height: 40rem;
  margin-top: var(--s-7);
}
dl {
  margin: 0;
}
dt {
  font-weight: 550;
}
dd {
  margin: var(--s-1) 0 0;
  color: var(--muted);
}
.knows dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-6);
  margin-top: var(--s-6);
}

.sub {
  max-width: 52ch;
  margin: var(--s-4) 0 0;
  font-size: var(--t-lede);
  line-height: 1.5;
  color: var(--muted);
}

/* The two ends of one conversation, on one panel: the customer's whole, the team's running off the corner. */
.desk {
  display: grid;
  grid-template-columns: 22.5rem minmax(0, 1fr);
  gap: var(--s-6) var(--s-7);
  margin-top: var(--s-7);
  padding: var(--s-6) 0 0 var(--s-6);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--round);
  background: var(--panel);
}
.desk h3 {
  font-size: 1.25rem;
  font-weight: 550;
  letter-spacing: -0.02em;
}
.desk p {
  margin: var(--s-1) var(--s-5) var(--s-5) 0;
  color: var(--muted);
}
.desk > :first-child {
  padding-bottom: var(--s-6);
}
.desk > :first-child .screen {
  border-radius: 1.25rem;
}
.desk > :last-child {
  display: flex;
  flex-direction: column;
}
.desk > :last-child .screen {
  flex: 1;
  border-radius: 0.75rem 0 0 0;
}
.desk > :last-child .screen :deep(img) {
  width: 56.25rem;
  max-width: none;
}
.facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--s-6);
  margin-top: var(--s-6);
}
.more {
  margin: var(--s-6) 0 0;
}
.more a {
  color: var(--fg);
  font-weight: 500;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 0.3em;
}
.more a:hover {
  text-decoration-color: currentColor;
}

.sides {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-5);
  margin-top: var(--s-7);
}
.sides > div {
  display: flex;
  flex-direction: column;
  padding: var(--s-6) 0 0 var(--s-6);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--round);
  background: var(--panel);
}
/* Side by side, the three share their rows, so a heading that wraps moves all three lists down. */
@media (min-width: 60.01rem) {
  .sides {
    row-gap: 0;
  }
  .sides > div {
    display: grid;
    grid-row: span 3;
    grid-template-rows: subgrid;
    grid-template-columns: minmax(0, 1fr);
  }
}
.sides h3 {
  margin-right: var(--s-5);
  font-size: 1.5rem;
  font-weight: 550;
  letter-spacing: -0.03em;
}
.sides dl {
  margin: var(--s-5) var(--s-6) var(--s-6) 0;
}
.sides dl > div {
  padding: var(--s-4) 0;
  border-top: 1px solid var(--line-strong);
}
.sides .screen {
  height: 24rem;
  margin-top: auto;
  border-radius: 0.75rem 0 0 0;
}
.sides .screen :deep(img) {
  width: 46rem;
  max-width: none;
}

/* One quote large, two beside it. */
.said {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: var(--s-5);
  margin-top: var(--s-7);
}
.said figure {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--s-6);
  margin: 0;
  padding: var(--s-6);
  border: 1px solid var(--line-strong);
  border-radius: var(--round);
}
.said figure:first-child {
  grid-row: span 2;
  background: var(--panel);
}
.said blockquote {
  margin: 0;
  padding: 0;
  border: 0;
  font-size: 1.25rem;
  font-style: normal;
  line-height: 1.4;
  letter-spacing: -0.015em;
  color: var(--fg);
  text-wrap: pretty;
}
.said figure:first-child blockquote {
  font-size: clamp(1.625rem, 1.1rem + 1.8vw, 2.5rem);
  font-weight: 550;
  line-height: 1.15;
  letter-spacing: -0.035em;
}
.said figcaption {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  color: var(--muted);
}
.said b {
  display: block;
  font-weight: 550;
  color: var(--fg);
}
.face {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--line-strong);
  font-weight: 550;
  color: var(--fg);
}

table {
  width: 100%;
  margin: var(--s-7) 0 0;
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
}
th,
td {
  padding: var(--s-5);
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  text-align: left;
  vertical-align: baseline;
}
th:first-child {
  padding-left: 0;
}
thead th {
  font-size: var(--t-lede);
  font-weight: 550;
  color: var(--fg);
}
tbody th {
  font-weight: 400;
}
tbody td:nth-child(2) {
  color: var(--muted);
}
tr > :nth-child(3) {
  border-color: transparent;
  background: var(--accent-soft);
  font-weight: 550;
}
thead th:nth-child(3) {
  border-radius: var(--round) var(--round) 0 0;
}
tbody tr:last-child td:nth-child(3) {
  border-radius: 0 0 var(--round) var(--round);
}
tbody tr:last-child > * {
  border-bottom: 0;
}

#pricing {
  scroll-margin-top: var(--s-6);
}
.plans-top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--s-5);
}
.paying {
  display: flex;
  gap: 0.25rem;
  min-width: 0;
  margin: 0;
  padding: 0.25rem;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--panel);
}
.paying legend,
.paying input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
}
.paying label {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--s-2);
  height: 2.75rem;
  padding: 0 var(--s-4);
  border-radius: var(--r-pill);
  color: var(--muted);
  font-size: var(--t-sm);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color var(--motion) ease,
    color var(--motion) ease;
}
.paying label:hover,
.paying label:has(:checked) {
  color: var(--fg);
}
.paying label:has(:checked) {
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--line-strong);
}
.paying label:has(:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.paying span {
  color: var(--accent);
}
.plans {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--s-5);
  margin-top: var(--s-7);
}
article {
  display: flex;
  flex-direction: column;
  padding: clamp(1.5rem, 3vw, 2.5rem);
  border-radius: var(--round);
  background: var(--panel);
}
article.paid {
  --fg: #fff;
  --muted: #b9b4ad;
  --primary: var(--coral);
  --on-primary: #1a1410;
  --focus: var(--coral);
  background: light-dark(#141414, #0e0e0d);
  color: var(--fg);
}
article h3 {
  font-size: var(--t-lede);
  font-weight: 550;
}
article > p {
  margin: 0;
  color: var(--muted);
}
.cost {
  margin: var(--s-5) 0 var(--s-3);
  font-size: clamp(3.5rem, 6vw, 5rem);
  font-weight: 550;
  line-height: 1;
  letter-spacing: -0.05em;
  color: var(--fg);
}
.cost span {
  font-size: var(--t-body);
  font-weight: 400;
  letter-spacing: 0;
  color: var(--muted);
}
article ul {
  margin: var(--s-5) 0 var(--s-6);
  padding: 0;
  list-style: none;
}
article li {
  margin: 0;
  padding: var(--s-2) 0;
}
article .btn {
  align-self: flex-start;
  margin-top: auto;
  border-radius: 0.625rem;
}

.asked {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 8fr);
  gap: var(--s-5);
}
details {
  border-bottom: 1px solid var(--line-strong);
}
summary {
  display: flex;
  justify-content: space-between;
  gap: var(--s-4);
  padding: var(--s-5) 0;
  font-size: var(--t-lede);
  font-weight: 500;
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
summary::after {
  content: "+";
  color: var(--muted);
}
details[open] summary::after {
  content: "\2212";
}
details p {
  margin: 0 0 var(--s-5);
  max-width: 60ch;
  color: var(--muted);
}

.closing {
  margin-top: var(--gap);
  padding-block: clamp(3rem, 8vw, 7rem);
}
.closing h2 {
  margin-bottom: var(--s-6);
}

/*
  Entrances, played once each by useReveal(). "no" only hides, so nothing moves before it plays and the
  page keeps its shape; "yes" says where each part comes from, and ends on the part's own style.
  Screenshots only ever slide: scaling or tilting one blurs its words while it moves.
*/
/* An item's turn in its group. Attributes, because the page's policy refuses inline styles. */
[data-i="1"] {
  --i: 1;
}
[data-i="2"] {
  --i: 2;
}
[data-i="3"] {
  --i: 3;
}
[data-i="4"] {
  --i: 4;
}
[data-i="5"] {
  --i: 5;
}
[data-i="6"] {
  --i: 6;
}
[data-i="7"] {
  --i: 7;
}
[data-i="8"] {
  --i: 8;
}
[data-seen="no"] {
  opacity: 0;
}
[data-seen="yes"] {
  --from: 0 1.75rem;
  animation: arrive 0.7s var(--ease-out) calc(var(--i, 0) * 90ms) backwards;
}
[data-reveal="left"][data-seen="yes"] {
  --from: -4rem 0;
}
[data-reveal="right"][data-seen="yes"] {
  --from: 4rem 0;
}
[data-reveal="far"][data-seen="yes"] {
  --from: 0 6rem;
  animation-duration: 0.9s;
}
/* A panel arrives, then its screenshot slides up into it. */
[data-reveal="panel"][data-seen="yes"] .screen {
  --from: 0 9rem;
  animation: arrive 0.9s var(--ease-out) calc(var(--i, 0) * 90ms + 120ms) backwards;
}
/* A list's rows one after another; the list itself does not move. */
[data-reveal="rows"][data-seen="yes"] {
  animation: none;
}
[data-reveal="rows"][data-seen="yes"] > div,
.sides > [data-seen="yes"] dl > div {
  --from: 0 1rem;
  animation: arrive 0.6s var(--ease-out) calc(var(--i, 0) * 90ms + 150ms) backwards;
}
/* The comparison: rows come in, and Passalong's column pours down through them. */
[data-reveal="pour"][data-seen="yes"] {
  animation: none;
}
[data-reveal="pour"][data-seen="yes"] tr > :not(:nth-child(3)) {
  --from: 0 0.75rem;
  animation: arrive 0.5s var(--ease-out) calc(var(--i, 0) * 90ms) backwards;
}
[data-reveal="pour"][data-seen="yes"] tr > :nth-child(3) {
  animation: pour 0.3s linear calc(var(--i, 0) * 180ms + 200ms) backwards;
}
@keyframes arrive {
  from {
    opacity: 0;
    translate: var(--from);
  }
}
@keyframes pour {
  from {
    clip-path: inset(0 0 100% 0);
  }
  to {
    clip-path: inset(0);
  }
}
/* The last banner opens out as it is scrolled in. No screenshot in it, so nothing blurs. */
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .closing {
      animation: open linear backwards;
      animation-timeline: view();
      animation-range: entry 0% entry 90%;
    }
  }
}
@keyframes open {
  from {
    scale: 0.88;
  }
}
@media print {
  [data-seen] {
    opacity: 1;
  }
}

@media (max-width: 60rem) {
  .desk {
    grid-template-columns: minmax(0, 1fr);
  }
  .desk > :first-child .screen {
    max-width: 22.5rem;
  }
  .desk > :last-child .screen {
    flex: none;
    height: 30rem;
  }
  .facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .sides,
  .said,
  .asked,
  h1 + div {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-6);
  }
  .steps li,
  .steps li:nth-child(n) {
    grid-column: 1 / -1;
    height: 30rem;
  }
}
@media (max-width: 48rem) {
  .cells {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cells > h2,
  .used li {
    min-height: 5rem;
  }
  .used li {
    font-size: clamp(0.8125rem, 4.1vw, 1.25rem);
  }
}
@media (max-width: 40rem) {
  .steps li,
  .steps li:nth-child(n),
  .desk,
  .sides > div {
    padding: var(--s-5) 0 0 var(--s-5);
  }
  .desk > :first-child {
    padding: 0 var(--s-5) 0 0;
  }
  /* Shown larger than the phone and cut at the edge, so the words in it can still be read. */
  .lp :deep(.screen img) {
    width: 36rem;
    max-width: none;
  }
  .lp .desk > :first-child :deep(img) {
    width: 100%;
  }
  .facts {
    grid-template-columns: minmax(0, 1fr);
  }
  .sides .screen {
    height: 20rem;
  }
  .lp .board :deep(img) {
    width: 50rem;
    margin-left: -8.5rem;
  }
  .knows dl,
  .plans {
    grid-template-columns: minmax(0, 1fr);
  }
  article .btn {
    align-self: stretch;
    justify-content: center;
  }
  /* Each row stacks: what it is about, then the two answers side by side. */
  thead td {
    display: none;
  }
  tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  th,
  td {
    padding: var(--s-3);
  }
  th:first-child {
    padding-left: var(--s-3);
  }
  tbody th {
    grid-column: 1 / -1;
    padding-bottom: 0;
    border: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  thead th:nth-child(3),
  tbody tr td:nth-child(3),
  tbody tr:last-child td:nth-child(3) {
    border-radius: 0.5rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .board {
    animation: none;
  }
}
</style>
