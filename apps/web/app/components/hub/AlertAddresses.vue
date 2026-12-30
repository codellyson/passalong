<!--
  Who is emailed when a customer waits and nobody has read it (docs/REQUESTS.md §4c): everyone on the
  team, or the addresses added here, once whoever reads them confirms. One list for a project, in the
  settings of its chats and of its connected app. Each change is saved as it is made.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";

const props = defineProps<{ project: string }>();
const { api, json, ready } = useHub();
const queryClient = useQueryClient();

type Alerts = {
  sends: boolean;
  /** The project has no team, so only its maker is told. */
  alone: boolean;
  /** Somebody on the team is emailed when no address here is. */
  reached: boolean;
  alerts: { email: string; state: "waiting" | "on" | "stopped" }[];
};
const base = computed(() => `/v1/projects/${props.project}/alerts`);
const key = computed(() => ["project-alerts", props.project]);
const alertsQ = useQuery({
  queryKey: key,
  queryFn: async () => (await api<Alerts>(base.value)) as Alerts,
  enabled: computed(() => ready.value && Boolean(props.project)),
  retry: false,
  // Until an address is confirmed, which happens in somebody's inbox.
  refetchInterval: ({ state: { data } }) =>
    data?.alerts.some((a) => a.state === "waiting") ? 5000 : false,
});
const got = computed(() => alertsQ.data.value);
const alerts = computed(() => got.value?.alerts ?? []);
const on = computed(() => alerts.value.some((a) => a.state === "on"));
const others = computed(() => (got.value?.alone ? "you" : "everyone on the team"));
const team = computed(() =>
  !got.value?.reached ? "Nobody yet" : got.value.alone ? "You" : "Everyone on the team",
);
const note = computed(() => {
  if (on.value)
    return `Alerts go here instead of to ${others.value}. Messages still appear in Passalong.`;
  if (!got.value?.reached)
    return got.value?.alone
      ? "You haven't confirmed your own email address, or you turned these emails off. Alerts start when you do, or when an address here is confirmed."
      : "Nobody on the team has confirmed their email address and kept these emails on. Alerts start when somebody does, or when an address here is confirmed.";
  return alerts.value.length
    ? `Alerts go to ${others.value} until an address is confirmed.`
    : "Add an address, such as a shared support inbox, to send them there instead.";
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
watch(
  () => props.project,
  () => {
    email.value = trouble.value = told.value = "";
  },
);
async function act(method: "POST" | "DELETE", to: string, doing: string) {
  if (busy.value) return;
  const at = key.value;
  busy.value = doing;
  trouble.value = told.value = "";
  try {
    const now = await api<Alerts>(base.value, json(method, { email: to }));
    if (!now) return;
    queryClient.setQueryData(at, now);
    if (at[1] !== props.project) return;
    if (doing === "add") email.value = "";
    if (method === "DELETE") told.value = `${to} is removed.`;
    else if (now.alerts.some((a) => a.email === to.trim().toLowerCase() && a.state === "waiting"))
      told.value = `An email is on its way to ${to.trim()}. Alerts start once the link in it is confirmed.`;
  } catch (e) {
    if (at[1] === props.project) trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <p v-if="alertsQ.isError.value" role="alert" class="m-0 text-danger">{{ alertsQ.error.value?.message }}</p>
  <p v-else-if="!got" class="m-0 text-muted">Loading…</p>
  <p v-else-if="!got.sends" class="m-0 text-muted">Email can't be sent right now.</p>
  <div v-else class="flex min-w-0 flex-col gap-2">
    <p v-if="!alerts.length" class="m-0 @sm:pt-2.5">{{ team }}</p>
    <ul v-else class="m-0 list-none overflow-hidden rounded-3 bg-raised p-0 shadow-edge" aria-label="Addresses">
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
    <p class="m-0 text-muted">{{ note }}</p>
  </div>
</template>
