<!--
  Needs you: the whole queue of what waits on the signed-in person, ranked by the server
  (`GET /v1/needs`, apps/api/src/needs.ts) — an agent's question, work sent to you that nobody took,
  an agent gone quiet, your work that came back — grouped by reason in the server's order, the
  oldest three of each shown. Home (/hub) leads with the first of them as Next and keeps what was
  finished lately; this page is the list, and Start goes through it one at a time (/hub/next).

  An ink dot before a line naming what changed (no bar at the edge, 2026-11-18) says changed since you last
  looked (coral is the hub's active state). It stays until the work is opened (`markSeen`).
-->
<script setup lang="ts">
import type { NeedRow, Needs } from "~/types/hub";
import { age, toneOf } from "~/utils/projects";

usePage({
  title: "Needs you · Passalong",
  description: "What waits on you, ranked: questions from agents, work nobody took.",
  noindex: true,
});

const { needsQ } = useHub();
const needs = computed<Needs | null>(() => needsQ.data.value ?? null);
const rows = computed(() => needs.value?.rows ?? []);
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(tick));

const changedCount = computed(() => rows.value.filter((r) => r.changed).length);
/** Each thing said once. */
const summary = computed(() => {
  const n = rows.value.length;
  const parts: string[] = [];
  if (n) parts.push(`${n} waiting on you`);
  if (changedCount.value) parts.push(`${changedCount.value} changed since you last looked`);
  return parts.join(" · ");
});

const href = (r: { id: string }) => `/hub/w/${r.id}`;
const { onPersonTaskTake } = useHub();
const replying = ref("");
const taking = ref("");
async function take(id: string) {
  taking.value = id;
  const ok = await onPersonTaskTake(id);
  taking.value = "";
  if (ok) await navigateTo(href({ id }));
}

/** The groups, in the server's order of reasons; inside each, the server's rank (oldest first). */
const SHOWN = 3;
const groups = computed(() => {
  const by = new Map<NeedRow["reason"], NeedRow[]>();
  for (const r of rows.value) by.set(r.reason, [...(by.get(r.reason) ?? []), r]);
  return [...by].map(([reason, list]) => ({ reason, list }));
});
/**
 * The rail beside the register (2026-11-11): one card per reason, each saying how many
 * wait and carrying the act for the oldest of them, so what to do now is read without the rows.
 */
const RAIL: Record<NeedRow["reason"], (n: number) => string> = {
  // What happened, then the act that answers it (DESIGN.md §9, 2026-11-18).
  asking: (n) =>
    n === 1
      ? "An agent stopped to ask you something. Reply and it carries on."
      : `${n} agents stopped to ask you something. Reply and they carry on. The oldest:`,
  review: (n) =>
    n === 1
      ? "This is finished and waiting for review. Approve it, or send it back with a reason."
      : `${n} are finished and waiting for review. Approve them, or send them back with a reason. The oldest:`,
  ship: (n) =>
    n === 1
      ? "This is finished, and nobody has told the customers. Press Shipped once they have it."
      : `${n} are finished, and nobody has told the customers. Press Shipped once they have each one. The oldest:`,
  stuck: (n) =>
    n === 1
      ? "The agent on this stopped reporting. Stop it and give the work to someone else, or wait."
      : `${n} agents stopped reporting. Stop them and give the work to someone else, or wait. The longest:`,
  untaken: (n) =>
    n === 1
      ? "Sent to you, and nobody took it. Do it, give it to someone, or move it to Draft."
      : `${n} were sent to you and nobody took them. Do them, give them on, or move them to Draft. The oldest:`,
  came_back: (n) =>
    n === 1
      ? "This came back to you. Read why, then do it or give it to someone."
      : `${n} came back to you. Read why, then do them or give them on. The oldest:`,
};
const opened = ref(new Set<string>());
function toggle(reason: string) {
  const next = new Set(opened.value);
  if (!next.delete(reason)) next.add(reason);
  opened.value = next;
}

const label = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
/** The register's columns, stated once and shared by its header and every row. */
const cols = "@2xl:grid-cols-[minmax(0,1fr)_8.5rem_8rem_3.5rem_6.5rem]";
/** A row's act, in the last column; on a phone the whole row opens the work instead. */
const actCls =
  "btn sm order-1 shrink-0 @max-md:hidden @2xl:order-none @2xl:col-start-5 @2xl:row-start-1 @2xl:justify-self-end";
</script>

<template>
  <HubShell top="Needs you" :line="needs ? summary : ''">
    <div :class="groups.length && 'xl:grid-cols-[minmax(0,1fr)_18rem]'" class="grid items-start gap-x-10 gap-y-12">
      <section aria-labelledby="needs-h" class="@container min-w-0" data-work-list>
        <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-4">
          <div class="min-w-0">
            <h1 id="needs-h" class="m-0 max-md:hidden text-h2 font-medium tracking-tight">Needs you</h1>
            <p v-if="needs && summary" class="m-0 max-md:hidden mt-1 font-ui text-sm text-muted">{{ summary }}</p>
          </div>
          <NuxtLink v-if="rows.length" :to="{ path: '/hub/next', query: { id: rows[0]!.id } }" class="btn primary sm">Start</NuxtLink>
        </div>

        <HubSkeleton v-if="needsQ.isPending.value" :rows="6" label="Loading what needs you" />

        <div
          v-else-if="needsQ.isError.value && !needs"
          role="alert"
          class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
        >
          <div class="min-w-0 grow basis-64">
            <p class="m-0 font-ui text-sm font-semibold text-danger">This list didn't load</p>
            <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ needsQ.error.value?.message }}</p>
          </div>
          <button class="btn outline danger sm" type="button" @click="needsQ.refetch()">Try again</button>
        </div>

        <!-- The empty state is a quiet box: what will show here and how it gets here (DESIGN.md §9, §11). -->
        <div v-else-if="!rows.length" class="flex flex-col gap-2 rounded-2 p-5 shadow-[inset_0_0_0_1px_var(--line)]">
          <p class="m-0 font-ui text-base font-semibold">Nothing needs you.</p>
          <p class="m-0 max-w-[36rem] font-ui text-sm text-muted">
            New work sent to you, and any agent's question, will show here first.
          </p>
        </div>

        <template v-else>
          <section
            v-for="(g, gi) in groups"
            :key="g.reason"
            :aria-labelledby="`grp-${g.reason}`"
            :class="gi ? 'mt-6' : 'mt-8'"
          >
            <h2 :id="`grp-${g.reason}`" class="m-0 flex items-baseline gap-2 border-b border-line-strong pb-2 font-ui text-sm font-semibold tracking-normal">
              {{ NEED_GROUP[g.reason] }}
              <span class="font-normal text-muted tabular-nums">{{ g.list.length }}</span>
            </h2>
            <!-- The column labels, once, under the first group's heading. -->
            <div
              v-if="!gi"
              aria-hidden="true"
              class="hidden gap-x-3 border-b border-line pt-2 pb-2 pl-4 @2xl:grid"
              :class="[cols, label]"
            >
              <span>Work</span><span>App</span><span>With</span><span class="text-right">Waiting</span><span />
            </div>
            <ol class="m-0 list-none p-0">
              <li
                v-for="r in opened.has(g.reason) ? g.list : g.list.slice(0, SHOWN)"
                :key="r.id"
                class="relative flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-3 pl-4 @2xl:grid @2xl:items-baseline"
                :class="cols"
              >
                <div class="min-w-0 grow basis-[calc(100%-6rem)] @2xl:basis-auto">
                  <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-sm">
                    <!-- On a phone the whole row opens it, and its button goes: beside the title it
                         took a third of the width and squeezed the title onto extra lines, to do what
                         the title already did (2026-11-06). The choices sit above the row's link. -->
                    <NuxtLink :to="needHref(r)" class="font-medium text-fg no-underline hover:underline @max-md:after:absolute @max-md:after:inset-0"><AppLinked :text="r.title" inert /></NuxtLink>
                    <span v-if="r.changed" class="changed text-xs font-medium text-changed">Changed · {{ r.changed }}</span>
                  </p>
                  <p v-if="needSecondLine(r)" class="m-0 mt-1 font-ui text-xs break-words text-muted">
                    <AppLinked :text="r.said ? `“${needSecondLine(r)}”` : needSecondLine(r)" />
                  </p>
                  <HubChoices
                    v-if="r.choices?.length"
                    :id="r.id"
                    :choices="r.choices"
                    compact
                    class="relative z-10 mt-2"
                  />
                </div>
                <button
                  v-if="r.reason === 'asking'"
                  type="button"
                  :class="actCls"
                  :aria-expanded="replying === r.id"
                  @click="replying = replying === r.id ? '' : r.id"
                >
                  Reply
                </button>
                <button
                  v-else-if="r.reason === 'untaken'"
                  type="button"
                  :class="actCls"
                  :disabled="taking === r.id"
                  @click="take(r.id)"
                >
                  {{ taking === r.id ? "Taking…" : NEED_VERB.untaken }}
                </button>
                <HubNeedShip v-else-if="r.topic" :topic="r.topic" :class="actCls" />
                <NuxtLink v-else :to="needHref(r)" :class="actCls">{{ NEED_VERB[r.reason] }}</NuxtLink>
                <HubNeedReply
                  v-if="replying === r.id"
                  :id="r.id"
                  class="relative z-10 order-3 basis-full pt-2 @2xl:order-none @2xl:col-span-full"
                  @done="replying = ''"
                />
                <span class="order-2 flex min-w-0 items-baseline gap-2 font-ui text-xs @2xl:order-none @2xl:col-start-2 @2xl:row-start-1 @2xl:text-sm">
                  <template v-if="r.project">
                    <span class="project-mark h-3.5 w-[3px] shrink-0 self-center rounded-[1px]" :data-tone="toneOf(r.project)" aria-hidden="true" />
                    <span class="min-w-0 break-words">{{ r.project.title }}</span>
                  </template>
                </span>
                <span class="order-2 min-w-0 font-ui text-xs break-words text-muted @max-2xl:-ml-2 @2xl:order-none @2xl:col-start-3 @2xl:row-start-1 @2xl:text-sm @2xl:text-fg">
                  <span class="mr-1 @2xl:hidden" aria-hidden="true">·</span>{{ needWith(r) }}
                </span>
                <span class="order-2 font-ui text-xs text-muted tabular-nums @max-2xl:-ml-2 @2xl:order-none @2xl:col-start-4 @2xl:row-start-1 @2xl:text-right @2xl:text-sm @2xl:text-fg">
                  <span class="mr-1 @2xl:hidden" aria-hidden="true">·</span>{{ age(r.since, now) }}
                </span>
              </li>
            </ol>
            <button
              v-if="g.list.length > SHOWN"
              type="button"
              class="linkish mt-2 font-ui text-xs text-muted"
              :aria-expanded="opened.has(g.reason)"
              @click="toggle(g.reason)"
            >
              {{ opened.has(g.reason) ? "Show fewer" : `Show all ${g.list.length}` }}
            </button>
          </section>
        </template>

      </section>

      <aside v-if="groups.length" class="hidden min-w-0 flex-col gap-6 xl:flex" aria-label="Next steps">
        <section aria-labelledby="rail-h" class="flex flex-col gap-3">
          <h2 id="rail-h" class="m-0 border-b border-line-strong pb-2 font-ui text-sm font-semibold tracking-normal">Next steps</h2>
          <article
            v-for="g in groups"
            :key="g.reason"
            class="relative flex flex-col gap-2 rounded-3 border border-line bg-raised px-4 py-3"
          >
            <p :class="label" class="m-0 flex items-baseline gap-2">
              {{ NEED_GROUP[g.reason] }}
              <span class="tabular-nums">{{ g.list.length }}</span>
            </p>
            <p class="m-0 font-ui text-sm text-fg">{{ RAIL[g.reason](g.list.length) }}</p>
            <p v-if="g.list[0]!.changed" class="changed m-0 font-ui text-xs font-medium text-changed">Changed · {{ g.list[0]!.changed }}</p>
            <NuxtLink :to="needHref(g.list[0]!)" class="font-ui text-sm font-medium break-words text-fg no-underline hover:underline">
              <AppLinked :text="g.list[0]!.title" inert />
            </NuxtLink>
            <p v-if="g.list[0]!.said" class="m-0 font-ui text-xs break-words text-muted">“<AppLinked :text="needSecondLine(g.list[0]!)" />”</p>
            <p class="m-0 font-ui text-xs text-muted">
              <span class="tabular-nums">{{ age(g.list[0]!.since, now) }}</span> · {{ needWith(g.list[0]!) }}
            </p>
            <HubChoices v-if="g.list[0]!.choices?.length" :id="g.list[0]!.id" :choices="g.list[0]!.choices!" compact />
            <template v-else>
              <div class="flex flex-wrap gap-2 pt-1">
                <button
                  v-if="g.reason === 'asking'"
                  type="button"
                  class="btn sm"
                  :aria-expanded="replying === `rail:${g.list[0]!.id}`"
                  @click="replying = replying === `rail:${g.list[0]!.id}` ? '' : `rail:${g.list[0]!.id}`"
                >
                  Reply
                </button>
                <button
                  v-else-if="g.reason === 'untaken'"
                  type="button"
                  class="btn sm"
                  :disabled="taking === g.list[0]!.id"
                  @click="take(g.list[0]!.id)"
                >
                  {{ taking === g.list[0]!.id ? "Taking…" : NEED_VERB.untaken }}
                </button>
                <HubNeedShip v-else-if="g.list[0]!.topic" :topic="g.list[0]!.topic" class="btn sm" />
                <NuxtLink v-else :to="needHref(g.list[0]!)" class="btn sm">{{ NEED_VERB[g.reason] }}</NuxtLink>
              </div>
              <HubNeedReply v-if="replying === `rail:${g.list[0]!.id}`" :id="g.list[0]!.id" @done="replying = ''" />
            </template>
          </article>
        </section>

      </aside>
    </div>
  </HubShell>
</template>
