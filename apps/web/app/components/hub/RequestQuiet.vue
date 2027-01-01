<!--
  What happens when a customer who wrote through the team's own app doesn't answer a reply
  (docs/REQUESTS.md §4d). A website chat has the same choice in its own settings. Saved as it is
  changed. A tab of ApiConnection.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";

const props = defineProps<{ project: string }>();
const { api, json, ready } = useHub();
const queryClient = useQueryClient();
type Quiet = { closes: boolean };
const base = computed(() => `/v1/projects/${props.project}/app/quiet`);
const key = computed(() => ["product-quiet", props.project]);
const quietQ = useQuery({
  queryKey: key,
  queryFn: async () => (await api<Quiet>(base.value)) as Quiet,
  enabled: computed(() => ready.value),
  retry: false,
});
const times = useSupportTimes();
const CHOICES = [
  ["on", "Remind and close"],
  ["off", "Leave open"],
] as const;
const trouble = ref("");
watch(
  () => props.project,
  () => {
    trouble.value = "";
  },
);
/** Shown as chosen at once, and put back if it isn't saved. */
async function choose(closes: boolean) {
  const at = key.value;
  const had = quietQ.data.value;
  if (!had || had.closes === closes) return;
  trouble.value = "";
  queryClient.setQueryData(at, { closes });
  try {
    await api<Quiet>(base.value, json("PUT", { closes }));
  } catch (e) {
    queryClient.setQueryData(at, had);
    if (at[1] === props.project) trouble.value = (e as Error).message;
  }
}
</script>

<template>
  <section class="@container flex flex-col gap-5" aria-labelledby="quiet-h">
    <h2 id="quiet-h" class="m-0 font-ui text-base font-semibold tracking-normal">When a customer doesn't answer</h2>
    <p v-if="quietQ.isError.value" role="alert" class="m-0 text-danger">{{ quietQ.error.value?.message }}</p>
    <template v-else-if="quietQ.data.value">
      <HubChatSetting
        label="After your reply"
        :options="CHOICES"
        :model-value="quietQ.data.value.closes ? 'on' : 'off'"
        :note="quietQ.data.value.closes ? `They are reminded after ${times.remind} and again after ${times.again}. After ${times.close} the conversation closes. They can write to open it again.` : 'Conversations stay open until your team closes them.'"
        @update:model-value="choose($event === 'on')"
      />
      <p v-if="quietQ.data.value.closes" class="m-0 max-w-[65ch] text-muted">Your webhook gets each reminder, for your app to show. If you email customers from your own address, they get it by email too. With neither set up, nothing closes. <a href="/docs/api#follow" target="_blank">What your app receives</a></p>
      <p v-if="trouble" role="alert" class="m-0 text-danger">{{ trouble }}</p>
    </template>
  </section>
</template>
