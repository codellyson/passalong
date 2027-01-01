<!--
  Plans given away rather than sold (apps/api/src/gifts.ts): who has one, until when and why, which
  nobody can hold in their head, then giving one, decided with that list in view.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";

const client = useQueryClient();
interface Gift {
  id: string;
  to: string;
  kind: string;
  plan: string;
  until: string;
  why: string;
  invoiced: boolean;
  by: string;
  live: boolean;
}

const { api, json } = useHub();
const gifts = ref<Gift[]>([]);
const loading = ref(true);
/** What the last call refused, said where it was asked for rather than in an alert. */
const failed = ref("");
const busy = ref(false);

async function load() {
  try {
    gifts.value = (await api<{ gifts: Gift[] }>("/v1/admin/gifts"))?.gifts ?? [];
  } catch (e) {
    failed.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function act(work: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  failed.value = "";
  try {
    await work();
    await load();
    client.invalidateQueries({ queryKey: [SUPERADMIN_KEY] });
  } catch (e) {
    failed.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

// ---- giving one ---------------------------------------------------------------------------
const to = ref("");
const until = ref("");
const why = ref("");
const seats = ref("");
const paid = ref("free");
const give = () =>
  act(async () => {
    await api(
      "/v1/admin/gifts",
      json("POST", {
        to: to.value.trim(),
        until: until.value,
        why: why.value.trim(),
        seats: Number(seats.value || 0),
        invoiced: paid.value === "invoice",
      }),
    );
    to.value = "";
    until.value = "";
    why.value = "";
    seats.value = "";
    paid.value = "free";
  });
const mark = (g: Gift, how: string) =>
  act(() => api(`/v1/admin/gifts/${g.id}`, json("PATCH", { invoiced: how === "invoice" })));

/** Destructive, so it asks on the row it is about rather than acting on the first click. */
const taking = ref<string | null>(null);
const takeBack = (id: string) =>
  act(async () => {
    taking.value = null;
    await api(`/v1/admin/gifts/${id}`, { method: "DELETE" });
  });

const field =
  "block w-full rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg";
const label = "block font-ui text-xs font-medium text-muted";
const cell = "border-0 border-b border-b-line px-0 py-3 pe-4 align-middle font-ui text-sm";
const head =
  "border-0 border-b border-b-line bg-transparent px-0 py-2 pe-4 text-left font-ui text-sm font-medium text-muted";
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="failed" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">
      {{ failed }}
    </p>

    <HubSkeleton v-if="loading" variant="lines" :rows="2" label="Loading plans given away" />
    <p v-else-if="!gifts.length" class="m-0 font-ui text-sm text-muted">
      No plans given yet. Give one free to a design partner, or to a customer who pays you by invoice.
    </p>
    <table v-else class="w-full border-collapse">
      <thead>
        <tr>
          <th :class="head">Who</th>
          <th :class="head" class="max-md:hidden">Plan</th>
          <th :class="head" class="max-md:hidden">Until</th>
          <th :class="head">Payment</th>
          <th :class="head" class="max-md:hidden">Why</th>
          <!-- Room kept for the confirm that opens in this column, so asking does not reflow
               the four columns the reader is comparing. -->
          <th :class="head" class="text-right md:w-56"><span class="sr-only">Take back</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="g in gifts" :key="g.id">
          <td :class="cell">
            <span class="text-fg">{{ g.to }}</span>
            <span v-if="g.kind === 'team'" class="ml-1 text-muted">team</span>
            <!-- A phone has no room for the two columns, so they are said under the name. -->
            <span class="block text-muted md:hidden">{{ planName(g.plan) }}, {{ g.live ? `until ${day(g.until)}` : "over" }}</span>
          </td>
          <td :class="cell" class="max-md:hidden">
            <span class="rounded-pill px-2 py-0.5 font-ui text-xs font-semibold" :class="g.live ? 'bg-ok-soft text-ok' : 'bg-surface text-muted'">
              {{ planName(g.plan) }}
            </span>
          </td>
          <td :class="cell" class="tabular-nums text-muted max-md:hidden">
            {{ g.live ? day(g.until) : "over" }}
          </td>
          <td :class="cell" class="text-muted">
            <AppSelect v-if="g.live" class="w-32" :label="`How ${g.to} pays`" :model-value="g.invoiced ? 'invoice' : 'free'" :options="PAYMENT" :disabled="busy" @update:model-value="mark(g, $event)" />
            <template v-else>{{ g.invoiced ? "Invoice" : "Free" }}</template>
          </td>
          <td :class="cell" class="text-muted max-md:hidden">{{ g.why || "None" }}</td>
          <td :class="cell" class="text-right whitespace-nowrap">
            <template v-if="g.live">
              <!-- The buttons carry the action, not the answer: by the time your eye reaches
                   them in a table row, the question has left focus. -->
              <!-- The question above the buttons, not beside them: asking then grows the row
                   downwards instead of widening this column and reflowing the four the reader
                   is comparing. -->
              <span v-if="taking === g.id" class="flex flex-col items-end gap-1">
                <span class="font-ui text-xs text-muted max-md:whitespace-normal">Take {{ g.to }}'s plan back?</span>
                <span class="flex gap-2 max-md:flex-col">
                  <button class="btn outline danger sm" type="button" :disabled="busy" @click="takeBack(g.id)">Take it back</button>
                  <button class="btn sm" type="button" @click="taking = null">Keep it</button>
                </span>
              </span>
              <button v-else class="linkish font-medium" type="button" @click="taking = g.id">Take back</button>
            </template>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- Giving one is a decision made with that list in view, so the fields sit under it. The
         fields carry their own borders; a filled panel around them was a second boundary saying
         the same thing, and it made the form read as a separate card from the list it belongs to. -->
    <form class="mt-2 flex flex-wrap items-end gap-3" @submit.prevent="give">
      <SuperadminPersonPicker
        id="gift-to"
        v-model="to"
        class="grow basis-56"
        label="Who"
        placeholder="a name, a handle, or an email"
        required
      />
      <div class="basis-52 max-md:basis-full">
        <span :class="label">Until</span>
        <AppDate v-model="until" label="Until" :min="today()" :soon="GIFT_LENGTHS" />
      </div>
      <div class="basis-36 max-md:basis-full">
        <span :class="label">Payment</span>
        <AppSelect v-model="paid" class="w-full" label="Payment" :options="PAYMENT" />
      </div>
      <div class="grow basis-56">
        <label :class="label" for="gift-why">Why</label>
        <input id="gift-why" v-model="why" :class="field" placeholder="design partner" />
      </div>
      <div v-if="to.startsWith('team/')" class="basis-24">
        <label :class="label" for="gift-seats">Seats</label>
        <input id="gift-seats" v-model="seats" :class="field" placeholder="10" inputmode="numeric" pattern="[1-9][0-9]*" title="A whole number" />
      </div>
      <button class="btn primary" type="submit" :disabled="busy || !to.trim() || !until">Give plan</button>
    </form>
  </div>
</template>
