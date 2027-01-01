<!--
  New accounts a day, for 30 days. The line above the bars (DayBars.vue) reads out a day when it is
  pointed at, and the 30 days together when none is. The bars are measured against the busiest day,
  which that line names.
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
    <SuperadminDayBars v-model="at" :days="days" class="h-32" />
  </section>
</template>
