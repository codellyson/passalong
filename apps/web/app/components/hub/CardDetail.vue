<!--
  A board card in full, on a card that floats beside it while the pointer rests there (or the
  keyboard is on its title): where it stands, the whole title and summary, who it is from, for and
  held by, the last thing said on it, and the full request. The card itself is cut to a few lines so
  a column can be scanned; this is how the rest is read without leaving the board.

  One for the whole board, listening on the board rather than on each card. It opens after a moment,
  so crossing the board opens nothing; it stays while the pointer is on it, to scroll it; and it
  closes on a press, a scroll of the board, Escape, or when `off` says the board is busy (a drag, a
  menu, picking). A touch screen has no hover: a tap opens the work.

  Looking is not opening. Everything here comes from the board's own row, `/v1/work/:id/context` and
  the framed document, none of which records a pull, and "Changed" stays until the work is opened.
  The request is the share page framed, as on the work page: the hub never renders it itself.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import type { Work } from "~/types/hub";
import { type DetailPlace, detailPlace, ownSummary } from "~/utils/card-detail";

const props = defineProps<{ board: HTMLElement | null; cards: Work[]; off: boolean }>();

const OPEN_MS = 500;
const CLOSE_MS = 150;

const id = ref("");
const at = ref<DetailPlace | null>(null);
const box = ref<HTMLElement | null>(null);
const cardId = "board-card-detail";
// One card open at a time across the hub (HubLinkCard, HubUrlCard).
const showing = useState<string>("hover-card", () => "");
const w = computed(() => (id.value ? props.cards.find((g) => g.id === id.value) : undefined));
const open = computed(() => Boolean(w.value && at.value) && showing.value === cardId);

const { frameEl, height, missing, fit, reset } = useFitFrame();

let timer: ReturnType<typeof setTimeout> | undefined;
/** The card the pointer or the keyboard is on. A press closes the detail until it leaves the card. */
let on: HTMLElement | null = null;
/** The card about to open. */
let next: HTMLElement | null = null;

function close() {
  clearTimeout(timer);
  next = null;
  id.value = "";
  at.value = null;
  reset();
}
function closeSoon() {
  clearTimeout(timer);
  timer = setTimeout(close, CLOSE_MS);
}
const keep = () => clearTimeout(timer);

function openSoon(card: HTMLElement) {
  clearTimeout(timer);
  const which = card.dataset.card ?? "";
  // Back from the detail onto its own card: nothing to do but leave it open.
  if (which === id.value && open.value) return;
  next = card;
  timer = setTimeout(() => {
    next = null;
    if (props.off || !card.isConnected) return;
    if (which !== id.value) reset();
    id.value = which;
    at.value = detailPlace(card.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    showing.value = cardId;
  }, OPEN_MS);
}

const cardOf = (t: EventTarget | null) =>
  (t as Element | null)?.closest?.<HTMLElement>("[data-card]") ?? null;
function onOver(e: PointerEvent) {
  if (e.pointerType === "touch") return;
  const card = cardOf(e.target);
  if (card === on) return;
  on = card;
  if (card) openSoon(card);
  else closeSoon();
}
function onLeave() {
  on = null;
  closeSoon();
}
/** Its title reached by Tab, not by a click. */
function onFocus(e: FocusEvent) {
  const t = e.target as HTMLElement;
  if (t.matches("a[href^='/hub/w/']:focus-visible")) {
    const card = cardOf(t);
    if (card) openSoon(card);
  }
}
function onPress(e: PointerEvent) {
  if (!box.value?.contains(e.target as Node)) close();
}
/** A scroll moves the card from under its detail. One still to open waits for the scroll to end:
 *  Tab brings the next card into view by scrolling to it. */
function onScroll(e: Event) {
  if (box.value?.contains(e.target as Node)) return;
  const waiting = next;
  close();
  if (waiting) openSoon(waiting);
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") close();
}

watch(
  () => props.board,
  (el, was) => {
    was?.removeEventListener("pointerover", onOver);
    was?.removeEventListener("pointerleave", onLeave);
    was?.removeEventListener("focusin", onFocus);
    was?.removeEventListener("focusout", closeSoon);
    el?.addEventListener("pointerover", onOver);
    el?.addEventListener("pointerleave", onLeave);
    el?.addEventListener("focusin", onFocus);
    el?.addEventListener("focusout", closeSoon);
  },
  { immediate: true },
);
watch(
  () => props.off,
  (busy) => busy && close(),
);
onMounted(() => {
  document.addEventListener("pointerdown", onPress, true);
  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", close);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  document.removeEventListener("pointerdown", onPress, true);
  document.removeEventListener("scroll", onScroll, true);
  document.removeEventListener("keydown", onKey);
  window.removeEventListener("resize", close);
});

// ---- what it says --------------------------------------------------------------------------

const { reads } = useHub();
// Usually here already: pointing at a link to work reads it ahead (Shell's prefetch).
const { data: ctx } = useQuery({
  queryKey: computed(() => hubKeys.context(id.value)),
  queryFn: () => reads.context(id.value).queryFn(),
  enabled: computed(() => Boolean(id.value)),
  staleTime: 10_000,
  retry: false,
});

const summary = computed(() => ownSummary(w.value?.title, w.value?.summary));
const STATE = { quiet: "Went quiet", asking: "Waiting on you", person: "", working: "" } as const;
type Holder = NonNullable<Work["held_by"]>[number];
const holderName = (h: Holder, you: string) =>
  h.you ? (h.agent ? `${you}r agent` : you) : h.agent ? `${h.name}'s agent` : h.name;
const sentTo = computed(() => {
  const g = w.value;
  if (!g) return "";
  if (g.to) return g.to_name || `@${g.to}`;
  if (g.to_group) return g.to_group_name || `#${g.to_group}`;
  return "";
});
/** The last thing said on it: its holder's note, or what it was finished with. */
const word = computed(() => {
  const h = w.value?.held_by?.find((x) => x.note);
  if (h?.note) return { who: holderName(h, "You"), note: h.note };
  const p =
    w.value?.status === "done" && w.value.outcome !== "archived" && ctx.value?.work.id === id.value
      ? ctx.value.proofs.find((x) => x.ok && x.note)
      : undefined;
  return p ? { who: actorOf(p), note: p.note } : null;
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && w && at"
      :id="cardId"
      :key="w.id"
      ref="box"
      role="group"
      :aria-label="`About ${w.title || 'this work'}`"
      class="appears fixed z-40 flex flex-col gap-3 overflow-y-auto overscroll-contain [scrollbar-width:none] rounded-3 [&::-webkit-scrollbar]:hidden bg-raised p-4 font-ui text-sm text-fg shadow-[0_0_0_1px_var(--edge-ring),var(--shadow-2)]"
      :style="{
        left: `${at.left}px`,
        width: `${at.width}px`,
        maxHeight: `${at.maxHeight}px`,
        top: at.top === undefined ? 'auto' : `${at.top}px`,
        bottom: at.bottom === undefined ? 'auto' : `${at.bottom}px`,
      }"
      @pointerenter="keep"
      @pointerleave="closeSoon"
    >
      <p class="m-0 flex flex-wrap items-center gap-2 text-xs text-muted">
        <HubStage :work="w" class="shrink-0" />
        <HubProjectChip v-if="w.project" :project="w.project" class="max-w-full" />
        <HubWorkTag :tags="w.tags" />
        <span class="ml-auto shrink-0">{{ rel(w.updated || w.created) }}</span>
      </p>
      <b class="text-base leading-snug font-medium text-pretty break-words"><AppLinked :text="w.title || 'Untitled'" inert /></b>
      <p v-if="w.changed" class="changed m-0 text-xs font-medium text-changed">Changed · {{ w.changed }}</p>
      <p v-if="summary" class="m-0 leading-normal break-words"><AppLinked :text="summary" inert /></p>
      <p class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span class="inline-flex items-center gap-1">From <HubFace :name="w.mine ? 'You' : fromName(w) || 'someone'" /><b class="font-medium text-fg">{{ w.mine ? "you" : fromName(w) || "someone" }}</b></span>
        <span v-if="sentTo">For <b class="font-medium text-fg">{{ sentTo }}</b></span>
        <span v-if="w.job">Project <b class="font-medium text-fg">{{ w.job.title }}</b></span>
        <span v-for="h in w.held_by ?? []" :key="h.name + h.agent" class="inline-flex items-center gap-1">Held by <HubFace :name="h.you ? 'You' : h.name" /><b class="font-medium text-fg">{{ holderName(h, "you") }}</b><span v-if="STATE[h.health]" class="font-medium text-warn"> · {{ STATE[h.health] }}</span></span>
      </p>
      <p v-if="word" class="m-0 rounded-1 bg-surface px-3 py-2 leading-normal break-words">
        <span class="block text-xs text-muted">{{ word.who }} said</span><AppLinked :text="word.note" inert />
      </p>

      <section class="-mx-4 -mb-4 border-t border-line bg-bg" aria-label="The full request">
        <HubSkeleton v-if="!height" variant="lines" :rows="3" label="Loading the full request" class="p-4" />
        <p v-else-if="missing" class="m-0 p-4 text-muted">The full request couldn't load. Open the work to read it.</p>
        <iframe
          v-show="!missing"
          ref="frameEl"
          :src="`/w/${encodeURIComponent(w.id)}?embed=card`"
          :title="w.title || 'The full request'"
          tabindex="-1"
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"
          class="block w-full border-0"
          :style="{ height: `${height || 1}px` }"
          @load="fit"
        />
      </section>
    </div>
  </Teleport>
</template>
