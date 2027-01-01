<!--
  What a team's plan is, and the two things its owner can do about it.

  No card form and no pricing table. Bachs hands back a hosted page, which is the whole
  reason this product never sees a card number — so the control here is a button that leaves, and
  the screen it leaves for is theirs.

  The test-mode badge is not decoration. It is read off the configured key rather than from a
  setting beside it, because the failure this prevents — weeks of cheerful test payments that were
  never real — is silent from in here, and the only moment anyone would notice is the one where
  they look at this screen.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import type { TeamDetail } from "~/types/hub";

/**
 * Named by slug rather than handed a team, because the plan section lists every team you are in and
 * the hub only holds the details of the one currently in scope. Fetching its own is what lets this
 * appear without anybody first selecting a scope chip — the section is called "Plan", and somebody
 * arriving to pay for a team should not have to find it by narrowing the page first.
 */
const props = defineProps<{ slug: string }>();

const { api, json, error, signedIn } = useHub();

const busy = ref(false);

/** Which providers this deployment can take money with. It changes with a deploy, not a click. */
const { data: modesData } = useQuery({
  queryKey: hubKeys.billing,
  queryFn: () => api<{ mode: string; yearly?: boolean }>("/v1/billing"),
  enabled: signedIn,
  staleTime: Number.POSITIVE_INFINITY,
});

/** Shared with the team list and the write form, so each team is fetched once. */
const { data: teamData, isPending: loadingTeam } = useQuery({
  queryKey: computed(() => hubKeys.team(props.slug)),
  queryFn: async () =>
    (await api<TeamDetail>(`/v1/teams/${encodeURIComponent(props.slug)}`)) as TeamDetail,
  enabled: signedIn,
});
const team = computed(() => teamData.value ?? null);

const available = computed(() => !!modesData.value?.mode && modesData.value.mode !== "unset");
/** A sandbox key makes this a test deployment; say so once, loudly. */
const testing = computed(() => modesData.value?.mode === "test");
/** Premium is flat: this many people, one price. Bigger teams are set up by hand. */
const TEAM_SEATS = 10;

const owner = computed(() => team.value?.role === "owner");
/** When a cancelled plan stops. Said, or a cancelled plan looks like it renews. */
const ends = computed(() => day(team.value?.plan_ends));
/** When a given plan stops: it never renews, so the owner has to subscribe before then. */
const until = computed(() => day(team.value?.plan_until));
const members = computed(() => team.value?.members.length ?? 0);
/** Who to ask, by name, when you are not the one who can change the plan. */
const ownerName = computed(() => {
  const o = team.value?.members.find((m) => m.role === "owner");
  return o ? o.display || personName(o.name, o.handle) : "";
});

/** What each Starter team may hold; mirrors STARTER_SEATS and STARTER_WORK in apps/api/src/quota.ts. */
const STARTER_SEATS = 2;
const STARTER_WORK = 100;

interface PlanCopy {
  label: string;
  price: string;
  says: string;
}

const FREE: PlanCopy = {
  label: "Starter",
  price: "Free",
  says: `Up to ${STARTER_SEATS} members and ${STARTER_WORK} pieces of work.`,
};

const PLANS: Record<string, PlanCopy> = {
  free: FREE,
  team: {
    label: "Premium",
    price: "$20 a month",
    says: `Up to ${TEAM_SEATS} members. No limit on work.`,
  },
  lapsed: {
    label: "Read-only",
    price: "Lapsed",
    says: "Existing work stays readable. New work and new members are paused until the plan is renewed.",
  },
};
const plan = computed<PlanCopy>(() => (team.value ? (PLANS[team.value.plan] ?? FREE) : FREE));

/** Usage against the plan's limits: members always, work only on Starter. */
const usage = computed(() => {
  const t = team.value;
  if (!t) return [];
  const rows = [
    {
      label: "Members",
      used: members.value,
      limit: t.plan === "team" ? t.seats || TEAM_SEATS : t.plan === "free" ? STARTER_SEATS : 0,
    },
  ];
  if (t.plan === "free") rows.push({ label: "Work", used: t.made ?? 0, limit: STARTER_WORK });
  return rows.filter((r) => r.limit > 0);
});

/** Leave for a hosted page: Bachs's checkout, or its billing page for a plan already paid for. */
async function go(path: string, body: Record<string, unknown> = {}) {
  busy.value = true;
  try {
    const out = await api<{ url: string }>(path, json("POST", body));
    // Their page, not ours. Same tab: coming back is what the success URL is for, and a popup is
    // the thing a browser is most likely to swallow.
    if (out?.url) location.href = out.url;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="team" class="flex flex-col">
    <HubSettingRow :label="owner ? 'Plan' : 'Team plan'">
      <p class="m-0 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span class="font-medium text-fg">{{ plan.label }}</span>
        <span v-if="owner" class="text-muted">{{ plan.price }}</span>
        <span v-if="testing" class="rounded-1 border border-warn px-1.5 font-ui text-xs font-medium text-warn">Test mode · no real money is charged</span>
      </p>
      <p class="m-0 max-w-[44rem] text-muted">{{ plan.says }}</p>
    </HubSettingRow>

    <HubSettingRow v-for="u in usage" :key="u.label" :label="u.label" :hint="u.label === 'Work' ? 'Deleted work still counts.' : undefined">
      <p class="m-0 flex max-w-sm justify-between text-muted tabular-nums">
        <span><b class="font-medium text-fg">{{ u.used }}</b> of {{ u.limit }}</span>
        <span>{{ Math.max(0, u.limit - u.used) }} left</span>
      </p>
      <div
        class="h-1 max-w-sm overflow-hidden rounded-1 bg-line"
        role="meter"
        :aria-valuenow="u.used"
        aria-valuemin="0"
        :aria-valuemax="u.limit"
        :aria-label="`${u.label} used`"
      >
        <div
          class="h-full"
          :class="u.used >= u.limit ? 'bg-danger' : u.used >= u.limit * 0.8 ? 'bg-warn' : 'bg-fg'"
          :style="{ width: `${Math.min(100, (u.used / Math.max(1, u.limit)) * 100)}%` }"
        />
      </div>
    </HubSettingRow>

    <HubSettingRow v-if="owner && team.plan === 'team' && until" :label="team.plan_invoiced ? 'Paid until' : 'Given until'">
      <p class="m-0 text-fg tabular-nums">{{ until }}</p>
      <p class="m-0 max-w-[44rem] text-muted">{{ team.plan_invoiced ? "It's paid by invoice, so it doesn't renew by itself." : "A gifted plan doesn't renew." }} After this date the team becomes read-only until it subscribes.</p>
    </HubSettingRow>
    <HubSettingRow v-else-if="owner && team.plan === 'team' && ends" label="Ends on">
      <p class="m-0 text-fg tabular-nums">{{ ends }}</p>
      <p class="m-0 max-w-[44rem] text-muted">
        Cancelled. After this date the team becomes read-only. To keep it, open Manage billing.
      </p>
    </HubSettingRow>

    <!-- A member can't change the plan, so they get who can, and none of what it costs or when it ends. -->
    <HubSettingRow v-if="!owner" label="Managed by">
      <p class="m-0 text-fg">{{ ownerName || `${team.name}'s owner` }}</p>
    </HubSettingRow>
    <HubSettingRow v-else :label="team.plan === 'team' && team.subscribed ? 'Billing' : 'Upgrade'">
      <p v-if="!available" class="m-0 text-muted">Billing isn't enabled on this server.</p>
      <template v-else>
        <div v-if="team.plan === 'team' && team.subscribed" class="flex flex-wrap items-center gap-3">
          <button class="btn primary sm" type="button" :disabled="busy" @click="go('/v1/billing/portal', { team: props.slug })">Manage billing</button>
          <span class="text-muted">Payment method, invoices and cancellation.</span>
        </div>
        <p v-else-if="members > TEAM_SEATS" class="m-0 max-w-[44rem] text-muted">
          Premium covers {{ TEAM_SEATS }} members; {{ team.name }} has {{ members }}. Contact
          <a href="mailto:support@passalong.dev">support@passalong.dev</a> for a larger plan.
        </p>
        <div v-else class="flex flex-wrap items-center gap-3">
          <button class="btn primary sm" type="button" :disabled="busy" @click="go(`/v1/teams/${encodeURIComponent(props.slug)}/subscribe`)">
            {{ team.plan === "lapsed" ? "Renew Premium" : "Upgrade to Premium" }}
          </button>
          <span class="text-muted tabular-nums">$20 a month · up to {{ TEAM_SEATS }} members · no limit on work</span>
          <button v-if="modesData?.yearly" class="btn sm" type="button" :disabled="busy" @click="go(`/v1/teams/${encodeURIComponent(props.slug)}/subscribe`, { yearly: true })">
            Pay yearly · $200
          </button>
        </div>
      </template>
    </HubSettingRow>
  </div>
  <HubSkeleton v-else-if="loadingTeam" variant="lines" :rows="2" label="Loading the team's plan" />
</template>
