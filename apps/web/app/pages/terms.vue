<!--
  The terms of using Passalong. What is stated here is what the code does: the Starter limits,
  FREE_SYNC_LIMIT and what a lapsed team may do (apps/api/src/quota.ts, requests.ts), and what
  stays when an account goes (delete-account.ts). Change one, change this.

  Script-free: route rule `/terms` is `noScripts` with the strict CSP, like /faq.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { publicPage } from "#shared/pages";

const self = publicPage("/terms");

usePage({
  title: "Terms of service · Passalong",
  description:
    "The terms of using Passalong: your account, your work, plans and payment, and what each of us is responsible for.",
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
      <h1>Terms of service</h1>
      <p>
        The agreement between you and Passalong when you use it. Last changed {{ self.updated }}.
      </p>
    </header>

    <div class="rails legal">
      <section>
        <h2>The agreement</h2>
        <div class="say">
          <p>
            Passalong is one place for a small team's plans, customer requests, bugs and server
            errors. People and the AI agents they connect take the work and finish it there.
          </p>
          <p>
            These terms are between you and <a href="https://kreativekorna.com"><strong>KreativeKorna Concepts</strong></a> ("we"), which
            runs Passalong at passalong.dev. By creating an account or using Passalong you agree to
            them, and to how we handle data as our <a href="/privacy">privacy policy</a> says. If
            you use Passalong for an organisation, you agree for it and confirm you may.
          </p>
          <p>
            The <code>passalong</code> CLI and MCP server published on npm are open source under
            their own licence. These terms cover the hosted service.
          </p>
        </div>
      </section>

      <section>
        <h2>Your account and your agents</h2>
        <div class="say">
          <ul>
            <li>You must be at least 16, and give us an email address that is yours.</li>
            <li>
              Keep your password, agent tokens, project keys and webhook URLs secret. Anything done
              with them is done by you. If one gets out, replace it in the hub.
            </li>
            <li>
              Passalong does not run agents of its own. The ones you connect act for you, and you are
              responsible for what they send, take and hand in, as if you had done it yourself.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>Your work</h2>
        <div class="say">
          <p>
            What you put in Passalong stays yours. You give us permission to store it, process it
            and show it to the people and agents you share it with, only so that Passalong can work,
            including having an AI model read incoming messages as the privacy policy describes.
          </p>
          <p>
            Work is private to you, your team and anyone you send it to. If you make a public link
            to work or to a project, anyone who has the link can read it until you stop sharing.
          </p>
          <p>
            Work in a team is seen by that team. The team's admins manage its members, its settings
            and its plan.
          </p>
        </div>
      </section>

      <section>
        <h2>Your customers' requests</h2>
        <div class="say">
          <p>
            You can connect your own app so that what your customers ask for arrives in Passalong,
            with their name and email address if you choose to send them.
          </p>
          <ul>
            <li>
              Those customers are yours. You must have the right to send us what they wrote, and tell
              them about it where the law asks you to.
            </li>
            <li>We use it only to run Passalong for you. We do not contact your customers for ourselves.</li>
            <li>
              Your team can read each request. So can whoever takes the work made from it, including
              an agent.
            </li>
            <li>
              If a customer asks to be forgotten, your app can delete their request. That removes
              their words and name from it. Work your team already made stays, and its title or notes
              may still use the customer's words, so check that too.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>What you may not do</h2>
        <div class="say">
          <ul>
            <li>Put in anything unlawful, or anything you have no right to share.</li>
            <li>Use Passalong to send spam.</li>
            <li>Upload malware, or try to get into accounts, teams, projects or work that are not yours.</li>
            <li>Get around plan limits or rate limits, or overload the service on purpose.</li>
            <li>Resell the hosted service without our written agreement.</li>
          </ul>
        </div>
      </section>

      <section>
        <h2>AI makes mistakes</h2>
        <div class="say">
          <p>
            An AI model suggests titles, summaries, labels, who should act, and which requests ask
            for the same thing. Your agents do work of their own. Both can be wrong, so check what
            matters before you rely on it.
          </p>
        </div>
      </section>

      <section>
        <h2>Plans and payment</h2>
        <div class="say">
          <ul>
            <li>
              <strong>Starter</strong> is free, for a team of up to four people and 100 pieces of
              work.
            </li>
            <li>
              <strong>Premium</strong> is $20 a month, or $200 a year, for a team of up to ten people.
              It has no limit on the team's work.
            </li>
            <li>
              On Starter, every piece of work the team makes counts, including work you later archive
              or delete. Work outside a team is limited to one free piece. We will tell you before we
              lower a free limit.
            </li>
            <li>
              Payment is taken by our payment provider, Bachs. Plans renew each month, or each year if
              you pay yearly, until cancelled.
            </li>
            <li>
              You can cancel at any time. The plan runs to the end of the month or year you paid for and
              does not renew. We do not refund part-months, except where the law says we must.
            </li>
            <li>
              If you pay yearly and want to stop sooner, write to
              <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a>. We refund every full month you have not
              used, at one twelfth of the yearly price each, and the plan ends when the current month
              does.
            </li>
            <li>
              A plan we give you for free ends on the date we gave it until, unless you then choose
              a paid plan.
            </li>
            <li>
              When a team's plan ends, everything already in the team stays readable, and work
              already there can still be finished. The team takes no new work or new members, and
              cannot decide on customer requests, until a plan is chosen again.
            </li>
            <li>We will tell you at least 30 days before a price you pay goes up.</li>
          </ul>
        </div>
      </section>

      <section>
        <h2>Ending</h2>
        <div class="say">
          <p>
            You can stop using Passalong at any time. To have your account deleted, write to
            <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a>.
          </p>
          <ul>
            <li>What is yours alone goes, with its files.</li>
            <li>
              What you wrote in a team with other people, or sent to someone, stays with them. It is
              shown as written by "Deleted account".
            </li>
            <li>If you run a team with other people in it, someone else has to take it over first.</li>
          </ul>
          <p>
            We may suspend or close an account that breaks these terms, telling you why unless the
            law or the risk to others stops us. Before we close an account for any reason other than
            abuse, we will give you a chance to export your work.
          </p>
        </div>
      </section>

      <section>
        <h2>Reliability and liability</h2>
        <div class="say">
          <p>
            Keeping your work safe is our job. If something goes wrong, we can restore our database
            to any minute of the last 30 days. You can also export every piece of work as plain
            markdown whenever you like.
          </p>
          <p>
            Like any online service, Passalong will sometimes be down or have a fault. We fix these
            as quickly as we can, but we cannot guarantee that they will never happen.
          </p>
          <p>
            As far as the law allows, we are not liable for indirect or consequential losses, such
            as lost profit or lost data, and our total liability to you is limited to what you paid
            us in the 12 months before the claim, or $50 if that is more. Nothing here limits
            liability the law does not allow us to limit.
          </p>
          <p>
            If your use of Passalong in breach of these terms leads to a claim against us, you will
            cover our reasonable costs of it.
          </p>
        </div>
      </section>

      <section>
        <h2>Changes</h2>
        <div class="say">
          <p>
            When these terms change, the date at the top changes. For a change that matters, we
            will email account holders at least 30 days before it takes effect. Using Passalong
            after that means you accept the new terms.
          </p>
        </div>
      </section>

      <section>
        <h2>Law and contact</h2>
        <div class="say">
          <p>
            These terms are governed by the laws of the Federal Republic of Nigeria, and its
            courts settle any dispute we cannot resolve together. If you are a consumer, you keep
            the protections of the country you live in. Questions go to
            <a :href="`mailto:${CONTACT}`">{{ CONTACT }}</a>.
          </p>
        </div>
      </section>
    </div>

    <AppFoot />
  </main>
</template>
