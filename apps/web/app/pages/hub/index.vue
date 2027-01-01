<!--
  Home: where the person doing the work starts the day (2026-12-17). The one thing to do next, how
  much waits where, the projects that changed since they last looked, and what was finished lately.
  Every part opens a page that already holds the rest: Needs you (/hub/needs) is the full queue,
  Work is the board, Requests is what customers ask for. Nothing about the team, no greeting.

  Next is the server's first row of `GET /v1/needs`, said in full with its act; Start goes through
  them all one at a time (/hub/next).
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import type { NeedRow, Needs } from "~/types/hub";
import { counted, waitedFor } from "~/utils/phone";
import { age, projectsFrom, toneOf } from "~/utils/projects";

// Inline: definePageMeta is lifted out of this script and cannot see its variables.
definePageMeta({
  middleware: async (to) => {
    // Someone with no team who never touched setup sets up before Needs you renders, so the
    // register never flashes on the way (pages/hub/start.vue). On a first load the server asks,
    // with the session cookie the request carried, and answers with a redirect; a redirect made
    // while the client hydrates left a blank page. Moving here inside the app, the client asks, and
    // the answer is cached as the shell's own `me`.
    type MeLike = Parameters<typeof needsSetup>[0];
    const app = useNuxtApp();
    let me: MeLike = null;
    if (import.meta.server) {
      me = await useRequestFetch()<MeLike>("/v1/me").catch(() => null);
    } else if (!app.isHydrating) {
      const hub = useHub();
      hub.adoptToken();
      me = await app.$queryClient
        .fetchQuery({
          queryKey: hubKeys.me,
          queryFn: () => hub.api<MeLike>("/v1/me"),
          staleTime: 30_000,
        })
        .catch(() => null);
    }
    if (needsSetup(me)) return navigateTo("/hub/start", { replace: true });
  },
});

usePage({
  title: "Home · Passalong",
  description: "What to do next, what waits on you, and what changed.",
  noindex: true,
});

const { data, needsQ, projectsQ, ready, reads, need, onReopen, onPersonTaskTake, refresh } =
  useHub();
need("work");
const noTeam = computed(() => Boolean(data.value.me) && !data.value.me?.teams.length);
const needs = computed<Needs | null>(() => needsQ.data.value ?? null);
const rows = computed(() => needs.value?.rows ?? []);
const lead = computed<NeedRow | undefined>(() => rows.value[0]);
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(tick));

const nameOf = useColumnNames();
const boardTeam = useBoardTeam();
const topicsQ = useQuery({ ...reads.topics("decide"), enabled: ready });
const inboxQ = useQuery({ ...reads.inbox(), enabled: ready });
/** Each count opens the page that holds what it counts; a zero stays, greyed, so the line never moves. */
const counts = computed(() => [
  { n: rows.value.length, label: "Need you", to: "/hub/needs" },
  {
    n: data.value.work.filter((g) => g.stage === "working" && g.held_by?.some((h) => h.you)).length,
    label: `${nameOf(boardTeam.value, "working")}, yours`,
    to: "/hub/work?mine=1",
  },
  { n: inboxQ.data.value?.waiting ?? 0, label: "Waiting for a reply", to: "/hub/inbox" },
  { n: topicsQ.data.value?.counts.decide ?? 0, label: "Requests to decide", to: "/hub/requests" },
]);
/** The top of the page on a phone: how many things need you, and the one that can least wait. */
const top = computed(() => {
  if (!needs.value) return "Home";
  const n = rows.value.length;
  return n ? `${counted(n, "thing")} need${n === 1 ? "s" : ""} you` : "Nothing needs you";
});
const line = computed(() => {
  if (!needs.value) return "";
  const first = (xs: NeedRow[]) => xs.toSorted((a, b) => a.since.localeCompare(b.since))[0];
  const asking = first(rows.value.filter((r) => r.reason === "asking"));
  if (asking)
    return `${rows.value.length === 1 ? "It" : "One"} has held up an agent for ${waitedFor(asking.since, now.value)}.`;
  const oldest = first(rows.value);
  if (oldest)
    return `${rows.value.length === 1 ? "It" : "The oldest"} has waited ${waitedFor(oldest.since, now.value)}.`;
  const people = inboxQ.data.value?.waiting ?? 0;
  return people
    ? `${counted(people, "customer")} ${people === 1 ? "is" : "are"} waiting for a reply.`
    : "New work and agents' questions show here first.";
});
/** What comes after the one in front of you, and the customers who have waited longest. */
const AFTER = 3;
const after = computed(() => rows.value.slice(1, 1 + AFTER));
const customers = computed(() => (inboxQ.data.value?.conversations ?? []).slice(0, 2));
const changed = computed(() =>
  projectsFrom(projectsQ.data.value?.projects ?? [])
    .filter((p) => p.changed)
    .slice(0, 5),
);

const asks = computed(() => lead.value?.reason === "asking" && Boolean(needSecondLine(lead.value)));

const href = (r: { id: string }) => `/hub/w/${r.id}`;
const replying = ref("");
const taking = ref("");
async function take(id: string) {
  taking.value = id;
  const ok = await onPersonTaskTake(id);
  taking.value = "";
  if (ok) await navigateTo(href({ id }));
}

const opened = ref(new Set<string>());
function toggle(key: string) {
  const next = new Set(opened.value);
  if (!next.delete(key)) next.add(key);
  opened.value = next;
}
const SHOWN = 5;
const reopening = ref("");
const reopenBusy = ref(false);
async function sendReopen(id: string, form: HTMLFormElement) {
  const why = field(form, "why").trim();
  if (!why) return;
  reopenBusy.value = true;
  const ok = await onReopen(id, why);
  reopenBusy.value = false;
  if (ok) {
    reopening.value = "";
    await refresh(hubKeys.needs);
  }
}

/** The finished list's columns, as Needs you's register has them. */
const cols = "@2xl:grid-cols-[minmax(0,1fr)_8.5rem_8rem_3.5rem_6.5rem]";
/** Reopen stays on a phone, above the row's link: a closed row's title does not reopen it. */
const reopenCls =
  "btn sm relative z-10 order-1 shrink-0 @2xl:order-none @2xl:col-start-5 @2xl:row-start-1 @2xl:justify-self-end";
const heading =
  "m-0 flex items-baseline gap-2 border-b border-line-strong pb-2 font-ui text-sm font-semibold tracking-normal";
</script>

<template>
  <HubShell :top="top" :line="line">
    <template #tabs><span class="phone-tab" data-on>Now</span></template>
    <div class="flex flex-col gap-10 max-md:gap-8">
      <h1 class="sr-only max-md:hidden">Home</h1>
      <!-- On a phone these come after what needs you: the page opens on that. -->
      <div v-if="data.me" class="flex flex-col empty:hidden max-md:order-1 [&>:last-child]:mb-0">
        <HubNameNote />
        <HubRepoQuestions />
        <HubJobSort brief />
        <HubSetupNote />
        <HubInboxTip />
        <HubPushNote />
      </div>

      <section aria-label="Next" class="flex flex-col">
        <HubSkeleton v-if="needsQ.isPending.value" :rows="2" label="Loading what's next" />
        <div
          v-else-if="needsQ.isError.value && !needs"
          role="alert"
          class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
        >
          <div class="min-w-0 grow basis-64">
            <p class="m-0 font-ui text-sm font-semibold text-danger">What's next didn't load</p>
            <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ needsQ.error.value?.message }}</p>
          </div>
          <button class="btn outline danger sm" type="button" @click="needsQ.refetch()">Try again</button>
        </div>
        <div v-else-if="!lead" class="flex flex-col gap-2 rounded-3 p-5 shadow-[inset_0_0_0_1px_var(--line)] max-md:p-0 max-md:shadow-none">
          <p class="m-0 font-ui text-base font-semibold max-md:font-reading max-md:text-[1.4375rem] max-md:font-normal">Nothing waits on you.</p>
          <p class="m-0 max-w-[36rem] font-ui text-sm text-muted">
            New work sent to you, and any agent's question, will show here first.
          </p>
          <div v-if="noTeam" class="mt-2 flex flex-col gap-2">
            <p class="m-0 font-ui text-sm text-muted">Someone sent you an invite? Paste it to join their team.</p>
            <HubInvitePaste label="Invite link" />
          </div>
        </div>
          <!-- Next: the server's first row, said in full, and the way into the rest one at a time. -->
          <section v-if="lead" aria-labelledby="lead-h" data-work-list class="relative flex flex-col gap-3 rounded-3 border border-line bg-raised py-4 pr-4 pl-5 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:p-0">
            <!-- On a phone a question is the biggest thing here, in the face you read in, and its work is
                 the small line over it. Anything else, the work is. -->
            <h2 id="lead-h" class="m-0 flex flex-wrap items-baseline gap-x-2 text-h3 font-medium tracking-tight break-words" :class="asks ? 'max-md:block max-md:font-ui max-md:text-sm max-md:font-normal max-md:tracking-normal max-md:text-muted' : 'max-md:font-reading max-md:text-[1.4375rem] max-md:leading-tight max-md:font-normal'">
              <span v-if="asks" class="md:hidden">{{ needWith(lead) }} asks, on </span>
              <NuxtLink :to="needHref(lead)" class="text-fg no-underline hover:underline"><AppLinked :text="lead.title" inert /></NuxtLink>
              <!-- A question with options says what it is once, in the line under them. -->
              <span v-if="lead.changed && !lead.choices?.length" class="changed font-ui text-xs font-medium text-changed">Changed · {{ lead.changed }}</span>
            </h2>
            <p v-if="needSecondLine(lead)" class="m-0 max-w-[65ch] font-ui text-sm break-words text-fg" :class="asks ? 'max-md:mb-1 max-md:font-reading max-md:text-[1.4375rem] max-md:leading-[1.28] max-md:tracking-[-0.01em]' : ''">
              <AppLinked :text="lead.said ? `“${needSecondLine(lead)}”` : needSecondLine(lead)" />
            </p>
            <!-- An agent's question with options: picked right here, nothing to open. -->
            <HubChoices v-if="lead.choices?.length" :id="lead.id" :choices="lead.choices" />
            <p class="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1 font-ui text-xs text-muted" :class="asks ? 'max-md:hidden' : 'max-md:order-first max-md:text-sm'">
              <span class="inline-flex items-center gap-1 self-center font-medium" :class="lead.reason === 'asking' || lead.reason === 'stuck' ? 'text-warn' : 'text-fg'"><AppIcon v-if="lead.reason === 'asking' || lead.reason === 'stuck'" :name="lead.reason === 'asking' ? 'asking' : 'quiet'" :size="14" />{{ NEED_GROUP[lead.reason] }}</span>
              <span aria-hidden="true">·</span>
              <span class="tabular-nums">{{ age(lead.since, now) }}</span>
              <span aria-hidden="true">·</span>
              <span class="break-words">{{ needWith(lead) }}</span>
              <template v-if="lead.project">
                <span aria-hidden="true">·</span>
                <span class="inline-flex min-w-0 items-baseline gap-2">
                  <span class="project-mark h-3 w-[3px] shrink-0 self-center rounded-[1px]" :data-tone="toneOf(lead.project)" aria-hidden="true" />
                  <span class="break-words">{{ lead.project.title }}</span>
                </span>
              </template>
            </p>
            <!-- Picking is the one thing to do on a question with options: the other ways on are
                 links, not buttons beside four cards. -->
            <p v-if="lead.choices?.length" class="m-0 flex flex-wrap gap-x-2 font-ui text-xs text-muted max-md:text-sm">
              <NuxtLink :to="needHref(lead)" class="text-muted">Answer in words</NuxtLink>
              <template v-if="rows.length > 1">
                <span aria-hidden="true">·</span>
                <NuxtLink :to="{ path: '/hub/next', query: { id: lead.id } }" class="text-muted">Go through all {{ rows.length }}</NuxtLink>
              </template>
            </p>
            <div v-else class="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
              <NuxtLink :to="{ path: '/hub/next', query: { id: lead.id } }" class="btn primary">Start</NuxtLink>
              <button
                v-if="lead.reason === 'asking'"
                type="button"
                class="btn"
                :aria-expanded="replying === lead.id"
                @click="replying = replying === lead.id ? '' : lead.id"
              >
                Reply
              </button>
              <button
                v-else-if="lead.reason === 'untaken'"
                type="button"
                class="btn"
                :disabled="taking === lead.id"
                @click="take(lead.id)"
              >
                {{ taking === lead.id ? "Taking…" : NEED_VERB.untaken }}
              </button>
              <HubNeedShip v-else-if="lead.topic" :topic="lead.topic" class="btn" />
              <NuxtLink v-else :to="needHref(lead)" class="btn">{{ NEED_VERB[lead.reason] }}</NuxtLink>
              <span v-if="rows.length > 1" class="font-ui text-xs text-muted">
                Start goes through all {{ rows.length }}, one at a time.
              </span>
            </div>
            <HubNeedReply v-if="replying === lead.id" :id="lead.id" class="max-w-[40rem]" @done="replying = ''" />
          </section>
      </section>

      <!-- A phone's Home goes on to the next things, and the customers waiting, in their own words. -->
      <section v-if="after.length || customers.length" aria-labelledby="after-h" class="md:hidden">
        <h2 id="after-h" class="m-0 font-ui text-sm font-medium tracking-normal text-muted">{{ lead ? "After that" : "Waiting for a reply" }}</h2>
        <ol class="m-0 list-none p-0">
          <li v-for="r in after" :key="r.id + r.reason" class="relative m-0 border-b border-line py-3.5 last:border-b-0">
            <p class="m-0 flex items-baseline justify-between gap-3 font-ui text-base">
              <NuxtLink :to="needHref(r)" class="min-w-0 font-medium break-words text-fg no-underline after:absolute after:inset-0"><AppLinked :text="r.title" inert /></NuxtLink>
              <span class="shrink-0 text-sm text-muted tabular-nums">{{ age(r.since, now) }}</span>
            </p>
            <p v-if="r.said" class="m-0 mt-0.5 line-clamp-2 font-reading text-[1.0625rem] leading-snug break-words">{{ needSecondLine(r) }}</p>
            <p class="m-0 mt-0.5 font-ui text-sm text-muted">{{ NEED_GROUP[r.reason] }}{{ r.with ? `, ${r.with}` : "" }}</p>
          </li>
          <li v-for="x in customers" :key="x.id" class="relative m-0 border-b border-line py-3.5 last:border-b-0">
            <p class="m-0 flex items-baseline justify-between gap-3 font-ui text-base">
              <NuxtLink :to="{ path: '/hub/inbox', query: { id: x.topic, who: x.id } }" class="min-w-0 font-medium break-words text-fg no-underline after:absolute after:inset-0">{{ x.name || "Someone" }} wrote</NuxtLink>
              <span class="shrink-0 text-sm text-muted tabular-nums">{{ age(x.at, now) }}</span>
            </p>
            <p class="m-0 mt-0.5 line-clamp-2 font-reading text-[1.0625rem] leading-snug break-words">{{ x.said || "Sent a file" }}</p>
          </li>
        </ol>
        <NuxtLink v-if="rows.length > 1 + AFTER" to="/hub/needs" class="btn mt-3">See all {{ rows.length }}</NuxtLink>
      </section>

      <nav aria-label="Counts" class="grid grid-cols-2 gap-3 max-md:hidden sm:grid-cols-4">
        <NuxtLink
          v-for="c in counts"
          :key="c.to"
          :to="c.to"
          class="flex flex-col gap-1 rounded-3 border border-line px-4 py-3 font-ui no-underline hover:border-line-strong"
          :class="c.n ? 'text-fg' : 'text-muted'"
        >
          <span class="text-h3 font-medium tabular-nums">{{ c.n }}</span>
          <span class="text-sm" :class="c.n ? 'text-muted' : ''">{{ c.label }}</span>
        </NuxtLink>
      </nav>

      <section v-if="changed.length" aria-labelledby="changed-h" class="max-md:order-2">
        <h2 id="changed-h" :class="heading">Changed since you looked</h2>
        <ul class="m-0 list-none p-0">
          <li v-for="p in changed" :key="p.id" class="m-0 border-b border-line">
            <NuxtLink :to="`/hub/apps/${p.id}`" class="flex items-baseline gap-3 py-3 pl-4 font-ui text-sm text-fg no-underline hover:underline">
              <span class="project-mark h-3.5 w-[3px] shrink-0 self-center rounded-[1px]" :data-tone="p.tone" aria-hidden="true" />
              <span class="shrink-0 font-medium">{{ p.title }}</span>
              <span class="min-w-0 truncate text-muted">{{ p.changed }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

        <!-- Closed work sits under what waits on you, on the same columns: in an 18rem rail beside
             a short list it wrapped each title over five lines and left the page empty (2026-12-08). -->
        <section v-if="needs" aria-labelledby="closed-h" class="@container max-md:order-2" data-work-list>
          <h2 id="closed-h" :class="heading">
            Done lately
            <span class="font-normal text-muted tabular-nums">{{ needs.closed.length }}</span>
          </h2>
          <p v-if="!needs.closed.length" class="m-0 py-3 font-ui text-sm text-muted">Nothing was finished this week.</p>
          <ol v-else class="m-0 list-none p-0">
            <li
              v-for="c in opened.has('closed') ? needs.closed : needs.closed.slice(0, SHOWN)"
              :key="c.id"
              class="relative flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-3 pl-4 @2xl:grid @2xl:items-baseline"
              :class="cols"
            >
              <p class="m-0 min-w-0 grow basis-[calc(100%-6rem)] font-ui text-sm @2xl:basis-auto">
                <span v-if="c.changed" class="mr-2 inline-block size-1.5 rounded-full bg-changed align-middle" role="img" aria-label="Changed since you last looked" />
                <NuxtLink :to="`/hub/w/${c.id}`" class="font-medium text-fg no-underline hover:underline @max-md:after:absolute @max-md:after:inset-0"><AppLinked :text="c.title" inert /></NuxtLink>
              </p>
              <button
                type="button"
                :class="reopenCls"
                :aria-expanded="reopening === c.id"
                @click="reopening = reopening === c.id ? '' : c.id"
              >
                Reopen
              </button>
              <form
                v-if="reopening === c.id"
                class="relative z-10 order-3 flex basis-full gap-2 pt-2 @2xl:order-none @2xl:col-span-full"
                @submit.prevent="sendReopen(c.id, $event.target as HTMLFormElement)"
              >
                <label class="sr-only" :for="`why-${c.id}`">Why reopen it?</label>
                <input :id="`why-${c.id}`" name="why" class="h-8 min-w-0 grow text-sm" placeholder="What's still wrong" required />
                <button class="btn primary sm" type="submit" :disabled="reopenBusy">
                  {{ reopenBusy ? "Reopening…" : "Reopen" }}
                </button>
              </form>
              <span class="order-2 flex min-w-0 items-baseline gap-2 font-ui text-xs @2xl:order-none @2xl:col-start-2 @2xl:row-start-1 @2xl:text-sm">
                <template v-if="c.project">
                  <span class="project-mark h-3.5 w-[3px] shrink-0 self-center rounded-[1px]" :data-tone="toneOf(c.project)" aria-hidden="true" />
                  <span class="min-w-0 break-words">{{ c.project.title }}</span>
                </template>
              </span>
              <span class="order-2 min-w-0 font-ui text-xs break-words text-muted @max-2xl:-ml-2 @2xl:order-none @2xl:col-start-3 @2xl:row-start-1 @2xl:text-sm @2xl:text-fg">
                <span class="mr-1 @2xl:hidden" aria-hidden="true">·</span>{{ c.by || "Finished" }}
              </span>
              <span class="order-2 font-ui text-xs text-muted tabular-nums @max-2xl:-ml-2 @2xl:order-none @2xl:col-start-4 @2xl:row-start-1 @2xl:text-right @2xl:text-sm @2xl:text-fg">
                <span class="mr-1 @2xl:hidden" aria-hidden="true">·</span>{{ age(c.at, now) }}
              </span>
            </li>
          </ol>
          <button
            v-if="needs.closed.length > SHOWN"
            type="button"
            class="linkish mt-2 font-ui text-xs text-muted"
            :aria-expanded="opened.has('closed')"
            @click="toggle('closed')"
          >
            {{ opened.has('closed') ? "Show fewer" : `Show all ${needs.closed.length}` }}
          </button>
        </section>
    </div>
  </HubShell>
</template>
