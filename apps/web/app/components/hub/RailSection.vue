<!--
  One named group on the hub's rail: Customers, Projects, Teams. Its name folds it, and the choice is
  kept in a cookie, as the rail's own is, so the server draws it folded too. Folded, the count of what
  is inside stays beside the name. On the rail folded to icons there is no name to press, so a line
  divides the groups and every one is open. The `aside` slot sits at the end of the name's line while
  the group is open.
-->
<script setup lang="ts">
const props = defineProps<{ id: string; label: string; count?: number; small?: boolean }>();
// One cookie each: sharing one, two groups folded in a row wrote over each other.
const open = useCookie<boolean>(props.id, {
  default: () => true,
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
});
</script>

<template>
  <section :aria-labelledby="id" class="flex flex-col">
    <hr v-if="small" class="m-0 mb-1 hidden border-0 border-t border-rail-line md:block" />
    <div class="flex items-center gap-1" :class="small ? 'md:hidden' : ''">
    <button
      :id="id"
      type="button"
      class="flex min-h-7 grow cursor-pointer items-center gap-1 rounded-1 border-0 bg-transparent px-3 text-left font-ui text-[0.6875rem] font-medium tracking-wider text-on-rail-muted uppercase hover:text-on-rail"
      :aria-expanded="open"
      :aria-controls="`${id}-list`"
      @click="open = !open"
    >
      {{ label }}
      <AppIcon name="reveal" :size="14" class="transition-transform motion-reduce:transition-none" :class="open ? '' : '-rotate-90'" />
      <span v-if="!open && count" class="ml-auto font-normal tabular-nums">{{ count }}</span>
    </button>
    <slot v-if="open" name="aside" />
    </div>
    <ul :id="`${id}-list`" class="m-0 list-none flex-col gap-0.5 p-0" :class="open ? 'flex' : small ? 'hidden md:flex' : 'hidden'">
      <slot />
    </ul>
  </section>
</template>
