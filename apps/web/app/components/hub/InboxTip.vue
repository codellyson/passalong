<!--
  Where work comes in, said once it matters (2026-12-17): left off the setup checklist, it shows on
  Home after the first work has arrived and the checklist is out of the way, to whoever runs the
  team. It offers the sources that bring real work — their own app's requests, Sentry, PostHog, any
  webhook — each linking to its own steps; email is left to Settings, where it is easily noise.
  Not now remembers it as skipped, so it never asks again.
-->
<script setup lang="ts">
import { CHECKLIST, NO_SETUP, type SetupState } from "~/utils/setup";

const { data, api, json, setMe } = useHub();
const me = computed(() => data.value.me);
const setup = computed<SetupState>(() => me.value?.setup ?? NO_SETUP);
const runs = computed(
  () => Boolean(me.value?.setup) && Boolean(me.value?.teams.some((t) => t.role === "owner")),
);
const show = computed(
  () =>
    runs.value &&
    data.value.work.length > 0 &&
    // After the checklist, so Home asks one thing at a time.
    (setup.value.dismissed || CHECKLIST.every((s) => setup.value.done.includes(s.id))) &&
    !setup.value.done.includes("inbox") &&
    !setup.value.skipped.includes("inbox"),
);

const SOURCES = [
  { label: "Your app", mark: "", to: "/hub/requests?connect=1" },
  { label: "Sentry", mark: "sentry", to: "/hub/settings/integrations?source=sentry" },
  { label: "PostHog", mark: "posthog", to: "/hub/settings/integrations?source=posthog" },
  { label: "Webhook", mark: "script", to: "/hub/settings/integrations?source=code" },
] as const;

const busy = ref(false);
async function notNow() {
  busy.value = true;
  try {
    const got = await api<{ setup: SetupState }>(
      "/v1/me/setup",
      json("PUT", { step: "inbox", as: "skipped" }),
    );
    if (got && me.value) setMe({ ...me.value, setup: got.setup });
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section v-if="show" class="settle mb-10 flex flex-col gap-3 rounded-3 border border-line px-5 py-4" aria-label="Where work comes in">
    <p class="m-0 font-ui text-sm">
      <b class="font-medium">Let work come in from your tools.</b>
      <span class="text-muted"> Feature requests from your app, errors from Sentry and PostHog, or anything that can send a webhook, filed as work.</span>
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <NuxtLink v-for="s in SOURCES" :key="s.label" :to="s.to" class="btn sm">
        <AppMark v-if="s.mark" :name="s.mark" :size="14" />
        <AppIcon v-else name="project" />
        {{ s.label }}
      </NuxtLink>
      <button class="ml-auto cursor-pointer border-0 bg-transparent px-1 font-ui text-sm text-muted hover:text-fg" type="button" :disabled="busy" @click="notNow">Not now</button>
    </div>
  </section>
</template>
