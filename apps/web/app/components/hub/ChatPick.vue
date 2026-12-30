<!-- One of two or three, in the website chat's settings: a box as wide and as tall as a field, split evenly.
     The mark behind the picked one slides to the next. -->
<script setup lang="ts">
const props = defineProps<{ options: readonly (readonly [string, string])[] }>();
const picked = defineModel<string>();
const id = useId();
const at = computed(() => props.options.findIndex(([value]) => value === picked.value));
</script>

<template>
  <div class="relative grid h-(--control-h) auto-cols-fr grid-flow-col gap-1 rounded-2 border border-line-strong bg-field p-[3px]" :style="{ '--n': options.length, '--at': at }">
    <span v-if="at >= 0" aria-hidden="true" class="absolute inset-y-[3px] left-[3px] w-[calc((100%-6px-(var(--n)-1)*4px)/var(--n))] translate-x-[calc(var(--at)*(100%+4px))] rounded-[calc(var(--r-2)-4px)] bg-surface shadow-[0_0_0_1px_var(--line-strong)] transition-[translate] duration-(--motion) ease-out" />
    <label v-for="[value, text] in options" :key="value" class="relative m-0 flex min-w-0 cursor-pointer items-center justify-center rounded-[calc(var(--r-2)-4px)] px-1 text-center leading-tight font-normal text-muted transition-colors duration-(--motion) hover:text-fg has-checked:font-medium has-checked:text-fg"><input v-model="picked" type="radio" :name="id" :value="value" class="absolute inset-0 m-0 size-full cursor-pointer opacity-0">{{ text }}</label>
  </div>
</template>
