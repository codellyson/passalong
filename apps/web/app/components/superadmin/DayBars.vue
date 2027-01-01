<!--
  A number a day, as bars measured against the highest day. One colour, because there is one thing to
  tell. The day pointed at is the model, for the line above to read out.
-->
<script setup lang="ts">
const props = defineProps<{
  days: { day: string; n: number }[];
  /** On a phone's coral top: dark bars, and the day pointed at, or today, in cream. */
  coral?: boolean;
}>();
const at = defineModel<number | null>({ default: null });
const tint = (i: number) => {
  const on = at.value === null || at.value === i;
  if (!props.coral) return on ? "bg-fg" : "bg-line-strong";
  return i === (at.value ?? props.days.length - 1)
    ? "bg-[#fff8f4]"
    : "bg-[var(--on-coral)] opacity-80";
};
const most = computed(() => Math.max(1, ...props.days.map((d) => d.n)));
</script>

<template>
  <div class="flex flex-col gap-1">
    <div aria-hidden="true" class="flex min-h-0 grow items-stretch" :class="coral ? '' : 'border-b border-line-strong'" @mouseleave="at = null">
      <!-- The whole column answers the pointer, not just the bar in it. -->
      <div
        v-for="(d, i) in days"
        :key="d.day"
        class="flex min-w-0 grow basis-0 items-end"
        :class="days.length > 60 ? 'pe-px' : 'px-px'"
        @mouseenter="at = i"
        @click="at = i"
      >
        <div
          v-if="d.n"
          class="min-h-[2px] w-full"
          :class="[days.length > 60 ? 'rounded-t-[1px]' : 'rounded-t-[3px]', tint(i)]"
          :style="{ height: `${(d.n / most) * 100}%` }"
        />
      </div>
    </div>
    <div aria-hidden="true" class="flex justify-between font-ui" :class="coral ? 'text-sm' : 'text-xs text-muted'">
      <span>{{ day(days[0]?.day) }}</span><span>Today</span>
    </div>
    <ul class="sr-only">
      <li v-for="d in days" :key="d.day">{{ day(d.day) }}: {{ d.n }}</li>
    </ul>
  </div>
</template>
