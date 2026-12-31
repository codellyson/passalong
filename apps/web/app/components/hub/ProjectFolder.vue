<!--
  A project on the Projects page, drawn as a folder: its back takes the project's colour, and the
  papers in it are its documents (three at most; none when it has none). The front paper is the one
  saved last, by name. Pointing at the folder, or reaching it by keyboard, tips the front open and
  lifts the papers far enough to read who saved it. The words on the front never move.
-->
<script setup lang="ts">
import { age, type SidebarProject } from "~/utils/projects";

const props = defineProps<{ project: SidebarProject; now: number }>();

const papers = computed(() => Math.min(props.project.documents, 3));
const counts = computed(() => {
  const { open, documents } = props.project;
  return [
    open ? `${open} open` : "Nothing open",
    documents ? `${documents} document${documents === 1 ? "" : "s"}` : "No documents",
  ].join(" · ");
});
const at = computed(() => props.project.last?.at || props.project.updated);
</script>

<template>
  <li class="folder" :data-tone="project.tone">
    <span class="folder-back" aria-hidden="true" />
    <!-- Furthest back first, so the last one drawn is the paper in front. -->
    <span v-for="n in papers" :key="n" class="folder-paper" :data-at="papers - n" aria-hidden="true">
      <template v-if="n === papers && project.last">
        <span class="block truncate font-serif text-sm leading-5 text-fg">{{ project.last.name }}</span>
        <span class="block truncate font-ui text-xs leading-4 text-muted">by {{ project.last.by }}</span>
      </template>
    </span>
    <span class="folder-front" aria-hidden="true" />

    <div class="flex grow flex-col justify-between gap-4 px-4 pt-3 pb-4">
      <div class="flex flex-col gap-1 font-ui text-xs">
        <p v-if="project.changed" class="m-0 flex min-w-0 items-center gap-2 font-medium text-changed">
          <span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
          <span class="min-w-0 truncate">Changed · {{ project.changed }}</span>
        </p>
        <p v-if="project.description" class="m-0 line-clamp-2 text-pretty text-muted">{{ project.description }}</p>
      </div>
      <div class="flex flex-col gap-1">
        <p class="m-0 font-ui text-xs text-muted tabular-nums">{{ counts }}</p>
        <div class="flex items-baseline justify-between gap-3 font-ui">
          <!-- The whole folder opens the project: the link is stretched over it. Its focus ring is drawn
               on the front (.folder in styles.css), which tips. -->
          <NuxtLink
            :to="`/hub/projects/${project.id}`"
            class="min-w-0 truncate text-sm font-medium text-fg no-underline outline-none after:absolute after:inset-0"
          >{{ project.title }}</NuxtLink>
          <span v-if="at" class="shrink-0 text-xs text-muted tabular-nums">
            <span class="sr-only">Last change<template v-if="project.last">: {{ project.last.name }}, by {{ project.last.by }}</template>, </span>{{ age(at, now) }}
          </span>
        </div>
      </div>
    </div>
  </li>
</template>
