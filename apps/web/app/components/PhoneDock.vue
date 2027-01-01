<!--
  The places on a phone: a bar that floats over the foot of the page, black like the rail it stands in
  for. The place you are in is the one that says its name; a coral dot is something waiting in
  another. `beside` is the one thing to make, next to the bar. Inside the bar, after the places, goes
  anything that opens rather than goes somewhere (superadmin's More).
-->
<script setup lang="ts">
defineProps<{
  places: {
    to: string;
    label: string;
    icon: "home" | "project" | "board" | "chat" | "chart" | "users";
    on: boolean;
    /** What is waiting there, for a screen reader. Everybody else sees the dot. */
    note?: string;
  }[];
}>();
</script>

<template>
  <div data-dock class="phone-dock md:hidden">
    <nav aria-label="Places">
      <NuxtLink
        v-for="p in places"
        :key="p.to"
        :to="p.to"
        class="phone-place"
        :data-on="p.on || undefined"
        :aria-current="p.on ? 'page' : undefined"
      >
        <AppIcon :name="p.icon" :size="21" />
        <span :class="p.on ? '' : 'sr-only'">{{ p.label }}</span>
        <span v-if="p.note && !p.on" class="phone-dot"><span class="sr-only">{{ p.note }}</span></span>
      </NuxtLink>
      <slot />
    </nav>
    <slot name="beside" />
  </div>
</template>
