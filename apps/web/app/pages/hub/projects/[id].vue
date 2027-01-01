<!--
  One project (`/v1/jobs/:id`, docs/APPS.md): what done means, how far it has got, its work, and Finish. Finish
  asks first when work is still open, and never changes that work.

  Until 2026-12-31 this address was an app's, and links to one are in old emails: the server says so
  and the page goes there with the rest of the address kept.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import type { Work } from "~/types/hub";
import type { JobWhole } from "~/types/job";
import { age } from "~/utils/projects";

const route = useRoute();
const id = computed(() => String(route.params.id));
const { api, json, ready, data, need } = useHub();
need("work");
const queryClient = useQueryClient();

const {
  data: got,
  error,
  isPending,
  refetch,
} = useQuery({
  queryKey: computed(() => hubKeys.job(id.value)),
  queryFn: () => api<JobWhole | { app: string }>(`/v1/jobs/${encodeURIComponent(id.value)}`),
  enabled: ready,
});
const whole = computed(() => (got.value && "project" in got.value ? got.value : null));
watch(
  got,
  (g) => {
    if (g && "app" in g)
      navigateTo({ path: `/hub/apps/${g.app}`, query: route.query }, { replace: true });
  },
  { immediate: true },
);
const j = computed(() => whole.value?.project);
usePage({
  title: "Project · Passalong",
  description: "One project: what done means, its work and how far it has got.",
  noindex: true,
});
useHead({
  title: computed(() => `${j.value?.title || "Project"} · Passalong`),
});

const busy = ref(false);
const problem = ref("");
/** Send a change and show what the server says now. False when refused, with why in `problem`. */
async function change(path: string, init: RequestInit): Promise<boolean> {
  busy.value = true;
  problem.value = "";
  try {
    const now = await api<JobWhole>(`/v1/jobs/${id.value}${path}`, init);
    if (now && "project" in now) queryClient.setQueryData(hubKeys.job(id.value), now);
    void queryClient.invalidateQueries({ queryKey: hubKeys.jobs });
    void queryClient.invalidateQueries({ queryKey: hubKeys.allWork });
    return true;
  } catch (err) {
    problem.value = (err as Error).message;
    return false;
  } finally {
    busy.value = false;
  }
}

const renaming = ref(false);
const rename = (title: string) => change("", json("PATCH", { title }));
const describing = ref(false);
async function describe(form: HTMLFormElement) {
  if (await change("", json("PATCH", { done_means: field(form, "means") })))
    describing.value = false;
}

const left = computed(() => (j.value ? j.value.work - j.value.done : 0));
/** Finish pressed while work is open: say how much and ask, in place. */
const asking = ref(false);
async function finish(anyway: boolean) {
  if (left.value && !anyway) {
    asking.value = true;
    return;
  }
  if (await change("/finish", json("POST", { anyway }))) asking.value = false;
}
const reopen = () => change("/reopen", { method: "POST" });

const more = ref(false);
const deleting = ref(false);
async function remove() {
  const title = j.value?.title ?? "";
  busy.value = true;
  problem.value = "";
  try {
    await api(`/v1/jobs/${id.value}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: hubKeys.jobs });
    void queryClient.invalidateQueries({ queryKey: hubKeys.allWork });
    await navigateTo({ path: "/hub/projects", query: { deleted: title } });
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}

const keptWords = computed(() => {
  const { documents = 0, files = 0 } = j.value?.kept ?? {};
  return [
    documents ? `${documents} document${documents === 1 ? "" : "s"}` : "",
    files ? `${files} file${files === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
});

const nameOf = useColumnNames();
const now = ref(Date.now());
const open = computed(() => (whole.value?.cards ?? []).filter((g) => g.status !== "done"));
const done = computed(() => (whole.value?.cards ?? []).filter((g) => g.status === "done"));
const showDone = ref(false);
const withWhom = (g: Work) => {
  const h = g.held_by?.[0];
  if (h) return h.you ? (h.agent ? "Your agent" : "You") : h.agent ? `${h.name}'s agent` : h.name;
  return g.to_name || (g.to ? `@${g.to}` : g.to_group_name || "");
};
const stands = (g: Work) => {
  const health = g.held_by?.[0]?.health;
  if (health === "asking") return "Waiting on a person";
  if (health === "quiet") return "Went quiet";
  return nameOf(g.team, g.stage ?? "todo");
};

/** Work already on the board that could go in: open, in the same space, and in no project. */
const adding = ref(false);
const choice = ref("");
const addable = computed(() =>
  data.value.work
    .filter(
      (g) =>
        g.status !== "done" &&
        !g.job &&
        (g.team || "") === (j.value?.team ?? "") &&
        (g.team || g.mine),
    )
    .map((g) => ({ value: g.id, label: g.title || "Untitled" })),
);
async function add() {
  if (choice.value && (await change("/work", json("POST", { work: choice.value }))))
    choice.value = "";
}
const takeOut = (g: Work) => change(`/work/${g.id}`, { method: "DELETE" });
const day = (at: string) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const cols = "@2xl:grid-cols-[minmax(0,1fr)_9rem_9rem_3rem_4.5rem]";
</script>

<template>
  <HubShell>
    <article v-if="j" class="@container flex min-w-0 flex-col gap-8">
      <div class="flex flex-col gap-3">
        <NuxtLink to="/hub/projects" class="self-start font-ui text-sm text-muted no-underline hover:text-fg">Projects</NuxtLink>
        <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div class="min-w-0 grow basis-80">
            <h1 class="m-0 text-h2 font-medium tracking-tight break-words">
              <HubTitleEdit v-if="renaming" :text="j.title" label="Project name" :max="100" :save="rename" @done="renaming = false" />
              <template v-else>{{ j.title }}</template>
            </h1>
            <p class="m-0 mt-1 font-ui text-sm text-muted">
              {{ j.team_name || "Only you" }}<template v-if="j.finished"> · Finished {{ day(j.finished) }}</template>
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button v-if="j.finished" type="button" class="btn sm" :disabled="busy" @click="reopen">Reopen</button>
            <button v-else type="button" class="btn sm" :class="j.work && !left ? 'primary' : ''" :disabled="busy" @click="finish(false)">Finish</button>
            <HubPopMenu v-model:open="more" label="More for this project" @update:open="deleting = false">
              <template #button><AppIcon name="more" />More</template>
              <button type="button" class="menu-item" @click="more = false; renaming = true">Rename</button>
              <template v-if="j.manage">
                <button v-if="!deleting" type="button" class="menu-item destructive" @click="deleting = true">Delete…</button>
                <div v-else class="flex flex-col gap-2 p-2" role="alert">
                  <p class="m-0 font-ui text-sm">Delete this project? Its work stays on the board. What done means is lost.</p>
                  <div class="flex gap-2">
                    <button type="button" class="btn sm outline danger" :disabled="busy" @click="remove">Delete</button>
                    <button type="button" class="btn sm" @click="deleting = false">Keep it</button>
                  </div>
                </div>
              </template>
            </HubPopMenu>
          </div>
        </div>
        <div v-if="asking && !j.finished" role="alert" class="flex flex-wrap items-center gap-3 rounded-2 border border-line bg-raised px-4 py-3 font-ui text-sm">
          <p class="m-0 min-w-0 grow basis-64">{{ left === 1 ? "1 piece of work is" : `${left} pieces of work are` }} still open. Finishing leaves {{ left === 1 ? "it" : "them" }} on the board.</p>
          <div class="flex gap-2">
            <button type="button" class="btn sm primary" :disabled="busy" @click="finish(true)">Finish anyway</button>
            <button type="button" class="btn sm" @click="asking = false">Not yet</button>
          </div>
        </div>
        <p v-if="problem" role="alert" class="m-0 font-ui text-sm text-danger">{{ problem }}</p>
      </div>

      <div class="grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_16rem]">
        <section aria-labelledby="means-h" class="flex min-w-0 flex-col gap-2">
          <h2 id="means-h" class="m-0 font-ui text-sm font-medium text-muted">What done means</h2>
          <form v-if="describing" class="flex flex-col gap-3" @submit.prevent="describe($event.target as HTMLFormElement)">
            <textarea name="means" placeholder="Customers can pay by invoice, and nobody has to chase one" rows="5" maxlength="4000" aria-labelledby="means-h" :value="j.done_means" />
            <div class="flex gap-2">
              <button type="submit" class="btn primary sm" :disabled="busy">Save</button>
              <button type="button" class="btn sm" @click="describing = false">Cancel</button>
            </div>
          </form>
          <template v-else>
            <p v-if="j.done_means" class="m-0 max-w-[42rem] font-reading text-lg leading-snug text-pretty break-words whitespace-pre-line">{{ j.done_means }}</p>
            <p v-else class="m-0 font-ui text-sm text-muted">Nobody has said yet. A sentence is enough for everyone to know when to stop.</p>
            <button type="button" class="btn sm self-start" @click="describing = true">{{ j.done_means ? "Edit" : "Say what done means" }}</button>
          </template>
        </section>
        <dl class="m-0 flex flex-col gap-4 font-ui text-sm">
          <div class="flex flex-col gap-1"><dt class="text-muted">Progress</dt><dd class="m-0"><HubJobProgress :done="j.done" :work="j.work" /></dd></div>
          <div v-if="j.waiting" class="flex flex-col gap-1"><dt class="text-muted">Waiting on a person</dt><dd class="m-0 font-medium text-warn tabular-nums">{{ j.waiting }}</dd></div>
          <div class="flex flex-col gap-1"><dt class="text-muted">On it</dt><dd class="m-0"><HubJobPeople :people="j.people" /></dd></div>
          <div class="flex flex-col gap-1">
            <dt class="text-muted">Apps it changes</dt>
            <dd class="m-0 flex flex-wrap gap-2 text-xs">
              <NuxtLink v-for="a in j.apps" :key="a.id" :to="`/hub/apps/${a.id}`" class="max-w-full no-underline"><HubProjectChip :project="a" /></NuxtLink>
              <span v-if="!j.apps.length" class="text-sm text-muted">None</span>
            </dd>
          </div>
          <div v-if="j.kept" class="flex flex-col gap-1">
            <dt class="text-muted">From when it was an app</dt>
            <dd class="m-0"><NuxtLink :to="`/hub/apps/${j.kept.id}`">{{ keptWords }}</NuxtLink></dd>
          </div>
        </dl>
      </div>

      <section aria-labelledby="work-h" class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 id="work-h" class="m-0 text-h3 font-medium">Work</h2>
          <div v-if="!j.finished" class="flex flex-wrap gap-2">
            <button type="button" class="btn sm" :aria-expanded="adding" @click="adding = !adding">Add existing work</button>
            <NuxtLink :to="{ path: '/hub/new', query: { project: j.id } }" class="btn primary sm">New work</NuxtLink>
          </div>
        </div>
        <form v-if="adding && !j.finished" class="flex flex-wrap items-center gap-2" @submit.prevent="add">
          <template v-if="addable.length">
            <AppSelect v-model="choice" class="min-w-0 flex-1" label="Work to add" placeholder="Choose work" :options="addable" :short-at="60" />
            <button class="btn" type="submit" :disabled="!choice || busy">Add</button>
          </template>
          <p v-else class="m-0 font-ui text-sm text-muted">All open work here is already in a project.</p>
        </form>

        <p v-if="!open.length && !done.length" class="m-0 border-t border-line-strong py-6 font-ui text-sm text-muted">No work in this project yet.</p>
        <p v-else-if="!open.length" class="m-0 border-t border-line-strong py-6 font-ui text-sm text-muted">Nothing is open.</p>
        <div v-else>
          <div aria-hidden="true" class="hidden gap-x-4 border-b border-line-strong pb-2 font-ui text-xs text-muted @2xl:grid" :class="cols">
            <span>Work</span><span>With</span><span>State</span><span class="text-right">Age</span><span />
          </div>
          <ol class="m-0 list-none border-t border-line-strong p-0 @2xl:border-t-0">
            <li v-for="g in open" :key="g.id" class="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3 font-ui text-sm @2xl:grid" :class="cols">
              <span class="flex min-w-0 grow basis-[calc(100%-7rem)] flex-col items-start gap-1 @2xl:basis-auto">
                <NuxtLink :to="`/hub/w/${g.id}`" class="min-w-0 max-w-full break-words font-medium text-fg no-underline hover:underline"><AppLinked :text="g.title || 'Untitled'" inert /></NuxtLink>
                <HubProjectChip v-if="g.project" :project="g.project" class="max-w-full text-xs" />
              </span>
              <span class="order-2 min-w-0 truncate @2xl:order-none" :class="withWhom(g) ? '' : 'text-muted'">{{ withWhom(g) || "Nobody" }}</span>
              <span class="order-2 text-muted @2xl:order-none">{{ stands(g) }}</span>
              <span class="order-2 text-muted tabular-nums @2xl:order-none @2xl:text-right">{{ age(g.updated || g.created, now) }}</span>
              <button v-if="!j.finished" type="button" class="btn sm order-1 border-transparent text-muted hover:text-fg @2xl:order-none @2xl:justify-self-end" :aria-label="`Take ${g.title || 'this work'} out of the project`" :disabled="busy" @click="takeOut(g)">Remove</button>
            </li>
          </ol>
        </div>

        <section v-if="done.length" aria-labelledby="done-h">
          <h3 id="done-h" class="m-0">
            <button type="button" class="btn sm" :aria-expanded="showDone" aria-controls="done-list" @click="showDone = !showDone">{{ showDone ? "Hide what is done" : `Show what is done (${done.length})` }}</button>
          </h3>
          <ul v-if="showDone" id="done-list" class="mx-0 mt-3 mb-0 list-none border-t border-line p-0">
            <li v-for="g in done" :key="g.id" class="m-0 flex items-baseline gap-3 border-b border-line py-3 font-ui text-sm">
              <NuxtLink :to="`/hub/w/${g.id}`" class="min-w-0 grow break-words no-underline hover:underline" :class="g.outcome === 'archived' ? 'text-muted' : 'text-fg'"><AppLinked :text="g.title || 'Untitled'" inert /></NuxtLink>
              <span class="shrink-0 text-xs text-muted">{{ g.outcome === "archived" ? "Archived" : "Done" }}</span>
            </li>
          </ul>
        </section>
      </section>
    </article>

    <div v-else-if="error" role="alert" class="flex flex-col items-start gap-3">
      <p class="m-0 text-h3 font-medium">This project didn't open</p>
      <p class="m-0 font-ui text-sm text-muted">{{ error.message }}</p>
      <div class="flex gap-2">
        <button class="btn sm" type="button" @click="refetch()">Try again</button>
        <NuxtLink to="/hub/projects" class="btn sm">All projects</NuxtLink>
      </div>
    </div>
    <HubSkeleton v-else-if="isPending" :rows="4" label="Loading the project" />
  </HubShell>
</template>
