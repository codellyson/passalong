<!--
  Ask someone to check. The one review there is, and only when somebody asks for
  it, from somebody they chose: "open this in the browser and tell me it looks right".

  It makes more work, addressed to the teammate picked, with this work as its `parent`, so it
  carries the work and what it was finished with. A person wrote it here, so it is Ready at
  once. They take it, look, and finish it with proof of their own, or pass it with what is wrong,
  which comes back to whoever asked.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import type { TeamDetail, Work } from "~/types/hub";

const props = defineProps<{ work: Work }>();
const { api, signedIn, data } = useHub();

/** Opened from the work page's More menu, which owns the trigger. */
const open = defineModel<boolean>("open", { default: false });
const busy = ref(false);
const sent = ref<{ id: string; to: string } | null>(null);
const trouble = ref("");
const to = ref("");

const detail = useQuery({
  queryKey: computed(() => hubKeys.team(props.work.team || "")),
  queryFn: async () =>
    (await api<TeamDetail>(`/v1/teams/${encodeURIComponent(props.work.team || "")}`)) as TeamDetail,
  enabled: computed(() => signedIn.value && open.value && Boolean(props.work.team)),
});
const me = computed(() => data.value.me?.account || "");
const people = computed(() =>
  (detail.data.value?.members ?? [])
    .filter((m) => m.id !== me.value)
    .map((m) => ({
      value: m.handle || m.id || "",
      label: m.display || personName(m.name, m.handle, m.id),
    })),
);

const placeholder = computed(() => {
  if (detail.isPending.value) return "Loading the team…";
  if (detail.isError.value) return "The team didn't load";
  return people.value.length ? "Who checks it?" : "Nobody else in the team";
});

/** An id: 8 from the alphabet with no lookalikes, as the CLI mints them (work.js `newId`). */
function newId() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => abc[b % abc.length]).join("");
}
const line = (s: string) =>
  s
    .replace(/[\r\n]+/g, " ")
    .replace(/"/g, "'")
    .trim();

// Uncontrolled but for who: the rest is read on submit, as the hub's other forms.
async function ask(form: HTMLFormElement) {
  const what = line(field(form, "what"));
  if (!what || busy.value) return;
  if (!to.value) {
    trouble.value = "Choose who should check it.";
    return;
  }
  busy.value = true;
  trouble.value = "";
  const g = props.work;
  const title = line(g.title || "this work");
  const id = newId();
  const markdown = [
    "---",
    `title: "Check: ${title}"`,
    `summary: "Asked to look at ${title}: ${what}"`,
    `team: ${g.team}`,
    `to: ${to.value}`,
    `parent: ${g.id}`,
    "---",
    "",
    what,
    "",
    `Look at ${g.url}. What it was finished with is on its page in the hub.`,
    "",
    "Done when you looked and it holds, with a screenshot of what you saw. If it doesn't, pass this back with what is wrong.",
    "",
  ].join("\n");
  try {
    await api(`/v1/work/${id}`, {
      method: "PUT",
      headers: { "content-type": "text/markdown" },
      body: markdown,
    });
    sent.value = {
      id,
      to: people.value.find((p) => p.value === to.value)?.label || `@${to.value}`,
    };
    open.value = false;
    form.reset();
    to.value = "";
  } catch (e) {
    trouble.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <!-- Nothing is drawn until it is opened or has something to say: the page's gap stays even. -->
  <div v-if="open || sent || trouble" class="flex flex-col gap-2">
    <p v-if="sent" class="m-0 font-ui text-sm text-muted" role="status">
      Asked {{ sent.to }} to check it. See
      <HubLinkCard :id="sent.id">the request</HubLinkCard>.
    </p>
    <form v-if="open" class="flex flex-wrap items-center gap-2" @submit.prevent="ask($event.target as HTMLFormElement)">
      <AppSelect v-model="to" class="w-56 max-md:w-full" label="Who should check it" :placeholder="placeholder" :options="people" :disabled="busy || !people.length" />
      <label class="sr-only" for="check-what">What should they look at?</label>
      <input
        id="check-what"
        name="what"
        required
        maxlength="200"
        class="min-w-0 flex-1"
        placeholder="What to look at, e.g. open the checkout on a phone"
      />
      <button class="btn primary" type="submit" :disabled="busy">{{ busy ? "Asking…" : "Ask" }}</button>
      <button class="btn" type="button" @click="open = false">Cancel</button>
    </form>
    <p v-if="trouble" class="m-0 font-ui text-sm text-danger" role="alert">{{ trouble }}</p>
  </div>
</template>
