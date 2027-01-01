// Pushes, team channel posts and "opened your work" mails, sent a burst at a time.
//
// An event no longer sends its push or its channel post the moment it happens: it is queued
// (notice_outbox, 0077), and this tick, every minute, sends each person's queued pushes as one push
// and each team's queued posts as one message, once the burst has gone quiet for half a minute or
// has waited three. Twelve pieces of work shared at once were twelve cards in a team's Google Chat
// and twelve buzzes on a phone (2026-11-06). The mail about work somebody opened waits the same way,
// for two quiet minutes or fifteen at most: an agent reading through a board was 155 mails to one
// person (2026-12-26). See flushNotices in apps/api/src/notify.ts.
//
// The same tick tells each team's app which of its customers' requests changed (requests.ts), and sends
// the next batch of the admin hub's campaigns (sendCampaigns, announcements.ts), and the nightly recap to
// whoever turned it on and whose 9 pm has come (mailRecaps, alerts.ts). Last, it tells admins about any address
// that reached the hourly email limit (allowMail in apps/api/src/mail-send.ts).

import { alertStoppedMail, mailRecaps } from "#api/alerts";
import {
  closeQuietChats,
  connectChatDomains,
  emailChatCustomers,
  emailRequestCustomers,
  emailWaitingTeams,
  flushNotices,
  remindChatCustomers,
  sendCampaigns,
  tellRequestApps,
} from "#api/index";

/** The cron in wrangler.jsonc that sends the queue. The hourly one runs the sweeps (sweep.ts). */
export const EVERY_MINUTE = "* * * * *";

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook(
    "cloudflare:scheduled",
    async (payload: { env?: unknown; controller?: { cron?: string } }) => {
      if (payload?.controller?.cron !== EVERY_MINUTE) return;
      const env = payload?.env as { DB?: unknown } | undefined;
      if (!env?.DB) return;
      try {
        const sent = await flushNotices(env as Parameters<typeof flushNotices>[0]);
        // Only when a batch held more than one, so the tail shows the batching working.
        if (sent.notices > sent.pushes + sent.posts + sent.mails)
          console.log(
            `sent ${sent.notices} notices as ${sent.pushes} push(es), ${sent.posts} post(s) and ${sent.mails} mail(s)`,
          );
      } catch (err) {
        console.error("notice flush failed", err);
      }
      try {
        await tellRequestApps(env as Parameters<typeof tellRequestApps>[0]);
      } catch (err) {
        console.error("telling products' apps failed", err);
      }
      // Before the emails, which say so.
      try {
        const n = await closeQuietChats(env as Parameters<typeof closeQuietChats>[0]);
        if (n) console.log(`closed ${n} quiet website chat(s)`);
      } catch (err) {
        console.error("closing quiet website chats failed", err);
      }
      try {
        await emailRequestCustomers(env as Parameters<typeof emailRequestCustomers>[0]);
      } catch (err) {
        console.error("emailing customers failed", err);
      }
      try {
        const n = await emailChatCustomers(env as Parameters<typeof emailChatCustomers>[0]);
        if (n) console.log(`emailed ${n} website chat customer(s)`);
      } catch (err) {
        console.error("emailing website chat customers failed", err);
      }
      try {
        const n = await remindChatCustomers(env as Parameters<typeof remindChatCustomers>[0]);
        if (n) console.log(`reminded ${n} website chat customer(s)`);
      } catch (err) {
        console.error("reminding website chat customers failed", err);
      }
      try {
        const n = await emailWaitingTeams(env as Parameters<typeof emailWaitingTeams>[0]);
        if (n) console.log(`emailed teams about ${n} waiting customer(s)`);
      } catch (err) {
        console.error("emailing teams about waiting customers failed", err);
      }
      try {
        const n = await connectChatDomains(env as Parameters<typeof connectChatDomains>[0]);
        if (n) console.log(`connected ${n} chat domain(s)`);
      } catch (err) {
        console.error("connecting chat domains failed", err);
      }
      try {
        const n = await sendCampaigns(env as Parameters<typeof sendCampaigns>[0]);
        if (n) console.log(`sent ${n} campaign mail(s)`);
      } catch (err) {
        console.error("campaign send failed", err);
      }
      const recaps = await mailRecaps(env as Parameters<typeof mailRecaps>[0]);
      if (recaps) console.log(`mailed ${recaps} person(s) their day`);
      try {
        const n = await alertStoppedMail(env as Parameters<typeof alertStoppedMail>[0]);
        if (n) console.log(`stopped emailing ${n} address(es) for up to an hour`);
      } catch (err) {
        console.error("email limit alert failed", err);
      }
    },
  );
});
