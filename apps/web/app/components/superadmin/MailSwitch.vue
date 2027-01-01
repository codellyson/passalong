<!--
  Outgoing email, on or off, and anyone who has reached the hourly limit (apps/api/src/mail-send.ts).

  On the overview too when it is off: the day it is needed, email is already pouring out, and nobody should have to look
  for it. Pausing asks once, because what is stopped is never sent later; turning email back on does
  not ask.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";

const client = useQueryClient();
interface MailState {
  paused: boolean;
  paused_at: string;
  paused_by: string;
  held: number;
  limit: number;
  stopped: { address: string; until: string; held: number }[];
}

const { api, json } = useHub();
const mail = ref<MailState | null>(null);
const problem = ref("");
const busy = ref(false);
const asking = ref(false);

async function call(work: () => Promise<MailState | null>) {
  busy.value = true;
  problem.value = "";
  try {
    mail.value = (await work()) ?? mail.value;
    asking.value = false;
  } catch (e) {
    problem.value = (e as { data?: { error?: string } })?.data?.error || (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const load = () => call(() => api<MailState>("/v1/admin/mail"));
/** The rail and the overview say whether email is paused, so they are read again. */
const set = async (paused: boolean) => {
  await call(() => api<MailState>("/v1/admin/mail", json("PUT", { paused })));
  client.invalidateQueries({ queryKey: [SUPERADMIN_KEY, "overview"] });
};
onMounted(load);

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const notSent = (n: number) =>
  n ? `${n} ${n === 1 ? "email wasn't" : "emails weren't"} sent` : "No email has been stopped yet";
</script>

<template>
  <section class="flex flex-col gap-3">
    <p v-if="problem" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">{{ problem }}</p>
    <HubSkeleton v-if="!mail && !problem" variant="lines" :rows="2" label="Loading outgoing email" />
    <button v-else-if="!mail" class="btn self-start" type="button" :disabled="busy" @click="load">Try again</button>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-2 border border-line-strong px-4 py-3">
        <div class="min-w-0 grow basis-72 font-ui text-sm" aria-live="polite">
          <template v-if="mail.paused">
            <b class="block font-semibold text-danger">All email is paused</b>
            <span class="block text-muted">
              Since {{ clock(mail.paused_at) }} on {{ new Date(mail.paused_at).toLocaleDateString(undefined, { dateStyle: "long" }) }}{{ mail.paused_by ? `, by ${mail.paused_by}` : "" }}.
              {{ notSent(mail.held) }}.
            </span>
          </template>
          <template v-else-if="asking">
            <b class="block font-semibold text-fg">Pause all email?</b>
            <span class="block text-muted">
              Emails stopped while it's paused are never sent later, including replies to customers.
              Password resets and email confirmations still go out.
            </span>
          </template>
          <template v-else>
            <b class="block font-semibold text-fg">Email is on</b>
            <span class="block text-muted">Nobody is sent more than {{ mail.limit }} emails in an hour.</span>
          </template>
        </div>
        <button v-if="mail.paused" class="btn primary" type="button" :disabled="busy" @click="set(false)">Turn email back on</button>
        <span v-else-if="asking" class="flex gap-2">
          <button class="btn outline danger" type="button" :disabled="busy" @click="set(true)">Pause all email</button>
          <button class="btn" type="button" @click="asking = false">Keep it on</button>
        </span>
        <button v-else class="btn outline danger" type="button" @click="asking = true">Pause all email</button>
      </div>

      <div v-if="mail.stopped.length" class="font-ui text-sm">
        <p class="m-0 text-fg">Reached the hourly limit, so Passalong stopped emailing them for now:</p>
        <ul class="m-0 mt-1 list-none p-0">
          <li v-for="s in mail.stopped" :key="s.address" class="flex flex-wrap justify-between gap-x-3 border-0 border-b border-solid border-b-line py-2">
            <span class="min-w-0 break-all text-fg">{{ s.address }}</span>
            <span class="text-muted">{{ notSent(s.held) }}. On again at {{ clock(s.until) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>
