<!--
  The chats that are on, each with its project and its link: the first thing in Chat settings, and
  at the top of the Chat page. The whole row opens that chat's settings.
-->
<script setup lang="ts">
defineProps<{
  chats: {
    id: string;
    name: string;
    url: string;
    project: { id: string; title: string; color: string };
  }[];
}>();
</script>

<template>
  <ul class="m-0 list-none p-0" aria-label="Your chats">
    <li v-for="x in chats" :key="x.id" class="group/chat relative m-0 flex items-center gap-x-4 border-line px-5 py-4 not-first:border-t hover:bg-surface">
      <div class="flex min-w-0 grow flex-wrap items-center gap-x-6 gap-y-3">
        <div class="flex min-w-0 grow basis-56 flex-col gap-1">
          <p class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1"><NuxtLink class="text-base font-semibold text-fg no-underline group-hover/chat:underline after:absolute after:inset-0" :to="{ query: { setup: 'chat', product: x.project.id, chat: x.id } }" :aria-label="`Settings for ${x.name}`">{{ x.name }}</NuxtLink><HubProjectChip :project="x.project" /></p>
          <a v-if="x.url" :href="x.url" target="_blank" rel="noopener" class="relative z-1 self-start break-all text-muted">{{ x.url.replace(/^https?:\/\//, "") }}</a>
          <p v-else class="m-0 text-muted">Its link is off. Customers write from your website.</p>
        </div>
        <button v-if="x.url" class="btn sm relative z-1" type="button" @click="copy(x.url, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy link</span></button>
      </div>
      <AppIcon name="reveal" :size="16" class="shrink-0 -rotate-90 text-muted" />
    </li>
  </ul>
</template>
