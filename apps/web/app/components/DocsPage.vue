<!-- A docs reference page: an "On this page" list beside the content, marking the section in view. -->
<script setup lang="ts">
const props = defineProps<{ toc: { id: string; label: string }[] }>();
const { active, go } = useScrollSpy(() => props.toc.map((t) => t.id));
/** On a phone the list folds behind its heading. */
const open = ref(false);
function choose(id: string, e: MouseEvent) {
  open.value = false;
  go(id, e);
}
</script>

<template>
  <div class="dpage">
    <div class="dtoc">
      <p>On this page</p>
      <button type="button" class="dfold" :aria-expanded="open" aria-controls="page-menu" @click="open = !open">
        On this page<AppIcon name="reveal" />
      </button>
      <nav id="page-menu" aria-label="On this page" :class="{ open }">
        <a
          v-for="t in toc"
          :key="t.id"
          :href="`#${t.id}`"
          :class="{ here: active === t.id }"
          :aria-current="active === t.id ? 'location' : undefined"
          @click="choose(t.id, $event)"
          >{{ t.label }}</a
        >
      </nav>
    </div>
    <div class="dbody"><slot /></div>
  </div>
</template>

<style>
/* Shared by the docs reference pages: what their sections, rows and code look like. */
.dpage {
  display: grid;
  grid-template-columns: 14rem minmax(0, 52rem);
  gap: var(--s-8);
  margin: var(--s-8) 0;
  text-align: left;
}
.dtoc {
  position: sticky;
  top: var(--s-5);
  align-self: start;
}
.dtoc nav {
  display: flex;
  flex-direction: column;
  gap: var(--s-1);
}
.dtoc p {
  margin: 0 0 var(--s-3);
  font: 600 var(--t-sm) / 1 var(--font-sans);
}
.dfold {
  display: none;
}
.dtoc a {
  margin-left: -0.75rem;
  padding: 0.3125rem 0 0.3125rem 0.625rem;
  border-left: 2px solid transparent;
  color: var(--muted);
  font-size: var(--t-sm);
  text-decoration: none;
  transition:
    color 0.2s ease,
    border-color 0.2s ease;
}
.dtoc a:hover {
  color: var(--fg);
}
.dtoc a.here {
  border-left-color: var(--accent);
  color: var(--fg);
  font-weight: 600;
}
/* Keeps the terminal player's own layers under the open list. */
.dbody {
  isolation: isolate;
}
.dbody > section {
  margin: 0 0 var(--s-8);
  scroll-margin-top: var(--s-5);
}
.dbody > section:last-child {
  margin-bottom: 0;
}
.dbody h2 {
  margin: 0 0 var(--s-2);
  font: 550 1.75rem / 1.2 var(--font-sans);
  letter-spacing: -0.03em;
}
.dbody p {
  margin: var(--s-2) 0 0;
  color: var(--muted);
  line-height: 1.6;
}
.dbody p b {
  color: var(--fg);
  font-weight: 600;
}
/* Rows: a name in mono on the left, one line about it on the right, ruled between. */
.drows {
  margin: var(--s-4) 0 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.drows li {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: var(--s-4);
  margin: 0;
  padding: var(--s-3) 0;
  border-bottom: 1px solid var(--line);
  font-size: var(--t-sm);
  line-height: 1.5;
  color: var(--muted);
}
.drows li > code:first-child {
  align-self: start;
  justify-self: start;
  padding: 0.125rem 0.5rem;
  border-radius: var(--r-1);
  background: var(--surface);
  color: var(--fg);
  font: 0.8125rem / 1.5 var(--font-mono);
  overflow-wrap: anywhere;
}
.drows.narrow li {
  grid-template-columns: 11rem minmax(0, 1fr);
}
.dcmd {
  display: inline-flex;
  align-items: flex-start;
  gap: var(--s-2);
  justify-self: start;
  align-self: start;
  max-width: 100%;
  padding: 0.25rem 0.5rem;
  border-radius: var(--r-1);
  background: var(--surface);
}
.dcmd code {
  padding: 0;
  background: none;
  color: var(--fg);
  font: 0.8125rem / 1.5 var(--font-mono);
  overflow-wrap: anywhere;
}
.dbody .code {
  margin-top: var(--s-4);
}
.dreq {
  margin-left: var(--s-2);
  font: 600 0.625rem / 1 var(--font-sans);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
}
/* Numbered setup steps, short enough to follow without reading around them. */
.dsteps {
  margin: var(--s-4) 0 0;
  padding: 0;
  list-style: none;
  counter-reset: dstep;
}
.dsteps li {
  position: relative;
  margin: 0 0 var(--s-2);
  padding-left: 2.25rem;
  color: var(--muted);
  line-height: 1.6;
  counter-increment: dstep;
}
.dsteps li::before {
  content: counter(dstep);
  position: absolute;
  left: 0;
  top: 0.125rem;
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--r-pill);
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--line-strong);
  color: var(--fg);
  font: 600 0.75rem / 1 var(--font-sans);
}
.dsteps b {
  color: var(--fg);
  font-weight: 600;
}
.dbody p.dnote {
  margin-top: var(--s-4);
  padding: var(--s-3) var(--s-4);
  border-radius: var(--r-2);
  background: var(--surface);
  font-size: var(--t-sm);
}
@media (max-width: 52rem) {
  .dpage {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-5);
    margin-top: var(--s-6);
  }
  .dtoc {
    z-index: 2;
    top: 0;
    margin-inline: calc(-1 * var(--pad));
    padding-inline: var(--pad);
    border-block: 1px solid var(--line);
    background: var(--bg);
  }
  .dtoc p {
    display: none;
  }
  .dfold {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--fg);
    font: 600 var(--t-sm) / 1 var(--font-sans);
    cursor: pointer;
  }
  /* Over the page rather than in it, so closing it does not move what was just chosen. */
  .dtoc nav {
    display: none;
    position: absolute;
    inset: 100% 0 auto;
    max-height: 70vh;
    overflow-y: auto;
    padding: var(--s-3) var(--pad);
    border-bottom: 1px solid var(--line);
    background: var(--bg);
  }
  .dtoc nav.open {
    display: flex;
  }
  .dtoc a {
    margin-left: 0;
    padding: 0.625rem 0;
    border-left: 0;
  }
  .dbody > section {
    scroll-margin-top: 4rem;
  }
  .drows li,
  .drows.narrow li {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-1);
  }
}
</style>
