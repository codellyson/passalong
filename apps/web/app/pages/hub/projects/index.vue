<!--
  Projects: one per product or repo (docs/LOOP.md §0), each with its line colour, what it is in a
  line, its open work, its documents and when it last changed, as a register like Needs you. A
  project is a top-level project; projects inside it count towards it and are reached from its page.

  Coral is the one meaning it has in the hub: something in the project changed since you last
  looked — news on its work, or a document someone else saved since you last opened it.
-->
<script setup lang="ts">
import type { Project } from "~/types/project";
import { newProjectAsk } from "~/utils/asks";
import { type ApiProject, age, projectsFrom } from "~/utils/projects";

usePage({
  title: "Projects · Passalong",
  description: "Each product or repo, with what to know about it and the work in it.",
  noindex: true,
});

const { api, json, data, projectsQ } = useHub();
const route = useRoute();

const projects = computed(() => projectsFrom(projectsQ.data.value?.projects ?? []));
const teams = computed(() => data.value.me?.teams ?? []);
const changedCount = computed(() => projects.value.filter((p) => p.changed).length);
const openCount = computed(() => projects.value.reduce((n, p) => n + p.open, 0));
const summary = computed(() => {
  const n = projects.value.length;
  const parts = [`${n} project${n === 1 ? "" : "s"}`];
  if (openCount.value) parts.push(`${openCount.value} open work`);
  if (changedCount.value) parts.push(`${changedCount.value} changed since you last looked`);
  return parts.join(" · ");
});
const prompt = computed(() => newProjectAsk(teams.value[0]?.name));

const now = ref(Date.now());
const creating = ref(false);
const busy = ref(false);
const problem = ref("");
const notice = ref("");

// A project deleted from its own page lands here: say so, then drop the query so a reload is quiet.
onMounted(() => {
  const deleted = route.query.deleted;
  if (typeof deleted === "string" && deleted) {
    notice.value = `Deleted ${deleted} and everything in it.`;
    navigateTo({ query: {} }, { replace: true });
  }
});

const spaces = computed(() => [
  ...teams.value.map((t) => ({ value: t.slug, label: t.name || t.slug })),
  { value: "", label: "Only me" },
]);
/** Their first team until they choose; teams can arrive after the form does. */
const chosenSpace = ref<string>();
const space = computed({
  get: () => chosenSpace.value ?? spaces.value[0]!.value,
  set: (to) => {
    chosenSpace.value = to;
  },
});

async function create(form: HTMLFormElement) {
  const title = field(form, "title").trim();
  if (!title) return;
  busy.value = true;
  problem.value = "";
  try {
    const got = await api<{ project: Project }>(
      "/v1/projects",
      json("POST", {
        title,
        description: field(form, "description").trim(),
        team: space.value,
      }),
    );
    await projectsQ.refetch();
    if (got?.project.id) await navigateTo(`/hub/projects/${got.project.id}`);
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}

/**
 * Archived projects, out of the list above and the rail. Fetched only when asked for, and each
 * comes back with Unarchive. A project archived with its parent comes back under it.
 */
const showArchived = ref(false);
const archived = ref<ApiProject[] | null>(null);
const archivedProblem = ref("");
const unarchiving = ref("");
async function loadArchived() {
  archivedProblem.value = "";
  try {
    const got = await api<{ projects: ApiProject[] }>("/v1/projects?archived=1");
    const put = (got?.projects ?? []).filter((p) => p.archived);
    const ids = new Set(put.map((p) => p.id));
    // Only the outermost: one inside an archived project comes back with it.
    archived.value = put.filter((p) => !p.parent_id || !ids.has(p.parent_id));
  } catch (err) {
    archivedProblem.value = (err as Error).message;
  }
}
async function toggleArchived() {
  showArchived.value = !showArchived.value;
  if (showArchived.value) await loadArchived();
}
async function unarchive(p: ApiProject) {
  unarchiving.value = p.id;
  archivedProblem.value = "";
  try {
    await api(`/v1/projects/${p.id}/archive`, { method: "DELETE" });
    await Promise.all([projectsQ.refetch(), loadArchived()]);
    notice.value = `${p.title} is back in your projects.`;
  } catch (err) {
    archivedProblem.value = (err as Error).message;
  } finally {
    unarchiving.value = "";
  }
}
const day = (at?: string) =>
  at
    ? new Date(at).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

const label = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
const cols = "@2xl:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_minmax(0,15rem)]";
</script>

<template>
  <HubShell>
    <section aria-labelledby="projects-h" class="@container flex min-w-0 flex-col">
      <!-- The title and its one act share a line; the summary sits under them, and the list starts a
           clear step lower, so the head reads as the page's and not as the table's. -->
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 id="projects-h" class="m-0 text-h2 font-medium tracking-tight">Projects</h1>
        <button
          v-if="projects.length"
          type="button"
          class="btn primary sm"
          :aria-expanded="creating"
          aria-controls="new-project"
          @click="creating = !creating"
        >
          New project
        </button>
      </div>
      <p v-if="projects.length" class="m-0 mt-1 font-ui text-sm text-muted">{{ summary }}</p>
      <div class="h-8" aria-hidden="true" />

      <p v-if="notice" role="status" class="m-0 mb-4 border-t border-line pt-3 font-ui text-sm">{{ notice }}</p>

      <!-- The plain way: a name, a line saying what it is, and whose it is. -->
      <form
        v-if="creating || (projectsQ.isSuccess.value && !projects.length)"
        id="new-project"
        class="mb-8 flex flex-col gap-3 rounded-3 border border-line bg-raised px-4 py-4"
        :class="!projects.length ? 'order-last' : ''"
        @submit.prevent="create($event.target as HTMLFormElement)"
      >
        <h2 class="m-0 border-b border-line-strong pb-2 font-ui text-sm font-semibold tracking-normal">
          {{ projects.length ? "New project" : "Or start one yourself" }}
        </h2>
        <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_12rem]">
          <label class="flex flex-col gap-2 font-ui text-sm">
            <span class="text-muted">Name</span>
            <input name="title" maxlength="100" required placeholder="Billing app" />
          </label>
          <label class="flex flex-col gap-2 font-ui text-sm">
            <span class="text-muted">What it is, in a line</span>
            <input name="description" maxlength="400" placeholder="The app customers pay us through" />
          </label>
          <div class="flex flex-col gap-2 font-ui text-sm">
            <span class="text-muted">Who sees it</span>
            <AppSelect v-model="space" class="w-full" label="Who sees it" :options="spaces" :disabled="busy" />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <button class="btn primary sm" type="submit" :disabled="busy">{{ busy ? "Starting…" : "Start project" }}</button>
          <button v-if="projects.length" class="btn sm" type="button" @click="creating = false">Cancel</button>
          <p v-if="problem" role="alert" class="m-0 font-ui text-sm text-danger">{{ problem }}</p>
        </div>
      </form>

      <HubSkeleton v-if="projectsQ.isPending.value" :rows="4" label="Loading projects" />

      <div
        v-else-if="projectsQ.isError.value && !projects.length"
        role="alert"
        class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
      >
        <div class="min-w-0 grow basis-64">
          <p class="m-0 font-ui text-sm font-semibold text-danger">Your projects didn't load</p>
          <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ projectsQ.error.value?.message }}</p>
        </div>
        <button class="btn outline danger sm" type="button" @click="projectsQ.refetch()">Try again</button>
      </div>

      <div v-else-if="!projects.length" class="flex flex-col gap-4 border-t border-line-strong py-10">
        <p class="m-0 text-h3 font-medium">Start with one product.</p>
        <p class="m-0 max-w-[40rem] font-ui text-sm text-muted">
          A project holds what to know about a product (its README, a page per area, the files that
          go with it) and the work on it. The quickest start is your agent: it knows the product and
          writes the first pages.
        </p>
        <div class="flex max-w-[44rem] flex-wrap items-center gap-3 rounded-2 border border-line bg-field px-4 py-3">
          <p class="m-0 min-w-0 flex-1 font-ui text-sm">“{{ prompt }}”</p>
          <button class="btn sm" type="button" @click="copy(prompt, $event.currentTarget)"><span data-label>Copy</span></button>
        </div>
        <p class="m-0 font-ui text-sm text-muted">No agent connected yet? <a href="/connect">Connect one</a>.</p>
      </div>

      <template v-else>
        <!-- Labels once, quiet: a hairline under them, so the list belongs to the page. -->
        <div aria-hidden="true" class="hidden gap-x-3 border-b border-line px-4 pb-2 @2xl:grid" :class="[cols, label]">
          <span>Project</span><span class="text-right">Open work</span><span class="text-right">Documents</span><span class="text-right">Last change</span>
        </div>
        <ol class="m-0 list-none border-t border-line p-0 @2xl:border-t-0">
          <!-- The whole row opens the project: the title's link is stretched over it. The project's
               colour bar already marks each row, so a change is said in words, not a second bar. -->
          <li
            v-for="p in projects"
            :key="p.id"
            class="relative flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line px-4 py-3 hover:bg-raised @2xl:grid @2xl:items-baseline"
            :class="cols"
          >
            <div class="min-w-0 basis-full @2xl:basis-auto">
              <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-sm">
                <span class="project-mark h-3.5 w-[3px] shrink-0 self-center rounded-[1px]" :data-tone="p.tone" aria-hidden="true" />
                <NuxtLink :to="`/hub/projects/${p.id}`" class="font-medium text-fg no-underline after:absolute after:inset-0">{{ p.title }}</NuxtLink>
              </p>
              <p v-if="p.changed || p.description" class="m-0 mt-0.5 pl-[11px] font-ui text-xs text-muted">
                <span v-if="p.changed" class="font-medium text-changed">Changed · {{ p.changed }}</span><span v-if="p.changed && p.description" aria-hidden="true"> · </span>{{ p.description }}
              </p>
            </div>
            <span class="order-2 pl-[11px] font-ui text-xs text-muted tabular-nums @2xl:order-none @2xl:col-start-2 @2xl:row-start-1 @2xl:pl-0 @2xl:text-right @2xl:text-sm @2xl:text-fg">
              {{ p.open }}<span class="@2xl:hidden"> open</span>
            </span>
            <span class="order-2 font-ui text-xs text-muted tabular-nums @max-2xl:-ml-2 @2xl:order-none @2xl:col-start-3 @2xl:row-start-1 @2xl:text-right @2xl:text-sm @2xl:text-fg">
              <span class="mr-1 @2xl:hidden" aria-hidden="true">·</span>{{ p.documents }}<span class="@2xl:hidden">&nbsp;{{ p.documents === 1 ? "document" : "documents" }}</span>
            </span>
            <!-- On a phone the last change is a line of its own, under the counts, on the title's edge. -->
            <span class="order-2 min-w-0 basis-full pl-[11px] font-ui text-xs break-words text-muted @2xl:order-none @2xl:col-start-4 @2xl:row-start-1 @2xl:basis-auto @2xl:pl-0 @2xl:text-right @2xl:text-sm @2xl:text-fg">
              <template v-if="p.last">{{ p.last.name }}, by {{ p.last.by }} · <span class="tabular-nums">{{ age(p.last.at, now) }}</span></template><template v-else-if="p.updated"><span class="tabular-nums">{{ age(p.updated, now) }}</span></template><template v-else>Not yet</template>
            </span>
          </li>
        </ol>

      </template>

      <!-- With nothing in use, the form above moves to the end (order-last); this follows it, so
           "Show archived projects" sits under the form instead of jammed against its top. -->
      <section
        v-if="projectsQ.isSuccess.value"
        class="mt-10 flex flex-col gap-3"
        :class="!projects.length ? 'order-last' : ''"
        aria-labelledby="archived-h"
      >
        <h2 id="archived-h" class="m-0">
          <button class="btn sm" type="button" :aria-expanded="showArchived" aria-controls="archived-list" @click="toggleArchived">
            {{ showArchived ? "Hide archived projects" : "Show archived projects" }}
          </button>
        </h2>
        <div v-if="showArchived" id="archived-list" class="flex flex-col gap-2">
          <p v-if="archivedProblem" role="alert" class="m-0 font-ui text-sm text-danger">{{ archivedProblem }}</p>
          <p v-if="archived && !archived.length" class="m-0 font-ui text-sm text-muted">No archived projects.</p>
          <ul v-else-if="archived" class="m-0 list-none border-t border-line p-0">
            <li v-for="p in archived" :key="p.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
              <NuxtLink :to="`/hub/projects/${p.id}`" class="min-w-0 grow font-ui text-sm font-medium text-fg no-underline">{{ p.title }}</NuxtLink>
              <span class="font-ui text-xs text-muted">Archived {{ day(p.archived) }}</span>
              <button class="btn sm" type="button" :disabled="unarchiving === p.id" @click="unarchive(p)">
                {{ unarchiving === p.id ? "Unarchiving…" : "Unarchive" }}
              </button>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="projects.length" class="mt-10 flex max-w-[44rem] flex-col gap-2" aria-labelledby="agent-h">
        <h2 id="agent-h" class="m-0 font-ui text-sm font-semibold tracking-normal">Start one with your agent</h2>
        <div class="flex flex-wrap items-center gap-3 rounded-2 border border-line bg-field px-4 py-3">
          <p class="m-0 min-w-0 flex-1 font-ui text-sm">“{{ prompt }}”</p>
          <button class="btn sm" type="button" @click="copy(prompt, $event.currentTarget)"><span data-label>Copy</span></button>
        </div>
      </section>
    </section>
  </HubShell>
</template>
