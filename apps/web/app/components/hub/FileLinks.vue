<!--
  Links to what a customer attached, kept by their app (docs/REQUESTS.md §3). Opened in a new tab and
  never drawn here: an image from a stranger's server stays on that server.
-->
<script setup lang="ts">
defineProps<{ files?: { url: string; name: string }[] }>();
const nameOf = (f: { url: string; name: string }) => {
  if (f.name) return f.name;
  try {
    return (
      decodeURIComponent(new URL(f.url).pathname.split("/").pop() || "") || new URL(f.url).host
    );
  } catch {
    return "Attachment";
  }
};
</script>

<template>
  <ul v-if="files?.length" class="m-0 flex list-none flex-wrap gap-2 p-0">
    <li v-for="f in files" :key="f.url">
      <a
        :href="f.url"
        target="_blank"
        rel="noopener nofollow noreferrer"
        class="inline-flex max-w-56 items-center gap-1.5 rounded-1 bg-raised px-2 py-1 font-ui text-xs text-fg no-underline shadow-edge hover:underline"
      ><AppIcon name="attach" class="shrink-0" /><span class="truncate">{{ nameOf(f) }}</span></a>
    </li>
  </ul>
</template>
