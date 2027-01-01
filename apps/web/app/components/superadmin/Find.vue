<!--
  Find an account, from any page: the thing an admin comes here to do. It sits at the top of the rail
  and in a phone's top bar. ⌘K (Ctrl K) goes to it. Enter opens the one picked with the arrows, or
  every match on Accounts when none is.
-->
<script setup lang="ts">
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import type { Account } from "~/types/superadmin";

const { api, ready } = useSuperadmin();
const id = useId();
const box = ref<HTMLInputElement | null>(null);
const typed = ref("");
const term = ref("");
const open = ref(false);
const active = ref(-1);

let typing: ReturnType<typeof setTimeout> | undefined;
watch(typed, (v) => {
  clearTimeout(typing);
  active.value = -1;
  typing = setTimeout(() => {
    term.value = v.trim();
  }, 200);
});
const { data, error, isFetching } = useQuery({
  queryKey: computed(() => [SUPERADMIN_KEY, "find", term.value]),
  queryFn: () =>
    api<{ users: Account[]; total: number }>(
      `/v1/admin/users?limit=6&q=${encodeURIComponent(term.value)}`,
    ),
  enabled: computed(() => ready.value && term.value.length > 1),
  placeholderData: keepPreviousData,
});
const found = computed(() => data.value?.users ?? []);
const shown = computed(() => open.value && typed.value.trim().length > 1 && term.value.length > 1);

function leave() {
  open.value = false;
  typed.value = "";
  box.value?.blur();
}
function go(a: Account) {
  leave();
  navigateTo(`/accounts/${a.id}`);
}
function all() {
  const q = typed.value.trim();
  leave();
  if (q) navigateTo({ path: "/accounts", query: { q } });
}
function onKey(e: KeyboardEvent) {
  const n = found.value.length;
  if (e.key === "Escape") leave();
  else if (e.key === "Enter") {
    e.preventDefault();
    const a = shown.value ? found.value[active.value] : undefined;
    if (a) go(a);
    else all();
  } else if (shown.value && n && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    active.value = active.value < 0 && step < 0 ? n - 1 : (active.value + step + n) % n;
  }
}

/** One of these is in the rail and one in the phone's bar: the shortcut is for the one on screen. */
function onShortcut(e: KeyboardEvent) {
  if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || !box.value?.offsetParent) return;
  e.preventDefault();
  box.value.focus();
}
onMounted(() => document.addEventListener("keydown", onShortcut));
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onShortcut);
  clearTimeout(typing);
});
</script>

<template>
  <div class="min-w-0 md:relative">
    <label class="flex h-9 items-center gap-2 rounded-1 border border-rail-line bg-rail-hover px-2.5 text-on-rail-muted focus-within:bg-rail-current">
      <AppIcon name="search" />
      <span class="sr-only">Find an account</span>
      <input
        ref="box"
        v-model="typed"
        type="text"
        role="combobox"
        placeholder="Find an account"
        autocomplete="off"
        spellcheck="false"
        class="m-0 min-h-0 w-full min-w-0 grow border-0! bg-transparent! p-0! font-ui text-sm text-on-rail shadow-none! outline-none! placeholder:text-on-rail-muted"
        :aria-expanded="shown"
        :aria-controls="`${id}-found`"
        :aria-activedescendant="active >= 0 ? `${id}-${active}` : undefined"
        @focus="open = true"
        @input="open = true"
        @blur="open = false"
        @keydown="onKey"
      />
      <kbd class="shrink-0 border-0 bg-transparent p-0 font-ui text-xs text-on-rail-muted max-md:hidden">⌘K</kbd>
    </label>
    <div
      v-if="shown"
      :id="`${id}-found`"
      role="listbox"
      aria-label="Accounts found"
      class="menu top-full right-3 left-3 mt-1 md:right-auto md:left-0 md:w-80"
    >
      <!-- mousedown, not click: leaving the field closes the list before a click lands. -->
      <button
        v-for="(a, i) in found"
        :id="`${id}-${i}`"
        :key="a.id"
        type="button"
        role="option"
        tabindex="-1"
        class="menu-item"
        :class="i === active ? 'bg-surface' : ''"
        :aria-selected="i === active"
        @mousedown.prevent="go(a)"
        @mousemove="active = i"
      >
        <span class="min-w-0 grow">
          <span class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere]">{{ accountName(a) }}</span>
          <span v-if="a.name && a.email" class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] text-xs text-muted">{{ a.email }}</span>
        </span>
        <span class="shrink-0 text-xs" :class="a.status === 'suspended' ? 'text-danger' : 'text-muted'">
          {{ a.status === "suspended" ? "Suspended" : planName(a.fields.plan) }}
        </span>
      </button>
      <p v-if="error" class="menu-note m-0">{{ error.message }}</p>
      <p v-else-if="!found.length" class="menu-note m-0">
        {{ isFetching ? "Looking…" : "No account matches. Try part of an email." }}
      </p>
      <button
        v-else-if="(data?.total ?? 0) > found.length"
        type="button"
        tabindex="-1"
        class="menu-item text-muted"
        @mousedown.prevent="all"
      >
        See all {{ data?.total }}
      </button>
    </div>
  </div>
</template>
