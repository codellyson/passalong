<!--
  Which project a piece of work is for, and the choice to change it. Opened from "Project…" on the work
  page. Work has one project or none, so choosing one takes it out of the other. Only open projects in
  the work's own space are offered, and the one it is in, which may be finished.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";

const props = defineProps<{ id: string; team: string; current: string }>();
const emit = defineEmits<{ done: [moved?: boolean] }>();
const { api, json, jobsQ } = useHub();
const queryClient = useQueryClient();

const choices = computed(() =>
  (jobsQ.data.value?.projects ?? []).filter(
    (j) => j.team === props.team && (!j.finished || j.id === props.current),
  ),
);
const busy = ref(false);
const problem = ref("");
async function pick(to: string) {
  if (busy.value) return;
  if (to === props.current) return emit("done");
  busy.value = true;
  problem.value = "";
  try {
    if (to) await api(`/v1/jobs/${to}/work`, json("POST", { work: props.id }));
    else await api(`/v1/jobs/${props.current}/work/${props.id}`, { method: "DELETE" });
    void queryClient.invalidateQueries({ queryKey: hubKeys.allWork });
    await queryClient.invalidateQueries({ queryKey: hubKeys.jobs });
    emit("done", true);
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-0.5" role="group" aria-label="Project">
    <p class="menu-note mt-0 mb-1">What is it for?</p>
    <p v-if="jobsQ.isPending.value" class="menu-note">Loading projects…</p>
    <template v-else>
      <button type="button" class="menu-item" :aria-current="current ? undefined : 'true'" :disabled="busy" @click="pick('')">
        <AppIcon v-if="!current" name="check" class="shrink-0 text-ok" />
        <span :class="current ? '' : 'font-semibold'">No project</span>
      </button>
      <button
        v-for="j in choices"
        :key="j.id"
        type="button"
        class="menu-item"
        :aria-current="j.id === current ? 'true' : undefined"
        :disabled="busy"
        @click="pick(j.id)"
      >
        <AppIcon v-if="j.id === current" name="check" class="shrink-0 text-ok" />
        <span class="truncate" :class="j.id === current ? 'font-semibold' : ''">{{ j.title }}</span>
      </button>
      <NuxtLink v-if="!choices.length" to="/hub/projects" class="menu-item">Start a project</NuxtLink>
    </template>
    <p v-if="problem" class="m-0 text-xs text-danger" role="alert">{{ problem }}</p>
  </div>
</template>
