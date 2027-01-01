<!--
  What Passalong means by an app, in one place so every page says the same. `choosing` adds what to
  do with work that is about none, for where somebody is deciding whether to add one.
-->
<script setup lang="ts">
defineProps<{ choosing?: boolean }>();
</script>

<template>
  <p class="m-0 max-w-[40rem] font-ui text-sm text-pretty text-muted">
    An app is something your customers use: a web app, a phone app or a website. What they ask for, the
    work on it and its documents stay together.<template v-if="choosing"> Work that isn't about one, like hiring, doesn't need an app.</template>
  </p>
</template>
