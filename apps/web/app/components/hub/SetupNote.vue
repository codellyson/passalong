<!--
  Setup on Home, as a checklist (2026-12-17): three steps, a ring saying how far along, and only the
  current step open with what it gets you, how long it takes and one button. Seven equal links read
  as homework and people left. A step ticks itself when the thing exists, not only when setup's
  page says so: an agent signed in or a CLI token, the team named, a project in it. Each tick
  plays the card sound and opens the next step; the last says "You're set up." once, and the card is
  gone on the next visit. Only for someone who runs a team or has none: an invited teammate has
  nothing to set up. Dismiss is in the "…" menu.
-->
<script setup lang="ts">
import { CHECKLIST, NO_SETUP, type SetupState, type SetupStep } from "~/utils/setup";

const { data, api, json, setMe, projectsQ, need } = useHub();
// Whether anything has been finished yet decides the last step; tokens say a CLI is signed in.
need("work", "tokens");
const { data: apps } = useConnectors();
const route = useRoute();
const router = useRouter();

const me = computed(() => data.value.me);
const setup = computed<SetupState>(() => me.value?.setup ?? NO_SETUP);
const team = computed(() => me.value?.teams.find((t) => t.role === "owner") ?? null);
const eligible = computed(
  () => Boolean(me.value?.setup) && (!me.value?.teams.length || Boolean(team.value)),
);

/** Done by setup's page, or by doing the thing anywhere. */
const real = computed<Record<SetupStep, boolean>>(() => ({
  agents: (apps.value?.length ?? 0) > 0 || data.value.tokens.length > 0,
  team: false,
  projects: (projectsQ.data.value?.projects ?? []).some(
    (p) => !p.parent_id && (p.team_slug || "") === (team.value?.slug ?? ""),
  ),
  know: false,
  people: false,
  groups: false,
  inbox: false,
}));
const isDone = (id: SetupStep) => setup.value.done.includes(id) || real.value[id];
/** What was done elsewhere is saved as done, so setup's page counts it too. */
watch(
  () =>
    eligible.value
      ? CHECKLIST.filter((s) => real.value[s.id] && !setup.value.done.includes(s.id)).map(
          (s) => s.id,
        )
      : [],
  async (missed, before) => {
    if (missed.join() === before?.join()) return;
    for (const s of missed) {
      const got = await api<{ setup: SetupState }>(
        "/v1/me/setup",
        json("PUT", { step: s, as: "done" }),
      ).catch(() => null);
      if (got && me.value) setMe({ ...me.value, setup: got.setup });
    }
  },
  { immediate: true },
);
const doneCount = computed(() => CHECKLIST.filter((s) => isDone(s.id)).length);
const current = computed(() => CHECKLIST.find((s) => !isDone(s.id)));

/**
 * Work has gone all the way through: something was finished. The loop works, and what is left of
 * setup is optional, so it stops asking. Needs you said "5 steps left" over work its agent had
 * already handed in (2026-11-07).
 */
const goneThrough = computed(() =>
  data.value.work.some((w) => w.status === "done" && w.outcome === "finished"),
);
/** The last tick happened on this visit, or setup's page just sent them here: say so once. */
const justFinished = ref(false);
const finished = computed(() => route.query.setup === "done" || justFinished.value);
const show = computed(
  () =>
    eligible.value &&
    !setup.value.dismissed &&
    (finished.value || (doneCount.value < CHECKLIST.length && !goneThrough.value)),
);

/** A step that ticks while the card is on screen: the card sound, a check that pops, then the next. */
const ticked = ref<SetupStep | "">("");
watch(doneCount, (n, before) => {
  if (!show.value || before === undefined || n <= before) return;
  ticked.value = CHECKLIST.filter((s) => isDone(s.id)).at(-1)?.id ?? "";
  cardSound();
  if (n === CHECKLIST.length) justFinished.value = true;
});

/** The ring: how far along, as a circle 32px across. */
const R = 13;
const RING = 2 * Math.PI * R;

const busy = ref(false);
async function putAway() {
  busy.value = true;
  try {
    const got = await api<{ setup: SetupState }>("/v1/me/setup", json("PUT", { dismissed: true }));
    if (got && me.value) setMe({ ...me.value, setup: got.setup });
    if (route.query.setup) {
      const { setup: _, ...rest } = route.query;
      await router.replace({ query: rest });
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section v-if="show" aria-labelledby="setup-h" class="settle mb-10 flex flex-col gap-4 rounded-3 border border-line bg-raised px-5 py-4">
    <div class="flex items-center gap-4">
      <svg class="size-8 shrink-0 -rotate-90" viewBox="0 0 32 32" role="img" :aria-label="`${doneCount} of ${CHECKLIST.length} done`">
        <circle cx="16" cy="16" :r="R" fill="none" stroke="var(--line)" stroke-width="3" />
        <circle
          cx="16"
          cy="16"
          :r="R"
          fill="none"
          stroke="var(--accent)"
          stroke-width="3"
          stroke-linecap="round"
          :stroke-dasharray="RING"
          :stroke-dashoffset="RING * (1 - doneCount / CHECKLIST.length)"
          class="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div class="min-w-0 grow">
        <h2 id="setup-h" class="m-0 font-ui text-base font-medium tracking-normal text-fg">
          {{ current ? "Get set up" : "You're set up." }}
        </h2>
        <p class="m-0 font-ui text-sm text-muted">
          <template v-if="current"><span class="tabular-nums">{{ doneCount }} of {{ CHECKLIST.length }}</span> done</template>
          <template v-else>Say what needs doing in New, and your team's agents take it from there.</template>
        </p>
      </div>
      <NuxtLink v-if="!current" to="/hub/new" class="btn primary sm" @click="putAway">New</NuxtLink>
      <HubPopMenu v-else v-slot="{ close }" label="More for setup" menu-class="w-40">
        <button class="menu-item" type="button" role="menuitem" :disabled="busy" @click="close(); putAway()">Dismiss</button>
      </HubPopMenu>
    </div>

    <ol v-if="current" class="m-0 flex list-none flex-col p-0">
      <li v-for="s in CHECKLIST" :key="s.id" class="m-0 border-t border-line">
        <div v-if="s === current" class="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
          <span class="grid size-5 shrink-0 place-items-center rounded-full border-2 border-accent" aria-hidden="true" />
          <div class="min-w-0 grow basis-64">
            <p class="m-0 font-ui text-sm font-medium text-fg">{{ s.name }} <span class="font-normal text-muted">· {{ s.time }}</span></p>
            <p class="m-0 mt-0.5 font-ui text-sm text-muted">{{ s.gain }}</p>
          </div>
          <NuxtLink :to="`/hub/start?step=${s.id}`" class="btn primary sm">Start</NuxtLink>
        </div>
        <p v-else class="m-0 flex items-center gap-4 py-2.5 font-ui text-sm" :class="isDone(s.id) ? 'text-fg' : 'text-muted'">
          <span
            class="grid size-5 shrink-0 place-items-center rounded-full"
            :class="[isDone(s.id) ? 'bg-fg text-bg' : 'border border-line-strong', ticked === s.id ? 'tick-pop' : '']"
            aria-hidden="true"
          >
            <AppIcon v-if="isDone(s.id)" name="check" :size="12" />
          </span>
          {{ s.name }}<span class="sr-only">{{ isDone(s.id) ? ", done" : ", later" }}</span>
        </p>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.tick-pop {
  animation: tick-pop 320ms cubic-bezier(0.2, 0, 0, 1);
}
@keyframes tick-pop {
  0% {
    scale: 0.25;
    opacity: 0;
  }
  100% {
    scale: 1;
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tick-pop {
    animation: none;
  }
}
</style>
