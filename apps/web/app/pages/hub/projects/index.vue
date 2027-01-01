<!--
  Projects (`/v1/jobs`, docs/APPS.md): each a job the team is doing, that somebody finishes. One row each: its
  name and what done means, how much is done, who is on it, which apps it changes and what waits on a
  person. All of it is read from its work. Finished ones fold away under the list.

  Not to be confused with apps, which this code still calls projects: `/hub/apps`.
-->
<script setup lang="ts">
import type { Job, JobWhole } from "~/types/job";
import { startProjectAsk } from "~/utils/asks";

usePage({
  title: "Projects · Passalong",
  description: "What your team is trying to finish, and how far each has got.",
  noindex: true,
});

const { api, json, data, jobsQ } = useHub();
const route = useRoute();

const all = computed(() => jobsQ.data.value?.projects ?? []);
const open = computed(() => all.value.filter((j) => !j.finished));
const finished = computed(() => all.value.filter((j) => j.finished));
const waiting = computed(() => open.value.reduce((n, j) => n + j.waiting, 0));
const summary = computed(() =>
  [`${open.value.length} open`, waiting.value && `${waiting.value} waiting on a person`]
    .filter(Boolean)
    .join(" · "),
);
const showFinished = ref(false);
const creating = ref(false);
const busy = ref(false);
const problem = ref("");
const notice = ref("");

// A project deleted from its own page lands here: say so, then drop the query so a reload is quiet.
onMounted(() => {
  const deleted = route.query.deleted;
  if (typeof deleted === "string" && deleted) {
    notice.value = `Deleted ${deleted}. Its work is still on the board.`;
    navigateTo({ query: {} }, { replace: true });
  }
});

const teams = computed(() => data.value.me?.teams ?? []);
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

const title = ref("");
const means = ref("");
/** The same form, as what to tell an agent: it follows what is typed. */
const prompt = computed(() =>
  startProjectAsk({
    title: title.value,
    means: means.value,
    team: teams.value.find((t) => t.slug === space.value),
  }),
);

async function create() {
  if (!title.value.trim()) return;
  busy.value = true;
  problem.value = "";
  try {
    const got = await api<JobWhole>(
      "/v1/jobs",
      json("POST", {
        title: title.value.trim(),
        done_means: means.value.trim(),
        team: space.value,
      }),
    );
    await jobsQ.refetch();
    if (got) await navigateTo(`/hub/projects/${got.project.id}`);
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}
const day = (at: string) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const several = computed(() => new Set(all.value.map((j) => j.team)).size > 1);
const where = (j: Job) => (several.value ? j.team_name || "Only you" : "");
const cols = "@3xl:grid-cols-[minmax(0,1fr)_9rem_7rem_minmax(0,12rem)]";
</script>

<template>
  <HubShell top="Projects" :line="all.length ? summary : ''">
    <section aria-labelledby="projects-h" class="@container flex min-w-0 flex-col">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 id="projects-h" class="m-0 max-md:hidden text-h2 font-medium tracking-tight">Projects</h1>
        <button v-if="all.length" type="button" class="btn primary sm" :aria-expanded="creating" aria-controls="new-project" @click="creating = !creating">New project</button>
      </div>
      <p v-if="all.length" class="m-0 max-md:hidden mt-1 font-ui text-sm text-muted">{{ summary }}</p>
      <div class="h-8 max-md:h-5" aria-hidden="true" />

      <p v-if="notice" role="status" class="m-0 mb-4 border-t border-line pt-3 font-ui text-sm">{{ notice }}</p>

      <div v-if="jobsQ.isSuccess.value && !all.length" class="mb-6 flex max-w-[40rem] flex-col gap-2">
        <p class="m-0 text-h3 font-medium">What is the team trying to finish?</p>
        <p class="m-0 font-ui text-sm text-muted">
          A project is a job with an end, like launching invoicing or hiring a designer. It gathers the
          work for it, from any app or none, and shows how much is done.
        </p>
      </div>

      <div v-if="creating || (jobsQ.isSuccess.value && !all.length)" id="new-project" class="mb-8 flex flex-col gap-6">
      <form
        class="flex flex-col gap-4 rounded-3 border border-line bg-raised px-4 py-4"
        @submit.prevent="create"
      >
        <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
          <label class="m-0 flex flex-col gap-2 font-ui text-sm">
            <span class="text-muted">Name</span>
            <input v-model="title" name="title" maxlength="100" required placeholder="Launch invoicing" />
          </label>
          <div class="flex flex-col gap-2 font-ui text-sm">
            <span class="text-muted">Who sees it</span>
            <AppSelect v-model="space" class="w-full" label="Who sees it" :options="spaces" :disabled="busy" />
          </div>
        </div>
        <label class="m-0 flex flex-col gap-2 font-ui text-sm">
          <span class="text-muted">What done means, if you know</span>
          <textarea v-model="means" name="means" rows="2" maxlength="4000" placeholder="Every customer on a paid plan can send an invoice and get paid." />
        </label>
        <div class="flex flex-wrap items-center gap-3">
          <button class="btn primary sm" type="submit" :disabled="busy">{{ busy ? "Starting…" : "Start project" }}</button>
          <button v-if="all.length" class="btn sm" type="button" @click="creating = false">Cancel</button>
          <p v-if="problem" role="alert" class="m-0 font-ui text-sm text-danger">{{ problem }}</p>
        </div>
      </form>

      <section class="flex flex-col gap-2" aria-labelledby="agent-h">
        <h2 id="agent-h" class="m-0 font-ui text-sm font-semibold tracking-normal">Or ask your agent to do it</h2>
        <div class="flex flex-wrap items-center gap-3 rounded-2 border border-line bg-field px-4 py-3">
          <p class="m-0 min-w-0 flex-1 basis-60 font-ui text-sm break-words">“{{ prompt }}”</p>
          <button class="btn sm" type="button" @click="copy(prompt, $event.currentTarget)"><span data-label>Copy</span></button>
        </div>
        <p class="m-0 font-ui text-sm text-muted">No agent connected yet? <a href="/connect">Connect one</a>.</p>
      </section>
      </div>

      <HubSkeleton v-if="jobsQ.isPending.value" :rows="3" label="Loading projects" />
      <div
        v-else-if="jobsQ.isError.value && !all.length"
        role="alert"
        class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
      >
        <div class="min-w-0 grow basis-64">
          <p class="m-0 font-ui text-sm font-semibold text-danger">Your projects didn't load</p>
          <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ jobsQ.error.value?.message }}</p>
        </div>
        <button class="btn outline danger sm" type="button" @click="jobsQ.refetch()">Try again</button>
      </div>

      <template v-else-if="all.length">
        <p v-if="!open.length" class="m-0 border-t border-line-strong py-6 font-ui text-sm text-muted">Every project is finished.</p>
        <template v-else>
          <div aria-hidden="true" class="hidden gap-x-6 border-b border-line-strong pb-2 font-ui text-xs text-muted @3xl:grid" :class="cols">
            <span>Project</span><span>Progress</span><span>On it</span><span>Apps</span>
          </div>
          <ol class="m-0 list-none border-t border-line-strong p-0 @3xl:border-t-0">
            <li
              v-for="j in open"
              :key="j.id"
              class="relative m-0 flex flex-col gap-3 border-b border-line py-4 hover:bg-surface @3xl:grid @3xl:items-start @3xl:gap-x-6"
              :class="cols"
            >
              <div class="min-w-0">
                <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-base">
                  <NuxtLink :to="`/hub/projects/${j.id}`" class="min-w-0 break-words font-medium text-fg no-underline after:absolute after:inset-0">{{ j.title }}</NuxtLink>
                  <span v-if="where(j)" class="text-xs text-muted">{{ where(j) }}</span>
                </p>
                <p v-if="j.done_means" class="m-0 mt-1 line-clamp-2 font-ui text-sm text-pretty text-muted">{{ j.done_means }}</p>
                <p v-if="j.waiting" class="m-0 mt-2 font-ui text-sm font-medium text-warn">{{ j.waiting }} waiting on a person</p>
              </div>
              <HubJobProgress :done="j.done" :work="j.work" class="@max-3xl:max-w-60" />
              <HubJobPeople :people="j.people" />
              <span class="flex min-w-0 flex-wrap gap-2 font-ui text-xs">
                <HubProjectChip v-for="a in j.apps" :key="a.id" :project="a" class="max-w-full" />
                <span v-if="!j.apps.length" class="text-sm text-muted">None</span>
              </span>
            </li>
          </ol>
        </template>

        <section v-if="finished.length" class="mt-10 flex flex-col gap-3" aria-labelledby="finished-h">
          <h2 id="finished-h" class="m-0">
            <button class="btn sm" type="button" :aria-expanded="showFinished" aria-controls="finished-list" @click="showFinished = !showFinished">
              {{ showFinished ? "Hide finished projects" : `Show finished projects (${finished.length})` }}
            </button>
          </h2>
          <ul v-if="showFinished" id="finished-list" class="m-0 list-none border-t border-line p-0">
            <li v-for="j in finished" :key="j.id" class="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line py-3 font-ui text-sm">
              <NuxtLink :to="`/hub/projects/${j.id}`" class="min-w-0 grow font-medium text-fg no-underline hover:underline">{{ j.title }}</NuxtLink>
              <span class="text-xs text-muted">Finished {{ day(j.finished) }}</span>
            </li>
          </ul>
        </section>
      </template>
    </section>
  </HubShell>
</template>
