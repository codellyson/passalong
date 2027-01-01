<!--
  The second half of signing in to superadmin (apps/api/src/second-factor.ts): a code from an
  authenticator app. The first time, it is set up here: scan, type the code, keep the recovery codes.
-->
<script setup lang="ts">
import { encode } from "uqr";
import type { SecondFactor } from "~/types/superadmin";

const props = defineProps<{ state: SecondFactor }>();
const emit = defineEmits<{ passed: [] }>();
const { api, json, keeping } = useSuperadmin();
const { signOut } = useHub();

const made = ref<{ secret: string; uri: string } | null>(null);
const typed = ref("");
const busy = ref(false);
const refused = ref("");
const withRecovery = ref(false);
const recovery = ref<string[]>([]);
const { state: copied, copy } = useCopy();

/** One path for the whole picture, and a margin the camera needs around it. */
const qr = computed(() => {
  if (!made.value) return null;
  const { size, data } = encode(made.value.uri, { border: 3 });
  const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return { size, d };
});
/** In fours, for somebody typing it into their phone. */
const spelled = computed(() => made.value?.secret.match(/.{1,4}/g)?.join(" ") ?? "");

async function setUp() {
  refused.value = "";
  try {
    made.value = await api("/v1/admin/second/setup", json("POST"));
  } catch (e) {
    refused.value = (e as Error).message;
  }
}
onMounted(() => {
  if (!props.state.ready) setUp();
});

async function check() {
  if (busy.value || !typed.value.trim()) return;
  busy.value = true;
  refused.value = "";
  try {
    const r = await api<{ recovery: string[] | null }>(
      "/v1/admin/second",
      json("POST", { code: typed.value }),
    );
    if (r?.recovery) {
      keeping.value = true;
      recovery.value = r.recovery;
    } else emit("passed");
  } catch (e) {
    refused.value = (e as Error).message;
    typed.value = "";
  } finally {
    busy.value = false;
  }
}
/** Six digits is the whole of it, so the last one sends it. */
watch(typed, (v) => {
  if (!withRecovery.value && /^\d{6}$/.test(v.replace(/\s/g, ""))) check();
});
function swap() {
  withRecovery.value = !withRecovery.value;
  typed.value = "";
  refused.value = "";
}
function kept() {
  keeping.value = false;
  emit("passed");
}
onBeforeUnmount(() => {
  keeping.value = false;
});
</script>

<template>
  <section class="auth">
    <AppBrand />
    <template v-if="recovery.length">
      <h1>Keep your recovery codes</h1>
      <p class="lede">If you lose your phone, one of these signs you in. Each works once, and they aren't shown again.</p>
      <div class="authcard">
        <ul class="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-2 p-0 font-code text-sm text-fg">
          <li v-for="r in recovery" :key="r" class="m-0">{{ r }}</li>
        </ul>
        <div class="mt-5 flex flex-col gap-2">
          <button class="btn w-full justify-center" type="button" @click="copy(recovery.join('\n'))">{{ copied === "copied" ? "Copied" : copied === "manual" ? "Select and copy them" : "Copy them" }}</button>
          <button class="btn primary w-full justify-center" type="button" @click="kept">They're saved, carry on</button>
        </div>
      </div>
    </template>

    <template v-else>
      <h1>{{ state.ready ? "Enter your code" : "Set up your authenticator app" }}</h1>
      <p class="lede">
        {{
          !state.ready
            ? "Superadmin asks for a code from your phone as well as your password. Scan this with an app such as Google Authenticator, 1Password or Authy."
            : withRecovery
              ? "Type one of the recovery codes you saved. It won't work again after this."
              : "Open your authenticator app and type the 6 digits it shows for Passalong superadmin."
        }}
      </p>
      <div class="authcard">
        <template v-if="!state.ready">
          <!-- Black on white in both themes: some cameras won't read it the other way round. -->
          <svg v-if="qr" :viewBox="`0 0 ${qr.size} ${qr.size}`" class="mx-auto mb-4 block size-48 rounded-1 bg-white" role="img" aria-label="The code to scan" shape-rendering="crispEdges">
            <path :d="qr.d" fill="#000" />
          </svg>
          <HubSkeleton v-else-if="!refused" variant="lines" :rows="4" label="Making your code" />
          <p v-if="made" class="mt-0 mb-5 font-ui text-sm text-muted">
            Can't scan it? Type this into the app:
            <span class="block font-code break-words text-fg">{{ spelled }}</span>
          </p>
        </template>
        <form class="join" @submit.prevent="check">
          <label>
            {{ withRecovery ? "Recovery code" : "6-digit code" }}
            <input
              :key="String(withRecovery)"
              v-model="typed"
              name="code"
              :placeholder="withRecovery ? 'one of the codes you kept' : '123 456'"
              :inputmode="withRecovery ? 'text' : 'numeric'"
              :autocomplete="withRecovery ? 'off' : 'one-time-code'"
              :maxlength="withRecovery ? 20 : 7"
              autocapitalize="off"
              spellcheck="false"
              :autofocus="state.ready"
              required
            />
          </label>
          <button class="btn primary" type="submit" :disabled="busy || !typed.trim()" :aria-busy="busy">{{ busy ? "Checking…" : "Continue" }}</button>
          <p v-if="refused" role="alert" class="m-0 rounded-2 border border-danger bg-danger-soft px-3 py-3 font-ui text-sm text-danger">{{ refused }}</p>
        </form>
        <p class="auth-alt flex flex-wrap justify-between gap-x-4">
          <button v-if="state.ready" class="linkish" type="button" @click="swap">{{ withRecovery ? "Use your app instead" : "Lost your phone?" }}</button>
          <button class="linkish" type="button" @click="signOut">Sign out</button>
        </p>
      </div>
    </template>
  </section>
</template>
