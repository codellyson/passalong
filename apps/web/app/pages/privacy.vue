<!--
  What Passalong collects, why, who else touches it, and what you can ask for.

  Every claim here is one the code keeps, and the place it is kept is named beside the section, so
  a change there is a change here: analytics (apps/api/src/analytics.ts), visits and steps
  (apps/api/src/posthog.ts, shared/page-views.ts), the reader
  (apps/api/src/reader.ts), push (apps/api/src/webpush.ts), passwords (apps/api/src/auth.ts),
  cookies (auth.ts `pa_session`, app.vue `theme`, Shell.vue `rail-small`), payments
  (apps/api/src/billing.ts), customers' requests (apps/api/src/requests.ts), GitHub and GitLab
  (apps/api/src/connect.ts), what goes with an account (apps/api/src/delete-account.ts), proof
  screenshots (shots.ts PROOF_DAYS). Emailing customers (customer-email.ts) is off: before it is
  turned on, add Amazon to "Who else handles it".

  Script-free: route rule `/privacy` is `noScripts` with the strict CSP, like /faq.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { publicPage } from "#shared/pages";

const self = publicPage("/privacy");

usePage({
  title: "Privacy policy · Passalong",
  description:
    "What Passalong collects, why it needs it, who else handles it, and how to see, export or delete yours.",
  url: `${APEX}${self.path}`,
  image: `${APEX}/og.png`,
  noindex: self.draft,
});

const CONTACT = "support@passalong.dev";
</script>

<template>
  <main class="wide landing">
    <AppMasthead />

    <header class="hero plain">
      <h1>Privacy policy</h1>
      <p>
        What we collect, why, who else handles it, and how to get yours back or gone. Last changed
        {{ self.updated }}.
      </p>
    </header>

    <div class="rails legal">
      <section>
        <h2>Who we are</h2>
        <div class="say">
          <p>
            Passalong (passalong.dev) keeps a team's work and what it knows, for people and the AI
            agents they use. It is run by <a href="https://kreativekorna.com"><strong>KreativeKorna Concepts</strong></a>, which is
            responsible for the data described here. Customers' requests are the exception: we hold
            those for the team whose app sent them. Write to
            <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a> about anything on this page.
          </p>
        </div>
      </section>

      <section>
        <h2>What we collect</h2>
        <div class="say">
          <ul>
            <li>
              <strong>Your account:</strong> your email address, handle and display name, and your
              password as a salted hash. We never store the password itself. If you link GitHub or
              GitLab, your username and user number there.
            </li>
            <li>
              <strong>What you put in:</strong> work, notes, replies, proof of finished work,
              app documents, and images or screenshots you or your agents attach.
            </li>
            <li>
              <strong>What is sent to your addresses:</strong> emails and webhooks that arrive at
              the addresses Passalong gives your team, such as a forwarded email and its sender's
              address, or an alert from a monitoring tool.
            </li>
            <li>
              <strong>Your customers' requests,</strong> if your team connects its own app: what each
              customer wrote, the messages between them and your team, links to files they attached,
              and the page they wrote from. Your app can also send the customer's name, email
              address and the id it knows them by. If your team puts the website chat on its site,
              the same is kept for each person who writes there, with the photos they add and any
              rating they give. We also keep their approximate city and country, time zone, and type
              of device and browser, as they were when the conversation started. The chat on our own
              pages is the same one, so all of this holds when you write to us there.
            </li>
            <li>
              <strong>Connections:</strong> the agent tokens you create, the apps you sign in to
              Passalong with (such as Claude or ChatGPT), and the browser push subscriptions you
              turn on. The tokens Passalong gives out are stored as hashes.
            </li>
            <li>
              <strong>GitHub and GitLab,</strong> if your team connects them: the names of the
              repositories, and the title, branch, checks, reviews and author's username of changes
              linked to your work. The access GitLab gives us is stored encrypted.
            </li>
            <li>
              <strong>Your agents:</strong> when an agent takes work through the CLI, the name of the
              computer, the folder and the repository it is working in, so your team can see where
              the work is.
            </li>
            <li>
              <strong>Billing:</strong> which plan you or your team is on, until when, and the
              subscription's reference. Card details go to our payment provider and never reach us.
            </li>
            <li>
              <strong>Technical:</strong> your IP address is used for a moment to limit how often
              sign-in and similar requests can be made, and is not stored with your account. When
              you create an account or start a checkout, it is also sent to Meta with that event, as
              described below. Our
              host keeps short-lived request logs to run and secure the service. We note which
              client (CLI, MCP or hub) and version made a change.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>What we use it for</h2>
        <div class="say">
          <p>
            To run Passalong: show your work to the people you share it with, tell you and your team
            what happened by email, push and in the hub, take payment for plans, and keep accounts
            secure. We use it because you asked for the service (our contract with you), and for
            security and abuse prevention (our legitimate interest).
          </p>
          <p>
            We do not sell your data, show ads, or use your work to train AI models.
          </p>
          <p>
            We advertise Passalong on Meta's platforms. To learn which of those ads lead to people
            signing up, our server tells Meta when an account is created, a checkout is started or a
            plan starts being paid for (our legitimate interest). There is no Meta script on our
            pages, and Meta never sees your work.
          </p>
          <p>
            We also count visits, to learn how people find Passalong, which pages they use and where
            they give up (our legitimate interest). Our server does the counting and sets no cookie
            for it. What is counted is under "PostHog" below.
          </p>
          <p>
            Now and then we also email you about new features in Passalong, because you use it (our
            legitimate interest). Every one of those emails has a link to stop them, and you can turn
            them off in Settings. Stopping them doesn't stop the email about your work.
          </p>
        </div>
      </section>

      <section>
        <h2>If you wrote to a company that uses Passalong</h2>
        <div class="say">
          <p>
            A company can connect its own app, or put our chat on its website, so that what its
            customers ask for arrives in Passalong. If you are one of those customers, that company decides what it sends us and
            why. We hold it for them and use it only to run Passalong for them. We do not contact you
            for ourselves, and nothing about you goes to Meta or PostHog.
          </p>
          <p>
            Your request can be read by that company's team and by the agents it connects. To see,
            correct or delete it, ask the company first: it can delete your request here. If you
            cannot reach them, write to <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a> and we will
            pass it on.
          </p>
          <p>
            In a website chat, your browser keeps a random code from the moment you first send
            something, with the name and email you gave, so that you can come back to your
            conversation. It also keeps whether you muted the chat's sound, whether you made its
            guides narrower, and when the last reply it told you about was sent. Clearing the site's data removes all of it. The chat does not follow you to other
            websites.
          </p>
          <p>
            When you start a conversation, the company also sees roughly where you are (your city and
            country, worked out from your IP address), the time there, and your type of device and browser.
            This is noted once and is deleted with the conversation. We do not store your IP address
            with it.
          </p>
          <p>
            If you leave a website chat before the company answers, we email you its answer on its
            behalf. The link in that email opens your conversation for 30 days, so do not forward it
            to anyone who should not read it. Every one of these emails has a link to stop them.
          </p>
        </div>
      </section>

      <section>
        <h2>AI</h2>
        <div class="say">
          <p>
            When you write new work in Passalong, or email it in, a small AI model reads the text and
            any pictures with it to suggest a title, a summary, a tag, and which app or group it
            belongs to. In the hub it reads as you type, before you save.
            When you finish work, it can read that work and its progress notes to draft the closing
            note, which you can edit. These are sent to our AI model provider through its API for
            that purpose only. What the model suggests is checked before it is used, and it never
            rewrites what was said.
          </p>
          <p>
            When a team connects its own app, the model also reads each request its customers send, to
            label it and say whether somebody already asked for the same thing. We send the words of
            the request and the titles of earlier ones, not the name or email address of who wrote
            it. A person on the team makes every decision.
          </p>
          <p>
            When someone on the team asks for a drafted reply to a customer, the model reads that
            conversation and parts of the app's documents. We leave out the customer's name and
            email address, unless they are in the messages themselves, and any pictures. A person
            edits the draft and sends it. We do not keep the draft.
          </p>
          <p>
            The agents you connect (Claude, ChatGPT, Codex and others) read and write your work
            because you connected them. What they do with it is governed by your agreement with
            whoever runs them.
          </p>
        </div>
      </section>

      <section>
        <h2>Who else handles it</h2>
        <div class="say">
          <ul>
            <li><strong>Cloudflare:</strong> hosting, the database, file storage, and sending email.</li>
            <li><strong>Bachs:</strong> payments and subscriptions.</li>
            <li><strong>Our AI model provider:</strong> reading text and pictures, as above.</li>
            <li>
              <strong>Aptabase:</strong> product analytics, sent from our server, never from your
              browser. Only the names of events go, such as "work finished": never an id, an email,
              a name, a title or an address.
            </li>
            <li>
              <strong>PostHog:</strong> counting visits, sent from our server, never from your
              browser. With each page you open go the kind of page (such as "a piece of work", never
              which one), the site or campaign that sent you, your country, and your IP address and
              browser type. PostHog uses the last two to tell one visitor from another for a day,
              then deletes the address. It is also told when someone signs up, adds an app, adds a
              website chat, connects an agent or finishes work, with a code that stands for the
              account. Never your name, your email address, your customers, or anything you write
              or search for. Links you share and our website chat are not counted at all.
            </li>
            <li>
              <strong>Meta:</strong> measuring our ads, sent from our server, never from your
              browser. Only three events go: an account created, a checkout started, a plan paid
              for. With each goes your email address, hashed so it can only be matched and not
              read, and for the first two your IP address and browser type. Never your name, your
              team, your work or anything you write.
            </li>
            <li>
              <strong>GitHub and GitLab,</strong> if your team connects them. Passalong leaves one
              comment on a change that is linked to your work, and your team can turn that off.
            </li>
            <li>
              <strong>Your team's own app,</strong> if it is connected. We tell it when a customer's
              request changes or your team replies.
            </li>
            <li>
              <strong>Your browser's push service</strong> (Apple, Google or Mozilla), when you turn
              on notifications. The notification is encrypted so the push service cannot read it.
            </li>
            <li>
              <strong>Have I Been Pwned:</strong> when you set a password, the first five characters
              of its hash are checked against known leaks. The password itself never leaves us.
            </li>
          </ul>
          <p>
            Inside Passalong, work you put in a team is seen by that team. Nothing is public unless
            you make a public link to it, and that link can be read by anyone who has it, which is
            what it is for. We will disclose data if the law requires
            it, and only as much as it requires.
          </p>
        </div>
      </section>

      <section>
        <h2>Cookies</h2>
        <div class="say">
          <p>
            Three, all ours: <code>pa_session</code> keeps you signed in for up to 30 days,
            <code>theme</code> remembers light or dark, and <code>rail-small</code> remembers whether
            you folded the side menu. Your browser also keeps a few choices of its own, such as
            whether sounds are on, and, once you write in our chat, the key that opens your
            conversation again.
            No advertising or tracking cookies, and no third-party scripts on our pages.
          </p>
        </div>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <div class="say">
          <p>
            For as long as your account exists, except as below. Archived and finished work stays until it is deleted,
            because it is the record your team looks back at. What you wrote in a team with other
            people, or sent to someone, stays with them after your account is deleted, shown as
            written by "Deleted account".
          </p>
          <p>
            A customer's request stays until the team deletes it from their own server, or deletes
            the app in Passalong. Work already made from it stays, and its title or notes may still use the
            customer's words. Screenshots attached as proof are deleted about five days after the
            work is closed. Sign-ins expire after 30 days and upload links after ten minutes.
          </p>
          <p>
            Our database can be restored to any minute of the last 30 days, so something you delete
            can stay in those backups for up to 30 days more. When you ask us to delete your
            account, we do so within 30 days, except billing records the law requires us to keep.
          </p>
        </div>
      </section>

      <section>
        <h2>What you can ask for</h2>
        <div class="say">
          <p>
            You can see and change your details in Settings, and export every piece of work you can
            read as markdown with the CLI or the API. To have your account deleted, or to ask what
            we hold about you, write to <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a> from the
            address on your account.
          </p>
          <p>
            Depending on where you live (for example under the GDPR, the UK GDPR or Nigeria's Data
            Protection Act), you also have the right to object, to restrict how your data is used,
            and to complain to your data protection authority. We would rather hear from you first.
          </p>
        </div>
      </section>

      <section>
        <h2>Where it is kept</h2>
        <div class="say">
          <p>
            Our providers run around the world, so your data may be handled outside your country.
            Where the law asks for safeguards on that, we rely on our providers' standard
            contractual terms.
          </p>
        </div>
      </section>

      <section>
        <h2>Children</h2>
        <div class="say">
          <p>Passalong is for work, and not for anyone under 16.</p>
        </div>
      </section>

      <section>
        <h2>Changes</h2>
        <div class="say">
          <p>
            When this page changes, the date at the top changes. If a change matters to how your
            data is used, we will email account holders before it takes effect.
          </p>
        </div>
      </section>
    </div>

    <AppFoot />
  </main>
</template>
