<!--
  You, at the foot of the rail and the end of a phone's top bar: whose session this is, the way back to
  your own work, your authenticator app, the appearance, and signing out.
-->
<script setup lang="ts">
import { superadminSite } from "#api/hosts";

defineProps<{ bar?: boolean }>();
const { data, signOut } = useHub();
const site = superadminSite(useRequestURL().href);
const label = computed(() => meName(data.value.me) || "Account");

const open = ref(false);
const root = ref<HTMLElement | null>(null);
function onDocument(e: MouseEvent) {
  if (open.value && !root.value?.contains(e.target as Node)) open.value = false;
}
onMounted(() => document.addEventListener("click", onDocument));
onBeforeUnmount(() => document.removeEventListener("click", onDocument));
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="open = false">
    <button
      type="button"
      class="flex cursor-pointer items-center gap-2 rounded-1 border-0 bg-transparent text-left font-ui text-sm text-on-rail/80 hover:bg-rail-hover hover:text-on-rail"
      :class="bar ? 'size-9 justify-center p-0' : 'h-9 w-full px-3'"
      :aria-label="bar ? label : undefined"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="open = !open"
    >
      <span class="grid shrink-0 place-items-center rounded-1 bg-rail-current text-xs font-semibold text-on-rail" :class="bar ? 'size-8' : 'size-5'" aria-hidden="true">{{ initialsOf(label) }}</span>
      <template v-if="!bar">
        <span class="min-w-0 grow truncate">{{ label }}</span>
        <AppIcon name="reveal" class="shrink-0" />
      </template>
    </button>
    <div
      v-if="open"
      role="menu"
      class="menu"
      :class="bar ? 'top-full right-0 mt-1 w-60' : 'top-auto right-auto bottom-full left-0 mb-1 w-full'"
    >
      <p v-if="data.me?.email" class="menu-note mt-0 mb-1 break-words">{{ data.me.email }}</p>
      <NuxtLink class="menu-item" to="/security" @click="open = false">Your authenticator app</NuxtLink>
      <a class="menu-item" :href="`${site}/hub`">Your own work</a>
      <div class="menu-rule" />
      <AppThemeToggle row />
      <div class="menu-rule" />
      <button class="menu-item" type="button" @click="signOut">Sign out</button>
    </div>
  </div>
</template>
