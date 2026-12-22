<!-- The page's one action, the same at the top and the bottom: start free, or copy the install command. -->
<script setup lang="ts">
const COMMAND = "npm i -g passalong && passalong setup";

const { state, copy } = useCopy();
</script>

<template>
  <div class="start">
    <div class="acts">
      <a class="btn primary lg" href="/hub">Start free</a>
      <button type="button" class="cmd" aria-label="Copy the install command" @click="copy(COMMAND)">
        <code>npm i -g passalong</code>
        <span aria-live="polite">{{ state === "copied" ? "Copied" : "Copy" }}</span>
      </button>
    </div>
    <p>Free for a team of four. No card needed.</p>
  </div>
</template>

<style scoped>
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-3);
}
.acts .btn,
.cmd {
  height: 3rem;
  border-radius: 0.625rem;
}
.acts .btn {
  padding-inline: var(--s-5);
  font-size: var(--t-body);
}
.cmd {
  display: inline-flex;
  align-items: center;
  gap: var(--s-4);
  padding: 0 var(--s-4);
  border: 1px solid var(--line-strong);
  background: none;
  color: var(--fg);
  font: 500 var(--t-sm) / 1 var(--font-sans);
  cursor: pointer;
  transition: background-color var(--motion) ease;
}
.cmd:hover {
  background: var(--surface);
}
.cmd:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.cmd code {
  padding: 0;
  background: none;
  color: inherit;
  font: var(--t-sm) / 1 var(--font-mono);
}
.cmd span {
  min-width: 3.25rem;
  color: var(--muted);
}
p {
  margin: var(--s-3) 0 0;
  font-size: var(--t-sm);
  color: var(--muted);
}
</style>
