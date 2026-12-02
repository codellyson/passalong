<!--
  An agent's words as the markdown it writes them in: lists, code and links drawn, through the one
  sanitising renderer. A question's first paragraph is the question itself, so it is set bold.
-->
<script setup lang="ts">
defineProps<{ text: string; asked?: boolean }>();
</script>

<template>
  <!-- Sanitised by renderProjectMarkdown before it reaches v-html. -->
  <div class="agent-md whitespace-normal" :class="asked ? 'agent-asked' : ''" v-html="renderProjectMarkdown(text)" />
</template>

<style scoped>
.agent-md :deep(:is(p, ul, ol, pre, blockquote)) {
  margin: 0 0 0.5em;
}
.agent-md :deep(> :last-child) {
  margin-bottom: 0;
}
.agent-md :deep(:is(ul, ol)) {
  padding-left: 1.25em;
}
.agent-md :deep(li + li) {
  margin-top: 0.15em;
}
.agent-md :deep(code) {
  font-family: var(--font-code, ui-monospace, monospace);
  font-size: 0.92em;
  overflow-wrap: anywhere;
}
.agent-md :deep(pre) {
  overflow-x: auto;
  white-space: pre;
}
.agent-md :deep(a) {
  text-decoration: underline;
}
.agent-asked :deep(> p:first-child) {
  font-weight: 600;
}
</style>
