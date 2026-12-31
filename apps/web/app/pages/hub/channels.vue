<!--
  The ways customers reach the team, and where each is set up: website chats (`?setup=chat`) and the
  team's own apps (`?connect=1`). What comes in through them is the Inbox.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";

usePage({
  title: "Channels · Passalong",
  description: "The ways customers reach you: your website chat and your apps.",
  noindex: true,
});

const { ready, reads } = useHub();
const queries = useQueryClient();
const route = useRoute();
const router = useRouter();
const chat = computed(() => route.query.setup === "chat");
const apps = computed(() => Boolean(route.query.connect));
const product = computed({
  get: () => (typeof route.query.product === "string" ? route.query.product : ""),
  set: (v) => void router.replace({ query: { ...route.query, product: v || undefined } }),
});
const chatsQ = useQuery({ ...reads.chats(), enabled: ready });
const chats = computed(() => chatsQ.data.value?.chats ?? []);
const manage = (project: string) => void router.push({ query: { connect: "1", product: project } });
const heading = "m-0 font-ui text-base font-semibold tracking-normal";
</script>

<template>
  <HubShell>
    <HubRequestChat v-if="chat" :project="product" :chat="typeof route.query.chat === 'string' ? route.query.chat : ''" />
    <section v-else-if="apps" class="flex min-w-0 flex-col gap-6" aria-labelledby="apps-h">
      <div class="flex flex-col gap-1">
        <NuxtLink to="/hub/channels" class="mb-3 inline-flex items-center gap-1 self-start font-ui text-sm text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />Channels</NuxtLink>
        <h1 id="apps-h" class="m-0 text-h2 font-medium tracking-tight">Connected apps</h1>
        <p class="m-0 font-ui text-sm text-muted">Apps that send customer requests to Passalong.</p>
      </div>
      <HubConnectedApps v-model:project="product" />
      <HubRequestKeys v-model:project="product" @changed="queries.invalidateQueries({ queryKey: ['product-apps'] })" />
    </section>
    <section v-else class="flex min-w-0 flex-col gap-10" aria-labelledby="channels-h">
      <div class="flex flex-col gap-1">
        <h1 id="channels-h" class="m-0 text-h2 font-medium tracking-tight">Channels</h1>
        <p class="m-0 font-ui text-sm text-muted">The ways customers reach you. What they write arrives in your Inbox.</p>
      </div>
      <section class="flex flex-col gap-4" aria-labelledby="ch-chat">
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div class="flex flex-col gap-1">
            <h2 id="ch-chat" :class="heading">Website chat</h2>
            <p class="m-0 font-ui text-sm text-muted">A chat on your website, or a page of its own you can share.</p>
          </div>
          <NuxtLink v-if="chatsQ.isSuccess.value" :to="{ query: { setup: 'chat', chat: 'new' } }" class="btn sm">{{ chats.length ? "New chat" : "Set up a chat" }}</NuxtLink>
        </div>
        <HubSkeleton v-if="chatsQ.isPending.value" variant="lines" :rows="2" label="Loading your chats" />
        <p v-else-if="chatsQ.isError.value" role="alert" class="m-0 font-ui text-sm text-danger">{{ chatsQ.error.value?.message }}</p>
        <HubChatList v-else-if="chats.length" :chats="chats" class="overflow-hidden rounded-3 bg-raised font-ui text-sm shadow-edge" />
      </section>
      <section class="flex flex-col gap-4" aria-labelledby="ch-apps">
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div class="flex flex-col gap-1">
            <h2 id="ch-apps" :class="heading">Connected apps</h2>
            <p class="m-0 font-ui text-sm text-muted">Your own app or website sends what customers write, with an API key.</p>
          </div>
          <NuxtLink :to="{ query: { connect: '1' } }" class="btn sm">Connect an app</NuxtLink>
        </div>
        <HubConnectedApps project="" @update:project="manage" />
      </section>
    </section>
  </HubShell>
</template>
