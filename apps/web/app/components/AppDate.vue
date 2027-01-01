<!--
  A day, picked from a calendar drawn here rather than by the browser, whose own looks different in each
  and can't be styled. The common answers are buttons over the calendar (`soon`), since most dates here
  are "three months from now". Arrows move by day and week, Page Up and Page Down by month.
-->
<script setup lang="ts">
const props = defineProps<{
  label: string;
  placeholder?: string;
  /** The first day that can be picked. */
  min?: string;
  /** Months from today offered by name. */
  soon?: { label: string; months: number }[];
}>();
const model = defineModel<string>({ required: true });

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
/** The day the keyboard is on, whose month is the one shown. */
const at = ref(today());
const weeks = computed(() => monthWeeks(at.value));
const month = computed(() =>
  new Date(at.value).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }),
);
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const tooEarly = (d: string) => Boolean(props.min && d < props.min);
const canGoBack = computed(() => !props.min || at.value.slice(0, 7) > props.min.slice(0, 7));

const focusDay = async () => {
  await nextTick();
  root.value?.querySelector<HTMLElement>(`[data-day="${at.value}"]`)?.focus();
};
async function show() {
  at.value = model.value || props.min || today();
  open.value = true;
  await focusDay();
}
function close() {
  open.value = false;
  trigger.value?.focus();
}
function pick(d: string) {
  if (tooEarly(d)) return;
  model.value = d;
  close();
}
/** Never before the first day that can be picked, so the keyboard is always on one that can. */
function go(d: string) {
  at.value = tooEarly(d) ? (props.min as string) : d;
}

const MOVES: Record<string, (d: string) => string> = {
  ArrowLeft: (d) => addDays(d, -1),
  ArrowRight: (d) => addDays(d, 1),
  ArrowUp: (d) => addDays(d, -7),
  ArrowDown: (d) => addDays(d, 7),
  PageUp: (d) => addMonths(d, -1),
  PageDown: (d) => addMonths(d, 1),
};
function onGrid(e: KeyboardEvent) {
  const move = MOVES[e.key];
  if (!move) return;
  e.preventDefault();
  go(move(at.value));
  void focusDay();
}

function outside(e: PointerEvent) {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}
onMounted(() => document.addEventListener("pointerdown", outside, true));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside, true));
</script>

<template>
  <div ref="root" class="relative" @keydown.esc.stop="open && close()">
    <button
      ref="trigger"
      type="button"
      class="btn w-full justify-between text-left"
      :aria-label="`${label}: ${model ? day(model) : 'not chosen'}`"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="open ? close() : show()"
    >
      <span class="min-w-0 truncate leading-normal" :class="model ? '' : 'text-muted'">{{ model ? day(model) : placeholder || "Choose a day" }}</span>
      <AppIcon name="calendar" class="shrink-0 text-muted" />
    </button>
    <div v-if="open" v-fit class="menu right-auto left-0 w-72 gap-2 p-3" role="dialog" :aria-label="label">
      <div v-if="soon" class="flex flex-wrap gap-1">
        <button v-for="s in soon" :key="s.months" type="button" class="btn sm grow px-2" @click="pick(addMonths(today(), s.months))">{{ s.label }}</button>
      </div>
      <div class="flex items-center justify-between">
        <button type="button" class="menu-item w-auto! disabled:cursor-default disabled:opacity-30" aria-label="The month before" :disabled="!canGoBack" @click="go(addMonths(at, -1))">
          <AppIcon name="reveal" class="rotate-90" />
        </button>
        <span class="font-ui text-sm font-medium text-fg" aria-live="polite">{{ month }}</span>
        <button type="button" class="menu-item w-auto!" aria-label="The month after" @click="go(addMonths(at, 1))">
          <AppIcon name="reveal" class="-rotate-90" />
        </button>
      </div>
      <div class="grid grid-cols-7" role="group" :aria-label="month" @keydown="onGrid">
        <span v-for="w in WEEKDAYS" :key="w" class="grid h-7 place-items-center font-ui text-xs text-muted" aria-hidden="true">{{ w }}</span>
        <template v-for="week in weeks" :key="week[0]">
          <button
            v-for="d in week"
            :key="d"
            type="button"
            class="grid h-9 cursor-pointer place-items-center rounded-1 border-0 font-ui text-sm tabular-nums disabled:cursor-default disabled:opacity-30"
            :class="[
              d === model ? 'bg-fg font-medium text-bg' : 'bg-transparent hover:bg-surface',
              d === model ? '' : d.slice(0, 7) === at.slice(0, 7) ? 'text-fg' : 'text-muted',
              d === today() && d !== model ? 'font-semibold underline underline-offset-4' : '',
            ]"
            :data-day="d"
            :tabindex="d === at ? 0 : -1"
            :aria-label="day(d)"
            :aria-pressed="d === model"
            :aria-current="d === today() ? 'date' : undefined"
            :disabled="tooEarly(d)"
            @click="pick(d)"
          >{{ Number(d.slice(8)) }}</button>
        </template>
      </div>
    </div>
  </div>
</template>
