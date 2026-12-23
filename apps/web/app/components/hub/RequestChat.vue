<!--
  Setting up a project's website chat (docs/REQUESTS.md §4c): what customers see, where it runs, and
  the code to paste. The preview is the real window, drawn by the script the website loads
  (public/chat.js), from what is being typed here.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { ChatSetup } from "~/types/requests";

const props = defineProps<{ project?: string }>();
const { api, json, ready, projectsQ } = useHub();
const queryClient = useQueryClient();

const options = computed(() =>
  (projectsQ.data.value?.projects ?? [])
    .filter((p) => !p.archived)
    .map((p) => ({ value: p.id, label: p.title }))
    .sort((a, b) => a.label.localeCompare(b.label)),
);
const product = ref(props.project || "");
watch(
  options,
  (all) => {
    if (!product.value && all.length === 1) product.value = all[0]!.value;
  },
  { immediate: true },
);
const title = computed(() => options.value.find((o) => o.value === product.value)?.label ?? "");
const base = computed(() => `/v1/projects/${product.value}/chat`);
const key = computed(() => ["website-chat", product.value]);
const chatQ = useQuery({
  queryKey: key,
  queryFn: async () => (await api<ChatSetup>(base.value)) as ChatSetup,
  enabled: computed(() => ready.value && Boolean(product.value)),
  retry: false,
  // Until the script is seen on the website, which happens in another tab.
  refetchInterval: (q) => (q.state.data?.chat && !q.state.data.chat.visited ? 5000 : false),
});
const chat = computed(() => chatQ.data.value?.chat ?? null);

const COLORS = [
  { value: "#f6b941", label: "Amber" },
  { value: "#3f55b8", label: "Blue" },
  { value: "#1f7a57", label: "Green" },
  { value: "#b3261e", label: "Red" },
  { value: "#111318", label: "Black" },
];
const blank = () => ({
  name: title.value,
  greeting: "Hello. How can we help?",
  hours: "Monday to Friday",
  site: "",
  color: COLORS[0]!.value,
});
const form = ref(blank());
/** What is saved, to know whether there is anything to save. */
const saved = computed(() => {
  if (!chat.value) return null;
  const { name, greeting, hours, site, color } = chat.value;
  return { name, greeting, hours, site, color };
});
// Filled once for each project: checking for the first visit must not undo what is being typed.
const filled = ref("");
watch(
  [product, () => chatQ.isSuccess.value, title],
  () => {
    if (!product.value || !chatQ.isSuccess.value || filled.value === product.value || !title.value)
      return;
    filled.value = product.value;
    form.value = saved.value ? { ...saved.value } : blank();
  },
  { immediate: true },
);
const changed = computed(() => JSON.stringify(form.value) !== JSON.stringify(saved.value));

const busy = ref<"" | "save" | "off" | "secret">("");
const trouble = ref("");
const told = ref("");
const secret = ref("");
const sure = ref<"" | "off" | "secret">("");
watch(product, () => {
  trouble.value = told.value = secret.value = sure.value = "";
});
async function act(what: "save" | "off" | "secret", run: () => Promise<ChatSetup | null>) {
  if (busy.value) return;
  busy.value = what;
  trouble.value = told.value = "";
  const at = key.value;
  try {
    const got = await run();
    if (got)
      queryClient.setQueryData(at, { people: got.people, emails: got.emails, chat: got.chat });
    sure.value = "";
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
const save = () =>
  act("save", async () => {
    const had = Boolean(chat.value);
    const got = await api<ChatSetup>(base.value, json("PUT", form.value));
    if (got?.chat)
      form.value = {
        name: got.chat.name,
        greeting: got.chat.greeting,
        hours: got.chat.hours,
        site: got.chat.site,
        color: got.chat.color,
      };
    told.value = had ? "Saved. Your website shows it now." : "Saved. Add the code to your website.";
    return got;
  });
const turnOff = () =>
  act("off", async () => {
    const got = await api<ChatSetup>(base.value, { method: "DELETE" });
    secret.value = "";
    told.value = "The website chat is off. Its conversations are still in Requests.";
    return got;
  });
const makeSecret = () =>
  act("secret", async () => {
    const got = await api<ChatSetup & { secret: string }>(`${base.value}/secret`, json("POST", {}));
    secret.value = got?.secret ?? "";
    return got;
  });

const origin = useRequestURL().origin;
const code = computed(
  () => `<script src="${origin}/chat.js" data-id="${chat.value?.id}" async><\/script>`,
);
const sign = `// On your server, for the customer who is signed in
const customer = jwt.sign(
  { sub: user.id, name: user.name, email: user.email },
  process.env.CHAT_SECRET,
  { expiresIn: "1d" },
);
// Then add data-customer="\${customer}" to the script`;

// ---- the preview, drawn by the script the website loads
type Widget = { preview(host: HTMLElement, cfg: object): void };
const stage = useTemplateRef<HTMLElement>("stage");
const widget = shallowRef<Widget | null>(null);
onMounted(() => {
  const had = (window as unknown as { WebsiteChat?: Widget }).WebsiteChat;
  if (had) {
    widget.value = had;
    return;
  }
  const s = document.createElement("script");
  s.src = "/chat.js";
  s.onload = () => {
    widget.value = (window as unknown as { WebsiteChat?: Widget }).WebsiteChat ?? null;
  };
  document.head.appendChild(s);
});
watch(
  [widget, stage, form, () => chatQ.data.value?.people],
  () => {
    if (widget.value && stage.value)
      widget.value.preview(stage.value, {
        ...form.value,
        greeting: form.value.greeting || "…",
        people: chatQ.data.value?.people ?? [],
      });
  },
  { deep: true, flush: "post" },
);
</script>

<template>
  <section class="flex min-w-0 flex-col gap-6 font-ui text-sm" aria-labelledby="chat-h">
    <div class="flex flex-col gap-1">
      <NuxtLink :to="{ query: product ? { product } : {} }" class="mb-3 inline-flex items-center gap-1 self-start text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />Requests</NuxtLink>
      <h1 id="chat-h" class="m-0 text-h2 font-medium tracking-tight">Website chat</h1>
      <p class="m-0 text-muted">Customers write from your website. You answer in Requests.</p>
    </div>

    <p v-if="projectsQ.isSuccess.value && !options.length" class="m-0">You need a project for the product first. <NuxtLink to="/hub/projects">Start one</NuxtLink></p>
    <div v-else class="flex max-w-lg flex-col gap-2 font-medium xl:max-w-[min(32rem,calc(100%-30rem))]">Product<AppSelect v-model="product" class="w-full" label="Product" placeholder="Choose a project" :options="options" /></div>

    <p v-if="chatQ.isError.value" role="alert" class="m-0 text-danger">{{ chatQ.error.value?.message }}</p>
    <HubSkeleton v-else-if="product && chatQ.isPending.value" variant="lines" :rows="6" label="Loading the website chat" />

    <div v-else-if="product" class="grid grid-cols-[minmax(0,1fr)] items-start gap-8 xl:grid-cols-[minmax(0,1fr)_28rem]">
      <div class="flex max-w-lg flex-col gap-6">
        <form class="flex flex-col gap-5" @submit.prevent="save">
          <label class="m-0 flex flex-col gap-2 font-medium">Name customers see<input v-model="form.name" required maxlength="60" class="font-normal"></label>
          <label class="m-0 flex flex-col gap-2 font-medium">Greeting<input v-model="form.greeting" required maxlength="80" class="font-normal"></label>
          <label class="m-0 flex flex-col gap-2 font-medium">When you reply<input v-model="form.hours" maxlength="60" placeholder="Monday to Friday" class="font-normal"><span class="font-normal text-muted">Leave it empty to show no days or hours.</span></label>
          <label class="m-0 flex flex-col gap-2 font-medium">Website<input v-model="form.site" required maxlength="200" placeholder="example.com" autocomplete="off" autocapitalize="off" spellcheck="false" class="font-normal"><span class="font-normal text-muted">The chat works only on this address and its subdomains.</span></label>
          <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
            <legend class="mb-3 p-0 font-medium">Colour</legend>
            <div class="flex flex-wrap gap-3">
              <label v-for="x in COLORS" :key="x.value" class="relative m-0 size-11 cursor-pointer">
                <input v-model="form.color" type="radio" name="color" :value="x.value" :aria-label="x.label" class="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0">
                <span aria-hidden="true" class="block size-full rounded-full border-[3px] border-bg shadow-[0_0_0_1px_var(--line-strong)] peer-checked:shadow-[0_0_0_2px_var(--fg)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4" :style="{ background: x.value }" />
              </label>
            </div>
          </fieldset>
          <div class="flex flex-wrap items-center gap-3">
            <button type="submit" class="btn" :class="chat ? '' : 'primary'" :disabled="Boolean(busy) || !changed">{{ busy === "save" ? "Saving…" : "Save" }}</button>
            <p v-if="told && !changed" role="status" class="m-0 text-ok">{{ told }}</p>
            <p v-else-if="told && !chat" role="status" class="m-0 text-muted">{{ told }}</p>
          </div>
          <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
        </form>

        <template v-if="chat">
          <div class="flex flex-col gap-3 rounded-3 bg-raised px-5 py-4 shadow-edge">
            <div class="flex flex-col gap-1">
              <h2 class="m-0 font-ui text-base font-semibold">Add the chat to your website</h2>
              <p class="m-0 text-muted">Paste this before <code class="font-code text-xs">&lt;/body&gt;</code> on every page.</p>
            </div>
            <pre class="m-0 rounded-2 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed break-all whitespace-pre-wrap"><code>{{ code }}</code></pre>
            <div class="flex flex-wrap items-center gap-3">
              <button class="btn" :class="chat.visited ? '' : 'primary'" type="button" @click="copy(code, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy code</span></button>
              <span v-if="chat.visited" class="inline-flex items-center gap-1.5 text-ok" role="status"><AppIcon name="check" />Running on {{ chat.site }}</span>
              <span v-else class="text-muted" role="status">Waiting for the first visit from {{ chat.site }}</span>
            </div>
          </div>

          <div v-if="chatQ.data.value?.emails !== 'off'" class="flex flex-col gap-1">
            <h2 class="m-0 font-ui text-base font-semibold">Email replies</h2>
            <p v-if="chatQ.data.value?.emails === 'on'" class="m-0 text-muted">A customer who leaves before you reply gets your reply by email, with a link back to the conversation.</p>
            <p v-else class="m-0 text-muted">Off until you or a team owner confirms their email address. Then a customer who leaves before you reply gets your reply by email.</p>
          </div>

          <details class="rounded-3 px-5 py-4 shadow-edge" :open="Boolean(secret)">
            <summary class="cursor-pointer font-medium">Customers who sign in on your website</summary>
            <div class="mt-3 flex flex-col gap-3">
              <p class="m-0 text-muted">Tell the chat who is signed in, and they skip the name and email and find their conversations on any device. Your server signs a JWT (HS256) with the signing secret.</p>
              <div v-if="secret" class="flex flex-col gap-2 rounded-3 border border-fg p-4" role="status">
                <div class="flex flex-wrap items-baseline justify-between gap-2"><b class="font-semibold">Signing secret</b><span class="font-medium">Copy it now. It won't be shown again.</span></div>
                <div class="flex flex-wrap items-center gap-2">
                  <code class="flex h-[var(--control-h)] min-w-0 flex-1 basis-64 items-center overflow-x-auto rounded-2 border border-line-strong bg-field px-3 font-code text-sm whitespace-nowrap">{{ secret }}</code>
                  <button class="btn primary" type="button" @click="copy(secret, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy secret</span></button>
                </div>
                <p class="m-0 text-muted">Keep it on your server. Anyone who has it can read any signed-in customer's conversations.</p>
              </div>
              <div v-if="sure === 'secret'" class="flex flex-wrap items-center gap-3">
                <p class="m-0 min-w-0 grow basis-64" role="alert">Make a new secret? Customers signed with the old one can't use the chat until your server has the new one.</p>
                <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="makeSecret">Make a new secret</button>
                <button class="btn sm" type="button" @click="sure = ''">Keep it</button>
              </div>
              <button v-else class="btn sm self-start" type="button" :disabled="Boolean(busy)" @click="chat.signs ? (sure = 'secret') : makeSecret()">{{ busy === "secret" ? "Making…" : chat.signs ? "Make a new secret…" : "Make a signing secret" }}</button>
              <pre class="m-0 overflow-x-auto rounded-2 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed"><code>{{ sign }}</code></pre>
            </div>
          </details>

          <div class="flex flex-wrap items-center gap-3">
            <template v-if="sure === 'off'">
              <p class="m-0 min-w-0 grow basis-64" role="alert">Turn off the website chat? It disappears from {{ chat.site }}, and customers can't open their conversations there. Turning it on again makes a new code.</p>
              <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="turnOff">Turn off</button>
              <button class="btn sm" type="button" @click="sure = ''">Keep it</button>
            </template>
            <button v-else class="btn sm" type="button" @click="sure = 'off'">Turn off…</button>
          </div>
        </template>
      </div>

      <div class="rounded-3 bg-surface p-6 max-sm:p-3 xl:sticky xl:top-6">
        <div ref="stage" role="img" aria-label="Preview of the chat on your website" class="min-h-[28rem]" />
      </div>
    </div>
  </section>
</template>
