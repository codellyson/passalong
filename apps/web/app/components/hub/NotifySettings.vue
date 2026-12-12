<!--
  Settings › Notifications: which groups of news reach you, and where. Rows are groups (NOTIFY_GROUPS
  in apps/api/src/notify.ts), columns In Passalong (the feed and its toasts), Push and Email, as
  Linear and GitHub lay theirs out. A box shows only where the group can reach that channel at all
  (`notify_cells` from /v1/me). Off In Passalong is off everywhere, so its other boxes rest.
-->
<script setup lang="ts">
const { data, api, json, setMe } = useHub();

const ROWS = [
  {
    id: "sent",
    label: "Sent to you",
    hint: "Work sent to you or your team, and work made from an email or a webhook.",
  },
  {
    id: "needs",
    label: "Needs you",
    hint: "An agent asks or is blocked, work went quiet, or nobody took it.",
  },
  {
    id: "moving",
    label: "Your work moving",
    hint: "Opened, taken, handed in, passed back, reopened or archived.",
  },
  {
    id: "code",
    label: "Code",
    hint: "A pull or merge request on the work merged, closed, or waits on review.",
  },
  {
    id: "talk",
    label: "Conversation",
    hint: "Replies to the agent holding your work, and team talk on it.",
  },
  {
    id: "reminders",
    label: "Reminders",
    hint: "A draft left for a day, or work put back in the queue.",
  },
  { id: "team", label: "Team", hint: "Someone joined, you were made an owner, or taken out." },
] as const;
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
  "border-0 border-b border-b-line bg-transparent px-2 py-2 text-center font-ui text-xs font-semibold tracking-wide text-muted uppercase first:pl-0 first:text-left";
const cell =
  "border-0 border-b border-b-line px-2 py-3 text-center align-top font-ui text-sm first:pl-0 first:text-left";
</script>

<template>
  <div class="flex flex-col gap-3">
    <p v-if="!cells" class="m-0 font-ui text-sm text-muted">Loading…</p>
    <table v-else class="w-full border-collapse">
      <thead>
        <tr>
          <th :class="head"><span class="sr-only">What happened</span></th>
          <th v-for="c in COLUMNS" :key="c.id" :class="head" class="w-14 md:w-28 md:whitespace-nowrap">{{ c.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in ROWS" :key="r.id">
          <td :class="cell">
            <span class="block font-medium text-fg">{{ r.label }}</span>
            <span class="block text-xs text-muted">{{ r.hint }}</span>
          </td>
          <td v-for="c in COLUMNS" :key="c.id" :class="cell">
            <input
              v-if="has(r.id, c.id)"
              type="checkbox"
              class="mt-1"
              :aria-label="`${r.label}: ${c.label}`"
              :checked="isOn(r.id, c.id) && (c.id === 'feed' || isOn(r.id, 'feed'))"
              :disabled="saving || (c.id !== 'feed' && !isOn(r.id, 'feed'))"
              @change="set(r.id, c.id, ($event.target as HTMLInputElement).checked)"
            />
            <span v-else class="text-muted" aria-label="Not sent this way">–</span>
          </td>
        </tr>
        <tr>
          <td :class="cell">
            <span class="block font-medium text-fg">Plan and billing</span>
            <span class="block text-xs text-muted">Near the free limit, at it, or a plan ending. Always on, so it is never missed.</span>
          </td>
          <td :colspan="COLUMNS.length" :class="cell" class="text-xs text-muted">Always on</td>
        </tr>
      </tbody>
    </table>
    <p class="m-0 font-ui text-xs text-muted">
      {{ data.me?.email ? `Email goes to ${data.me.email}.` : "Add an email under Profile to get email." }}
      Push reaches only the devices you turn it on for, below.
    </p>
    <p v-if="problem" role="alert" class="m-0 font-ui text-sm text-danger">{{ problem }}</p>
  </div>
</template>
