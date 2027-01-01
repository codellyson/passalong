<!--
  The HTTP API, for whoever builds a customer's app: the menu, the words, and the code beside them.
  Only what that app is meant to build on (PUBLIC_CALLS in utils/api-calls.ts); the rest of the API is
  for agents and stays in /v1/openapi.json. The rules live in apps/api/src/requests.ts.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { publicPage } from "#shared/pages";
import { apiCalls, VERIFY } from "~/utils/api-calls";

const self = publicPage("/docs/api");

usePage({
  title: "Passalong API: send in what your customers ask for",
  description:
    "Send feature requests from your own app to your team in Passalong, see what was decided, and tell each customer when theirs ships.",
  url: `${APEX}${self.path}`,
  image: `${APEX}/og.png`,
  noindex: self.draft,
});

// Read on the server only: the whole description is larger than the list made from it.
const { data } = await useAsyncData("api-calls", async () =>
  apiCalls((await import("#api/openapi")).openapi(APEX)),
);
const send = computed(() => data.value![0]!);
const rest = computed(() => data.value!.slice(1));

const HEADER = `Authorization: Bearer pr_…`;

const SEND = `// On your server, when a customer asks for something
async function sendToPassalong(request) {
  const res = await fetch("${APEX}/v1/requests", {
    method: "POST",
    headers: {
      authorization: \`Bearer \${process.env.PASSALONG_KEY}\`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      id: request.id,
      text: request.details,
      from: { id: request.userId, name: request.userName },
    }),
  });
  if (!res.ok) throw new Error((await res.json()).message);
}`;

const REQUEST = {
  id: "81",
  status: "received",
  reason: "",
  state: "",
  from: { id: "cus_42", name: "Maya Lindqvist" },
  title: "Can I get a dark mode?",
  created: "2026-12-16T15:04:00.000Z",
  changed: "2026-12-16T15:04:00.000Z",
};
const RECEIVED = JSON.stringify(REQUEST, null, 2);
const ASKED = {
  id: "8k9wazyjc6vx",
  author: "requester",
  text: "Still broken when I pick the last 90 days.",
  at: "2026-12-17T10:12:00.000Z",
};
const SAMPLES: Record<string, string> = {
  listRequests: JSON.stringify({ requests: [REQUEST], next: "" }, null, 2),
  sendMessage: JSON.stringify(ASKED, null, 2),
  listMessages: JSON.stringify(
    {
      state: "waiting",
      messages: [
        ASKED,
        {
          id: "q2m7c0hd1rta",
          author: "team",
          text: "Thanks. Does 30 days work?",
          at: "2026-12-17T10:20:00.000Z",
        },
      ],
    },
    null,
    2,
  ),
  getRequest: JSON.stringify(
    {
      ...REQUEST,
      status: "declined",
      reason: "We are keeping one theme this year.",
      changed: "2026-12-17T09:30:00.000Z",
    },
    null,
    2,
  ),
};

const STATUSES = [
  { name: "received", means: "Your team has not decided yet.", tell: "Thanks, we have it." },
  { name: "planned", means: "Your team chose to build it.", tell: "We plan to build this." },
  {
    name: "started",
    means: "Somebody is working on it, or has finished and not released it.",
    tell: "We are working on it.",
  },
  { name: "shipped", means: "A person on your team said customers have it.", tell: "It is here." },
  {
    name: "declined",
    means: "Your team said not now. `reason` says why.",
    tell: "Not now, and the reason.",
  },
];

const CHECK = `// Once a day, or after your app was down
async function checkPassalong(lastCheck) {
  // A minute early, so nothing is missed between two checks
  const after = new Date(lastCheck - 60_000).toISOString();
  let cursor = "";
  do {
    const query = new URLSearchParams({ changed_after: after, cursor });
    const res = await fetch(\`${APEX}/v1/requests?\${query}\`, {
      headers: { authorization: \`Bearer \${process.env.PASSALONG_KEY}\` },
    });
    const page = await res.json();
    if (!res.ok) throw new Error(page.message);

    for (const { id, status, reason } of page.requests) {
      await requestChanged(id, status, reason);
    }
    cursor = page.next;
  } while (cursor);
}`;

const EVENT = JSON.stringify(
  {
    event: "request.changed",
    status: "shipped",
    reason: "",
    requests: [
      { id: "81", from: { id: "cus_42" }, state: "resolved" },
      { id: "97", from: { id: "cus_63" }, state: "" },
    ],
    at: "2026-12-18T11:20:00.000Z",
  },
  null,
  2,
);

const REMIND = JSON.stringify(
  {
    event: "request.reminder",
    request: { id: "81", from: { id: "cus_42" }, state: "waiting" },
    message: {
      id: "8k9wazyjc6vx",
      author: "team",
      text: "Which date range?",
      files: [],
      at: "2026-12-17T19:40:02.000Z",
    },
    last: false,
    closes: "2026-12-24T19:40:02.000Z",
  },
  null,
  2,
);

const HEAR = `// rawBody is the request's body as text, before any JSON parsing
app.post("/passalong", async (req, res) => {
  const signature = req.headers["passalong-signature"];
  if (!fromPassalong(rawBody, signature, process.env.PASSALONG_SECRET)) {
    return res.status(401).end();
  }
  const { event, status, reason, requests } = JSON.parse(rawBody);

  if (event === "request.changed") {
    for (const { id } of requests) await requestChanged(id, status, reason);
  }
  res.status(200).end();
});

async function requestChanged(id, status, reason) {
  const request = await findRequest(id);
  if (!request || request.status === status) return;
  await saveStatus(id, status);
  if (status === "shipped") await tellCustomer(request, "It is here.");
  if (status === "declined") await tellCustomer(request, reason);
}`;

const REFUSED = `{
  "message": "\`text\` is missing. Send what the customer asked, in their words."
}`;

const MENU = computed(() => [
  { id: "key", label: "Get a key" },
  { id: "request", label: "Send a request" },
  { id: "statuses", label: "What each status means" },
  { id: "follow", label: "Tell your customers" },
  { id: "check", label: "Catch up" },
  ...rest.value.map((c) => ({ id: c.id, label: c.name })),
  { id: "errors", label: "Errors and limits" },
]);
const { active } = useScrollSpy(() => MENU.value.map((m) => m.id));

/** On a phone the menu is folded away, and choosing from it closes it. */
const open = ref(false);
</script>

<template>
  <main class="wide docs api">
    <AppMasthead />
    <DocsNav />

    <header class="hero on-rust">
      <h1>The Requests API</h1>
      <p>Send in what your customers ask for, from your own app. Your team decides what to build, and your app tells each customer when theirs ships.</p>
    </header>

    <div class="cols">
      <div class="side">
        <button type="button" class="fold" :aria-expanded="open" aria-controls="api-menu" @click="open = !open">
          On this page<AppIcon name="reveal" />
        </button>
        <nav id="api-menu" aria-label="On this page" :class="{ open }">
          <a v-for="m in MENU" :key="m.id" :href="`#${m.id}`" :aria-current="active === m.id ? 'location' : undefined" @click="open = false">{{ m.label }}</a>
        </nav>
      </div>

      <div class="body">
        <section id="key">
          <div class="words">
            <h2>Get a key</h2>
            <ol>
              <li>In the hub, open <a href="/hub/channels?connect=1"><b>API</b></a>, under Channels in the menu.</li>
              <li>Choose your app and press <b>Make a key</b>. It is shown once.</li>
              <li>Keep it on your server and send it with every call.</li>
            </ol>
            <p>
              The person who made the app can make its keys, and so can a team owner. Each app has its own:
              a key opens that app's requests and nothing else in Passalong.
            </p>
            <p class="warn">
              Call the API from your server, never from a web page or a mobile app. Anyone who has the key can read
              what your customers asked.
            </p>
            <p>
              To replace a key, make a second one, move your app to it, then remove the first.
            </p>
          </div>
          <div class="code">
            <ApiCode :tabs="[{ label: 'Address', code: APEX }]" />
            <ApiCode :tabs="[{ label: 'Header', code: HEADER }]" />
          </div>
        </section>

        <section id="request">
          <div class="words">
            <h2>Send a request</h2>
            <ApiCallText :call="send" />
          </div>
          <div class="code">
            <ApiTry :call="send" :tabs="[{ label: 'Node', code: SEND }]" :sample="RECEIVED" />
          </div>
        </section>

        <section id="statuses">
          <div class="words">
            <h2>What each status means</h2>
            <p>
              Two customers can ask for the same thing. Your team joins them, and both requests get the same status
              from then on.
            </p>
            <p>
              Finished work is not <code>shipped</code>. Somebody on your team presses <b>Shipped</b> once customers
              can use it, so that is the one to announce.
            </p>
            <p>
              A status can go back. A request returns to <code>received</code> when your team
              decides again or drops the work.
            </p>
          </div>
          <table>
            <thead>
              <tr><th scope="col">Status</th><th scope="col">Means</th><th scope="col">What to tell the customer</th></tr>
            </thead>
            <tbody>
              <tr v-for="s in STATUSES" :key="s.name">
                <th scope="row"><code>{{ s.name }}</code></th>
                <td><template v-for="(p, i) in codeParts(s.means)" :key="i"><code v-if="p.code">{{ p.text }}</code><template v-else>{{ p.text }}</template></template></td>
                <td>{{ s.tell }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="follow">
          <div class="words">
            <h2>Tell your customers</h2>
            <p>
              Passalong does not contact your customers. It calls your app about a minute after a request changes, and
              your app tells them.
            </p>
            <ol>
              <li>In <b>Channels → API</b>, under the key, add an address on your server that starts with https://.</li>
              <li>Keep the secret it shows once. It is not the key.</li>
              <li>Check the signature with <code>fromPassalong</code>, save the new status, then tell the customer.</li>
              <li>Press <b>Send test event</b>. Your app gets <code>{"event": "test"}</code> and has to answer 200.</li>
            </ol>
            <p>
              When someone on your team replies to a customer, your app gets <code>request.message</code> with the
              request's id, its <code>state</code> and the reply's <code>text</code>, and shows it to that customer.
              Photos and PDFs your team attached are links in <code>files</code>. The
              customer answers through <code>POST /v1/requests/:id/messages</code>.
            </p>
            <p>
              <b>Reply</b> sets <code>state</code> to <code>waiting</code> and <b>Resolve</b> sets it to
              <code>resolved</code>. When the customer writes, it goes back to <code>open</code>. Resolving without a
              reply sends no <code>request.message</code>: the new <code>state</code> comes in
              <code>request.changed</code>, with the same <code>status</code> as before.
            </p>
            <p>
              When a customer doesn't answer a reply, your app gets <code>request.reminder</code>, and a second one later,
              with that reply in <code>message</code>. Skip the first if your app knows they have read it. The second
              has <code>last</code> set to <code>true</code>: tell them the conversation ends at
              <code>closes</code>. Then it does, and <code>request.changed</code> brings that request with
              <code>state</code> as <code>resolved</code> and <code>unanswered</code> as <code>true</code>. Tell them it
              closed, and that writing again opens it. <b>Channels → API</b>, under <b>Replies</b>, says how long each wait is and turns this off.
            </p>
            <p>
              Everyone who asked for the same thing is in one event, up to 100. More come in further events. It
              carries ids, not names or what anyone wrote, except your team's <code>reason</code>.
            </p>
            <p>
              Answer with any 2xx status within 5 seconds. Anything else is sent again, less often each time, for 3
              days. The same event can arrive twice, so compare the status with the one you saved.
            </p>
          </div>
          <div class="code">
            <ApiCode quiet :tabs="[{ label: 'What your app receives', code: EVENT }, { label: 'A reminder', code: REMIND }]" />
            <ApiCode :tabs="[{ label: 'Node', code: HEAR }, { label: 'fromPassalong', code: VERIFY }]" />
          </div>
        </section>

        <section id="check">
          <div class="words">
            <h2>Catch up</h2>
            <p>
              If your app was down for longer than 3 days, or has no address, ask for everything that changed since you
              last heard.
            </p>
            <p>It uses <code>requestChanged</code> from above, so a customer is not told twice.</p>
          </div>
          <div class="code">
            <ApiCode :tabs="[{ label: 'Node', code: CHECK }]" />
          </div>
        </section>

        <section v-for="c in rest" :id="c.id" :key="c.id">
          <div class="words">
            <h2>{{ c.name }}</h2>
            <ApiCallText :call="c" />
          </div>
          <div class="code"><ApiTry :call="c" :sample="SAMPLES[c.id]" /></div>
        </section>

        <section id="errors">
          <div class="words">
            <h2>Errors and limits</h2>
            <p>
              A refusal is JSON with one <code>message</code>. It says what to fix, for you rather than for your
              customer.
            </p>
            <ul>
              <li>120 calls a minute for each app. After that the answer is 429, with <code>Retry-After</code> in seconds.</li>
              <li>64 KB for one request, and 8,000 characters of <code>text</code>.</li>
              <li>100 requests on a page of the list.</li>
            </ul>
            <p>
              Alerts from Sentry, PostHog or your builds go somewhere else: <a href="/docs/integrations">Integrations</a>.
              Building an agent? <a href="/connect">Connect it</a> instead.
            </p>
          </div>
          <div class="code">
            <ApiCode quiet :tabs="[{ label: 'A refusal', code: REFUSED }]" />
          </div>
        </section>
      </div>
    </div>

    <AppFoot />
  </main>
</template>

<style scoped>
main.api {
  max-width: 88rem;
}
.cols {
  display: grid;
  grid-template-columns: 11.5rem minmax(0, 1fr);
  gap: var(--s-7);
}
.side nav {
  position: sticky;
  top: 0;
  padding: var(--s-6) 0;
}
.fold {
  display: none;
}
.side a {
  display: block;
  padding: 0.25rem 0;
  color: var(--muted);
  font-size: var(--t-xs);
  line-height: 1.5;
  text-decoration: none;
}
.side a:hover {
  color: var(--fg);
}
.side a[aria-current] {
  color: var(--accent);
  font-weight: 600;
}
section {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  gap: var(--s-6);
  padding: var(--s-6) 0 var(--s-7);
  border-bottom: 1px solid var(--line);
}
.words {
  max-width: 36rem;
}
.code {
  position: sticky;
  top: var(--s-5);
  align-self: start;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-4);
}
h2 {
  margin: 0 0 var(--s-3);
  font: 600 1.5rem / 1.25 var(--font-sans);
  letter-spacing: -0.02em;
}
.words :deep(p),
.words ol,
.words ul {
  margin: 0 0 var(--s-3);
  color: var(--muted);
  font-size: 0.9375rem;
  line-height: 1.6;
}
.words :deep(p code),
.words :deep(dd code),
.words :deep(li code) {
  font-size: 0.875em;
}
.words :deep(p:not(.address) b),
.words ol b {
  color: var(--fg);
  font-weight: 600;
}
.words > ol,
.words > ul {
  padding-inline-start: 1.25rem;
}
.words > ol li,
.words > ul li {
  margin: 0 0 var(--s-1);
  padding-inline-start: var(--s-1);
}
.words ol li::marker {
  color: var(--fg);
  font-weight: 600;
}
.words .warn {
  padding: var(--s-3) var(--s-4);
  border-radius: var(--r-1);
  background: var(--surface);
  color: var(--fg);
  font-size: var(--t-sm);
}
table {
  align-self: start;
  width: 100%;
  border-collapse: collapse;
  font: 400 var(--t-sm) / 1.5 var(--font-sans);
}
th,
td {
  padding: var(--s-3) var(--s-3) var(--s-3) 0;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  text-align: start;
  vertical-align: top;
}
td {
  color: var(--muted);
}
thead th {
  padding-top: 0;
  color: var(--fg);
  font-weight: 600;
}
tbody code {
  padding: 0;
  background: none;
  color: var(--fg);
  font: 600 var(--t-xs) / 1.6 var(--font-mono);
}
/* Two columns of text and code stop fitting here: the code goes under its words. */
@media (max-width: 68rem) {
  section {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-5);
  }
  .words {
    max-width: none;
  }
  .code {
    position: static;
  }
}
@media (max-width: 48rem) {
  .cols {
    display: block;
  }
  .side {
    position: sticky;
    z-index: 2;
    top: 0;
    margin-inline: calc(-1 * var(--pad));
    padding-inline: var(--pad);
    border-block: 1px solid var(--line);
    background: var(--bg);
  }
  .fold {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--fg);
    font: 600 var(--t-sm) / 1 var(--font-sans);
    cursor: pointer;
  }
  /* Over the page rather than in it, so closing it does not move what was just chosen. */
  .side nav {
    display: none;
    position: absolute;
    inset: 100% 0 auto;
    padding: var(--s-4);
    border-bottom: 1px solid var(--line);
    background: var(--bg);
  }
  .side nav.open {
    display: block;
  }
  .side a {
    padding: 0.625rem 0;
    font-size: var(--t-sm);
  }
  section {
    scroll-margin-top: 3rem;
  }
}
</style>
