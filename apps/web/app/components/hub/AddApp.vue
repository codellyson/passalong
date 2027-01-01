<!--
  Add an app in two answers, its name and who sees it, where somebody needs one to go on: a new chat,
  a new API key. The Apps page has the longer form. Typing suggests the apps there are, so nobody
  makes one twice, and the archived ones, which come back when chosen: "no apps" is often that.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { type AppSuggestion, appSuggestions } from "~/utils/app-suggestions";
import type { ApiProject } from "~/utils/projects";

const props = defineProps<{ focus?: boolean }>();
const emit = defineEmits<{ added: [id: string] }>();
const { api, json, data, ready, projectsQ } = useHub();

const name = ref("");
const input = useTemplateRef<HTMLInputElement>("input");
onMounted(() => props.focus && input.value?.focus());
const spaces = computed(() => [
  ...(data.value.me?.teams ?? []).map((t) => ({ value: t.slug, label: t.name || t.slug })),
  { value: "", label: "Only me" },
]);
/** Their first team until they choose; teams can arrive after the form does. */
const chosen = ref<string>();
const space = computed({
  get: () => chosen.value ?? spaces.value[0]!.value,
  set: (to) => {
    chosen.value = to;
  },
});

// ---- the apps there are, as the name is typed
const knownQ = useQuery({
  queryKey: ["apps-and-archived"],
  queryFn: async () =>
    (await api<{ projects: ApiProject[] }>("/v1/projects?archived=1"))?.projects ?? [],
  enabled: ready,
  retry: false,
});
const found = computed(() => appSuggestions(knownQ.data.value ?? [], name.value));
const typing = ref(false);
/** Which one the arrow keys are on; -1 keeps what was typed. */
const active = ref(-1);
const open = computed(() => typing.value && found.value.length > 0 && !busy.value);
const listId = useId();
const about = (a: AppSuggestion) => {
  const where = spaces.value.length > 1 && spaces.value.find((s) => s.value === a.space)?.label;
  return [a.archived ? "Archived. Choose it to bring it back" : "Already one of your apps", where]
    .filter(Boolean)
    .join(" · ");
};
function typed() {
  typing.value = true;
  active.value = -1;
}
function key(e: KeyboardEvent) {
  const n = found.value.length;
  if (e.key === "Escape") {
    typing.value = false;
    active.value = -1;
  } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
    e.preventDefault();
    typing.value = true;
    active.value = ((active.value + 1 + (e.key === "ArrowDown" ? 1 : -1) + n + 1) % (n + 1)) - 1;
  } else if (e.key === "Enter" && open.value && found.value[active.value]) {
    e.preventDefault();
    void choose(found.value[active.value]!);
  }
}

const busy = ref(false);
const trouble = ref("");
const choose = (a: AppSuggestion) =>
  act(async () => {
    if (a.archived) await api(`/v1/projects/${a.id}/archive`, { method: "DELETE" });
    return a.id;
  });
const add = () =>
  act(async () => {
    const title = name.value.trim();
    if (!title) return;
    const got = await api<{ project: { id: string } }>(
      "/v1/projects",
      json("POST", { title, description: "", team: space.value }),
    );
    return got?.project.id;
  });
async function act(run: () => Promise<string | undefined>) {
  if (busy.value) return;
  busy.value = true;
  trouble.value = "";
  try {
    const id = await run();
    if (!id) return;
    await Promise.all([projectsQ.refetch(), knownQ.refetch()]);
    name.value = "";
    emit("added", id);
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="flex flex-col gap-4 font-ui text-sm" aria-label="Add an app" @submit.prevent="add">
    <div class="relative">
      <label class="m-0 flex flex-col gap-2 font-medium">New app's name<input ref="input" v-model="name" required maxlength="100" placeholder="Billing app" autocomplete="off" class="font-normal" role="combobox" aria-autocomplete="list" :aria-expanded="open" :aria-controls="listId" :aria-activedescendant="open && active >= 0 ? `${listId}-${active}` : undefined" @input="typed" @keydown="key" @blur="typing = false"></label>
      <ul v-if="open" :id="listId" class="menu under-field" role="listbox" aria-label="Apps with a name like this">
        <li v-for="(a, i) in found" :id="`${listId}-${i}`" :key="a.id" class="m-0" role="option" :aria-selected="i === active">
          <!-- mousedown is held, or the field blurs and the list is gone before the click lands. -->
          <button type="button" class="menu-item flex-col items-start gap-0" :class="i === active ? 'bg-surface' : ''" tabindex="-1" @mousedown.prevent @click="choose(a)">
            <span class="w-full truncate text-fg">{{ a.title }}</span>
            <span class="w-full text-xs text-pretty text-muted">{{ about(a) }}</span>
          </button>
        </li>
      </ul>
    </div>
    <div v-if="spaces.length > 1" class="flex flex-col gap-2 font-medium">Who sees it<AppSelect v-model="space" class="w-full" label="Who sees it" :options="spaces" :disabled="busy" /></div>
    <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="submit" class="btn primary" :disabled="busy">{{ busy ? "Adding…" : "Add app" }}</button>
      <slot />
    </div>
  </form>
</template>
