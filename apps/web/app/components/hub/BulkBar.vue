<!--
  The board's bulk bar: what to do with every ticked card at once. Give to…, Move to…, Archive…
  and Clear. Each says how many it will touch, because a selection can mix work each act applies to
  and work it does not, and each asks in place before it does anything: pick, then confirm or keep
  them. The same routes as the single acts (`onBulk`); the board reloads after.

  Ink and flat, over the foot of the page, taking no room until something is ticked, so the board
  does not move when you tick.
-->
<script setup lang="ts">
import type { Stage } from "~/composables/useWorkLists";
import type { Work } from "~/types/hub";

type Person = { id: string; label: string; to: string };
const props = defineProps<{
  picked: Work[];
  people: Person[] | null;
  groups: { slug: string; name: string }[];
  me: { id: string; to: string } | null;
  team: string;
}>();
const emit = defineEmits<{ clear: []; said: [text: string] }>();
const { onBulk } = useHub();
const boardTeam = useBoardTeam();
const columnName = useColumnNames();
const nameOf = (id: Stage) => columnName(boardTeam.value, id);

const givable = computed(() => props.picked.filter((g) => g.team && g.stage !== "done"));
const toDraft = computed(() =>
  props.picked.filter((g) => g.stage === "todo" && !g.held_by?.length),
);
const toReady = computed(() => props.picked.filter((g) => g.stage === "draft"));
const toWorking = computed(() => props.picked.filter((g) => g.stage === "todo"));
const toDone = computed(() =>
  props.picked.filter((g) => g.stage === "todo" || g.stage === "working" || g.stage === "review"),
);
const archivable = computed(() => props.picked.filter((g) => g.manage && g.status !== "done"));

const choices = computed(() =>
  props.people
    ? [
        ...(props.me ? [{ to: props.me.to, label: "You" }] : []),
        ...props.people.filter((p) => p.id !== props.me?.id),
        ...props.groups.map((t) => ({ to: `#${t.slug}`, label: t.name || t.slug })),
        { to: "", label: `Everyone in ${props.team}` },
      ]
    : [],
);

const n = (k: number) => `${k} ${k === 1 ? "piece of work" : "pieces of work"}`;

/** Where the bar is: its acts, a choice to make, or a question before an act. */
type Ask = {
  text: string;
  verb: string;
  ids: string[];
  act: Parameters<typeof onBulk>[1];
  done: string;
};
const step = ref<"" | "give" | "move" | "copy">("");
const asking = ref<Ask | null>(null);
const busy = ref(false);

function give(c: { to: string; label: string }) {
  const ids = givable.value.map((g) => g.id);
  asking.value = {
    text: `Give ${n(ids.length)} to ${c.label}?`,
    verb: "Give",
    ids,
    act: { give: c.to },
    done: `Gave ${n(ids.length)} to ${c.label}.`,
  };
}
function move(to: "draft" | "todo" | "working" | "done") {
  if (to === "working" || to === "done") {
    const ids = (to === "working" ? toWorking.value : toDone.value).map((g) => g.id);
    asking.value =
      to === "working"
        ? {
            text: `Take ${n(ids.length)} yourself? They move to ${nameOf("working")}, held by you.`,
            verb: "I'll do these",
            ids,
            act: { take: true },
            done: `Took ${n(ids.length)}. They're in progress.`,
          }
        : {
            text: `Finish ${n(ids.length)}? They move to ${nameOf("done")}.`,
            verb: "Finish",
            ids,
            act: { finish: true },
            done: `Finished ${n(ids.length)}.`,
          };
    return;
  }
  const ids = (to === "draft" ? toDraft.value : toReady.value).map((g) => g.id);
  asking.value =
    to === "draft"
      ? {
          text: `Move ${n(ids.length)} to ${nameOf("draft")}? No one is notified until it is ready again.`,
          verb: `Move to ${nameOf("draft")}`,
          ids,
          act: { status: "draft" },
          done: `Moved ${n(ids.length)} to ${nameOf("draft")}.`,
        }
      : {
          text: `Move ${n(ids.length)} to ${nameOf("todo")}? Whoever each one is for is notified.`,
          verb: `Move to ${nameOf("todo")}`,
          ids,
          act: { status: "ready" },
          done: `Moved ${n(ids.length)} to ${nameOf("todo")}.`,
        };
}
function archive() {
  const ids = archivable.value.map((g) => g.id);
  asking.value = {
    text: `Archive ${n(ids.length)}? They go to ${nameOf("done")}; nothing is deleted.`,
    verb: "Archive",
    ids,
    act: { status: "done" },
    done: `Archived ${n(ids.length)}.`,
  };
}
async function confirm() {
  const a = asking.value;
  if (!a) return;
  busy.value = true;
  const ok = await onBulk(a.ids, a.act);
  busy.value = false;
  if (ok) cardSound();
  emit("said", ok === a.ids.length ? a.done : `${ok} of ${a.ids.length} went through.`);
  reset();
  emit("clear");
}
/** One line per ticked card, so the whole set pastes into a chat or an agent at once. */
function copyAll(lines: string[], e: Event) {
  copy(lines.join("\n"), e.currentTarget as HTMLElement);
}
function reset() {
  asking.value = null;
  step.value = "";
}
watch(
  () => props.picked.length,
  (k) => {
    if (!k) reset();
  },
);

/**
 * The acts on the bar's top row: keys like every other button in the hub (DESIGN.md §11), the
 * open one ringed in coral, the active colour (2026-11-18). They were flat on the bar's own colours before.
 */
const ghost =
  "btn sm gap-1.5 aria-expanded:!border-accent aria-expanded:!shadow-[0_0_0_1px_var(--accent)] max-sm:!h-auto max-sm:!flex-col max-sm:!gap-1 max-sm:!rounded-2 max-sm:!px-2 max-sm:!py-1.5 max-sm:!text-[0.6875rem]";
/** A choice under an act (who to give it to, where to move it): a key like every other button in the hub (DESIGN.md §11). */
const choice = "btn sm";
const solid = "btn sm !border-on-ink !bg-on-ink !text-ink";
</script>

<template>
  <div
    v-if="picked.length"
    class="appears fixed bottom-[calc(var(--dock)+1.5rem)] left-1/2 z-30 flex w-[min(48rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-3 rounded-3 border border-ink bg-ink px-3 py-2.5 text-on-ink shadow-[0_12px_32px_-8px_oklch(0_0_0/0.45)] md:left-[calc(50%+7.5rem)] md:w-[min(48rem,calc(100vw-17rem))]"
    role="region"
    aria-label="Selected work"
    @keydown.esc="asking || step ? reset() : emit('clear')"
  >
    <!-- On a phone, one row like a phone's own selection toolbar: each act an icon over a short
         word, so all of them fit beside the count instead of breaking over three ragged rows
         (2026-11-06). The choices and questions below still wrap: they hold sentences. -->
    <div class="flex flex-wrap items-center gap-x-1 gap-y-2 font-ui text-sm max-sm:flex-nowrap max-sm:justify-between">
      <!-- What the acts below apply to, first and loudest: the count in a badge. -->
      <span class="mr-1 flex items-center gap-2 pr-2 font-medium">
        <span class="grid h-6 min-w-6 place-items-center rounded-full bg-coral px-1.5 text-xs font-semibold tabular-nums text-accent-fg">{{ picked.length }}</span>
        <span class="max-sm:sr-only">selected</span>
      </span>
      <span class="mr-1 hidden h-5 w-px bg-on-ink/20 sm:block" aria-hidden="true" />
      <button v-if="people && givable.length" :class="ghost" type="button" :aria-expanded="step === 'give'" @click="step = step === 'give' ? '' : 'give'; asking = null">
        <AppIcon name="give" /><span class="max-sm:hidden">Give to…</span><span class="sm:hidden">Give</span>
      </button>
      <button v-if="toDraft.length || toReady.length || toWorking.length || toDone.length" :class="ghost" type="button" :aria-expanded="step === 'move'" @click="step = step === 'move' ? '' : 'move'; asking = null">
        <AppIcon name="board" /><span class="max-sm:hidden">Move to…</span><span class="sm:hidden">Move</span>
      </button>
      <button :class="ghost" type="button" :aria-expanded="step === 'copy'" @click="step = step === 'copy' ? '' : 'copy'; asking = null">
        <AppIcon name="copy" /><span class="max-sm:hidden">Copy…</span><span class="sm:hidden">Copy</span>
      </button>
      <button v-if="archivable.length" :class="ghost" type="button" @click="step = ''; archive()">
        <AppIcon name="archive" /><span class="max-sm:hidden">Archive {{ archivable.length }}…</span><span class="sm:hidden">Archive</span>
      </button>
      <button
        class="grid size-8 sm:ml-auto shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-on-ink/70 hover:bg-on-ink/10 hover:text-on-ink"
        type="button"
        title="Clear the selection (Esc)"
        aria-label="Clear the selection"
        @click="emit('clear')"
      >
        <AppIcon name="x" />
      </button>
    </div>

    <div v-if="asking" class="flex flex-wrap items-center gap-2 border-t border-on-ink/15 pt-3 font-ui text-sm" role="alert">
      <span class="mr-auto">{{ asking.text }}</span>
      <button :class="solid" type="button" :disabled="busy" @click="confirm">{{ busy ? "Working…" : asking.verb }}</button>
      <button :class="choice" type="button" :disabled="busy" @click="asking = null">Keep them</button>
    </div>
    <div v-else-if="step === 'give'" class="flex flex-wrap items-center gap-2 border-t border-on-ink/15 pt-3 font-ui text-sm" role="group" aria-label="Give to">
      <span class="mr-2 text-on-ink/70">Give {{ givable.length }} to</span>
      <button v-for="c in choices" :key="c.to || 'everyone'" :class="choice" type="button" @click="give(c)">{{ c.label }}</button>
    </div>
    <div v-else-if="step === 'copy'" class="flex flex-wrap items-center gap-2 border-t border-on-ink/15 pt-3 font-ui text-sm" role="group" aria-label="Copy">
      <span class="mr-2 text-on-ink/70">Copy {{ picked.length }} as</span>
      <button :class="choice" type="button" @click="copyAll(picked.map((g) => g.url), $event)"><span data-label>Copy links</span></button>
      <button :class="choice" type="button" @click="copyAll(picked.map((g) => `passalong take ${g.id}`), $event)"><span data-label>Commands for an agent</span></button>
    </div>
    <div v-else-if="step === 'move'" class="flex flex-wrap items-center gap-2 border-t border-on-ink/15 pt-3 font-ui text-sm" role="group" aria-label="Move to">
      <span class="mr-2 text-on-ink/70">Move to</span>
      <button v-if="toReady.length" :class="choice" type="button" @click="move('todo')">{{ nameOf("todo") }} ({{ toReady.length }})</button>
      <button v-if="toDraft.length" :class="choice" type="button" @click="move('draft')">{{ nameOf("draft") }} ({{ toDraft.length }})</button>
      <button v-if="toWorking.length" :class="choice" type="button" @click="move('working')">{{ nameOf("working") }} ({{ toWorking.length }})</button>
      <button v-if="toDone.length" :class="choice" type="button" @click="move('done')">{{ nameOf("done") }} ({{ toDone.length }})</button>
    </div>
  </div>
</template>
