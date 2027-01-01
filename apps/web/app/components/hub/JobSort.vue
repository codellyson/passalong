<!--
  "Is this an app or a project?", asked once about each older item that could be either (jobs.ts
  `/questions`, docs/APPS.md). One word stood for both until 2026-12-31. Only whoever may change an item is
  asked, and nothing waits on the answer: unanswered, it stays an app. On Apps it is the list to answer;
  `brief`, on Home, is one line that leads there. Neither is drawn once everything is sorted.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import type { JobWhole } from "~/types/job";
import { toneOf } from "~/utils/projects";

defineProps<{ brief?: boolean }>();

type Item = {
  id: string;
  title: string;
  description: string;
  color: string;
  team_name: string;
  documents: number;
  work: number;
};
const { api, json, signedIn } = useHub();
const queryClient = useQueryClient();
const items = ref<Item[]>([]);
const busy = ref("");
const problem = ref("");
const made = ref<{ id: string; title: string; work: number; kept: boolean } | null>(null);

async function load() {
  const got = await api<{ questions: Item[] }>("/v1/jobs/questions").catch(() => null);
  items.value = got?.questions ?? [];
}
watch(signedIn, (on) => on && load(), { immediate: true });

const several = computed(() => new Set(items.value.map((i) => i.team_name)).size > 1);
const holds = (i: Item) =>
  [
    several.value ? i.team_name || "Only you" : "",
    i.work ? `${i.work} piece${i.work === 1 ? "" : "s"} of work` : "No work",
    i.documents ? `${i.documents} document${i.documents === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

async function answer(which: Item[], is: "app" | "project") {
  busy.value = which.length > 1 ? "all" : which[0]!.id;
  problem.value = "";
  made.value = null;
  try {
    const got = await api<Partial<JobWhole>>(
      "/v1/jobs/questions",
      json("POST", { items: which.map((i) => i.id), is }),
    );
    const p = got?.project;
    if (p) {
      made.value = { id: p.id, title: p.title, work: p.work, kept: Boolean(p.kept) };
      void queryClient.invalidateQueries({ queryKey: hubKeys.jobs });
      void queryClient.invalidateQueries({ queryKey: hubKeys.projects });
      void queryClient.invalidateQueries({ queryKey: hubKeys.allWork });
    }
  } catch (err) {
    problem.value = (err as Error).message;
  }
  // Asked again either way: a refusal means somebody else answered, or it is plainly an app now.
  await load();
  busy.value = "";
}
</script>

<template>
  <section v-if="brief && items.length" aria-label="Apps to sort" class="settle mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3 border border-line bg-raised px-4 py-3">
    <p class="m-0 min-w-0 grow basis-64 font-ui text-sm">
      {{ items.length === 1 ? `“${items[0]!.title}” may be a project rather than an app.` : `${items.length} of your apps may be projects.` }}
      <span class="text-muted">Only you can say.</span>
    </p>
    <NuxtLink to="/hub/apps" class="btn sm">{{ items.length === 1 ? "Sort it" : "Sort them" }}</NuxtLink>
  </section>
  <div v-else-if="!brief && (items.length || made || problem)" class="mb-8 flex flex-col gap-3">
    <p v-if="made" role="status" class="m-0 font-ui text-sm">
      <NuxtLink :to="`/hub/projects/${made.id}`" class="font-medium">{{ made.title }}</NuxtLink> is a project now<template v-if="made.work">, with its {{ made.work === 1 ? "piece" : `${made.work} pieces` }} of work</template>.<template v-if="made.kept"> Its documents are kept, and its page leads to them.</template>
    </p>
    <section v-if="items.length" aria-labelledby="sort-h" class="settle flex flex-col gap-1 rounded-3 border border-line bg-raised px-4 py-4">
      <h2 id="sort-h" class="m-0 font-ui text-base font-medium tracking-normal text-fg">Is each of these an app or a project?</h2>
      <p class="m-0 max-w-[42rem] font-ui text-sm text-pretty text-muted">
        Your customers use an app. Your team finishes a project. If you say project, its work goes with it and
        its documents are kept with your archived apps.
      </p>
      <ul class="m-0 mt-2 list-none p-0">
        <li v-for="i in items" :key="i.id" class="m-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 font-ui text-sm">
          <span class="project-mark h-3.5 w-[3px] shrink-0 rounded-[1px]" :data-tone="toneOf(i)" aria-hidden="true" />
          <span class="flex min-w-0 grow basis-28 flex-col">
            <NuxtLink :to="`/hub/apps/${i.id}`" class="min-w-0 break-words font-medium text-fg no-underline hover:underline">{{ i.title }}</NuxtLink>
            <span class="text-xs text-muted tabular-nums">{{ holds(i) }}</span>
          </span>
          <span class="flex shrink-0 gap-2">
            <button type="button" class="btn sm" :disabled="Boolean(busy)" :aria-label="`${i.title} is an app`" @click="answer([i], 'app')">App</button>
            <button type="button" class="btn sm" :disabled="Boolean(busy)" :aria-label="`${i.title} is a project`" @click="answer([i], 'project')">Project</button>
          </span>
        </li>
      </ul>
      <button v-if="items.length > 1" type="button" class="btn sm self-start" :disabled="Boolean(busy)" @click="answer(items, 'app')">They are all apps</button>
    </section>
    <p v-if="problem" role="alert" class="m-0 font-ui text-sm text-danger">{{ problem }}</p>
  </div>
</template>
