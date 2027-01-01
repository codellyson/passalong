<!--
  One card on the Work board. The register's anatomy in a card: the title (its link covers the
  card), "Changed · <what>" in ink, led by an ink dot, when something changed since you last
  looked (the server's `changed`; no bar at the edge since 2026-11-18), then the project as a chip in its colour, the
  work's label, and the age in tabular figures. In progress adds one muted line: the state word
  when the hold needs somebody ("Went quiet", "Waiting on you"), who holds it with their face, and
  their last progress note. Done is
  quiet: muted title, how it got there, and when.

  Two controls: a quiet tick that selects it for the bulk bar (shown on hover or focus, and on
  every card once one is ticked; always on a tablet; on a phone its menu has Select), and the menu button, which opens the
  card's actions (HubCardMenu) — the keyboard's way to do everything dragging does. Right-clicking
  the card opens the same menu. Dragging is the board's (HubBoard): a press on the card is `grab`,
  and the browser's own drag of its link is refused.

  Everything here is cut to a line or three. Resting on the card shows all of it, and the full
  request, on a floating card (HubCardDetail).
-->
<script setup lang="ts">
import type { Work } from "~/types/hub";
import { age } from "~/utils/projects";

const props = defineProps<{
  work: Work;
  now: number;
  moving: boolean;
  /** Held in the air by a drag: this is the place it was lifted from. */
  lifted?: boolean;
  /** Has a tick; ticked; and whether any card is ticked, which keeps every tick shown. */
  pickable?: boolean;
  picked?: boolean;
  picking?: boolean;
  /** Its title is being edited, here on the card. */
  renaming?: boolean;
}>();
const emit = defineEmits<{
  menu: [x: number, y: number];
  grab: [e: PointerEvent];
  pick: [];
  renamed: [];
}>();

const titleLink = ref<{ $el: HTMLElement } | null>(null);
async function renamed(byKey: boolean) {
  emit("renamed");
  await nextTick();
  if (byKey) titleLink.value?.$el.focus();
}

const { onRename } = useHub();
const g = computed(() => props.work);

const done = computed(() => g.value.stage === "done");
const outcome = computed(() =>
  done.value && g.value.outcome ? (g.value.outcome === "archived" ? "Archived" : "Finished") : "",
);

/** The hold a card leads with: one that needs somebody first, else the first. */
const lead = computed(
  () =>
    (g.value.held_by ?? []).find((h) => h.health === "quiet" || h.health === "asking") ??
    g.value.held_by?.[0],
);
const STATE = {
  quiet: "Went quiet",
  asking: "Waiting on you",
} as const;
/** A person plainly, an agent by whose it is (DESIGN.md, "Who did it"). */
const holder = computed(() => {
  const h = lead.value;
  if (!h) return "";
  const who = h.you ? (h.agent ? "Your agent" : "You") : h.agent ? `${h.name}'s agent` : h.name;
  const more = (g.value.held_by?.length ?? 0) - 1;
  return more > 0 ? `${who} +${more}` : who;
});

/** Done: since it finished. Otherwise since anything last happened: its holder heard from, or an edit. */
const since = computed(() => {
  const edited = g.value.updated || g.value.created;
  if (done.value) return edited;
  const heard = (g.value.held_by ?? [])
    .map((h) => h.since)
    .sort()
    .at(-1);
  return heard && heard > edited ? heard : edited;
});

function fromButton(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  emit("menu", r.right - 240, r.bottom + 4);
}
function fromContext(e: MouseEvent) {
  // The context-menu key reports no pointer position, so the menu opens at the card instead.
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  emit("menu", e.clientX || r.left + 16, e.clientY || r.top + 16);
}
</script>

<template>
  <li
    class="group relative flex flex-col gap-1 overflow-hidden rounded-2 bg-card p-3 shadow-edge max-md:gap-2 max-md:rounded-[1.125rem] max-md:bg-raised max-md:p-4 transition-[opacity,background-color] motion-reduce:transition-none"
    :class="[moving ? 'opacity-60' : '', lifted ? 'lifted' : '', picked ? '!bg-surface' : '']"
    :aria-busy="moving || undefined"
    @pointerdown="emit('grab', $event)"
    @dragstart.prevent
    @contextmenu.prevent="fromContext"
  >
    <!-- While selecting, the whole card ticks rather than opens. -->
    <button
      v-if="picking && pickable"
      type="button"
      class="absolute inset-0 z-20 cursor-pointer border-0 bg-transparent p-0"
      :aria-label="`${picked ? 'Unselect' : 'Select'} ${g.title || 'this work'}`"
      @click.stop="emit('pick')"
    />
    <div class="flex items-start gap-2">
      <!-- 16px on a touch screen: under that, an iPhone zooms the page into the field. -->
      <HubTitleEdit v-if="renaming" :text="g.title || ''" :save="(t) => onRename(g.id, t)" class="min-w-0 grow text-sm font-medium [@media(hover:none)]:text-[1rem]" @done="renamed" />
      <NuxtLink
        v-else
        ref="titleLink"
        :to="`/hub/w/${g.id}`"
        class="line-clamp-3 min-w-0 grow font-ui text-sm font-medium text-pretty text-fg no-underline outline-none max-md:text-[1.0625rem] max-md:leading-snug after:absolute after:inset-0 after:rounded-2 hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus)] focus-visible:after:outline-solid"
      ><AppLinked :text="g.title || 'Untitled'" inert /></NuxtLink>
      <!-- No room taken while hidden, so a narrow column's title keeps its width. -->
      <input
        v-if="pickable && !renaming"
        type="checkbox"
        class="relative z-10 mt-1 -ml-2 h-4 w-0 shrink-0 cursor-pointer opacity-0 transition-[width,margin,opacity] duration-150 group-hover:ml-0 group-hover:w-4 group-hover:opacity-100 focus-visible:ml-0 focus-visible:w-4 focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:ml-0 [@media(hover:none)]:w-4 [@media(hover:none)]:opacity-100"
        :class="picking || picked ? '!ml-0 !w-4 !opacity-100' : 'max-md:hidden'"
        :checked="picked"
        :aria-label="`Select ${g.title || 'this work'}`"
        @change="emit('pick')"
      >
      <button
        v-if="renaming"
        type="button"
        class="relative z-10 grid size-6 shrink-0 cursor-pointer place-items-center rounded-1 border-0 bg-transparent p-0 text-muted hover:bg-surface hover:text-fg max-md:-m-2.5 max-md:size-11"
        aria-label="Keep the old title"
        title="Keep the old title"
        @pointerdown.prevent
        @click.stop="renamed(true)"
      >
        <AppIcon name="x" />
      </button>
      <button
        v-else
        type="button"
        class="relative z-10 grid size-6 shrink-0 cursor-pointer place-items-center rounded-1 border-0 bg-transparent p-0 text-muted hover:bg-surface hover:text-fg"
        aria-haspopup="menu"
        :aria-label="`Actions for ${g.title || 'this work'}`"
        @click.stop="fromButton"
      >
        <AppIcon name="more" />
      </button>
    </div>
    <p v-if="g.changed" class="changed m-0 font-ui text-xs font-medium text-changed">Changed · {{ g.changed }}</p>
    <!-- The state (or the working dots), the face, who holds it, and their note, which is what gets
         cut ("…"; HubCardDetail has it whole). In a narrow column the note goes (a word of it says
         nothing), and who holds it moves under the state rather than off the card's edge. -->
    <p
      v-if="(g.stage === 'working' || g.stage === 'review') && lead"
      class="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-ui text-xs text-muted max-md:text-sm"
    >
      <span v-if="lead.health === 'quiet' || lead.health === 'asking'" class="flex shrink-0 items-center gap-1 font-medium text-warn">
        <AppIcon :name="lead.health === 'asking' ? 'asking' : 'quiet'" :size="14" />{{ STATE[lead.health] }}
      </span>
      <!-- An agent at work: three coral dots in turn (DESIGN.md §8). -->
      <span v-else-if="lead.health === 'working'" class="working shrink-0" role="img" aria-label="Working"><i /><i /><i /></span>
      <span class="flex min-w-0 max-w-full items-center gap-2">
        <HubFace :name="lead.you ? 'You' : lead.name" class="shrink-0" />
        <span class="min-w-0 truncate text-fg">{{ holder }}</span>
      </span>
      <span v-if="lead.note" class="hidden min-w-0 flex-[1_1_6rem] truncate max-md:line-clamp-2 max-md:basis-full max-md:whitespace-normal @[80rem]:inline">"<AppLinked :text="lead.note" inert />"</span>
    </p>
    <!-- On a phone, work somebody is on says who and their note, which is newer than its age. -->
    <p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 pr-2 font-ui text-xs text-muted" :class="lead && !g.project && !g.tags?.length ? 'max-md:hidden' : ''">
      <!-- The name keeps its width: the label and the age go under it when they do not fit beside
           it. Only a name longer than the card ends in "…" (HubCardDetail has it whole). -->
      <HubProjectChip v-if="g.project" :project="g.project" class="max-w-full" />
      <span class="flex flex-auto items-center gap-2">
        <HubWorkTag :tags="g.tags" />
        <!-- Not said twice: "Changed · Finished" already says how it got here. In a narrow
             column "Finished" goes, because the Done column says it. -->
        <span v-if="outcome && g.changed !== outcome" class="shrink-0 whitespace-nowrap" :class="outcome === 'Finished' ? 'hidden @[80rem]:inline' : ''">{{ outcome }}</span>
        <span class="ml-auto shrink-0 tabular-nums">{{ age(since, now) }}</span>
      </span>
    </p>
  </li>
</template>
