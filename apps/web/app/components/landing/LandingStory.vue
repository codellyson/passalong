<!-- How it works in four steps, each with what it means in practice. The real hub screens follow it. -->
<script setup lang="ts">
const STEPS = [
  {
    say: "Anything comes in.",
    note: "Forward an email, send a screenshot, or point a webhook at it.",
  },
  {
    say: "It's sorted to the right person.",
    note: "Passalong's agent titles it, summarizes it and routes it to whoever should act.",
  },
  {
    say: "Your agent reads the product first.",
    note: "Each project's documents give any agent the context it needs before it starts.",
  },
  {
    say: "It comes back done, with proof.",
    note: "A screenshot or a passing test. Not right? Reopen it with a reason.",
  },
];
</script>

<template>
  <div class="story">
    <h2 id="how-h">How it works.<br /><em>From in to done.</em></h2>
    <ol class="points">
      <li v-for="s in STEPS" :key="s.say">
        <b>{{ s.say }}</b>
        <span>{{ s.note }}</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
/* The same strip as the points under Passalong versus Trello, at the same measure. */
.story {
  width: 100%;
  max-width: 54rem;
  margin: 0 auto;
}
h2 {
  margin: 0;
  font: 500 var(--t-section) / 1.08 var(--font-serif);
  letter-spacing: -0.02em;
  text-align: center;
  text-wrap: balance;
}
h2 em {
  color: var(--accent);
}
.points {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--s-5);
  margin: var(--s-7) 0 0;
  padding: var(--s-6) 0 0;
  border-top: 1px solid var(--line);
  list-style: none;
  text-align: left;
}
.points li {
  display: flex;
  flex-direction: column;
  gap: var(--s-1);
}
.points b {
  font: 600 var(--t-body) / 1.3 var(--font-sans);
}
.points span {
  font-size: var(--t-sm);
  color: var(--muted);
}
@media (max-width: 48rem) {
  .points {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 30rem) {
  .points {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
