<!--
  Settings › Notifications: which groups of news reach you, and where. Rows are groups (NOTIFY_GROUPS
  in apps/api/src/notify.ts), columns In Passalong (the feed and its toasts), Push and Email, as
  Linear and GitHub lay theirs out. A box shows only where the group can reach that channel at all
  (`notify_cells` from /v1/me). Off In Passalong is off everywhere, so its other boxes rest.
-->
<script setup lang="ts">
const { data, api, json, setMe } = useHub();

const times = useSupportTimes();
const ROWS = computed(() => [
  {
    id: "sent",
    label: "Sent to you",
    hint: "Work for you or your team, by hand, email or webhook",
  },
  { id: "needs", label: "Needs you", hint: "An agent asks or is blocked, or work sits untaken" },
  {
    id: "moving",
    label: "Your work moving",
    hint: "Opened, taken, handed in, passed back, reopened",
  },
  { id: "code", label: "Code", hint: "Its pull or merge request merged, closed or waits" },
  {
    id: "talk",
    label: "Conversation",
    hint: "Replies to your agent, and team comments on your work",
  },
  {
    id: "requests",
    label: "Customer requests",
    hint: `A customer wrote to you. Emailed when nobody reads it for ${times.value.alert}, unless the app names other addresses`,
  },
  { id: "reminders", label: "Reminders", hint: "A draft left a day, or work back in the queue" },
  { id: "team", label: "Team", hint: "Someone joined, or your role in a team changed" },
]);
const COLUMNS = [
  { id: "feed", label: "In Passalong" },
  { id: "push", label: "Push" },
  { id: "email", label: "Email" },
] as const;

const off = computed(() => new Set(data.value.me?.notify_off ?? []));
const cells = computed(() => data.value.me?.notify_cells);
const saving = ref(false);
const problem = ref("");

const has = (row: string, col: string) => cells.value?.[row]?.includes(col) ?? false;
const isOn = (row: string, col: string) => !off.value.has(`${row}:${col}`);

async function set(row: string, col: string, on: boolean) {
  const me = data.value.me;
  if (!me) return;
  problem.value = "";
  const next = new Set(off.value);
  if (on) next.delete(`${row}:${col}`);
  else next.add(`${row}:${col}`);
  const list = [...next].sort();
  saving.value = true;
  // Moves at once and goes back if the server says no, like every other switch in the hub.
  setMe({ ...me, notify_off: list });
  try {
    await api("/v1/me", json("PATCH", { notify_off: list }));
  } catch (e) {
    setMe(me);
    problem.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

const head =
  "border-0 bg-transparent px-1 pb-2 text-center align-bottom font-ui text-[0.6875rem] font-medium tracking-[0.05em] text-muted uppercase sm:px-3 sm:whitespace-nowrap";
const rule = "border-0 border-t border-solid border-line align-middle font-ui text-sm";
const cell = `${rule} px-1 py-3 text-center sm:px-3`;
</script>

<template>
  <div class="flex max-w-[46rem] flex-col gap-3">
    <p v-if="!cells" class="m-0 font-ui text-sm text-muted">Loading…</p>
    <table v-else class="w-full border-separate border-spacing-0">
      <thead>
        <tr>
          <th class="border-0 bg-transparent pb-2 pl-3 text-left"><span class="sr-only">What happened</span></th>
          <th v-for="c in COLUMNS" :key="c.id" :class="head" class="w-16 sm:w-28">{{ c.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in ROWS" :key="r.id" class="hover:bg-surface">
          <td :class="cell" class="pl-3 text-left">
            <span class="block font-medium" :class="isOn(r.id, 'feed') ? 'text-fg' : 'text-muted'">{{ r.label }}</span>
            <span class="block text-[0.8125rem] text-muted">{{ isOn(r.id, "feed") ? r.hint : "Off: nothing is written, pushed or mailed" }}</span>
          </td>
          <td v-for="c in COLUMNS" :key="c.id" :class="rule" class="p-0 text-center">
            <!-- The whole cell is the hit area, not just the 16px box. -->
            <label v-if="has(r.id, c.id)" class="flex h-full min-h-11 cursor-pointer items-center justify-center has-disabled:cursor-default">
              <input
                type="checkbox"
                :aria-label="`${r.label}: ${c.label}`"
                :checked="isOn(r.id, c.id) && (c.id === 'feed' || isOn(r.id, 'feed'))"
                :disabled="saving || (c.id !== 'feed' && !isOn(r.id, 'feed'))"
                @change="set(r.id, c.id, ($event.target as HTMLInputElement).checked)"
              />
            </label>
            <span v-else class="text-line-strong" title="Not sent this way">–<span class="sr-only">Not sent this way</span></span>
          </td>
        </tr>
        <tr>
          <td :class="cell" class="pl-3 text-left">
            <span class="block font-medium text-fg">Plan and billing</span>
            <span class="block text-[0.8125rem] text-muted">Near the free limit, at it, or a plan ending</span>
          </td>
          <td :colspan="COLUMNS.length" :class="cell" class="text-[0.8125rem] text-muted">Always on, so it's never missed</td>
        </tr>
      </tbody>
    </table>
    <p class="m-0 px-3 font-ui text-[0.8125rem] text-muted">
      {{ data.me?.email ? `Email goes to ${data.me.email}.` : "Add an email under Profile to get email." }}
      Push reaches the devices you turn it on for, below.
    </p>
    <p v-if="problem" role="alert" class="m-0 px-3 font-ui text-sm text-danger">{{ problem }}</p>
  </div>
</template>
