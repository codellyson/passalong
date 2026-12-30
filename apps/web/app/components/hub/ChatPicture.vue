<!-- A picture in the website chat's settings: what is there now on the left of the box, what to do about it on the right. -->
<script setup lang="ts">
defineProps<{ name: string; busy: boolean; disabled: boolean; shape: string }>();
const emit = defineEmits<{ add: [Event] }>();
const picture = defineModel<string>();
</script>

<template>
  <div class="flex h-(--control-h) items-center gap-1 rounded-2 border border-line-strong bg-field ps-4 pe-2">
    <span class="flex min-w-0 grow items-center">
      <img v-if="picture" :src="`/v1/chat/photos/${picture}`" :alt="`Your ${name}`" :class="shape">
      <span v-else class="truncate text-muted">No {{ name }}</span>
    </span>
    <button v-if="picture" type="button" class="cursor-pointer rounded-1 border-0 bg-transparent px-2 py-1 text-muted [font:inherit] hover:text-fg" :aria-label="`Remove ${name}`" @click="picture = ''">Remove</button>
    <label class="relative m-0 cursor-pointer rounded-1 px-2 py-1 font-medium text-fg hover:bg-surface has-focus-visible:outline-2 has-focus-visible:outline-(--focus)" :aria-busy="busy">{{ busy ? "Uploading…" : picture ? "Replace" : "Upload" }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" :aria-label="`${picture ? 'Replace' : 'Upload'} ${name}`" :disabled="disabled" @change="emit('add', $event)"></label>
  </div>
</template>
