<!--
  What customers can choose when they open the website chat: up to five rows, in the order they will
  see them. One is open for editing at a time. Drag a row, or use its arrows, to move it.
-->
<script setup lang="ts">
import type { ChatRow } from "~/types/requests";

const props = defineProps<{ icons: Record<string, string> }>();
const rows = defineModel<ChatRow[]>({ required: true });
/** Which row is open for editing, or -1. */
const open = defineModel<number>("open", { required: true });

const MAX = 5;
const ICONS = [
  { value: "question", label: "Question" },
  { value: "bug", label: "Warning" },
  { value: "feature", label: "Light bulb" },
  { value: "chat", label: "Message" },
  { value: "order", label: "Delivery" },
  { value: "calendar", label: "Calendar" },
  { value: "card", label: "Payment card" },
  { value: "phone", label: "Phone" },
  { value: "book", label: "Book" },
  { value: "tag", label: "Price tag" },
  { value: "user", label: "Person" },
  { value: "pin", label: "Map pin" },
];
const TYPES = [
  { value: "question", label: "Question" },
  { value: "bug", label: "Bug" },
  { value: "feature", label: "Feature" },
];

// A key that follows a row when it moves, without putting one in what is saved.
const keys = new WeakMap<object, number>();
let made = 0;
const keyOf = (row: ChatRow) => {
  const raw = toRaw(row);
  if (!keys.has(raw)) keys.set(raw, ++made);
  return keys.get(raw)!;
};
const uid = useId();
const list = ref<HTMLElement | null>(null);

function add() {
  rows.value.push({
    title: "",
    line: "",
    icon: "chat",
    does: "chat",
    type: "question",
    hint: "",
    url: "",
  });
  open.value = rows.value.length - 1;
  void nextTick(() => list.value?.querySelector<HTMLInputElement>("[data-title]")?.focus());
}
function move(from: number, to: number) {
  if (to < 0 || to >= rows.value.length || from === to) return;
  rows.value.splice(to, 0, ...rows.value.splice(from, 1));
  // The open row stays open wherever it lands.
  const at = open.value;
  if (at === from) open.value = to;
  else if (from < at && to >= at) open.value = at - 1;
  else if (from > at && to <= at && at >= 0) open.value = at + 1;
}
function remove(i: number) {
  rows.value.splice(i, 1);
  open.value = -1;
}
const talks = computed(() => rows.value.filter((x) => x.does === "chat").length);

const held = ref(-1);
function over(i: number) {
  if (held.value < 0 || held.value === i) return;
  move(held.value, i);
  held.value = i;
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <ul ref="list" class="m-0 flex list-none flex-col rounded-3 p-0 shadow-edge">
      <li
        v-for="(row, i) in rows"
        :key="keyOf(row)"
        class="m-0 border-line not-first:border-t"
        :class="held === i ? 'bg-surface' : ''"
        @dragover.prevent="over(i)"
        @drop.prevent
      >
        <div
          class="flex items-center gap-1 py-1.5 ps-2 pe-1.5"
          :draggable="open !== i"
          @dragstart="held = i"
          @dragend="held = -1"
        >
          <button
            type="button"
            class="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2 border-0 bg-transparent px-2 text-start text-fg [font:inherit]"
            :aria-expanded="open === i"
            :aria-controls="`${uid}-${keyOf(row)}`"
            @click="open = open === i ? -1 : i"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0"><path :d="props.icons[row.icon]" /></svg>
            <span class="min-w-0 flex-1 truncate font-medium" :class="row.title ? '' : 'text-muted'">{{ row.title || "New choice" }}</span>
            <span v-if="row.does === 'link'" class="shrink-0 text-muted">Link</span>
            <AppIcon name="reveal" class="text-muted transition-transform" :class="open === i ? 'rotate-180' : ''" />
          </button>
          <button type="button" class="grid size-9 cursor-pointer place-items-center rounded-2 border-0 bg-transparent text-muted hover:text-fg disabled:cursor-default disabled:opacity-30" :disabled="i === 0" :aria-label="`Move ${row.title || 'this choice'} up`" @click="move(i, i - 1)"><AppIcon name="back" class="rotate-90" /></button>
          <button type="button" class="grid size-9 cursor-pointer place-items-center rounded-2 border-0 bg-transparent text-muted hover:text-fg disabled:cursor-default disabled:opacity-30" :disabled="i === rows.length - 1" :aria-label="`Move ${row.title || 'this choice'} down`" @click="move(i, i + 1)"><AppIcon name="back" class="-rotate-90" /></button>
        </div>

        <div v-if="open === i" :id="`${uid}-${keyOf(row)}`" class="flex flex-col gap-4 px-4 pt-2 pb-4">
          <label class="m-0 flex flex-col gap-2 font-medium">Title<input v-model="row.title" data-title maxlength="40" placeholder="Where is my order?" class="font-normal"></label>
          <label class="m-0 flex flex-col gap-2 font-medium">Line under it<input v-model="row.line" maxlength="60" placeholder="Optional" class="font-normal"></label>
          <fieldset class="m-0 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">Icon</legend>
            <div class="flex flex-wrap gap-1.5">
              <label v-for="x in ICONS" :key="x.value" class="relative m-0 grid size-10 cursor-pointer place-items-center rounded-2 text-muted has-checked:bg-(--primary) has-checked:text-(--on-primary) has-focus-visible:outline-2 has-focus-visible:outline-offset-2" :title="x.label">
                <input v-model="row.icon" type="radio" :name="`${uid}-${keyOf(row)}-icon`" :value="x.value" :aria-label="x.label" class="absolute inset-0 m-0 size-full cursor-pointer opacity-0">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="props.icons[x.value]" /></svg>
              </label>
            </div>
          </fieldset>
          <fieldset class="m-0 border-0 p-0">
            <legend class="mb-2 p-0 font-medium">When a customer picks it</legend>
            <div class="flex flex-wrap gap-2">
              <label class="chip-pick relative m-0"><input v-model="row.does" type="radio" :name="`${uid}-${keyOf(row)}-does`" value="chat">Start a conversation</label>
              <label class="chip-pick relative m-0"><input v-model="row.does" type="radio" :name="`${uid}-${keyOf(row)}-does`" value="link">Open a link</label>
            </div>
          </fieldset>
          <template v-if="row.does === 'chat'">
            <label class="m-0 flex flex-col gap-2 font-medium">Message box hint<input v-model="row.hint" maxlength="80" placeholder="What's your order number?" class="font-normal"></label>
            <div class="flex flex-col gap-2 font-medium">Label in Requests<AppSelect v-model="row.type" class="w-full font-normal" label="Label in Requests" :options="TYPES" /><span class="font-normal text-muted">Only your team sees this.</span></div>
          </template>
          <label v-else class="m-0 flex flex-col gap-2 font-medium">Web address<input v-model="row.url" inputmode="url" maxlength="1000" placeholder="https://example.com/help" autocomplete="off" autocapitalize="off" spellcheck="false" class="font-normal"><span class="font-normal text-muted">Opens in a new tab.</span></label>
          <button type="button" class="btn sm self-start" :disabled="rows.length === 1 || (row.does === 'chat' && talks === 1)" @click="remove(i)">Remove</button>
        </div>
      </li>
    </ul>
    <p v-if="!talks" role="alert" class="m-0 text-danger">Keep at least one choice that starts a conversation.</p>
    <button v-if="rows.length < MAX" type="button" class="btn sm self-start" @click="add"><AppIcon name="plus" />Add a choice</button>
    <p v-else class="m-0 text-muted">Five is the most a customer sees.</p>
  </div>
</template>
