<!--
  What can be done to one account (apps/api/src/admin-users.ts, delete-account.ts). Choosing one opens
  what it does and what it needs, so nothing happens on the first press; deleting also asks for the
  account's email, because nothing brings it back.
-->
<script setup lang="ts">
import type { Account } from "~/types/superadmin";

const props = defineProps<{ account: Account; admin: boolean }>();
const emit = defineEmits<{ changed: [string]; deleted: [] }>();
const { api, json } = useHub();

type Act = "view" | "comp" | "signout" | "suspend" | "unsuspend" | "delete";
const name = computed(() => accountName(props.account));
const suspended = computed(() => props.account.status === "suspended");
/** What deleting asks to be typed. */
const proof = computed(() => props.account.email || props.account.id);

const acts = computed<
  { id: Act; label: string; title: string; does: string; done: string; danger?: boolean }[]
>(() => [
  ...(props.admin
    ? []
    : [
        {
          id: "view" as const,
          label: "View their hub",
          title: `View ${name.value}'s hub`,
          does: "It opens in a new tab, exactly as they see it, for 30 minutes. You can look at everything and change nothing. What you write here is kept in Activity.",
          done: "",
        },
      ]),
  {
    id: "comp",
    label: "Give a plan",
    title: `Give ${name.value} a plan`,
    does: "It ends on its date, whether it's free or they pay you by invoice. Premium goes to the team they own.",
    done: `${name.value} has the plan.`,
  },
  ...(props.admin && !suspended.value
    ? []
    : [
        ...(suspended.value
          ? [
              {
                id: "unsuspend" as const,
                label: "Lift the suspension",
                title: `Let ${name.value} back in?`,
                does: "They can sign in again. Their agents and connectors stay signed out until they connect them again.",
                done: `${name.value} can sign in again.`,
              },
            ]
          : [
              {
                id: "signout" as const,
                label: "Sign out everywhere",
                title: `Sign ${name.value} out everywhere?`,
                does: "Every browser, agent and connector of theirs has to sign in again.",
                done: `${name.value} is signed out everywhere.`,
              },
              {
                id: "suspend" as const,
                label: "Suspend",
                title: `Suspend ${name.value}?`,
                does: "They are signed out everywhere and can't sign in until you lift it. Nothing of theirs is deleted.",
                done: `${name.value} is suspended.`,
                danger: true,
              },
            ]),
      ]),
  ...(props.admin
    ? []
    : [
        {
          id: "delete" as const,
          label: "Delete account",
          title: `Delete ${name.value}'s account?`,
          does: "Their private work, their own apps, any team only they are in and everything they uploaded are deleted for good. What they wrote in other people's teams stays, shown as from a deleted account. They are emailed that the account is gone.",
          done: "",
          danger: true,
        },
      ]),
]);

const open = ref<Act | "">("");
const current = computed(() => acts.value.find((a) => a.id === open.value));
const GIVEABLE = [
  { value: "solo", label: "Solo, for them" },
  { value: "team", label: "Premium, for the team they own" },
];
const plan = ref("solo");
const paid = ref("free");
const until = ref("");
const reason = ref("");
const notify = ref(true);
const typed = ref("");
const busy = ref(false);
const refused = ref("");

function choose(id: Act) {
  open.value = open.value === id ? "" : id;
  refused.value = "";
  reason.value = "";
  typed.value = "";
  blocked.value = "";
}

/** Opened by the server's link, for a browser that blocks a tab opened for them. */
const blocked = ref("");
async function view() {
  // The tab opens on the press itself, since a browser stops one opened after an answer arrives.
  const tab = window.open("", "_blank");
  busy.value = true;
  refused.value = "";
  blocked.value = "";
  try {
    const made = await api<{ url: string }>(
      `/v1/admin/users/${props.account.id}/view`,
      json("POST", { reason: reason.value }),
    );
    if (!made) return;
    if (tab) {
      tab.opener = null;
      tab.location.replace(made.url);
      open.value = "";
    } else blocked.value = made.url;
    emit("changed", tab ? `${name.value}'s hub is open in another tab.` : "");
  } catch (e) {
    tab?.close();
    refused.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

const ready = computed(
  () =>
    (open.value !== "comp" || (until.value && reason.value.trim())) &&
    (!["suspend", "view"].includes(open.value) || reason.value.trim()) &&
    (open.value !== "delete" || typed.value.trim() === proof.value),
);

async function go() {
  const act = current.value;
  if (!act || busy.value || !ready.value) return;
  if (act.id === "view") return view();
  const body = {
    comp: {
      plan: plan.value,
      until: until.value,
      reason: reason.value,
      invoiced: paid.value === "invoice",
    },
    suspend: { reason: reason.value, notify: notify.value },
    signout: {},
    unsuspend: {},
    delete: { confirm: typed.value.trim() },
  }[act.id];
  busy.value = true;
  refused.value = "";
  try {
    await api(`/v1/admin/users/${props.account.id}/actions/${act.id}`, json("POST", body));
    open.value = "";
    if (act.id === "delete") emit("deleted");
    else emit("changed", act.done);
  } catch (e) {
    refused.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

const field =
  "block w-full rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg";
const label = "flex flex-col gap-1 font-ui text-sm text-muted";
</script>

<template>
  <section class="flex flex-col gap-3" aria-label="What you can do">
    <div class="flex flex-wrap gap-2">
      <button
        v-for="a in acts"
        :key="a.id"
        type="button"
        class="btn"
        :class="a.id === 'delete' ? 'outline danger' : ''"
        :aria-expanded="open === a.id"
        aria-controls="account-act"
        @click="choose(a.id)"
      >{{ a.label }}</button>
    </div>
    <p v-if="admin" class="m-0 font-ui text-sm text-muted">
      This account runs Passalong. Remove it from <NuxtLink to="/admins">Admins</NuxtLink> before viewing its hub, signing it out, suspending it or deleting it.
    </p>

    <form v-if="current" id="account-act" class="flex max-w-[36rem] flex-col gap-4 rounded-2 border border-line-strong p-4" @submit.prevent="go">
      <div>
        <h2 class="m-0 font-ui text-base font-semibold text-fg">{{ current.title }}</h2>
        <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ current.does }}</p>
      </div>
      <div v-if="current.id === 'comp'" class="flex flex-wrap gap-3">
        <div :class="label" class="grow basis-60"><span>Plan</span>
          <AppSelect v-model="plan" label="Plan" :options="GIVEABLE" :short-at="36" />
        </div>
        <div :class="label" class="basis-52 max-md:grow"><span>Until</span>
          <AppDate v-model="until" label="Until" :min="today()" :soon="GIFT_LENGTHS" />
        </div>
        <div :class="label" class="basis-36 max-md:grow"><span>Payment</span>
          <AppSelect v-model="paid" class="w-full" label="Payment" :options="PAYMENT" />
        </div>
      </div>
      <label v-if="['view', 'comp', 'suspend'].includes(current.id)" :class="label">
        {{ current.id === "comp" ? "Why" : "Why, for the record. They don't see it." }}
        <input v-model="reason" :class="field" :placeholder="current.id === 'comp' ? 'design partner' : current.id === 'view' ? 'they asked for help with their chat' : 'sending spam'" maxlength="400" required />
      </label>
      <label v-if="current.id === 'suspend' && account.email" class="flex items-center gap-2 font-ui text-sm text-fg">
        <!-- Still a checkbox to a keyboard and a screen reader; only the box and its tick are drawn here. -->
        <span class="relative grid size-4.5 shrink-0 place-items-center">
          <input v-model="notify" type="checkbox" class="peer absolute inset-0 m-0 size-full! cursor-pointer appearance-none rounded-[5px]! border! border-line-strong! bg-raised! checked:border-fg! checked:bg-fg!" />
          <AppIcon name="check" :size="13" class="pointer-events-none relative text-bg opacity-0 peer-checked:opacity-100" />
        </span>
        Email them that their account is suspended
      </label>
      <label v-if="current.id === 'delete'" :class="label">
        <span>Type <b class="font-semibold break-all text-fg">{{ proof }}</b> to delete it</span>
        <input v-model="typed" :class="field" placeholder="type it here" autocomplete="off" spellcheck="false" />
      </label>
      <p v-if="blocked" role="status" class="m-0 font-ui text-sm text-fg">
        The browser stopped the new tab. <a :href="blocked" target="_blank" rel="noopener" @click="blocked = ''; open = ''">Open their hub</a>, within a minute.
      </p>
      <p v-if="refused" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">{{ refused }}</p>
      <div class="flex gap-2">
        <button class="btn" :class="current.danger ? 'outline danger' : 'primary'" type="submit" :disabled="busy || !ready">{{ current.label }}</button>
        <button class="btn" type="button" @click="open = ''">Cancel</button>
      </div>
    </form>
  </section>
</template>
