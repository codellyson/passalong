<!--
  The top of a page on a phone, in the hub and in superadmin: grainy coral, like the front of a folder,
  with the mark and a few buttons, then what matters most on this page said in one sentence. `tabs` are
  cut out of the page below it, as a folder's tab is: give the one showing `data-on` (.phone-tab in
  styles.css). Anything else, such as superadmin's chart, goes under the sentence.
  It scrolls away with the page. From md up the page draws its own heading, and this isn't there.
-->
<script setup lang="ts">
defineProps<{ title?: string; line?: string }>();
</script>

<template>
  <!-- Safari colours the strip behind an iPhone's clock from a fixed bar at the top of the page. -->
  <div class="phone-clock md:hidden" aria-hidden="true" />
  <header class="phone-top md:hidden">
    <div class="flex h-10 items-center gap-2 font-ui text-base font-medium"><slot name="bar" /></div>
    <h1 v-if="title" class="m-0 mt-5 max-w-[11em] text-[2.125rem] leading-[1.08] font-medium tracking-[-0.035em] text-balance break-words">{{ title }}</h1>
    <p v-if="line" class="m-0 mt-2.5 font-ui text-[0.9375rem] leading-snug text-pretty">{{ line }}</p>
    <slot />
    <div v-if="$slots.tabs" class="phone-tabs"><slot name="tabs" /></div>
  </header>
</template>
