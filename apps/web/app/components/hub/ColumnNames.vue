<!--
  What a team calls its board's columns, or with no `team` what you call yours. The board renames
  one where it stands; this is all five together, and the way to them from a phone, where the board
  shows tabs, and for Ready, which By person shows as Anyone.
-->
<script setup lang="ts">
import type { Stage } from "~/composables/useWorkLists";

const props = defineProps<{ team?: { slug: string; name?: string } }>();
const { onColumns } = useHub();
const nameOf = useColumnNames();
const slug = computed(() => props.team?.slug ?? "");

type Names = Record<Stage, string>;
const current = computed(
  () => Object.fromEntries(STAGES.map((s) => [s.id, nameOf(slug.value, s.id)])) as Names,
);
const draft = ref<Names>({ ...current.value });
const clean = (id: Stage) => draft.value[id].replace(/\s+/g, " ").trim();
/** What was typed and not yet saved; an emptied field asks for the column's own name. */
const changes = computed(() => {
  const out: Partial<Names> = {};
  for (const s of STAGES)
    if ((clean(s.id) || s.label) !== current.value[s.id]) out[s.id] = clean(s.id);
  return out;
});
const dirty = computed(() => Object.keys(changes.value).length > 0);
const saved = ref(false);
const busy = ref(false);
// Renamed elsewhere meanwhile: follow it, but never over what is being typed.
watch(current, (now, was) => {
  for (const s of STAGES) if (draft.value[s.id] === was[s.id]) draft.value[s.id] = now[s.id];
});
watch(draft, () => (saved.value = false), { deep: true });

async function save() {
  if (busy.value || !dirty.value) return;
  busy.value = true;
  const ok = await onColumns(slug.value, changes.value);
  busy.value = false;
  if (!ok) return;
  draft.value = { ...current.value };
  await nextTick();
  saved.value = true;
}
</script>

<template>
  <form class="flex flex-col" @submit.prevent="save">
    <HubSettingRow v-for="s in STAGES" :key="s.id" :label="s.label" :for="`col-name-${slug}-${s.id}`">
      <input :id="`col-name-${slug}-${s.id}`" v-model="draft[s.id]" class="w-full max-w-xs" maxlength="24" :placeholder="s.label" autocomplete="off">
    </HubSettingRow>
    <div class="flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <button class="btn sm" type="submit" :disabled="!dirty || busy">{{ busy ? "Saving…" : "Save names" }}</button>
      <p v-if="saved" class="m-0 font-ui text-sm text-muted" role="status">{{ team ? `Saved. Everyone in ${team.name || team.slug} sees these names.` : "Saved." }}</p>
    </div>
  </form>
</template>
