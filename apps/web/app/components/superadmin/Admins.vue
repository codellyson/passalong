<!--
  Who runs Passalong, and, for the deployment's own account only, who else may.

  One word for the role everywhere a person reads it: admin. `super` is the value in the column and
  the name in the code, and two words for one thing is how somebody ends up looking for a command
  that does not exist.
-->
<script setup lang="ts">
interface Super {
  id: string;
  name: string;
  email: string;
  since: string;
  by: string;
  /** Has an authenticator app set up. */
  second: boolean;
}

const { data, api, json } = useHub();

/**
 * Whether this account may hand the role out. Only the deployment's own `ADMIN_ACCOUNTS` may, so a
 * super sees who else there is and cannot change it — the controls are absent rather than refused,
 * and the routes refuse them anyway.
 */
const canMakeSupers = computed(() => data.value.me?.can_make_supers === true);
const supers = ref<Super[]>([]);
const loading = ref(true);
/** What the last call refused, said where it was asked for rather than in an alert. */
const failed = ref("");
const busy = ref(false);

async function load() {
  try {
    supers.value = (await api<{ supers: Super[] }>("/v1/admin/accounts"))?.supers ?? [];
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
  } catch (e) {
    failed.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

// ---- who may do it ------------------------------------------------------------------------
const promote = ref("");
const makeSuper = () =>
  act(async () => {
    await api(`/v1/admin/accounts/${encodeURIComponent(promote.value.trim())}`, json("PUT", {}));
    promote.value = "";
  });

const dropping = ref<string | null>(null);
const drop = (id: string) =>
  act(async () => {
    dropping.value = null;
    await api(`/v1/admin/accounts/${id}`, { method: "DELETE" });
  });

// ---- a lost phone --------------------------------------------------------------------------
const resetting = ref<string | null>(null);
const resetSecond = (id: string) =>
  act(async () => {
    resetting.value = null;
    await api(`/v1/admin/accounts/${id}/second`, { method: "DELETE" });
  });

// ---- a new admin account ------------------------------------------------------------------
const email = ref("");
/** Shown once: the link is one-use and only its hash is kept. */
const made = ref<{ account: string; email: string; password_url: string } | null>(null);
const makeAccount = () =>
  act(async () => {
    made.value = await api("/v1/admin/accounts", json("POST", { email: email.value.trim() }));
    email.value = "";
  });

const field =
  "block w-full rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg";
const label = "block font-ui text-xs font-medium text-muted";
</script>

<template>
  <div class="flex flex-col gap-10">
    <p v-if="failed" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">
      {{ failed }}
    </p>

    <section class="flex flex-col gap-3">
      <p class="m-0 font-ui text-sm text-muted">
        {{
          canMakeSupers
            ? "The last one can't be removed."
            : "Only the owner account can add or remove one."
        }}
      </p>

      <HubSkeleton v-if="loading" variant="lines" :rows="2" label="Loading admins" />
      <ul v-else class="m-0 flex list-none flex-col p-0">
        <li v-for="s in supers" :key="s.id" class="m-0 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3 font-ui text-sm">
          <span class="min-w-0 grow basis-56">
            <span class="block font-medium break-words text-fg">{{ s.name }}</span>
            <span v-if="s.email" class="block break-words text-muted">{{ s.email }}</span>
          </span>
          <span class="grow basis-48 text-muted">
            <span class="block" :class="s.second ? '' : 'text-warn'">{{ s.second ? "Authenticator app set up" : "No authenticator app yet" }}</span>
            <span v-if="s.since" class="block">Admin since {{ day(s.since) }}</span>
          </span>
          <template v-if="canMakeSupers">
            <span v-if="resetting === s.id" class="flex basis-full flex-wrap items-center justify-end gap-2">
              <span class="grow text-muted">Their app and recovery codes stop working. They set up again when they next sign in.</span>
              <button class="btn outline danger sm" type="button" :disabled="busy" @click="resetSecond(s.id)">Reset it</button>
              <button class="btn sm" type="button" @click="resetting = null">Keep</button>
            </span>
            <span v-else-if="dropping === s.id" class="flex basis-full flex-wrap items-center justify-end gap-2">
              <span class="grow text-muted">Remove {{ s.name }}?</span>
              <button class="btn outline danger sm" type="button" :disabled="busy" @click="drop(s.id)">Remove admin</button>
              <button class="btn sm" type="button" @click="dropping = null">Keep</button>
            </span>
            <span v-else class="flex w-36 shrink-0 gap-4 md:justify-end">
              <button v-if="s.second && s.id !== data.me?.account" class="linkish font-medium whitespace-nowrap" type="button" @click="resetting = s.id; dropping = null">Reset app</button>
              <button class="linkish font-medium" type="button" @click="dropping = s.id; resetting = null">Remove</button>
            </span>
          </template>
        </li>
        <li v-if="!supers.length" class="m-0 py-3 font-ui text-sm text-muted">
          No admins yet. You can act because your id is in
          <code class="font-code">ADMIN_ACCOUNTS</code>: add one here so it doesn't depend on that.
        </li>
      </ul>

      <form v-if="canMakeSupers" class="flex flex-wrap items-end gap-3" @submit.prevent="makeSuper">
        <SuperadminPersonPicker
          id="admin-promote"
          v-model="promote"
          class="grow basis-56"
          label="Make an existing account an admin"
          placeholder="a name, a handle, or an email"
          required
        />
        <button class="btn" type="submit" :disabled="busy || !promote.trim()">Make admin</button>
      </form>
    </section>

    <!-- A new account that exists only to run the product. Only the deployment's own account can
         make one, so for every other super this section is not here at all. -->
    <section v-if="canMakeSupers" class="flex flex-col gap-3">
      <div class="flex flex-wrap items-baseline gap-x-3">
        <h2 class="m-0 font-ui text-base font-semibold text-fg">A new admin account</h2>
        <span class="font-ui text-xs text-muted">
          A separate account, so admin work is never done by the one that sends work.
        </span>
      </div>

      <!-- Something the server cannot give back, said where the value is rather than underneath it. -->
      <div v-if="made" class="rounded-2 border border-fg bg-raised p-3">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <b class="font-ui text-sm text-fg">{{ made.email }} is an admin</b>
          <span class="font-ui text-sm font-medium text-fg">Copy it now. It isn't shown again.</span>
        </div>
        <dl class="m-0 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-2">
          <dt class="font-ui text-xs text-muted">Password link</dt>
          <dd class="m-0 font-code text-xs break-all text-fg">{{ made.password_url }}</dd>
        </dl>
        <p class="mt-2 mb-0 font-ui text-xs text-muted">
          The link sets their password and lasts a day. It has also been emailed to them. They set up an
          authenticator app the first time they sign in here.
        </p>
        <button class="btn sm mt-3" type="button" @click="made = null">Done</button>
      </div>

      <form class="flex flex-wrap items-end gap-3" @submit.prevent="makeAccount">
        <div class="grow basis-64">
          <label :class="label" for="admin-email">Their email</label>
          <input id="admin-email" v-model="email" :class="field" type="email" placeholder="ops@yourcompany.com" required />
        </div>
        <button class="btn" type="submit" :disabled="busy || !email.trim()">Create</button>
      </form>
    </section>
  </div>
</template>
