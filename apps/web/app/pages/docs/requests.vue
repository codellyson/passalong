<!-- Requests, for the people who talk to customers. The buttons and lists named here are the hub's own
     (pages/hub/inbox.vue, pages/hub/requests.vue, hub/RequestPage.vue, hub/RequestThread.vue): change them together. -->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { publicPage } from "#shared/pages";

const self = publicPage("/docs/requests");

usePage({
  title: "Customer requests in Passalong: read, decide, reply, ship",
  description:
    "For the people who talk to customers: how requests arrive, how to join the ones that ask for the same thing, decide, reply, and tell everyone when it ships.",
  url: `${APEX}${self.path}`,
  image: `${APEX}/og.png`,
  noindex: self.draft,
});

const LISTS = [
  {
    name: "To decide",
    note: "New features and bugs. Urgent ones come first, then the most asked for.",
  },
  { name: "Planned", note: "The team is building it, or has finished and not shipped it yet." },
  { name: "Shipped", note: "Customers have it." },
  { name: "Not now", note: "Turned down, with the reason. You can decide again at any time." },
  { name: "Junk", note: "Advertising and tests, kept out of the way." },
];

const CALLS = [
  {
    name: "Build this",
    note: "It joins the board in Ready, with what customers said attached. Choose who it is for, or leave it for anyone.",
  },
  {
    name: "Same as another",
    note: "It joins a request that asks for the same thing, so one decision answers everyone. You can take it out again.",
  },
  { name: "Not now", note: "Give a reason. Your app can show it to the customer." },
];

const OPEN = `// Keeps a press made before the chat has loaded; the chat opens with it when it arrives.
window.WebsiteChat ??= { open: (want = {}) => { window.WebsiteChat.asked = want; } };
document.querySelector("#contact").addEventListener("click", () => {
  window.WebsiteChat.open({
    topic: "Ask a question",
    text: "I have a question about pricing.",
  });
});`;

const SIGN = `const customer = jwt.sign(
  { sub: user.id, name: user.name, email: user.email },
  process.env.CHAT_SECRET,
  { expiresIn: "1d" },
);`;

const TAG = `<script src="${APEX}/chat.js" data-id="YOUR_CHAT_ID" data-customer="SIGNED_CUSTOMER" async><\/script>`;

const TOC = [
  { id: "arrive", label: "How requests arrive" },
  { id: "read", label: "Find what needs you" },
  { id: "decide", label: "Decide" },
  { id: "reply", label: "Reply to a customer" },
  { id: "ship", label: "Follow it until it ships" },
  { id: "developers", label: "Chat for developers" },
  { id: "elsewhere", label: "Phone, chat and email" },
];
</script>

<template>
  <main class="wide landing docs">
    <AppMasthead />
    <DocsNav />

    <header class="hero on-rust">
      <h1>From a customer's request to a shipped answer.</h1>
      <p>For the people who talk to customers. It all happens in the browser, on the same board your developers use.</p>
    </header>

    <DocsPage :toc="TOC">
      <section id="arrive">
        <h2>How requests arrive</h2>
        <p>
          Customers ask in your own app, and your app sends each request to the hub. Passalong gives
          it a title and a label, and points out one that looks the same. It does not decide anything.
        </p>
        <p>
          A developer connects the app once, with a key from <b>Channels → Connected apps</b> and
          <a href="/docs/api">the API</a>.
        </p>
        <p>
          Customers can also write to you in a chat. Set it up in <b>Channels → Website chat</b>. Share its link
          anywhere, such as WhatsApp or a QR code, or paste one line of code to show it on your website. Each conversation arrives as a request. You choose the options customers see, and the
          chat's colour, logo, theme and position.
        </p>
        <p>
          Customers see your team's first names. To show only your business's name, with an avatar if you add one,
          change <b>Who customers see</b> under <b>Replies</b> in the chat's settings.
        </p>
        <p>
          Customers can also read guides in the chat, and search them under <b>Help</b>. A guide is one of
          the project's documents. Open it and choose <b>Show to customers</b> from its menu, or add it under
          <b>Content</b> in the chat's settings. Everything else stays private. When you edit a guide, customers keep
          seeing the version you showed them until you press <b>Show them this version</b>.
        </p>
      </section>

      <section id="read">
        <h2>Find what needs you</h2>
        <p>
          <b>Inbox</b> is where you answer people. It holds every conversation, from your website chat and your app, with
          whoever is waiting for a reply first. A question stays there, because it needs an answer and not a decision.
        </p>
        <p>
          <b>Requests</b> is where you decide what to build or fix. It holds features and bugs, and the number beside it is
          how many are waiting for a decision. A customer who asked for something and is waiting for a reply is in both.
        </p>
        <ul class="drows narrow">
          <li v-for="x in LISTS" :key="x.name"><b>{{ x.name }}</b><span>{{ x.note }}</span></li>
        </ul>
      </section>

      <section id="decide">
        <h2>Decide</h2>
        <p>Open a request to see who asked and what each of them said. When several customers asked, choose one at the side to read their conversation. Then choose one:</p>
        <ul class="drows narrow">
          <li v-for="x in CALLS" :key="x.name"><b>{{ x.name }}</b><span>{{ x.note }}</span></li>
        </ul>
        <p>If the label is wrong, change it beside the buttons: feature, bug, question or junk.</p>
        <p>
          How to join repeats, say no and choose what to build:
          <a href="/learn/track-customer-feature-requests">tracking customer feature requests</a>.
        </p>
      </section>

      <section id="reply">
        <h2>Reply to a customer</h2>
        <p>
          Write under what they said and press <b>Reply</b>. Your answer goes to your app, which shows it to them, and what they
          write back appears in the same place. Press <b>Resolve</b> to close the
          conversation.
        </p>
        <p>
          Press <b>Draft a reply</b> to start from an answer written from the project's documents. It tells you which
          documents it used and what they don't cover. Change what you like, then press <b>Reply</b>. A draft is never
          sent on its own. The more your documents say, the better the drafts are.
        </p>
        <p>
          When you resolve a website chat, the customer can rate it, and you see the rating in the conversation. If they
          write again, it opens again.
        </p>
        <p>
          A customer who has left and gave an email address is asked by email: in the same email as your reply if you
          wrote one, or in a short email saying the conversation is closed if you had already answered. Their choice
          opens the chat, where they press <b>Send rating</b>. They are asked once each time you resolve it.
        </p>
        <p>
          A website chat asks for an email address with the first message, so you can still answer a customer who has
          left. Customers signed in to your website aren't asked if it shares their email.
        </p>
        <p>
          <b>Details</b>, beside the conversation, shows the customer's approximate location, their local time and
          their device, as they were when the conversation started. Location comes from their internet connection, so a
          mobile network or a VPN can show another place. Requests from a connected app don't have these.
        </p>
        <p>
          To send a photo or a PDF, press <b>Add attachment</b> under your reply. You can also paste a photo into it. A
          reply takes up to 4, each up to 5 MB.
        </p>
        <p>
          The menu at the top of a conversation lets the customer make the window bigger, search the conversation, and
          download it as a text file.
        </p>
        <p>
          If the customer has closed the chat or is in another tab, your reply plays a sound. They can mute it
          from the menu in the conversation. To turn it off for everyone, change <b>Sound when you reply</b> under <b>Replies</b> in the chat's settings. Browsers
          play it only once the customer has clicked or typed on the page.
        </p>
        <p>
          If a customer who gave an email address leaves your website before you reply, they get your reply by email a few minutes later. A button
          in the email opens the conversation again. They can also reply to the email from the address they gave, and the
          reply joins the conversation. Photos are kept; other files are not. This starts once you or a team
          owner has confirmed their own email address.
        </p>
      </section>

      <section id="ship">
        <h2>Follow it until it ships</h2>
        <p>
          The request shows the work and how far it has got, so you can answer "is it done yet?" yourself. An agent or a
          developer takes it, asks if something is unclear, and finishes it with proof.
        </p>
        <p>
          Finished is not the same as shipped. When customers can use it, press <b>Shipped</b>. Passalong tells your app,
          for every customer who asked.
        </p>
      </section>

      <section id="developers">
        <h2>Chat for developers</h2>
        <h3>Open the chat from your own button</h3>
        <LandingCode kind="paste" label="On your website" :code="OPEN" />
        <p>
          <code>topic</code> is the title of one of your chat's options, and <code>text</code> fills in the message. Both
          are optional. Nothing is sent until the customer sends it, and text they have already typed is kept.
        </p>
        <h3>Recognise signed-in customers</h3>
        <p>
          For websites where customers have accounts. You see each customer's name and email, and they see their
          conversations on every device. Make a signing secret under <b>Share</b> in the chat's settings and keep it on your server, which
          signs a JWT (HS256) for the customer who is signed in:
        </p>
        <LandingCode kind="paste" label="On your server" :code="SIGN" />
        <p>Then add it to the chat's script as <code>data-customer</code>:</p>
        <LandingCode kind="paste" label="On your website" :code="TAG" />
        <p>
          <code>sub</code> is your own id for the customer. It and an expiry are required. Anyone who has the secret can
          read any signed-in customer's conversations.
        </p>
      </section>

      <section id="elsewhere">
        <h2>Phone, chat and email</h2>
        <p>
          When a customer tells you something outside your app, write it in the hub in their words, or forward their
          email to <a href="/docs/integrations#email">your team's address</a>. It becomes work on the board straight
          away. It does not appear in your Inbox or Requests, or count towards what customers ask for there.
        </p>
      </section>
    </DocsPage>

    <AppFoot />
  </main>
</template>

<style scoped>
.drows b {
  font-weight: 550;
  color: var(--fg);
}
</style>
