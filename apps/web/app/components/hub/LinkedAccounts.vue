<!--
  Settings → Account → Linked accounts (CODE-NEXT.md B): the person's own GitHub and GitLab, so a
  pull request they open, or a review they leave, is credited to them and can move their work.
  GitHub and gitlab.com link by signing in there; a self-managed GitLab by typing the username,
  checked to exist through a team's connection to that server.
-->
<script setup lang="ts">
interface Identity {
  id: string;
  provider: "github" | "gitlab";
  host: string;
  login: string;
  verified: boolean;
}

const { api, json } = useHub();
const route = useRoute();
const router = useRouter();

const state = ref<{
  github: boolean;
  gitlab_com: boolean;
  hosts: string[];
  identities: Identity[];
} | null>(null);
const problem = ref("");
const busy = ref("");
const back = ref<{ ok: boolean; text: string } | null>(null);

const load = async () => {
  state.value = await api("/v1/me/identities");
};
const retry = () => {
  problem.value = "";
  load().catch((e) => (problem.value = (e as Error).message));
};

onMounted(() => {
  const q = route.query;
  const moved = q.moved
    ? " It was linked to another Passalong account before; it is linked to this one now."
    : "";
  if (q.linked === "github") back.value = { ok: true, text: `GitHub is linked.${moved}` };
  if (q.linked === "gitlab") back.value = { ok: true, text: `GitLab is linked.${moved}` };
  if (q.problem === "github" || q.problem === "gitlab")
    back.value = {
      ok: false,
      text: `${q.problem === "github" ? "GitHub" : "GitLab"} didn't confirm who you are. Try again.`,
    };
  if (q.linked || q.problem || q.moved)
    void router.replace({
      query: { ...q, linked: undefined, problem: undefined, moved: undefined },
    });
  retry();
});

async function run(what: string, fn: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = what;
  problem.value = "";
  try {
    await fn();
  } catch (e) {
    problem.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}

const start = (provider: "github" | "gitlab") =>
  run(provider, async () => {
    const r = await api<{ url: string }>(`/v1/me/identities/${provider}/start`, json("POST", {}));
    if (r?.url) window.location.href = r.url;
  });

const github = computed(() => state.value?.identities.filter((i) => i.provider === "github") ?? []);
const gitlab = computed(() => state.value?.identities.filter((i) => i.provider === "gitlab") ?? []);
const where = (i: Identity) =>
  i.host && i.host !== "https://gitlab.com" ? ` on ${i.host.replace(/^https:\/\//, "")}` : "";

const typing = ref(false);
const host = ref("");
const username = ref("");
watch(
  () => state.value?.hosts,
  (hosts) => {
    if (hosts?.length && !host.value) host.value = hosts[0]!;
  },
);
const typed = () =>
  run("typed", async () => {
    await api("/v1/me/identities", json("POST", { host: host.value, username: username.value }));
    typing.value = false;
    username.value = "";
    await load();
  });

const unlink = (i: Identity) =>
  run(`off:${i.id}`, async () => {
    await api(`/v1/me/identities/${i.id}`, { method: "DELETE" });
    await load();
  });
</script>

<template>
  <HubSettingsSection
    id="linked"
    title="Linked accounts"
    blurb="Your own GitHub and GitLab. A pull or merge request you open on work, or a review you leave, is credited to you and moves the work, as it would in Linear."
  >
    <div v-if="problem && !state" role="alert" class="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
      <p class="m-0 min-w-0 grow font-ui text-sm text-danger">Linked accounts didn't load. {{ problem }}</p>
      <button class="btn outline danger sm" type="button" @click="retry">Try again</button>
    </div>
    <HubSkeleton v-else-if="!state" variant="lines" :rows="2" label="Loading linked accounts" />
    <template v-else>
      <p v-if="back" class="m-0 mt-3 font-ui text-sm" :class="back.ok ? 'text-ok' : 'text-danger'" role="status">{{ back.text }}</p>
      <p v-if="problem" class="m-0 mt-3 font-ui text-sm text-danger" role="alert">{{ problem }}</p>

      <HubSettingRow label="GitHub">
        <div class="flex flex-col gap-3 font-ui text-sm">
          <div v-for="i in github" :key="i.id" class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <AppMark name="github" :size="16" />
            <b class="font-medium">{{ i.login }}</b>
            <button class="btn sm ml-auto" type="button" :disabled="Boolean(busy)" @click="unlink(i)">{{ busy === `off:${i.id}` ? "Unlinking…" : "Unlink" }}</button>
          </div>
          <div v-if="!github.length">
            <button class="btn sm" type="button" :disabled="!state.github || Boolean(busy)" @click="start('github')">
              <AppMark name="github" :size="14" />{{ busy === "github" ? "Opening GitHub…" : "Link GitHub" }}
            </button>
            <p v-if="!state.github" class="m-0 mt-2 text-muted">GitHub isn't set up on this server yet.</p>
          </div>
        </div>
      </HubSettingRow>

      <HubSettingRow label="GitLab" hint="gitlab.com by signing in; your own server by your username there.">
        <div class="flex flex-col gap-3 font-ui text-sm">
          <div v-for="i in gitlab" :key="i.id" class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <AppMark name="gitlab" :size="16" />
            <span class="min-w-0"><b class="font-medium">{{ i.login }}</b><span class="text-muted">{{ where(i) }}{{ i.verified ? "" : " · typed, not signed in" }}</span></span>
            <button class="btn sm ml-auto" type="button" :disabled="Boolean(busy)" @click="unlink(i)">{{ busy === `off:${i.id}` ? "Unlinking…" : "Unlink" }}</button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-if="state.gitlab_com && !gitlab.some((i) => i.host === 'https://gitlab.com')" class="btn sm" type="button" :disabled="Boolean(busy)" @click="start('gitlab')">
              <AppMark name="gitlab" :size="14" />{{ busy === "gitlab" ? "Opening GitLab…" : "Link gitlab.com" }}
            </button>
            <button v-if="state.hosts.length && !typing" class="btn sm" type="button" :disabled="Boolean(busy)" @click="typing = true">Link your own GitLab…</button>
          </div>
          <p v-if="!state.gitlab_com && !state.hosts.length && !gitlab.length" class="m-0 text-muted">No GitLab is set up here yet: connect one in Settings → Integrations first.</p>
          <form v-if="typing" class="flex flex-col gap-3 rounded-2 bg-field p-4" @submit.prevent="typed">
            <div class="flex flex-col gap-2">
              <span>Server</span>
              <AppSelect v-model="host" class="w-full max-w-[24rem]" label="Server" :options="state.hosts.map((h) => ({ value: h, label: h.replace(/^https:\/\//, '') }))" :disabled="Boolean(busy)" :short-at="40" />
            </div>
            <label class="flex flex-col gap-2">
              Your username there
              <input v-model="username" placeholder="mark-taylor" class="max-w-[24rem]" autocomplete="off" required />
            </label>
            <div class="flex gap-2">
              <button class="btn primary" type="submit" :disabled="Boolean(busy) || !username.trim()">{{ busy === "typed" ? "Linking…" : "Link" }}</button>
              <button class="btn" type="button" :disabled="Boolean(busy)" @click="typing = false; problem = ''">Cancel</button>
            </div>
          </form>
        </div>
      </HubSettingRow>
    </template>
  </HubSettingsSection>
</template>
