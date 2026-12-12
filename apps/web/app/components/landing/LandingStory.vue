<!-- How it works in four sentences, each with what it means in practice. The real hub screens follow it. -->
<script setup lang="ts">
const STEPS = [
  {
    say: "Anything comes in.",
    chip: "Email, Sentry, your phone",
    note: "Forward an email, send a screenshot, or point a webhook at it.",
  },
  {
    say: "It's sorted to the right person.",
    chip: "Sorted",
    note: "Passalong's agent titles it, sums it up and sends it to who should act.",
  },
  {
    say: "Your agent reads the product first.",
    chip: "Project docs",
    note: "Each project's documents tell any agent what it needs before it starts.",
  },
  {
    say: "It comes back done, with proof.",
    chip: "Handed in",
    note: "A screenshot or a passing test. Not right? Reopen it with a reason.",
  },
];
</script>

<template>
  <div class="story">
    <h2 id="how-h">How it works.<br /><em>From in to done.</em></h2>
    <ol>
      <li v-for="s in STEPS" :key="s.say">
        <p class="said">{{ s.say }}</p>
        <p class="s-chip">{{ s.chip }}</p>
        <p class="s-note">{{ s.note }}</p>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.story {
  text-align: left;
}
h2 {
  margin: 0 0 var(--s-7);
  font: 500 var(--t-section) / 1.08 var(--font-serif);
  letter-spacing: -0.02em;
  text-align: center;
  text-wrap: balance;
}
h2 em {
  color: var(--accent);
}
ol {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--s-6);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  padding-top: var(--s-4);
  border-top: 1px solid var(--line-strong);
}
.said {
  margin: 0;
  font: 500 clamp(1.25rem, 1rem + 0.8vw, 1.625rem) / 1.25 var(--font-sans);
  letter-spacing: -0.02em;
  color: var(--fg);
}
.s-chip {
  display: inline-flex;
  margin: var(--s-4) 0 0;
  padding: var(--s-1) var(--s-3);
  border-radius: var(--r-1);
  background: var(--surface);
  font: 500 var(--t-sm) / 1.4 var(--font-sans);
}
.s-note {
  margin: var(--s-2) 0 0;
  color: var(--muted);
}
@media (max-width: 64rem) {
  ol {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 36rem) {
  ol {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-5);
  }
}
</style>
