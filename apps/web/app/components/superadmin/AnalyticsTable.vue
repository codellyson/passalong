<!--
  Every business with its numbers, most conversations first. A heading sorts by its column, and again
  the other way. A business opens to the apps behind its numbers, one row for each way customers reach
  one. What nobody counted or gave is a dash and sorts last either way. Names are never cut off: where
  there isn't room for every column, the ones left out are written under each app instead.
-->
<script setup lang="ts">
import { howLong } from "#api/sentences";
import type { Business, Numbers } from "~/types/superadmin";

const props = defineProps<{ businesses: Business[] }>();

type Column = keyof Numbers;
const COLUMNS: { key: Column; label: string; class: string }[] = [
  { key: "visits", label: "Visits", class: "w-20 max-md:hidden" },
  { key: "conversations", label: "Conversations", class: "w-32" },
  { key: "messages", label: "Messages", class: "w-24" },
  { key: "reply", label: "First reply", class: "w-28 max-lg:hidden" },
  { key: "rating", label: "Rating", class: "w-20 max-lg:hidden" },
];
const PAGE = 25;
const q = ref("");
const sort = ref<Column | "name">("conversations");
const up = ref(false);
const shown = ref(PAGE);
const open = ref(new Set<string>());

function by(key: Column | "name") {
  // A name starts at A and a number at the most.
  up.value = sort.value === key ? !up.value : key === "name";
  sort.value = key;
}
function toggle(id: string) {
  const next = new Set(open.value);
  if (!next.delete(id)) next.add(id);
  open.value = next;
}
watch(q, () => {
  shown.value = PAGE;
});

const found = computed(() => {
  const said = q.value.trim().toLowerCase();
  return said
    ? props.businesses.filter((b) =>
        [b.name, ...b.apps.map((a) => a.title)].some((x) => x.toLowerCase().includes(said)),
      )
    : props.businesses;
});
const rows = computed(() => {
  const key = sort.value;
  const way = up.value ? 1 : -1;
  return [...found.value].sort((a, b) => {
    if (key === "name") return way * a.name.localeCompare(b.name);
    const [x, y] = [a[key], b[key]];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return way * (x - y) || a.name.localeCompare(b.name);
  });
});

const said = (row: Numbers, key: Column) => {
  const n = row[key];
  if (n === null) return "–";
  if (key === "reply") return howLong(n);
  return key === "rating" ? n.toFixed(1) : n.toLocaleString("en-GB");
};
const arrow = (key: Column | "name") => (sort.value === key ? (up.value ? "↑" : "↓") : "");
const sorted = (key: Column | "name") =>
  sort.value === key ? (up.value ? "ascending" : "descending") : undefined;
const HEAD =
  "cursor-pointer whitespace-nowrap border-0 bg-transparent p-0 font-ui text-sm font-medium text-muted hover:text-fg";
const NUMBER = "text-right tabular-nums";
</script>

<template>
  <div class="flex flex-col gap-3">
    <input v-model="q" class="w-full rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg" type="text" inputmode="search" placeholder="Filter by business or app" aria-label="Filter the businesses" />
    <p class="m-0 font-ui text-sm text-muted" aria-live="polite">{{ found.length === 1 ? "1 business" : found.length ? `${found.length} businesses` : "No business matches." }}</p>
    <table v-if="rows.length" class="w-full table-fixed border-collapse" aria-label="Businesses">
      <thead>
        <tr>
          <th :class="TABLE_HEAD" :aria-sort="sorted('name')"><button type="button" :class="HEAD" @click="by('name')">Business {{ arrow("name") }}</button></th>
          <th v-for="c in COLUMNS" :key="c.key" :class="[TABLE_HEAD, c.class]" class="text-right last:pe-0" :aria-sort="sorted(c.key)"><button type="button" :class="HEAD" @click="by(c.key)">{{ c.label }} {{ arrow(c.key) }}</button></th>
        </tr>
      </thead>
      <tbody v-for="b in rows.slice(0, shown)" :key="b.id">
        <tr class="group relative">
          <td :class="TABLE_CELL">
            <button type="button" class="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-ui text-sm font-medium text-fg after:absolute after:inset-0" :aria-expanded="open.has(b.id)" @click="toggle(b.id)">
              <AppIcon name="reveal" :size="14" class="shrink-0 text-muted transition-transform" :class="open.has(b.id) ? '' : '-rotate-90'" />
              <span class="min-w-0 break-words group-hover:underline">{{ b.name }}</span>
            </button>
          </td>
          <td v-for="c in COLUMNS" :key="c.key" :class="[TABLE_CELL, NUMBER, c.class, b[c.key] ? 'text-fg' : 'text-muted']" class="last:pe-0">{{ said(b, c.key) }}</td>
        </tr>
        <template v-if="open.has(b.id)">
          <tr v-for="a in b.apps" :key="`${a.id} ${a.channel}`">
            <td :class="TABLE_CELL" class="ps-[1.375rem]">
              <span class="block break-words text-fg">{{ a.title }}</span>
              <span class="block text-muted">{{ a.channel === "chat" ? "Website chat" : "API" }}</span>
              <span v-if="a.visits !== null" class="block text-muted md:hidden">{{ said(a, "visits") }} {{ a.visits === 1 ? "visit" : "visits" }}</span>
              <span v-if="a.reply !== null" class="block text-muted lg:hidden">First reply in {{ said(a, "reply") }}</span>
              <span v-if="a.rating !== null" class="block text-muted lg:hidden">Rated {{ said(a, "rating") }} of 5</span>
            </td>
            <td v-for="c in COLUMNS" :key="c.key" :class="[TABLE_CELL, NUMBER, c.class]" class="text-muted last:pe-0">{{ said(a, c.key) }}</td>
          </tr>
          <tr v-if="b.account_id">
            <td :class="TABLE_CELL" class="ps-[1.375rem]"><NuxtLink :to="`/accounts/${b.account_id}`">Open the owner's account</NuxtLink></td>
            <!-- One each, never a colspan: that would count the columns left out, and squeeze the rest. -->
            <td v-for="c in COLUMNS" :key="c.key" :class="[TABLE_CELL, c.class]" />
          </tr>
        </template>
      </tbody>
    </table>
    <button v-if="rows.length > shown" class="btn self-start" type="button" @click="shown += PAGE">Show more</button>
  </div>
</template>
