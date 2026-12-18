<!--
  The address a product's customers are emailed from: team replies and decisions go out from it, and
  customers' replies come back to the request (docs/REQUESTS.md §4b). The team adds DNS records once;
  until both checks pass, nothing is emailed. Under the webhook in RequestKeys.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { age } from "~/utils/projects";

const props = defineProps<{ project: string; title: string }>();
const { api, json, ready } = useHub();
const base = computed(() => `/v1/projects/${props.project}/customer-email`);

type Record_ = { type: "CNAME" | "MX"; name: string; value: string; purpose: "dkim" | "replies" };
type Email = {
  address: string;
  name: string;
  domain: string;
  records: Record_[];
  dkim: "pending" | "verified" | "failed";
  replies: boolean;
  verified: boolean;
  checked: string;
};
type Got = { available: boolean; email: Email | null };
const emailQ = useQuery({
  queryKey: computed(() => ["customer-email", props.project]),
  queryFn: async () => (await api<Got>(base.value)) ?? { available: false, email: null },
  enabled: computed(() => ready.value),
  retry: false,
});
const email = computed(() => emailQ.data.value?.email ?? null);

const address = ref("");
const name = ref("");
const mode = ref<"" | "change" | "remove" | "records">("");
const busy = ref<"" | "save" | "check" | "remove">("");
const trouble = ref("");
watch(
  () => props.project,
  () => {
    address.value = name.value = mode.value = trouble.value = "";
  },
);
async function act(what: "save" | "check" | "remove", run: () => Promise<Got | null | undefined>) {
  if (busy.value) return;
  busy.value = what;
  trouble.value = "";
  try {
    const got = await run();
    if (got) emailQ.refetch();
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
function edit() {
  address.value = email.value?.address ?? "";
  name.value = email.value?.name ?? "";
  mode.value = "change";
}
const save = () =>
  act("save", async () => {
    const got = await api<Got>(
      base.value,
      json("PUT", { address: address.value, name: name.value }),
    );
    mode.value = "";
    return got;
  });
const check = () => act("check", () => api<Got>(`${base.value}/check`, json("POST", {})));
const remove = () =>
  act("remove", async () => {
    await api(base.value, { method: "DELETE" });
    mode.value = "";
    return { available: true, email: null };
  });

const PURPOSE = {
  dkim: "Lets customers' mail servers trust emails sent as your domain",
  replies: "Brings customers' replies back to Passalong",
};
const showRecords = computed(
  () => email.value && (!email.value.verified || mode.value === "records"),
);
</script>

<template>
  <div class="flex flex-col gap-3 border-t border-line pt-4">
    <div class="flex flex-col gap-1">
      <h3 class="m-0 font-ui text-sm font-semibold">Customer email</h3>
      <p class="m-0 max-w-[65ch] text-muted">Team replies, and the news when a request ships or is declined, are emailed to the customer from your own address. Their replies come back to the request. Only requests sent with <code class="font-code text-xs">from.email</code> are emailed.</p>
    </div>

    <p v-if="emailQ.isError.value" role="alert" class="m-0 text-danger">{{ emailQ.error.value?.message }}</p>
    <p v-else-if="emailQ.isSuccess.value && !emailQ.data.value?.available" class="m-0 text-muted">Customer email isn't available on this server yet.</p>
    <template v-else-if="emailQ.isSuccess.value">
      <div v-if="email && mode !== 'change'" class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <template v-if="mode === 'remove'">
          <p class="m-0 min-w-0 grow basis-64" role="alert">Stop emailing customers from {{ email.address }}? Replies to emails already sent won't reach the request.</p>
          <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="remove">{{ busy === "remove" ? "Removing…" : "Remove" }}</button>
          <button class="btn sm" type="button" @click="mode = ''">Keep it</button>
        </template>
        <template v-else>
          <span class="min-w-0 grow basis-64 break-words">{{ email.name }} &lt;{{ email.address }}&gt;<span class="text-muted"> · </span><span :class="email.verified ? 'text-ok' : 'text-muted'">{{ email.verified ? "Sending" : "Waiting for DNS records" }}</span></span>
          <button v-if="!email.verified" class="btn sm" type="button" :disabled="Boolean(busy)" @click="check">{{ busy === "check" ? "Checking…" : "Check now" }}</button>
          <button v-else class="btn sm" type="button" @click="mode = mode === 'records' ? '' : 'records'">{{ mode === "records" ? "Hide DNS records" : "DNS records" }}</button>
          <button class="btn sm" type="button" @click="edit">Change</button>
          <button class="btn sm" type="button" @click="mode = 'remove'">Remove…</button>
        </template>
      </div>

      <div v-if="showRecords && email" class="flex flex-col gap-2">
        <p v-if="!email.verified" class="m-0 max-w-[65ch]">Add these records at the DNS host for {{ email.domain }}. Emails start once both checks pass, usually a few minutes after the records are added.</p>
        <ul class="m-0 flex list-none flex-col gap-1 p-0" aria-label="Checks">
          <li class="m-0"><span :class="email.dkim === 'verified' ? 'text-ok' : email.dkim === 'failed' ? 'text-danger' : 'text-muted'">{{ email.dkim === "verified" ? "Found" : email.dkim === "failed" ? "Failed" : "Not found yet" }}</span> · DKIM, 3 CNAME records</li>
          <li class="m-0"><span :class="email.replies ? 'text-ok' : 'text-muted'">{{ email.replies ? "Found" : "Not found yet" }}</span> · Replies, 1 MX record on reply.{{ email.domain }}</li>
        </ul>
        <p v-if="email.dkim === 'failed'" class="m-0 text-danger">Amazon SES couldn't find the DKIM records. Check each one is exactly as below, then remove and add the address again.</p>
        <ul class="m-0 flex list-none flex-col rounded-2 border border-line p-0 text-xs" aria-label="DNS records">
          <li v-for="r in email.records" :key="r.name" class="m-0 flex flex-col gap-2 border-b border-line px-3 py-3 last:border-b-0">
            <p class="m-0 text-muted"><b class="font-semibold text-fg">{{ r.type }}</b> · {{ PURPOSE[r.purpose] }}</p>
            <div v-for="part in [{ label: 'Name', text: r.name }, { label: 'Value', text: r.value }]" :key="part.label" class="flex items-center gap-2">
              <span class="w-12 shrink-0 text-muted">{{ part.label }}</span>
              <code class="min-w-0 grow font-code break-all">{{ part.text }}</code>
              <button class="btn icon" type="button" :aria-label="`Copy ${part.label.toLowerCase()} ${part.text}`" @click="copy(part.text, $event.currentTarget)"><AppIcon name="copy" /></button>
            </div>
          </li>
        </ul>
        <p v-if="email.checked && !email.verified" class="m-0 text-muted">Last checked {{ age(email.checked) }} ago.</p>
      </div>

      <form v-if="!email || mode === 'change'" class="flex flex-wrap items-end gap-3" @submit.prevent="save">
        <label class="m-0 flex min-w-0 flex-1 basis-64 flex-col gap-2 font-medium">Send from<input v-model="address" type="email" required maxlength="200" placeholder="support@yourcompany.com" autocomplete="off" class="w-full"></label>
        <label class="m-0 flex min-w-0 flex-1 basis-48 flex-col gap-2 font-medium">Sender name<input v-model="name" type="text" maxlength="80" :placeholder="title" autocomplete="off" class="w-full"></label>
        <button class="btn" type="submit" :disabled="Boolean(busy)">{{ busy === "save" ? "Saving…" : "Save" }}</button>
        <button v-if="email" class="btn" type="button" @click="mode = ''">Keep it</button>
      </form>
    </template>

    <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
  </div>
</template>
