<!--
  The delays customer support runs on (apps/api/src/support-times.ts), each a number and a unit. Saved
  together, because the reminders and the closing have to stay in order.
-->
<script setup lang="ts">
import { type SupportTimes, span, USUAL } from "#api/support-times";

const { api, json } = useHub();
type Key = keyof SupportTimes;
const MINUTES = { minute: 1, hour: 60, day: 1440 } as const;
type Unit = keyof typeof MINUTES;
const UNITS = [
  { value: "minute", label: "Minutes" },
  { value: "hour", label: "Hours" },
  { value: "day", label: "Days" },
];
const GROUPS: { title: string; note: string; rows: { key: Key; label: string; note: string }[] }[] =
  [
    {
      title: "When a customer doesn't answer",
      note: "Counted from the team's last reply. New times apply to replies written after you save, so a closing date a customer was already given doesn't change.",
      rows: [
        {
          key: "remind",
          label: "First reminder",
          note: "Skipped if they opened the reply in the chat.",
        },
        { key: "again", label: "Second reminder", note: "Says when the conversation closes." },
        { key: "close", label: "Close the conversation", note: "They can write to open it again." },
      ],
    },
    {
      title: "While somebody is waiting",
      note: "New times apply straight away.",
      rows: [
        {
          key: "alert",
          label: "Email the team",
          note: "After a customer writes and nobody reads it.",
        },
        {
          key: "reply",
          label: "Email a chat reply",
          note: "After the team's reply, if the customer has left the chat.",
        },
      ],
    },
  ];
const KEYS = GROUPS.flatMap((g) => g.rows.map((r) => r.key));

type Field = { n: number | ""; unit: Unit };
const fieldOf = (minutes: number): Field => {
  const unit = minutes % 1440 === 0 ? "day" : minutes % 60 === 0 ? "hour" : "minute";
  return { n: minutes / MINUTES[unit], unit };
};
const fieldsOf = (t: SupportTimes) =>
  Object.fromEntries(KEYS.map((k) => [k, fieldOf(t[k])])) as Record<Key, Field>;
const saved = ref<SupportTimes | null>(null);
const form = ref(fieldsOf(USUAL));
const minutes = computed(
  () =>
    Object.fromEntries(
      KEYS.map((k) => [k, Number(form.value[k].n) * MINUTES[form.value[k].unit]]),
    ) as SupportTimes,
);
const same = (a: SupportTimes, b: SupportTimes) => KEYS.every((k) => a[k] === b[k]);
const dirty = computed(() => Boolean(saved.value && !same(minutes.value, saved.value)));
const usual = computed(() => same(minutes.value, USUAL));

const problem = ref("");
const said = ref("");
const busy = ref(false);
async function run(work: () => Promise<SupportTimes | null | undefined>, done = "") {
  if (busy.value) return;
  busy.value = true;
  problem.value = said.value = "";
  try {
    const got = await work();
    if (got) {
      saved.value = got;
      form.value = fieldsOf(got);
      said.value = done;
    }
  } catch (e) {
    problem.value = (e as { data?: { message?: string } })?.data?.message || (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const load = () => run(() => api<SupportTimes>("/v1/admin/support-times"));
const save = () =>
  run(
    () => api<SupportTimes>("/v1/admin/support-times", json("PUT", minutes.value)),
    "Saved for every app.",
  );
onMounted(load);
watch(
  form,
  () => {
    if (dirty.value) said.value = "";
  },
  { deep: true },
);
</script>

<template>
  <section>
    <HubSkeleton v-if="!saved && !problem" variant="lines" :rows="5" label="Loading the support times" />
    <div v-else-if="!saved" class="flex flex-col items-start gap-3">
      <p role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">{{ problem }}</p>
      <button class="btn" type="button" :disabled="busy" @click="load">Try again</button>
    </div>

    <form v-else class="flex max-w-2xl flex-col gap-8 font-ui text-sm" @submit.prevent="save">
      <section v-for="(g, i) in GROUPS" :key="g.title" class="flex flex-col gap-2" :aria-labelledby="`times-${i}`">
        <h2 :id="`times-${i}`" class="m-0 font-ui text-base font-semibold tracking-normal">{{ g.title }}</h2>
        <p class="m-0 text-muted">{{ g.note }}</p>
        <ul class="m-0 mt-2 list-none rounded-3 bg-raised p-0 shadow-edge">
          <li v-for="r in g.rows" :key="r.key" class="m-0 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3 last:border-b-0">
            <label :for="`time-${r.key}`" class="m-0 min-w-0 grow basis-56 font-medium">
              {{ r.label }}
              <span class="block font-normal text-muted">{{ r.note }} Usually {{ span(USUAL[r.key]) }}.</span>
            </label>
            <span class="flex items-center gap-2">
              <input :id="`time-${r.key}`" v-model.number="form[r.key].n" type="number" inputmode="numeric" min="1" step="1" required :placeholder="String(fieldOf(USUAL[r.key]).n)" class="w-20 tabular-nums">
              <AppSelect class="w-32" :model-value="form[r.key].unit" :options="UNITS" :label="`${r.label}, unit`" @update:model-value="form[r.key].unit = $event as Unit" />
            </span>
          </li>
        </ul>
      </section>

      <div class="flex flex-wrap items-center gap-3">
        <button class="btn primary" type="submit" :disabled="busy || !dirty">{{ busy ? "Saving…" : "Save" }}</button>
        <button v-if="!usual" class="btn" type="button" :disabled="busy" @click="form = fieldsOf(USUAL)">Use the usual times</button>
        <p v-if="problem" role="alert" class="m-0 text-danger">{{ problem }}</p>
        <p v-else-if="said" role="status" class="m-0 text-ok">{{ said }}</p>
      </div>
    </form>
  </section>
</template>
