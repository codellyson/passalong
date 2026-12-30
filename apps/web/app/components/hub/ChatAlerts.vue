<!--
  Who is emailed when a customer waits and nobody has read it (docs/REQUESTS.md §4c): everyone on the
  team, or the addresses added here, once whoever reads them confirms. One list for all the project's
  chats. Each change is saved as it is made, apart from the form above.
-->
<script setup lang="ts">
import type { ChatSetup } from "~/types/requests";

const props = defineProps<{
  base: string;
  setup: ChatSetup;
  section: string;
  heading: string;
  /** The project has other chats, which this covers too. */
  shared: boolean;
  /** Nobody but its maker is told: the project has no team. */
  alone: boolean;
}>();
const emit = defineEmits<{ saved: [ChatSetup] }>();
const { api, json } = useHub();

const alerts = computed(() => props.setup.alerts);
const on = computed(() => alerts.value.some((a) => a.state === "on"));
const others = computed(() => (props.alone ? "you" : "everyone on the team"));
/** A project of their own, and they have not confirmed their address, so nobody is emailed. */
const nobody = computed(() => props.alone && props.setup.emails === "confirm");
const note = computed(() => {
  if (!on.value && nobody.value)
    return "Off until you confirm your own email address, or an address added here is confirmed.";
  if (!alerts.value.length)
    return "Add an address, such as a shared support inbox, to send them there instead.";
  if (!on.value) return `Alerts go to ${others.value} until an address is confirmed.`;
  return `Alerts go here instead of to ${others.value}. Messages still appear in Passalong.`;
});
const STATES = {
  on: "Confirmed",
  waiting: "Waiting for them to confirm",
  stopped: "They turned these emails off",
} as const;

const email = ref("");
/** "add", or the address being sent to again or removed. */
const busy = ref("");
const trouble = ref("");
const told = ref("");
async function act(method: "POST" | "DELETE", to: string, doing: string) {
  if (busy.value) return;
  busy.value = doing;
  trouble.value = told.value = "";
  try {
    const got = await api<ChatSetup>(`${props.base}/alerts`, json(method, { email: to }));
    if (!got) return;
    emit("saved", got);
    if (doing === "add") email.value = "";
    if (method === "DELETE") told.value = `${to} is removed.`;
    else if (got.alerts.some((a) => a.email === to.trim().toLowerCase() && a.state === "waiting"))
      told.value = `An email is on its way to ${to.trim()}. Alerts start once the link in it is confirmed.`;
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <section :class="section" aria-labelledby="chat-alerts">
    <div class="flex flex-col gap-1">
      <h2 id="chat-alerts" :class="heading">When a customer is waiting</h2>
      <p class="m-0 text-muted">An email goes out when a message has waited 5 minutes and nobody has read it.{{ shared ? " This covers every chat in the project." : "" }}</p>
    </div>
    <HubChatSetting label="Email alerts to" group :note="note">
      <p v-if="!alerts.length" class="m-0 @sm:pt-2.5">{{ nobody ? "Nobody yet" : alone ? "You" : "Everyone on the team" }}</p>
      <ul v-else class="m-0 list-none overflow-hidden rounded-3 bg-raised p-0 shadow-edge">
        <li v-for="a in alerts" :key="a.email" class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2 last:border-b-0">
          <div class="min-w-0 grow basis-56">
            <p class="m-0 break-words">{{ a.email }}</p>
            <p class="m-0" :class="a.state === 'on' ? 'text-ok' : 'text-muted'">{{ STATES[a.state] }}</p>
          </div>
          <div class="flex gap-2">
            <button v-if="a.state === 'waiting'" class="btn sm" type="button" :disabled="Boolean(busy)" :aria-label="`Send the email to ${a.email} again`" @click="act('POST', a.email, a.email)">{{ busy === a.email ? "Sending…" : "Send again" }}</button>
            <button class="btn sm" type="button" :disabled="Boolean(busy)" :aria-label="`Remove ${a.email}`" @click="act('DELETE', a.email, `remove ${a.email}`)">{{ busy === `remove ${a.email}` ? "Removing…" : "Remove" }}</button>
          </div>
        </li>
      </ul>
      <form class="flex flex-wrap items-center gap-2" @submit.prevent="act('POST', email, 'add')">
        <input v-model="email" type="email" required maxlength="200" aria-label="Email address" placeholder="support@example.com" autocomplete="off" autocapitalize="off" spellcheck="false" class="min-w-0 flex-1 basis-48">
        <button type="submit" class="btn" :disabled="Boolean(busy)">{{ busy === "add" ? "Adding…" : "Add address" }}</button>
      </form>
      <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
      <p v-else-if="told" role="status" class="m-0">{{ told }}</p>
    </HubChatSetting>
  </section>
</template>
