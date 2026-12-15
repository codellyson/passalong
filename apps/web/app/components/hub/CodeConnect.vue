<!--
  Code: a team's GitHub and GitLab, connected (apps/api/src/connect.ts). Its pull and merge
  requests then link to the work they name, a hand-in waits In review while one is open, the merge
  finishes the work, and a red default branch becomes work. Linear's integration, as people know it.

  GitHub is one button: GitHub's install page picks the org and repos, and "Change repos" goes back
  there. GitLab is one button for gitlab.com (sign in, then pick projects here) and, beside it, a
  self-managed server by its address and an access token. With a team in view, only its owners
  connect or disconnect; with none, the connection is the person's own space's. A GitHub account
  connects to one place; connecting it again says where it is.
-->
<script setup lang="ts">
interface Connection {
  id: string;
  provider: "github" | "gitlab";
  host: string;
  token: boolean;
  name: string;
  team: string;
  manage: boolean;
  selection: string;
  manage_url: string;
  repos: number;
  comments: boolean;
}
interface Project {
  id: string;
  path: string;
  on: boolean;
}

const { api, json, data, scope } = useHub();
const route = useRoute();
const router = useRouter();

const state = ref<{
  github: boolean;
  gitlab: boolean;
  gitlab_com: boolean;
  connections: Connection[];
} | null>(null);
const problem = ref("");
const busy = ref("");
/** What came back from GitHub or GitLab, said once and then cleared from the address. */
const back = ref<{ ok: boolean; text: string } | null>(null);

/** The team in view; none is the person's own space, whose work stays theirs. */
const team = computed(() => data.value.team?.slug || "");
const teams = computed(() => data.value.me?.teams ?? []);
/** The picker on this page: the same choice the Work page's title makes. */
const chosen = computed({
  get: () => (teams.value.some((t) => t.slug === scope.value) ? scope.value : ""),
  set: (slug) => {
    scope.value = slug || "all";
  },
});
const place = computed(() => data.value.team?.name || "your own space");
const mine = computed(() => (state.value?.connections ?? []).filter((k) => k.team === team.value));
const github = computed(() => mine.value.filter((k) => k.provider === "github"));
const gitlab = computed(() => mine.value.filter((k) => k.provider === "gitlab"));
/** GitLab connected to the person's own space while a team is in view: it can move to the team. */
const ownGitlab = computed(() =>
  team.value
    ? (state.value?.connections ?? []).filter((k) => k.provider === "gitlab" && !k.team)
    : [],
);
/** Where it can go: the team in view, or from the person's own space any team they own. */
const moveTo = computed(() =>
  teams.value.filter((t) => t.role === "owner" && (!team.value || t.slug === team.value)),
);
const move = (k: Connection, to: string) =>
  run(`move:${k.id}:${to}`, async () => {
    await api(`/v1/code/${k.id}`, json("PATCH", { team: to }));
    scope.value = to;
    await load();
  });
const where = (k: Connection) =>
  (k.host && k.host !== "https://gitlab.com" ? ` on ${k.host.replace(/^https:\/\//, "")}` : "") +
  (k.token ? " · with an access token" : "");

async function load() {
  state.value = await api("/v1/code");
}
const retry = () => {
  problem.value = "";
  load().catch((e) => (problem.value = (e as Error).message));
};

onMounted(async () => {
  const q = route.query;
  if (q.connected === "github") back.value = { ok: true, text: "GitHub is connected." };
  if (q.connected === "gitlab")
    back.value = { ok: true, text: "GitLab is connected. Pick the projects to watch." };
  if (q.problem === "github")
    back.value = {
      ok: false,
      text: "GitHub didn't confirm the connection. Try Connect GitHub again.",
    };
  if (q.taken === "github")
    taken.value = [q.at ?? []].flat().map((v) => {
      const [name = "", place = ""] = String(v).split("|");
      return { name, place };
    });
  if (q.problem === "gitlab")
    back.value = {
      ok: false,
      text: "GitLab didn't confirm the connection. Try Connect GitLab again.",
    };
  const pick = typeof q.pick === "string" ? q.pick : "";
  if (q.connected || q.problem || q.pick || q.taken)
    void router.replace({
      query: {
        ...q,
        connected: undefined,
        problem: undefined,
        pick: undefined,
        taken: undefined,
        at: undefined,
      },
    });
  retry();
  if (pick) void openProjects(pick);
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

/** Back from GitHub with every account the person can see already connected somewhere: where. */
const taken = ref<{ name: string; place: string }[] | null>(null);

/** Off to GitHub or GitLab; the server says where, with the team in its one-time state. */
const connect = (provider: "github" | "gitlab", install = false) =>
  run(install ? "install" : provider, async () => {
    const r = await api<{ url: string }>(
      `/v1/code/${provider}/start`,
      json("POST", { team: team.value, install }),
    );
    if (r?.url) window.location.href = r.url;
  });

// ---- self-managed GitLab ------------------------------------------------------------------------
const own = ref(false);
const host = ref("");
const token = ref("");
const connectOwn = () =>
  run("own", async () => {
    const r = await api<{ id: string }>(
      "/v1/code/gitlab/token",
      json("POST", { team: team.value, host: host.value, token: token.value }),
    );
    token.value = "";
    own.value = false;
    await load();
    if (r?.id) await openProjects(r.id);
  });

// ---- picking GitLab projects ----------------------------------------------------------------------
const picking = ref("");
const projects = ref<Project[] | null>(null);
const search = ref("");
const loadingProjects = ref(false);
const failed = ref<string[]>([]);
/** GitLab not answering the list: said in the picker, with Try again, never an endless skeleton. */
const pickProblem = ref("");
let asked = 0;

async function fetchProjects() {
  const ask = ++asked;
  loadingProjects.value = true;
  pickProblem.value = "";
  try {
    const r = await api<{ projects: Project[] }>(
      `/v1/code/${picking.value}/projects?search=${encodeURIComponent(search.value.trim())}`,
    );
    // A slower answer to an older search never replaces a newer one.
    if (ask !== asked) return;
    const ticked = new Map((projects.value ?? []).map((p) => [p.id, p.on]));
    projects.value = (r?.projects ?? []).map((p) => ({ ...p, on: ticked.get(p.id) ?? p.on }));
  } catch (e) {
    if (ask === asked) pickProblem.value = (e as Error).message;
  } finally {
    if (ask === asked) loadingProjects.value = false;
  }
}
async function openProjects(id: string) {
  picking.value = id;
  projects.value = null;
  search.value = "";
  failed.value = [];
  await fetchProjects();
}
let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(search, () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(fetchProjects, 300);
});
const saveProjects = () =>
  run("projects", async () => {
    const r = await api<{ ok: boolean; failed: string[] }>(
      `/v1/code/${picking.value}/projects`,
      json("PUT", {
        projects: (projects.value ?? []).filter((p) => p.on).map(({ id, path }) => ({ id, path })),
      }),
    );
    failed.value = r?.failed ?? [];
    await load();
    if (!failed.value.length) picking.value = "";
  });

// ---- disconnecting -------------------------------------------------------------------------------
/** Asked in place first: it stops work moving from that code. */
const confirming = ref("");
const uninstall = ref("");
/** Passalong's one comment on each linked pull or merge request, per connection. */
const setComments = (k: Connection, on: boolean) =>
  run(`comments:${k.id}`, async () => {
    await api(`/v1/code/${k.id}`, json("PATCH", { comments: on }));
    k.comments = on;
  });
const disconnect = (k: Connection) =>
  run(`off:${k.id}`, async () => {
    const r = await api<{ uninstall: string }>(`/v1/code/${k.id}`, { method: "DELETE" });
    confirming.value = "";
    if (picking.value === k.id) picking.value = "";
    uninstall.value = r?.uninstall ?? "";
    await load();
  });
</script>

<template>
  <HubSettingsSection
    id="code"
    title="Code"
    blurb="Connect where your code lives. Pull and merge requests that name a piece of work show on it and start it. Say Fixes and the work's id, or use its branch name, and the merge moves it to Done. A build that fails on the default branch becomes work."
  >
    <div v-if="problem && !state" role="alert" class="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
      <p class="m-0 min-w-0 grow font-ui text-sm text-danger">Code connections didn't load. {{ problem }}</p>
      <button class="btn outline danger sm" type="button" @click="retry">Try again</button>
    </div>
    <HubSkeleton v-else-if="!state" variant="lines" :rows="2" label="Loading code connections" />
    <template v-else>
      <p class="m-0 my-3 flex flex-wrap items-center gap-2 font-ui text-sm text-muted">
        <template v-if="teams.length">
          <label for="code-for">Connecting for</label>
          <select id="code-for" v-model="chosen" class="!w-auto" :disabled="Boolean(busy)">
            <option value="">Your own space</option>
            <option v-for="t in teams" :key="t.slug" :value="t.slug">{{ t.name || t.slug }}</option>
          </select>
        </template>
        <span>{{ team ? "Its work goes on the team's board." : "Its work stays yours." }}</span>
      </p>
      <p v-if="back" class="m-0 mt-3 font-ui text-sm" :class="back.ok ? 'text-ok' : 'text-danger'" role="status">{{ back.text }}</p>
      <p v-if="problem && !own" class="m-0 mt-3 font-ui text-sm text-danger" role="alert">{{ problem }}</p>

      <HubSettingRow label="GitHub" hint="Pull requests and failed Actions runs.">
        <div class="flex flex-col gap-3 font-ui text-sm">
          <div v-for="k in github" :key="k.id" class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <AppMark name="github" :size="16" />
            <span class="min-w-0"><b class="font-medium">{{ k.name }}</b> <span class="text-muted">· {{ k.selection === "all" ? "all repositories" : "selected repositories" }}</span></span>
            <span class="ml-auto flex flex-wrap gap-2">
              <a v-if="k.manage && k.manage_url" class="btn sm" :href="k.manage_url" target="_blank" rel="noopener">Change repos</a>
              <template v-if="k.manage">
                <button v-if="confirming !== k.id" class="btn sm" type="button" :disabled="Boolean(busy)" @click="confirming = k.id">Disconnect</button>
                <template v-else>
                  <button class="btn danger sm" type="button" :disabled="Boolean(busy)" @click="disconnect(k)">{{ busy === `off:${k.id}` ? "Disconnecting…" : "Disconnect GitHub" }}</button>
                  <button class="btn sm" type="button" :disabled="Boolean(busy)" @click="confirming = ''">Keep it</button>
                </template>
              </template>
            </span>
          </div>
          <label v-if="k.manage" class="flex items-start gap-2">
            <input type="checkbox" class="mt-1" :checked="k.comments" :disabled="Boolean(busy)" @change="setComments(k, ($event.target as HTMLInputElement).checked)" />
            <span>
              Comment on pull requests
              <span class="block text-xs text-muted">One comment on each pull request linked to work, saying where the work stands.</span>
            </span>
          </label>
          </div>
          <p v-if="uninstall" class="m-0 text-muted">
            Disconnected. The app is still installed on GitHub: <a :href="uninstall" target="_blank" rel="noopener">uninstall it there</a> to stop GitHub sending events.
          </p>
          <!-- Each GitHub account connects to one place: shown like a connection, where it is. -->
          <div v-for="k in taken ?? []" :key="k.name" class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <AppMark name="github" :size="16" />
            <span class="min-w-0"><b class="font-medium">{{ k.name }}</b> <span class="text-muted">· connected to {{ k.place }}</span></span>
          </div>
          <p v-if="taken" class="m-0 text-muted">
            A GitHub account connects to one place. Disconnect it {{ taken.length === 1 ? `in ${taken[0]!.place}` : "where it is" }} to move it here, or install on another account.
          </p>
          <div>
            <button v-if="taken" class="btn sm primary" type="button" :disabled="Boolean(busy)" @click="connect('github', true)">
              <AppMark name="github" :size="14" />{{ busy === "install" ? "Opening GitHub…" : "Install on another account" }}
            </button>
            <button v-else class="btn sm" :class="github.length ? '' : 'primary'" type="button" :disabled="!state.github || Boolean(busy)" @click="connect('github')">
              <AppMark name="github" :size="14" />{{ busy === "github" ? "Opening GitHub…" : github.length ? "Connect another GitHub org" : "Connect GitHub" }}
            </button>
            <p v-if="!state.github" class="m-0 mt-2 text-muted">GitHub isn't set up on this server yet.</p>
          </div>
        </div>
      </HubSettingRow>

      <HubSettingRow label="GitLab" hint="Merge requests and failed pipelines, on gitlab.com or your own server.">
        <div class="flex flex-col gap-3 font-ui text-sm">
          <div v-for="k in gitlab" :key="k.id" class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <AppMark name="gitlab" :size="16" />
              <span class="min-w-0"><b class="font-medium">{{ k.name }}</b><span class="text-muted">{{ where(k) }} · {{ k.repos === 1 ? "1 project" : `${k.repos} projects` }}</span></span>
              <span v-if="k.manage" class="ml-auto flex flex-wrap gap-2">
                <template v-if="!team">
                  <button v-for="t in moveTo" :key="t.slug" class="btn sm" type="button" :disabled="Boolean(busy)" @click="move(k, t.slug)">{{ busy === `move:${k.id}:${t.slug}` ? "Moving…" : `Move to ${t.name || t.slug}` }}</button>
                </template>
                <button class="btn sm" type="button" :disabled="Boolean(busy)" @click="picking === k.id ? (picking = '') : openProjects(k.id)">{{ picking === k.id ? "Close" : "Choose projects" }}</button>
                <button v-if="confirming !== k.id" class="btn sm" type="button" :disabled="Boolean(busy)" @click="confirming = k.id">Disconnect</button>
                <template v-else>
                  <button class="btn danger sm" type="button" :disabled="Boolean(busy)" @click="disconnect(k)">{{ busy === `off:${k.id}` ? "Disconnecting…" : "Disconnect GitLab" }}</button>
                  <button class="btn sm" type="button" :disabled="Boolean(busy)" @click="confirming = ''">Keep it</button>
                </template>
              </span>
            </div>
            <label v-if="k.manage" class="flex items-start gap-2">
              <input type="checkbox" class="mt-1" :checked="k.comments" :disabled="Boolean(busy)" @change="setComments(k, ($event.target as HTMLInputElement).checked)" />
              <span>
                Comment on merge requests
                <span class="block text-xs text-muted">One comment on each merge request linked to work, written as {{ k.name }}, saying where the work stands.</span>
              </span>
            </label>

            <!-- The projects to watch: a webhook goes on each one ticked, and comes off each one unticked. -->
            <div v-if="picking === k.id" class="flex flex-col gap-3 rounded-2 bg-field p-4">
              <input v-model="search" class="max-w-[24rem]" type="search" placeholder="Search projects" aria-label="Search projects" />
              <div v-if="pickProblem" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2">
                <p class="m-0 min-w-0 grow text-danger">{{ pickProblem }}</p>
                <button class="btn outline danger sm" type="button" :disabled="loadingProjects" @click="fetchProjects">{{ loadingProjects ? "Trying…" : "Try again" }}</button>
              </div>
              <HubSkeleton v-else-if="!projects" variant="lines" :rows="3" label="Loading projects" />
              <p v-else-if="!projects.length" class="m-0 text-muted">
                {{ loadingProjects ? "Searching…" : "No projects you maintain match. You need Maintainer or Owner on a project to watch it." }}
              </p>
              <ul v-else class="m-0 flex max-h-72 list-none flex-col gap-1 overflow-y-auto p-0" :aria-busy="loadingProjects">
                <li v-for="p in projects" :key="p.id">
                  <label class="flex items-center gap-2"><input v-model="p.on" type="checkbox" :disabled="busy === 'projects'" />{{ p.path }}</label>
                </li>
              </ul>
              <p v-if="failed.length" class="m-0 text-danger" role="alert">
                GitLab refused a webhook on {{ failed.join(", ") }}. You need Maintainer on those projects.
              </p>
              <div class="flex gap-2">
                <button class="btn primary sm" type="button" :disabled="!projects || Boolean(busy)" @click="saveProjects">{{ busy === "projects" ? "Saving…" : "Save projects" }}</button>
              </div>
            </div>
          </div>

          <!-- Connected, but to the person's own space: said here, or the team looks unconnected. -->
          <div v-for="k in ownGitlab" :key="k.id" class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <AppMark name="gitlab" :size="16" />
              <span class="min-w-0"><b class="font-medium">{{ k.name }}</b><span class="text-muted">{{ where(k) }} · {{ k.repos === 1 ? "1 project" : `${k.repos} projects` }} · connected to your own space</span></span>
              <span class="ml-auto flex flex-wrap gap-2">
                <button v-for="t in moveTo" :key="t.slug" class="btn primary sm" type="button" :disabled="Boolean(busy)" @click="move(k, t.slug)">{{ busy === `move:${k.id}:${t.slug}` ? "Moving…" : `Move to ${t.name || t.slug}` }}</button>
              </span>
            </div>
            <p v-if="moveTo.length" class="m-0 text-xs text-muted">Its projects and webhooks stay as they are. Failed pipelines then go on {{ place }}'s board, and its owners can choose projects or disconnect it.</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button class="btn sm" :class="gitlab.length || ownGitlab.length ? '' : 'primary'" type="button" :disabled="!state.gitlab_com || Boolean(busy)" @click="connect('gitlab')">
              <AppMark name="gitlab" :size="14" />{{ busy === "gitlab" ? "Opening GitLab…" : gitlab.length || ownGitlab.length ? "Connect another GitLab" : "Connect GitLab" }}
            </button>
            <button class="btn sm" type="button" :disabled="!state.gitlab || Boolean(busy)" :aria-expanded="own" @click="own = !own; problem = ''">Self-managed GitLab…</button>
          </div>
          <p v-if="!state.gitlab" class="m-0 text-muted">GitLab isn't set up on this server yet.</p>
          <p v-else-if="!state.gitlab_com" class="m-0 text-muted">Signing in to gitlab.com isn't set up on this server yet. A self-managed GitLab connects with a token.</p>

          <form v-if="own" class="flex max-w-[32rem] flex-col gap-3 rounded-2 bg-field p-4" @submit.prevent="connectOwn">
            <label class="flex flex-col gap-1">Your GitLab's address<input v-model="host" required placeholder="https://gitlab.example.com" autocomplete="url" /></label>
            <label class="flex flex-col gap-1">
              Access token
              <input v-model="token" required type="password" autocomplete="off" placeholder="glpat-…" />
              <span class="text-xs text-muted">A personal or group access token with the <code>api</code> scope, from a Maintainer of the projects. Passalong keeps it encrypted and uses it only to add and remove its webhooks.</span>
            </label>
            <p v-if="problem" class="m-0 text-danger" role="alert">{{ problem }}</p>
            <div class="flex gap-2">
              <button class="btn primary sm" type="submit" :disabled="Boolean(busy)">{{ busy === "own" ? "Checking…" : "Connect" }}</button>
              <button class="btn sm" type="button" :disabled="Boolean(busy)" @click="own = false; problem = ''">Cancel</button>
            </div>
          </form>
        </div>
      </HubSettingRow>

      <p class="m-0 mt-3 max-w-[44rem] font-ui text-sm text-muted">
        Can't install apps on your org? Paste the webhook URL from <b class="font-medium text-fg">Your own code</b> below into the repo's webhooks instead, with pull or merge request, pipeline and push events ticked.
      </p>
    </template>
  </HubSettingsSection>
</template>
