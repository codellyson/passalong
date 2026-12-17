<!-- A block of code beside /docs/api's text: one or more languages, and a copy button. `quiet` is what comes back, rather than what to send. -->
<script setup lang="ts">
import { tinted } from "~/utils/api-calls";

const props = defineProps<{ tabs: { label: string; code: string }[]; quiet?: boolean }>();
/** The label in front. One that isn't there means the first. */
const tab = defineModel<string>("tab", { default: "" });
const shown = computed(() => props.tabs.find((t) => t.label === tab.value) ?? props.tabs[0]!);
const body = ref<HTMLElement | null>(null);
const { state, copy } = useCopy();
</script>

<template>
  <figure class="acode" :class="{ quiet }">
    <figcaption>
      <span v-if="tabs.length === 1" class="one">{{ tabs[0]!.label }}</span>
      <span v-else class="tabs" role="group" aria-label="Language">
        <button v-for="t in tabs" :key="t.label" type="button" :aria-pressed="t === shown" @click="tab = t.label">{{ t.label }}</button>
      </span>
      <span class="acts">
      <slot name="act" />
      <button v-if="!quiet" type="button" class="copy" :aria-label="`Copy ${shown.label}`" @click="copy(shown.code, body)">
        <span aria-live="polite">{{ state === "copied" ? "Copied" : state === "manual" ? "Selected" : "Copy" }}</span>
      </button>
      </span>
    </figcaption>
    <pre ref="body"><code><span v-for="(p, i) in tinted(shown.code)" :key="i" :class="p.kind">{{ p.s }}</span></code></pre>
  </figure>
</template>

<style scoped>
.acode {
  margin: 0;
  overflow: hidden;
  border-radius: var(--r-2);
  background: light-dark(#1d1c1a, #0f0e0d);
  box-shadow: 0 0 0 1px light-dark(transparent, rgb(255 255 255 / 0.08));
  color: #f4efe9;
  color-scheme: dark;
}
figcaption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 2.5rem;
  padding-inline: var(--s-4) var(--s-2);
  color: rgb(244 239 233 / 0.65);
  font: 500 var(--t-xs) / 1 var(--font-sans);
}
.tabs {
  display: flex;
  gap: var(--s-4);
}
.acts {
  display: flex;
  align-items: center;
  gap: var(--s-1);
}
button {
  height: 2.5rem;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:hover,
.tabs button[aria-pressed="true"] {
  color: #f4efe9;
}
.tabs button[aria-pressed="true"] {
  box-shadow: inset 0 -2px var(--coral);
}
button:focus-visible {
  outline: 2px solid var(--coral);
  outline-offset: -2px;
}
.copy {
  padding-inline: var(--s-2);
}
.acts :slotted(.try) {
  height: 1.75rem;
  padding: 0 var(--s-3);
  border: 0;
  border-radius: var(--r-pill);
  background: #f4efe9;
  color: #1d1c1a;
  font: 600 var(--t-xs) / 1 var(--font-sans);
  cursor: pointer;
}
.acts :slotted(.try:hover) {
  background: #fff;
}
.acts :slotted(.try:focus-visible) {
  outline: 2px solid var(--coral);
  outline-offset: 2px;
}
pre {
  margin: 0;
  padding: var(--s-1) var(--s-4) var(--s-4);
  border: 0;
  border-radius: 0;
  background: none;
  max-height: 28rem;
  overflow-y: auto;
  color: inherit;
  font: 0.78125rem / 1.65 var(--font-mono);
}
code {
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.text {
  color: #a9cf9b;
}
.note {
  color: rgb(244 239 233 / 0.55);
}
.quiet {
  color-scheme: inherit;
  background: var(--surface-raised);
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--fg);
}
.quiet figcaption {
  color: var(--muted);
}
.quiet .text {
  color: var(--ok);
}
</style>
