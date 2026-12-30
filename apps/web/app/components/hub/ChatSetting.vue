<!--
  One setting of the website chat: its name on the left, and what to do about it on the right. Every
  setting in RequestChat.vue is one of these, so they line up. With `options` it is one of them to pick (ChatPick.vue).
-->
<script setup lang="ts">
defineProps<{
  label: string;
  note?: string;
  options?: readonly (readonly [string, string])[];
  /** More than one control, so the name is for all of them and not one input's label. */
  group?: boolean;
}>();
const picked = defineModel<string>();
const id = useId();
</script>

<template>
  <div class="grid gap-x-4 gap-y-2 @sm:grid-cols-[7rem_minmax(0,1fr)] @lg:grid-cols-[9.5rem_minmax(0,1fr)]" :role="options ? 'radiogroup' : group ? 'group' : undefined" :aria-labelledby="options || group ? `${id}-name` : undefined">
    <component :is="options || group ? 'span' : 'label'" :id="`${id}-name`" :for="options || group ? undefined : id" class="m-0 font-medium @sm:pt-2.5">{{ label }}</component>
    <div class="flex min-w-0 flex-col gap-2">
      <HubChatPick v-if="options" v-model="picked" :options="options" />
      <slot :id="id" />
      <p v-if="note" class="m-0 text-muted">{{ note }}</p>
    </div>
  </div>
</template>
