<!--
  Chat settings (docs/REQUESTS.md §4c): the chats that are on (ChatList.vue), and in each, what customers see, the link to share
  (ChatLink.vue), where it runs, and the code to paste. The preview is the real window, drawn by the script the website loads
  (public/chat.js), from what is being typed here.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { ChatLook, ChatSetup } from "~/types/requests";

/** `chat` is one chat's id, or "new" for one not saved yet. Without it, the list of them. */
const props = defineProps<{ project?: string; chat?: string }>();
const { api, json, data, ready, reads, projectsQ } = useHub();
const queryClient = useQueryClient();
const router = useRouter();

const options = computed(() =>
  (projectsQ.data.value?.projects ?? [])
    .filter((p) => !p.archived)
    .map((p) => ({ value: p.id, label: p.title }))
    .sort((a, b) => a.label.localeCompare(b.label)),
);
const chatsQ = useQuery({ ...reads.chats(), enabled: ready });
const chats = computed(() => chatsQ.data.value?.chats ?? []);
/** The chat on this page, "new", or "" for the list of them. With none yet, a new one is all there is to do. */
const current = computed(
  () => props.chat || (chatsQ.isSuccess.value && !chats.value.length ? "new" : ""),
);
const listed = computed(() => chats.value.find((x) => x.id === current.value));
const isNew = computed(() => current.value === "new");
const show = (chat: string, project = "", replace = false) =>
  router[replace ? "replace" : "push"]({
    query: { setup: "chat", chat, product: project || undefined },
  });

// ---- which project a new chat is for
const START = "start";
const chosen = ref("");
const forNew = computed({
  get: () =>
    chosen.value ||
    props.project ||
    (options.value.length === 1 ? options.value[0]!.value : options.value.length ? "" : START),
  set: (to) => {
    chosen.value = to;
  },
});
const places = computed(() => [...options.value, { value: START, label: "Start a new project…" }]);
const spaces = computed(() => [
  ...(data.value.me?.teams ?? []).map((t) => ({ value: t.slug, label: t.name || t.slug })),
  { value: "", label: "Only me" },
]);
const chosenSpace = ref<string>();
const space = computed({
  get: () => chosenSpace.value ?? spaces.value[0]!.value,
  set: (to) => {
    chosenSpace.value = to;
  },
});
const projectName = ref("");
const starting = ref(false);
const startTrouble = ref("");
async function startProject() {
  const title = projectName.value.trim();
  if (!title || starting.value) return;
  starting.value = true;
  startTrouble.value = "";
  try {
    const got = await api<{ project: { id: string } }>(
      "/v1/projects",
      json("POST", { title, description: "", team: space.value }),
    );
    await projectsQ.refetch();
    if (got) chosen.value = got.project.id;
    projectName.value = "";
  } catch (e) {
    startTrouble.value = (e as Error).message;
  } finally {
    starting.value = false;
  }
}

const product = computed(() => {
  if (!isNew.value) return listed.value?.project.id ?? props.project ?? "";
  return forNew.value === START ? "" : forNew.value;
});
const title = computed(
  () =>
    options.value.find((o) => o.value === product.value)?.label ??
    chats.value.find((x) => x.project.id === product.value)?.project.title ??
    "",
);
/** Whether the project has another chat, so this one's name has to tell them apart. */
const another = computed(() =>
  chats.value.some((x) => x.project.id === product.value && x.id !== current.value),
);
const base = computed(() => `/v1/projects/${product.value}/chats/${current.value}`);
const keyOf = (chat: string) => ["website-chat", product.value, chat];
const key = computed(() => keyOf(current.value));
const chatQ = useQuery({
  queryKey: key,
  queryFn: async () => (await api<ChatSetup>(base.value)) as ChatSetup,
  enabled: computed(() => ready.value && Boolean(product.value && current.value)),
  retry: false,
  // Until the script is seen on the website and the domain is live, which happen elsewhere.
  refetchInterval: ({ state: { data } }) =>
    (data?.chat?.site && !data.chat.visited) ||
    (data?.domain?.name && !["live", "stopped"].includes(data.domain.step))
      ? 5000
      : false,
});
const chat = computed(() => chatQ.data.value?.chat ?? null);

const COLORS = [
  { value: "#f6b941", label: "Amber" },
  { value: "#3f55b8", label: "Blue" },
  { value: "#1f7a57", label: "Green" },
  { value: "#b3261e", label: "Red" },
  { value: "#111318", label: "Black" },
];
const copyOf = (look: ChatLook): ChatLook => JSON.parse(JSON.stringify(look));
/** Until the server's own starting look arrives. */
const EMPTY: ChatLook = {
  text: "auto",
  theme: "light",
  header: "solid",
  corners: "rounded",
  side: "right",
  who: "team",
  sound: "on",
  size: "medium",
  label: "",
  logo: "",
  image: "",
  avatar: "",
  rows: [],
};
const blank = () => ({
  // A second chat on a project is named by the person, or customers see two called the same.
  name: another.value ? "" : title.value,
  greeting: "Hello. How can we help?",
  hours: "Monday to Friday",
  site: "",
  color: COLORS[0]!.value,
  look: copyOf(chatQ.data.value?.look ?? EMPTY),
});
const form = ref(blank());
/** The colour as typed: `form.color` follows it only while it is a whole colour. */
const hex = ref(form.value.color);
const parsed = computed(() => {
  const digits = hex.value.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${digits.replace(/./g, "$&$&")}`;
  return /^[0-9a-f]{6}$/.test(digits) ? `#${digits}` : "";
});
watch(parsed, (color) => color && (form.value.color = color));
watch(
  () => form.value.color,
  (color) => color !== parsed.value && (hex.value = color),
);
const custom = computed(() => !COLORS.some((x) => x.value === form.value.color));
/** What is saved, to know whether there is anything to save. */
const saved = computed(() => {
  if (!chat.value) return null;
  const { name, greeting, hours, site, color } = chat.value;
  return { name, greeting, hours, site, color, look: chatQ.data.value!.look };
});
// Filled once for each chat: checking for the first visit must not undo what is being typed.
const filled = ref("");
watch(
  [base, () => chatQ.data.value, title, () => chatsQ.isSuccess.value],
  ([at, got, name, known]) => {
    if (!product.value || !got || !name || !known || filled.value === at) return;
    // Just after moving between chats, what is read can still be the last one's.
    if ((got.chat?.id ?? "new") !== current.value) return;
    filled.value = at;
    form.value = saved.value ? { ...saved.value, look: copyOf(saved.value.look) } : blank();
  },
  { immediate: true },
);
const changed = computed(() => JSON.stringify(form.value) !== JSON.stringify(saved.value));

const busy = ref<"" | "save" | "off" | "secret">("");
const trouble = ref("");
const told = ref("");
const secret = ref("");
const sure = ref<"" | "off" | "secret">("");
/** The name of the chat just turned off, said on the page that follows it. */
const gone = ref("");
watch(base, () => {
  open.value = shown.value = -1;
  trouble.value = told.value = secret.value = sure.value = gone.value = "";
});
function keepSetup({ people, emails, look, guides, documents, chat, domain }: ChatSetup) {
  queryClient.setQueryData(keyOf(chat?.id ?? "new"), {
    people,
    emails,
    look,
    guides,
    documents,
    chat,
    domain,
  });
  return queryClient.invalidateQueries({ queryKey: ["chats"] });
}
async function act(what: "save" | "off" | "secret", run: () => Promise<ChatSetup | null>) {
  if (busy.value) return;
  busy.value = what;
  trouble.value = told.value = "";
  try {
    const got = await run();
    if (got) void keepSetup(got);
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
        look: copyOf(got.look),
      };
    if (got?.chat && isNew.value) {
      // From here on it is this chat, so pressing Save again changes it and never makes another.
      await keepSetup(got);
      await show(got.chat.id, product.value, true);
      await nextTick();
      chosen.value = "";
    }
    told.value = had
      ? "Saved. Customers see it now."
      : "Saved. Share the link, or add the code to your website.";
    return got;
  });
const turnOff = () =>
  act("off", async () => {
    const got = await api<ChatSetup>(base.value, { method: "DELETE" });
    const [was, at] = [chat.value?.name ?? "The chat", key.value];
    if (got) await keepSetup(got);
    chosen.value = "";
    await router.replace({ query: { setup: "chat" } });
    await nextTick();
    queryClient.removeQueries({ queryKey: at });
    gone.value = was;
    return null;
  });
/** One of the project's documents, open where it is read. A new guide is read there before it is shown. */
const guideAt = (doc: string, show = false) => ({
  path: `/hub/projects/${product.value}`,
  query: { tab: "documents", doc, ...(show ? { show: "1" } : {}) },
});
const couldShow = computed(() =>
  (chatQ.data.value?.documents ?? []).map((d) => ({ value: d.id, label: d.name })),
);
const makeSecret = () =>
  act("secret", async () => {
    const got = await api<ChatSetup & { secret: string }>(`${base.value}/secret`, json("POST", {}));
    secret.value = got?.secret ?? "";
    return got;
  });

/** Which picture is on its way up. It is saved with the rest. */
const adding = ref<"" | "logo" | "image" | "avatar">("");
async function addImage(which: "logo" | "image" | "avatar", e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || adding.value) return;
  const at = base.value;
  adding.value = which;
  trouble.value = "";
  try {
    const got = await api<{ id: string }>(`${base.value}/image`, {
      method: "POST",
      headers: { "content-type": file.type },
      body: file,
    });
    if (got && at === base.value) form.value.look[which] = got.id;
  } catch (x) {
    trouble.value = (x as Error).message;
  } finally {
    adding.value = "";
  }
}
/** The choices drawn as chips. */
const PICKS = [
  {
    key: "theme",
    label: "Theme",
    options: [
      ["light", "Light"],
      ["dark", "Dark"],
      ["auto", "Automatic"],
    ],
    note: "Automatic follows each visitor's device.",
  },
  {
    key: "corners",
    label: "Corners",
    options: [
      ["rounded", "Rounded"],
      ["square", "Square"],
    ],
  },
  {
    key: "side",
    label: "Position",
    options: [
      ["right", "Bottom right"],
      ["left", "Bottom left"],
    ],
  },
  {
    key: "size",
    label: "Chat button size",
    options: [
      ["small", "Small"],
      ["medium", "Medium"],
      ["large", "Large"],
    ],
  },
] as const;

const origin = useRequestURL().origin;
const code = computed(
  () => `<script src="${origin}/chat.js" data-id="${chat.value?.id}" async><\/script>`,
);
const opener = computed(() => {
  const topic = chatQ.data.value?.look.rows.find((r) => r.does !== "link")?.title ?? "";
  return `document.querySelector("#contact").addEventListener("click", () => {
  window.WebsiteChat?.open({
    topic: ${JSON.stringify(topic)},
    text: "I have a question about pricing.",
  });
});`;
});
const sign = `// On your server, for the customer who is signed in
const customer = jwt.sign(
  { sub: user.id, name: user.name, email: user.email },
  process.env.CHAT_SECRET,
  { expiresIn: "1d" },
);
// Then add data-customer="\${customer}" to the script`;

// ---- the preview, drawn by the script the website loads
type Widget = {
  icons: Record<string, string>;
  preview(host: HTMLElement, cfg: object, at: number, go: (at: number) => void): void;
};
/** The choice open for editing, and the one whose form the preview shows. -1 is none. */
const open = ref(-1);
const shown = ref(-1);
const list = useTemplateRef<HTMLElement>("list");
/** The preview shows what is being edited: a choice's form, or else the first screen. */
function follow(e: Event) {
  if ((e.target as HTMLElement).closest("[type=submit]")) return;
  shown.value = list.value && e.composedPath().includes(list.value) ? open.value : -1;
}
function go(at: number) {
  shown.value = at;
  if (at >= 0) open.value = at;
}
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
  [widget, stage, form, shown, () => chatQ.data.value],
  () => {
    if (!widget.value || !stage.value) return;
    const cfg = {
      ...form.value,
      name: form.value.name || title.value,
      greeting: form.value.greeting || "…",
      people: form.value.look.who === "business" ? [] : (chatQ.data.value?.people ?? []),
      emails: chatQ.data.value?.emails,
      guides: chatQ.data.value?.guides,
    };
    const talks = form.value.look.rows[shown.value]?.does === "chat";
    widget.value.preview(stage.value, cfg, talks ? shown.value : -1, go);
  },
  { deep: true, flush: "post" },
);
</script>

<template>
  <section class="flex min-w-0 flex-col gap-6 font-ui text-sm" aria-labelledby="chat-h">
    <div class="flex flex-col gap-1">
      <NuxtLink :to="{ query: current && chats.length ? { setup: 'chat' } : { from: 'chat' } }" class="mb-3 inline-flex items-center gap-1 self-start text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />{{ current && chats.length ? "All chats" : "Chat" }}</NuxtLink>
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 id="chat-h" class="m-0 text-h2 font-medium tracking-tight">{{ isNew ? "New chat" : (listed?.name ?? "Chat settings") }}</h1>
        <button v-if="!current && chats.length" type="button" class="btn primary sm" @click="show('new')"><AppIcon name="plus" />New chat</button>
      </div>
      <p class="m-0 text-muted">Customers write from a link or your website. You answer in Chat.</p>
    </div>
    <p v-if="gone" role="status" class="m-0">{{ gone }} is off. Its conversations are still in Chat.</p>

    <template v-if="isNew && projectsQ.isSuccess.value">
      <div v-if="options.length" class="flex max-w-lg flex-col gap-2 font-medium xl:max-w-[min(32rem,calc(100%-30rem))]">Project<AppSelect v-model="forNew" class="w-full" label="Project" placeholder="Choose a project" :options="places" /><span class="font-normal text-muted">Conversations are filed in this project. It can have several chats.</span></div>
      <form v-if="forNew === START" class="flex max-w-lg flex-col gap-4 rounded-3 bg-raised px-5 py-4 shadow-edge" @submit.prevent="startProject">
        <label class="m-0 flex flex-col gap-2 font-medium">New project's name<input v-model="projectName" required maxlength="100" placeholder="Billing app" class="font-normal"></label>
        <div v-if="spaces.length > 1" class="flex flex-col gap-2 font-medium">Who sees it<AppSelect v-model="space" class="w-full" label="Who sees it" :options="spaces" :disabled="starting" /></div>
        <p v-if="startTrouble" role="alert" class="m-0 text-danger">{{ startTrouble }}</p>
        <button type="submit" class="btn primary self-start" :disabled="starting">{{ starting ? "Starting…" : "Start project" }}</button>
      </form>
    </template>
    <p v-else-if="listed && !isNew" class="m-0 flex"><HubProjectChip :project="listed.project" /></p>

    <p v-if="chatsQ.isError.value && !current" role="alert" class="m-0 text-danger">{{ chatsQ.error.value?.message }}</p>
    <HubSkeleton v-else-if="!current && chatsQ.isPending.value" variant="lines" :rows="6" label="Loading your chats" />
    <HubChatList v-else-if="!current" :chats="chats" class="overflow-hidden rounded-3 bg-raised shadow-edge" />
    <p v-if="chatQ.isError.value" role="alert" class="m-0 text-danger">{{ chatQ.error.value?.message }}</p>
    <HubSkeleton v-else-if="product && current && chatQ.isPending.value" variant="lines" :rows="6" label="Loading the website chat" />

    <div v-else-if="product && current" class="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_28rem]">
      <div class="flex max-w-lg flex-col gap-6">
        <form class="flex flex-col gap-5" @submit.prevent="save" @click="follow" @focusin="follow">
          <label class="m-0 flex flex-col gap-2 font-medium">Name customers see<input v-model="form.name" required maxlength="60" :placeholder="another ? `${title} support` : undefined" class="font-normal"><span v-if="isNew && another" class="font-normal text-muted">This project has another chat. Use a name that tells them apart.</span></label>
          <label class="m-0 flex flex-col gap-2 font-medium">Greeting<input v-model="form.greeting" required maxlength="80" class="font-normal"></label>
          <label class="m-0 flex flex-col gap-2 font-medium">When you reply<input v-model="form.hours" maxlength="60" placeholder="Monday to Friday" class="font-normal"><span class="font-normal text-muted">Leave it empty to show no days or hours.</span></label>
          <label class="m-0 flex flex-col gap-2 font-medium">Website<input v-model="form.site" maxlength="200" placeholder="example.com" autocomplete="off" autocapitalize="off" spellcheck="false" class="font-normal"><span class="font-normal text-muted">Where the chat window can run, with its subdomains. Leave it empty if you only share the link.</span></label>

          <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">Who customers see</legend>
            <div class="flex flex-wrap gap-2">
              <label v-for="[value, text] in [['team', 'Team members'], ['business', 'Business name only']]" :key="value" class="chip-pick relative m-0"><input v-model="form.look.who" type="radio" name="who" :value="value">{{ text }}</label>
            </div>
            <p class="m-0 text-muted">{{ form.look.who === "business" ? "Names are hidden in the chat and in its emails. Your team still sees who replied." : "Customers see the first name of whoever replies." }}</p>
            <div v-if="form.look.who === 'business'" class="flex flex-col gap-2">
              <span class="font-medium">Avatar</span>
              <div class="flex flex-wrap items-center gap-3">
                <img v-if="form.look.avatar" :src="`/v1/chat/photos/${form.look.avatar}`" alt="Your avatar" class="size-10 rounded-full border border-line object-cover">
                <label class="btn sm relative" :aria-busy="adding === 'avatar'">{{ adding === "avatar" ? "Uploading…" : form.look.avatar ? "Replace" : "Upload an avatar" }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" :disabled="Boolean(adding)" @change="addImage('avatar', $event)"></label>
                <button v-if="form.look.avatar" type="button" class="btn sm" @click="form.look.avatar = ''">Remove</button>
              </div>
              <span class="text-muted">Shown in a circle beside your replies. Use a square image. Without one, customers see the first letter of the name.</span>
            </div>
          </fieldset>

          <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">Sound when you reply</legend>
            <div class="flex flex-wrap gap-2">
              <label v-for="[value, text] in [['on', 'On'], ['off', 'Off']]" :key="value" class="chip-pick relative m-0"><input v-model="form.look.sound" type="radio" name="sound" :value="value">{{ text }}</label>
            </div>
            <p class="m-0 text-muted">Plays when the customer has closed the chat or is in another tab. Customers can mute it.</p>
          </fieldset>

          <section class="flex flex-col gap-3 border-t border-line pt-6" aria-labelledby="chat-rows">
            <div class="flex flex-col gap-1">
              <h2 id="chat-rows" class="m-0 font-ui text-base font-semibold">What customers can choose</h2>
              <p class="m-0 text-muted">Each one starts a conversation or opens a link. Drag to reorder.</p>
            </div>
            <div ref="list"><HubChatRows v-model="form.look.rows" v-model:open="open" :icons="widget?.icons ?? {}" /></div>
          </section>

          <h2 class="m-0 border-t border-line pt-6 font-ui text-base font-semibold">Appearance</h2>
          <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
            <legend class="mb-3 p-0 font-medium">Colour</legend>
            <div class="flex flex-wrap gap-3">
              <label v-for="x in COLORS" :key="x.value" class="relative m-0 size-11 cursor-pointer">
                <input v-model="form.color" type="radio" name="color" :value="x.value" :aria-label="x.label" class="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0">
                <span aria-hidden="true" class="block size-full rounded-full border-[3px] border-bg shadow-[0_0_0_1px_var(--line-strong)] peer-checked:shadow-[0_0_0_2px_var(--fg)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4" :style="{ background: x.value }" />
              </label>
              <label class="relative m-0 size-11 cursor-pointer">
                <input v-model="form.color" type="color" aria-label="Custom colour" class="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0">
                <span aria-hidden="true" class="block size-full rounded-full border-[3px] border-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4" :class="custom ? 'shadow-[0_0_0_2px_var(--fg)]' : 'shadow-[0_0_0_1px_var(--line-strong)]'" :style="{ background: custom ? form.color : 'conic-gradient(#e5484d, #f6b941, #46a758, #0090ff, #8e4ec6, #e5484d)' }" />
              </label>
              <input v-model="hex" aria-label="Hex colour" @change="hex = parsed || hex" maxlength="7" autocomplete="off" autocapitalize="off" spellcheck="false" class="w-28 font-code" :aria-invalid="!parsed" :aria-describedby="parsed ? undefined : 'chat-hex'">
            </div>
            <p v-if="!parsed" id="chat-hex" role="alert" class="m-0 text-danger">Enter a hex colour, like #0f62fe.</p>
          </fieldset>
          <fieldset class="m-0 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">Text on that colour</legend>
            <div class="flex flex-wrap gap-2">
              <label v-for="[value, text] in [['auto', 'Automatic'], ['white', 'White'], ['black', 'Black']]" :key="value" class="chip-pick relative m-0"><input v-model="form.look.text" type="radio" name="text" :value="value">{{ text }}</label>
            </div>
            <p v-if="form.look.text === 'auto'" class="mt-2 mb-0 text-muted">Automatic uses the one with more contrast.</p>
          </fieldset>
          <div class="flex flex-col gap-2">
            <span class="font-medium">Logo</span>
            <div class="flex flex-wrap items-center gap-3">
              <img v-if="form.look.logo" :src="`/v1/chat/photos/${form.look.logo}`" alt="Your logo" class="h-10 max-w-40 rounded-2 border border-line bg-surface object-contain p-1">
              <label class="btn sm relative" :aria-busy="adding === 'logo'">{{ adding === "logo" ? "Uploading…" : form.look.logo ? "Replace" : "Upload a logo" }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" :disabled="Boolean(adding)" @change="addImage('logo', $event)"></label>
              <button v-if="form.look.logo" type="button" class="btn sm" @click="form.look.logo = ''">Remove</button>
            </div>
            <span class="text-muted">Shown at the top instead of your team's initials. PNG, JPEG, WebP or GIF.</span>
          </div>
          <fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">Header</legend>
            <div class="flex flex-wrap gap-2">
              <label v-for="[value, text] in [['solid', 'Solid colour'], ['gradient', 'Gradient'], ['image', 'Image']]" :key="value" class="chip-pick relative m-0"><input v-model="form.look.header" type="radio" name="header" :value="value">{{ text }}</label>
            </div>
            <div v-if="form.look.header === 'image'" class="flex flex-wrap items-center gap-3">
              <img v-if="form.look.image" :src="`/v1/chat/photos/${form.look.image}`" alt="Your header image" class="h-10 w-20 rounded-2 border border-line object-cover">
              <label class="btn sm relative" :aria-busy="adding === 'image'">{{ adding === "image" ? "Uploading…" : form.look.image ? "Replace" : "Upload an image" }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" :disabled="Boolean(adding)" @change="addImage('image', $event)"></label>
              <span class="text-muted">Darkened so the words stay readable.</span>
            </div>
          </fieldset>
          <fieldset v-for="x in PICKS" :key="x.key" class="m-0 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">{{ x.label }}</legend>
            <div class="flex flex-wrap gap-2">
              <label v-for="[value, text] in x.options" :key="value" class="chip-pick relative m-0"><input v-model="form.look[x.key]" type="radio" :name="x.key" :value="value">{{ text }}</label>
            </div>
            <p v-if="'note' in x && form.look[x.key] === 'auto'" class="mt-2 mb-0 text-muted">{{ x.note }}</p>
          </fieldset>
          <label class="m-0 flex flex-col gap-2 font-medium">Words on the chat button<input v-model="form.look.label" maxlength="24" placeholder="Chat with us" class="font-normal"><span class="font-normal text-muted">Leave it empty to show only the icon.</span></label>

          <div class="sticky bottom-(--dock,0px) z-1 -mx-1 flex flex-col gap-2 border-t border-line bg-bg px-1 py-3">
            <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
            <div class="flex items-center gap-3">
              <button type="submit" class="btn" :class="chat ? '' : 'primary'" :disabled="Boolean(busy || adding) || !changed || !parsed">{{ busy === "save" ? "Saving…" : "Save" }}</button>
              <p v-if="told && (!changed || !chat)" role="status" class="m-0" :class="chat ? 'text-ok' : 'text-muted'">{{ told }}</p>
              <p v-else-if="chat && changed" class="m-0 text-muted">Unsaved changes</p>
            </div>
          </div>
        </form>

        <template v-if="chat">
          <section class="flex flex-col gap-3" aria-labelledby="chat-guides">
            <div class="flex flex-col gap-1">
              <h2 id="chat-guides" class="m-0 font-ui text-base font-semibold">Guides</h2>
              <p class="m-0 text-muted">Documents from {{ title }} that customers can search and read in {{ another ? "this project's chats" : "the chat" }}.</p>
            </div>
            <ul v-if="chatQ.data.value?.guides.length" class="m-0 list-none overflow-hidden rounded-3 bg-raised p-0 shadow-edge">
              <li v-for="g in chatQ.data.value.guides" :key="g.id" class="border-b border-line last:border-b-0">
                <NuxtLink :to="guideAt(g.id)" class="flex min-h-11 items-center gap-3 px-4 py-2 text-fg no-underline hover:bg-surface focus-visible:-outline-offset-2"><span class="min-w-0 grow break-words">{{ g.title }}</span><AppIcon name="reveal" :size="14" class="shrink-0 -rotate-90 text-muted" /></NuxtLink>
              </li>
            </ul>
            <AppSelect v-if="couldShow.length" model-value="" class="w-full" label="Add a guide" placeholder="Add a guide…" :options="couldShow" @update:model-value="router.push(guideAt($event, true))" />
            <NuxtLink v-else-if="!chatQ.data.value?.guides.length" :to="{ path: `/hub/projects/${product}`, query: { tab: 'documents' } }" class="btn sm self-start">Write a document</NuxtLink>
          </section>

          <HubChatLink :key="current" :base="base" :setup="chatQ.data.value!" @saved="keepSetup" />

          <div v-if="chat.site" class="flex flex-col gap-3 rounded-3 bg-raised px-5 py-4 shadow-edge">
            <div class="flex flex-col gap-1">
              <h2 class="m-0 font-ui text-base font-semibold">Add the chat to your website</h2>
              <p class="m-0 text-muted">Paste this before <code class="font-code text-xs">&lt;/body&gt;</code> {{ another ? "on the pages where this chat should open. A page can show one chat." : "on every page." }}</p>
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
            <p v-if="chatQ.data.value?.emails === 'on'" class="m-0 text-muted">A customer who gave an email address and leaves before you reply gets your reply by email. They can reply to the email or open the conversation again.</p>
            <p v-else class="m-0 text-muted">Off until you or a team owner confirms their email address. Then a customer who gave an email address and leaves before you reply gets your reply by email.</p>
          </div>

          <details class="rounded-3 px-5 py-4 shadow-edge">
            <summary class="cursor-pointer rounded-1 font-medium focus-visible:outline-offset-4">Open the chat from your own button <span class="font-normal text-muted">Optional, for developers</span></summary>
            <div class="mt-3 flex flex-col gap-3">
              <p class="m-0">Opens the chat on a topic with the message filled in. Nothing is sent until the customer presses Send. Both <code>topic</code> and <code>text</code> are optional.</p>
              <pre class="m-0 rounded-2 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed break-words whitespace-pre-wrap"><code>{{ opener }}</code></pre>
            </div>
          </details>

          <details class="rounded-3 px-5 py-4 shadow-edge" :open="Boolean(secret)">
            <summary class="cursor-pointer rounded-1 font-medium focus-visible:outline-offset-4">Recognise signed-in customers <span class="font-normal text-muted">Optional, for developers</span></summary>
            <div class="mt-3 flex flex-col gap-3">
              <p class="m-0">Only for websites where customers have accounts. If yours has none, skip this.</p>
              <ul class="m-0 flex flex-col gap-1 ps-5 text-muted">
                <li>You see each customer's name and email.</li>
                <li>They see their conversations on every device.</li>
                <li>Nobody can write to you under someone else's name.</li>
              </ul>
              <p class="m-0 text-muted">Your server signs a JWT (HS256) with the signing secret to say who is signed in.</p>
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
              <pre class="m-0 rounded-2 border border-line bg-field px-4 py-3 font-code text-xs leading-relaxed break-words whitespace-pre-wrap"><code>{{ sign }}</code></pre>
            </div>
          </details>

          <div class="flex flex-wrap items-center gap-3">
            <template v-if="sure === 'off'">
              <p class="m-0 min-w-0 grow basis-64" role="alert">Turn off the chat? Its link and the window on your website stop working, and customers can't open their conversations there. A new chat gets a new link and code.</p>
              <button class="btn sm outline danger" type="button" :disabled="Boolean(busy)" @click="turnOff">Turn off</button>
              <button class="btn sm" type="button" @click="sure = ''">Keep it</button>
            </template>
            <button v-else class="btn sm" type="button" @click="sure = 'off'">Turn off the chat…</button>
          </div>
        </template>
      </div>

      <div class="rounded-3 bg-surface p-6 max-xl:p-3 lg:sticky lg:top-6">
        <div ref="stage" role="group" aria-label="Preview of the chat on your website" class="min-h-[28rem]" />
      </div>
    </div>
  </section>
</template>
