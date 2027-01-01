<!--
  A name edited where it stands — work's title on its page and its card, a board column's heading:
  the same words at the same size, so nothing moves. Enter or leaving it saves, Escape puts it back. It takes the type
  of whatever holds it (`.title-edit` in styles.css). Refused, what was typed stays and the shell
  says why.
-->
<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    text: string;
    /** Saves the new words; false when refused. */
    save: (text: string) => Promise<boolean>;
    label?: string;
    max?: number;
    /** Left empty is an answer too, and is saved. */
    emptyable?: boolean;
  }>(),
  { label: "Title", max: 200 },
);
/** `byKey`: ended from the keyboard, so focus should go back to what opened it. */
const emit = defineEmits<{ done: [byKey: boolean] }>();

const title = ref(props.text);
const busy = ref(false);
let over = false;
const field = ref<HTMLTextAreaElement | null>(null);
/** As tall as its words, as the title it stands in for is. */
function fit() {
  const el = field.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
watch(title, () => nextTick(fit));
// Taken away with focus still in it (Cancel), the browser says it was left: not a save.
onBeforeUnmount(() => {
  over = true;
});
onMounted(() => {
  fit();
  field.value?.focus({ preventScroll: true });
  field.value?.select();
});

function end(byKey: boolean) {
  if (over) return;
  over = true;
  emit("done", byKey);
}
async function finish(byKey: boolean) {
  if (busy.value || over) return;
  const next = title.value.replace(/\s+/g, " ").trim();
  if ((!next && !props.emptyable) || next === props.text) return end(byKey);
  busy.value = true;
  const ok = await props.save(next);
  busy.value = false;
  if (ok) end(byKey);
}
function onKey(e: KeyboardEvent) {
  // Enter that picks a word in an input method is not the one that saves.
  if (e.isComposing) return;
  if (e.key === "Enter") {
    e.preventDefault();
    void finish(true);
  } else if (e.key === "Escape") end(true);
}
</script>

<template>
  <textarea
    ref="field"
    v-model="title"
    class="title-edit"
    rows="1"
    :maxlength="max"
    enterkeyhint="done"
    :aria-label="label"
    :placeholder="label"
    :readonly="busy"
    @keydown.stop="onKey"
    @blur="finish(false)"
    @click.stop
  />
</template>
