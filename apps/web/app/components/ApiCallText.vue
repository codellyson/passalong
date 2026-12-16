<!-- One call of /docs/api in words: its address, what it takes and what it answers. -->
<script setup lang="ts">
import type { ApiCall } from "~/utils/api-calls";

defineProps<{ call: ApiCall }>();

/** A line with its `code` drawn as code. */
const Coded = (props: { text: string }) =>
  codeParts(props.text).map((p) => (p.code ? h("code", p.text) : p.text));
Coded.props = ["text"];
</script>

<template>
  <p class="address" :class="call.method.toLowerCase()">
    <b>{{ call.method }}</b><code>{{ call.path }}</code>
  </p>
  <slot>
    <p><Coded :text="call.summary" /></p>
    <p v-if="call.note"><Coded :text="call.note" /></p>
  </slot>
  <template v-for="t in call.takes" :key="t.where">
    <h4>{{ t.where }}</h4>
    <dl>
      <div v-for="f in t.fields" :key="f.name">
        <dt><code>{{ f.name }}</code><span>{{ f.type }}</span><em v-if="f.required">required</em></dt>
        <dd v-if="f.note"><Coded :text="f.note" /></dd>
      </div>
    </dl>
  </template>
  <h4>Answers</h4>
  <ul>
    <li v-for="a in call.answers" :key="a.code">
      <b :class="a.code < '300' ? 'good' : 'bad'">{{ a.code }}</b><span><Coded :text="a.note" /></span>
    </li>
  </ul>
</template>

<style scoped>
.address {
  --tone: var(--muted);
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  margin: 0 0 var(--s-4);
}
.address.post {
  --tone: var(--ok);
}
.address.put {
  --tone: var(--warn);
}
.address b {
  flex: none;
  padding: 0.1875rem 0.375rem;
  border-radius: 0.25rem;
  background: color-mix(in oklab, var(--tone) 14%, transparent);
  color: var(--tone);
  font: 600 0.6875rem / 1.2 var(--font-mono);
}
.address code {
  padding: 0;
  background: none;
  color: var(--fg);
  font: 500 var(--t-sm) / 1.5 var(--font-mono);
  overflow-wrap: anywhere;
}
h4 {
  margin: var(--s-5) 0 0;
  padding-bottom: var(--s-2);
  border-bottom: 1px solid var(--line);
  color: var(--fg);
  font: 600 var(--t-sm) / 1.4 var(--font-sans);
  letter-spacing: 0;
}
dl,
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
dl > div,
li {
  padding: var(--s-3) 0;
  border-bottom: 1px solid var(--line);
}
dl > div:last-child,
li:last-child {
  border-bottom: 0;
}
dt {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--s-2);
  font: 400 var(--t-xs) / 1.5 var(--font-sans);
  color: var(--muted);
}
dt code {
  padding: 0;
  background: none;
  color: var(--fg);
  font: 600 var(--t-xs) / 1.5 var(--font-mono);
}
em {
  color: var(--accent);
  font-style: normal;
}
dd,
li {
  margin: 0;
  color: var(--muted);
  font-size: var(--t-sm);
  line-height: 1.55;
}
li {
  display: grid;
  grid-template-columns: 2.5rem minmax(0, 1fr);
}
li b {
  font: 600 var(--t-xs) / 1.65 var(--font-mono);
}
.good {
  color: var(--ok);
}
.bad {
  color: var(--fg);
}
</style>
