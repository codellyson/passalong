<!-- Your own authenticator app: whether recovery codes are running out, and moving to a new phone. -->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";

const { api, json, second } = useSuperadmin();
const client = useQueryClient();
const changing = ref(false);
const code = ref("");
const busy = ref(false);
const refused = ref("");

async function change() {
  if (busy.value || !code.value.trim()) return;
  busy.value = true;
  refused.value = "";
  try {
    await api("/v1/admin/second/change", json("POST", { code: code.value }));
    // The frame sees that nothing is set up any more and starts again from the picture to scan.
    await client.invalidateQueries({ queryKey: [SUPERADMIN_KEY, "second"] });
  } catch (e) {
    refused.value = (e as Error).message;
    code.value = "";
  } finally {
    busy.value = false;
  }
}
const field =
  "block w-full rounded-1 border border-line-strong bg-raised px-2 py-1.5 font-ui text-sm text-fg";
</script>

<template>
  <SuperadminShell title="Your authenticator app" lede="Superadmin asks for its code when you sign in, and again after 12 hours.">
    <p class="m-0 font-ui text-sm" :class="(second.data.value?.recovery ?? 8) < 3 ? 'text-danger' : 'text-fg'">
      {{ plural(second.data.value?.recovery ?? 0, "recovery code") }} left.
      <template v-if="(second.data.value?.recovery ?? 8) < 3">Set the app up again to get new ones.</template>
    </p>
    <form v-if="changing" class="flex max-w-[28rem] flex-col gap-4 rounded-2 border border-line-strong p-4" @submit.prevent="change">
      <div>
        <h2 class="m-0 font-ui text-base font-semibold text-fg">Set it up again</h2>
        <p class="mt-1 mb-0 font-ui text-sm text-muted">For a new phone or new recovery codes. The app and codes you have now stop working, and the next page gives you new ones.</p>
      </div>
      <label class="flex flex-col gap-1 font-ui text-sm text-muted">
        A code from your app now, or a recovery code
        <input v-model="code" :class="field" placeholder="123 456" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" required />
      </label>
      <p v-if="refused" role="alert" class="m-0 rounded-1 bg-danger-soft px-3 py-2 font-ui text-sm text-danger">{{ refused }}</p>
      <div class="flex gap-2">
        <button class="btn primary" type="submit" :disabled="busy || !code.trim()">Set up again</button>
        <button class="btn" type="button" @click="changing = false">Cancel</button>
      </div>
    </form>
    <button v-else class="btn self-start" type="button" @click="changing = true">Set up again</button>
  </SuperadminShell>
</template>
