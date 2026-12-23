<!--
  Where a project's chat has a page to itself (docs/REQUESTS.md §4c): a link to share, and the
  business's own domain pointed at it. Each change is saved as it is made, apart from the form above.
-->
<script setup lang="ts">
import type { ChatSetup } from "~/types/requests";

const props = defineProps<{ base: string; setup: ChatSetup }>();
const emit = defineEmits<{ saved: [ChatSetup] }>();
const { api, json } = useHub();

const chat = computed(() => props.setup.chat!);
const domain = computed(() => props.setup.domain);
const start = computed(() => chat.value.link.slice(0, -chat.value.slug.length));

const editing = ref(false);
const slug = ref("");
const name = ref("");
const busy = ref("");
const trouble = ref<{ at: "link" | "domain"; text: string } | null>(null);
const sure = ref<"" | "link" | "domain">("");

async function put(what: "link" | "domain", body: object, doing: string) {
  if (busy.value) return;
  busy.value = doing;
  trouble.value = null;
  try {
    const got = await api<ChatSetup>(`${props.base}/${what}`, json("PUT", body));
    if (got) emit("saved", got);
    editing.value = false;
    sure.value = "";
    name.value = "";
  } catch (e) {
    trouble.value = { at: what, text: (e as Error).message };
  } finally {
    busy.value = "";
  }
}
function edit() {
  slug.value = chat.value.slug;
  trouble.value = null;
  editing.value = true;
}
</script>

<template>
  <div class="flex flex-col gap-4 rounded-3 bg-raised px-5 py-4 shadow-edge">
    <section class="flex flex-col gap-3" aria-labelledby="chat-link-h">
      <div class="flex flex-col gap-1">
        <h2 id="chat-link-h" class="m-0 font-ui text-base font-semibold">Chat link</h2>
        <p class="m-0 text-muted">Opens the chat on its own page. Share it on WhatsApp, Instagram, receipts or a QR code.</p>
      </div>

      <form v-if="editing" class="flex flex-col gap-3" @submit.prevent="put('link', { slug }, 'link')">
        <label class="m-0 flex flex-col gap-2 font-medium">Link<span class="flex min-w-0 flex-wrap items-center gap-2 font-normal"><span class="break-all text-muted">{{ start }}</span><input v-model="slug" required minlength="3" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" class="min-w-0 flex-1 basis-40"></span></label>
        <p class="m-0 text-muted">The old link stops working.</p>
        <div class="flex flex-wrap gap-3">
          <button type="submit" class="btn primary" :disabled="Boolean(busy) || slug.trim().toLowerCase() === chat.slug">{{ busy === "link" ? "Saving…" : "Save link" }}</button>
          <button type="button" class="btn" @click="editing = false">Cancel</button>
        </div>
      </form>
      <template v-else-if="chat.link">
        <code class="rounded-2 border border-line bg-field px-4 py-3 font-code text-xs break-all">{{ chat.link }}</code>
        <div v-if="sure === 'link'" class="flex flex-wrap items-center gap-3">
          <p class="m-0 min-w-0 grow basis-64" role="alert">Turn off the link? Anyone who opens it sees that the chat isn't available.</p>
          <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="put('link', { slug: null }, 'off')">Turn off link</button>
          <button class="btn sm" type="button" @click="sure = ''">Keep it</button>
        </div>
        <div v-else class="flex flex-wrap items-center gap-3">
          <button class="btn primary" type="button" @click="copy(chat.link, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy link</span></button>
          <a class="btn" :href="chat.link" target="_blank" rel="noopener">Open</a>
          <button class="btn" type="button" @click="edit">Change</button>
          <button class="btn" type="button" @click="sure = 'link'">Turn off…</button>
        </div>
      </template>
      <button v-else class="btn self-start" type="button" :disabled="Boolean(busy)" @click="put('link', { slug: '' }, 'link')">{{ busy === "link" ? "Turning on…" : "Turn on the link" }}</button>
      <p v-if="trouble?.at === 'link'" role="alert" class="m-0 text-danger">{{ trouble.text }}</p>
    </section>

    <section v-if="domain" class="flex flex-col gap-3 border-t border-line pt-4" aria-labelledby="chat-domain-h">
      <div class="flex flex-col gap-1">
        <h2 id="chat-domain-h" class="m-0 font-ui text-base font-semibold">Your own domain <span class="font-normal text-muted">Optional</span></h2>
        <p class="m-0 text-muted">Open the same page at an address of yours, like chat.example.com.</p>
      </div>

      <form v-if="!domain.name" class="flex flex-wrap items-end gap-3" @submit.prevent="put('domain', { domain: name }, 'domain')">
        <label class="m-0 flex min-w-0 flex-1 basis-56 flex-col gap-2 font-medium">Domain<input v-model="name" required maxlength="200" placeholder="chat.example.com" autocomplete="off" autocapitalize="off" spellcheck="false" class="font-normal"></label>
        <button type="submit" class="btn" :disabled="Boolean(busy)">{{ busy === "domain" ? "Adding…" : "Add domain" }}</button>
      </form>
      <template v-else>
        <p v-if="domain.step === 'live'" class="m-0 inline-flex flex-wrap items-center gap-1.5 text-ok" role="status"><AppIcon name="check" />Live at <a :href="`https://${domain.name}/`" target="_blank" rel="noopener" class="break-all text-inherit">{{ domain.name }}</a></p>
        <template v-else>
          <p class="m-0">Add this record where you manage the DNS for your domain.</p>
          <dl class="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 rounded-2 border border-line bg-field px-4 py-3 [&_dd]:m-0 [&_dd]:font-code [&_dd]:text-xs [&_dd]:leading-5 [&_dd]:break-all [&_dt]:text-muted">
            <dt>Type</dt><dd>CNAME</dd>
            <dt>Name</dt><dd>{{ domain.name }}</dd>
            <dt>Value</dt><dd>{{ domain.target }}</dd>
          </dl>
          <p class="m-0 text-muted" role="status">{{ domain.step === "stopped" ? "We looked for 3 days and it isn't ready. Check the record, then press Check now." : domain.step === "certificate" ? "Record found. The security certificate is being issued, which usually takes a few minutes." : "Waiting for the record. We check every minute. If your DNS is on Cloudflare, set the record to DNS only." }}</p>
        </template>
        <div v-if="sure === 'domain'" class="flex flex-wrap items-center gap-3">
          <p class="m-0 min-w-0 grow basis-64" role="alert">Remove {{ domain.name }}? It stops opening the chat.</p>
          <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="put('domain', { domain: '' }, 'remove')">Remove domain</button>
          <button class="btn sm" type="button" @click="sure = ''">Keep it</button>
        </div>
        <div v-else class="flex flex-wrap items-center gap-3">
          <button v-if="domain.step === 'live'" class="btn" type="button" @click="copy(`https://${domain.name}/`, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy address</span></button>
          <template v-else>
            <button class="btn" type="button" @click="copy(domain.target, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy value</span></button>
            <button class="btn" type="button" :disabled="Boolean(busy)" @click="put('domain', { domain: domain.name }, 'check')">{{ busy === "check" ? "Checking…" : "Check now" }}</button>
          </template>
          <button class="btn" type="button" @click="sure = 'domain'">Remove…</button>
        </div>
      </template>
      <p v-if="trouble?.at === 'domain'" role="alert" class="m-0 text-danger">{{ trouble.text }}</p>
    </section>
  </div>
</template>
