<!--
  The nightly recap by email, off until turned on here (apps/api/src/recap.ts). It goes at 9 pm where
  this browser is: turning it on saves the browser's time zone, and the saved one is said, so someone
  who has moved sees it is the old one. Only a confirmed address gets it, so until then this asks.
-->
<script setup lang="ts">
import { useMutation } from "@tanstack/vue-query";

const { data, api, json, setMe } = useHub();
const me = computed(() => data.value.me);
const on = computed(() => Boolean(me.value?.recap_zone));
const saving = ref(false);
const problem = ref("");

/** "Africa/Lagos" as a person says it: "Lagos". */
const place = (zone: string) => (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");

async function set(next: boolean) {
  const was = me.value;
  if (!was) return;
  problem.value = "";
  saving.value = true;
  const zone = next ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "";
  // Moves at once and goes back if the server says no, like every other switch in the hub.
  setMe({ ...was, recap_zone: zone });
  try {
    await api("/v1/me", json("PATCH", { recap_zone: zone }));
  } catch (e) {
    setMe(was);
    problem.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

const {
  mutate: confirm,
  isPending: sending,
  isSuccess: sent,
  error: sendFailed,
} = useMutation({ mutationFn: () => api("/v1/auth/verify", json("POST", {})) });
</script>

<template>
  <div class="font-ui text-sm">
    <label class="flex items-start gap-2">
      <input
        type="checkbox"
        class="mt-1"
        :checked="on"
        :disabled="saving || !me || (!on && !me.email_verified)"
        @change="set(($event.target as HTMLInputElement).checked)"
      />
      <span>
        Email me every night at 9 pm
        <span v-if="on" class="block text-xs text-muted">Sent to {{ me?.email }}, at 9 pm {{ place(me?.recap_zone ?? "") }} time.</span>
        <span v-else-if="me && !me.email" class="block text-xs text-muted">Add an email under Profile to get these.</span>
        <span v-else-if="me?.email_verified" class="block text-xs text-muted">Sent to {{ me.email }}.</span>
      </span>
    </label>
    <p v-if="me?.email && !me.email_verified" class="m-0 mt-1 pl-6 text-xs text-muted" role="status">
      <template v-if="sent">A link is on its way to {{ me.email }}. Open it to confirm, then reload this page.</template>
      <template v-else>
        Confirm {{ me.email }} first.
        <button type="button" class="linkish text-xs" :disabled="sending" @click="confirm()">{{ sending ? "Sending…" : "Send the link" }}</button>
      </template>
    </p>
    <p v-if="problem || sendFailed" role="alert" class="m-0 mt-2 text-danger">{{ problem || sendFailed?.message }}</p>
  </div>
</template>
