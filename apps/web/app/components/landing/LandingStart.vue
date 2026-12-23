<!-- The page's one action, the same at the top and the bottom: start free, or connect an agent. -->
<template>
  <div class="start">
    <div class="acts">
      <a class="btn primary lg" href="/hub">Start free</a>
      <a class="agent" href="/connect">Connect your agent</a>
    </div>
    <p>Free for a team of four. No card needed.</p>
  </div>
</template>

<style scoped>
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3) var(--s-5);
}
.acts .btn {
  height: 3rem;
  padding-inline: var(--s-5);
  border-radius: 0.625rem;
  font-size: var(--t-body);
}
.agent {
  padding-block: 0.75rem;
  color: var(--fg);
  font-weight: 500;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 0.3em;
}
.agent:hover {
  text-decoration-color: currentColor;
}
.agent:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
p {
  margin: var(--s-3) 0 0;
  font-size: var(--t-sm);
  color: var(--muted);
}
</style>
