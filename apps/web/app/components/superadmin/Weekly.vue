<!--
  The Monday email, sent by hand: a test to yourself, one person's, or everyone who hasn't had last
  week's yet (apps/api/src/week.ts).

  The letter shown and the test are made-up numbers, because everyone's own are their customers' and no
  admin needs to read them. The send to everyone is batches, as product news is, and asks first.
-->
<script setup lang="ts">
interface Weekly {
  /** The Monday the week began, and its dates in words. */
  from: string;
  name: string;
  left: number;
  /** Why nothing can be sent now, or "". */
  refused: string;
}

const { api, json } = useHub();
const week = ref<Weekly | null>(null);
const problem = ref("");
const said = ref("");
const busy = ref("");
const asking = ref(false);
const person = ref("");

const load = async () => {
  week.value = (await api<Weekly>("/v1/admin/week")) ?? week.value;
};
const why = (e: unknown) =>
  (e as { data?: { message?: string } })?.data?.message || (e as Error).message;

async function run(what: string, work: () => Promise<string>) {
  if (busy.value) return;
  busy.value = what;
  problem.value = "";
  said.value = "";
  try {
    said.value = await work();
  } catch (e) {
    problem.value = why(e);
  }
  // How many are left is read again either way: a send that stopped halfway still sent some.
  await load().catch((e) => {
    problem.value ||= why(e);
  });
  busy.value = "";
}
const again = () => run("load", async () => "");
onMounted(again);

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const test = () =>
  run("test", async () => {
    const r = await api<{ to: string }>("/v1/admin/week/test", json("POST", {}));
    return `Sent a test to ${r?.to}. Its subject starts with [Test].`;
  });
const sendOne = () =>
  run("one", async () => {
    const r = await api<{ name: string }>(
      "/v1/admin/week/send",
      json("POST", { to: person.value }),
    );
    person.value = "";
    return `Sent ${r?.name} their own numbers for last week.`;
  });
const sendAll = () =>
  run("all", async () => {
    asking.value = false;
    let sent = 0;
    for (;;) {
      const r = await api<{ sent: number; left: number }>(
        "/v1/admin/week/send",
        json("POST", { from: week.value?.from }),
      );
      sent += r?.sent ?? 0;
      said.value = `Sending… ${people(sent)} so far. Keep this page open until it finishes.`;
      // None sent: whoever is left is who the mailer refuses, and asking again won't help now.
      if (!r?.left || !r.sent)
        return `Sent to ${people(sent)}.${r?.left ? ` ${people(r.left)} couldn't be sent it. Try again later.` : ""}`;
    }
  });
</script>

<template>
  <section class="flex flex-col gap-6">
    <div v-if="problem || said || week?.refused" class="flex flex-col gap-2">
      <p v-if="problem" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">{{ problem }}</p>
      <p v-if="said" role="status" class="m-0 rounded-1 bg-ok-soft px-3 py-2 font-ui text-sm text-ok">{{ said }}</p>
      <p v-if="week?.refused" class="m-0 rounded-1 bg-warn-soft px-3 py-2 font-ui text-sm text-warn">{{ week.refused }}</p>
    </div>

    <HubSkeleton v-if="!week && !problem" variant="lines" :rows="4" label="Loading the Monday email" />
    <button v-else-if="!week" class="btn self-start" type="button" :disabled="Boolean(busy)" @click="again">Try again</button>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-2 border border-line-strong px-4 py-3">
        <div class="min-w-0 grow basis-72 font-ui text-sm" aria-live="polite">
          <b class="block font-semibold text-fg">{{ asking ? `Send it to ${people(week.left)}?` : week.name }}</b>
          <span class="block text-muted">
            <template v-if="asking">This can't be undone. Nobody is sent the same week twice.</template>
            <template v-else-if="week.left">{{ people(week.left) }} still to have it.</template>
            <template v-else>Everyone who should have it has had it.</template>
          </span>
        </div>
        <span v-if="asking" class="flex gap-2">
          <button class="btn primary" type="button" :disabled="Boolean(busy)" @click="sendAll">Send to {{ people(week.left) }}</button>
          <button class="btn" type="button" @click="asking = false">Not yet</button>
        </span>
        <button v-else-if="week.left" class="btn primary" type="button" :disabled="Boolean(busy || week.refused)" @click="asking = true">
          {{ busy === "all" ? "Sending…" : "Send to everyone…" }}
        </button>
      </div>

      <form class="flex flex-wrap items-end gap-3" @submit.prevent="sendOne">
        <SuperadminPersonPicker
          id="week-person"
          v-model="person"
          class="grow basis-56"
          label="Send one person theirs, even if they've had it"
          placeholder="a name, a handle, or an email"
          required
        />
        <button class="btn" type="submit" :disabled="Boolean(busy || week.refused) || !person.trim()">{{ busy === "one" ? "Sending…" : "Send" }}</button>
      </form>

      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-ui text-xs font-medium text-muted">How it looks, with made-up numbers</span>
          <button class="btn sm" type="button" :disabled="Boolean(busy || week.refused)" @click="test">{{ busy === "test" ? "Sending…" : "Send me a test" }}</button>
        </div>
        <!-- Sandboxed with nothing allowed: the mail's own markup, and none of it may run. -->
        <iframe src="/v1/admin/week/preview" sandbox="" title="Preview of the Monday email" class="h-[46rem] w-full rounded-1 border border-line bg-white" />
      </div>
    </template>
  </section>
</template>
