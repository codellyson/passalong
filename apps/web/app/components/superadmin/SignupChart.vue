<!--
  New accounts a day, for 30 days. One colour, because there is one thing to tell. The line above the
  bars reads out a day when it is pointed at, and the 30 days together when none is. The bars are
  measured against the busiest day, which that line names.
-->
<script setup lang="ts">
const props = defineProps<{ days: { day: string; n: number }[] }>();
const at = ref<number | null>(null);
const most = computed(() => Math.max(1, ...props.days.map((d) => d.n)));
const total = computed(() => props.days.reduce((sum, d) => sum + d.n, 0));
const said = computed(() => {
  const d = at.value === null ? null : props.days[at.value];
  if (d) return `${day(d.day)}: ${plural(d.n, "new account")}`;
  return `${plural(total.value, "new account")} in 30 days, at most ${most.value} in one`;
});
</script>

<template>
  <section aria-labelledby="signups" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 id="signups" class="m-0 font-ui text-base font-semibold text-fg">New accounts</h2>
      <span class="font-ui text-sm text-muted tabular-nums">{{ total ? said : "None in the last 30 days" }}</span>
    </div>
    <div aria-hidden="true" class="flex h-32 items-stretch border-b border-line-strong" @mouseleave="at = null">
      <!-- The whole column answers the pointer, not just the bar in it. -->
      <div
        v-for="(d, i) in days"
        :key="d.day"
        class="flex min-w-0 grow basis-0 items-end px-px"
        @mouseenter="at = i"
        @click="at = i"
      >
        <div
          v-if="d.n"
          class="w-full rounded-t-[3px]"
          :class="at === null || at === i ? 'bg-fg' : 'bg-line-strong'"
          :style="{ height: `${(d.n / most) * 100}%` }"
        />
      </div>
    </div>
    <div aria-hidden="true" class="flex justify-between font-ui text-xs text-muted">
      <span>{{ day(days[0]?.day) }}</span><span>Today</span>
    </div>
    <ul class="sr-only">
      <li v-for="d in days" :key="d.day">{{ day(d.day) }}: {{ d.n }}</li>
    </ul>
  </section>
</template>
