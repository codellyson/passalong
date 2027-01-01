<!--
  The ways customers reach the team, and where each is set up: website chats (`?setup=chat`) and the
  team's own code (`?connect=1`, `&app=` for one connection, `?connect=new` to make a key). What comes in through them is the Inbox.
-->
<script setup lang="ts">
import { useQuery, useQueryClient } from "@tanstack/vue-query";

usePage({
  title: "Channels · Passalong",
  description: "The ways customers reach you: your website chat and the API.",
  noindex: true,
});

const { ready, reads } = useHub();
const queries = useQueryClient();
const route = useRoute();
const chat = computed(() => route.query.setup === "chat");
const apps = computed(() => Boolean(route.query.connect));
const adding = computed(() => route.query.connect === "new");
const product = computed(() => appInQuery(route.query));
const reload = () => queries.invalidateQueries({ queryKey: ["product-apps"] });
const chatsQ = useQuery({ ...reads.chats(), enabled: ready });
const chats = computed(() => chatsQ.data.value?.chats ?? []);
const appsQ = useQuery({ ...reads.productApps(), enabled: ready });
const heading = "m-0 font-ui text-base font-semibold tracking-normal";
</script>

<template>
  <HubShell :top="chat || apps ? '' : 'Channels'" :line="chat || apps ? '' : 'The ways customers reach you. What they write arrives in your Inbox.'">
    <HubRequestChat v-if="chat" :project="product" :chat="typeof route.query.chat === 'string' ? route.query.chat : ''" />
    <HubApiConnection v-else-if="apps && product && !adding" :project="product" />
    <section v-else-if="apps" class="flex min-w-0 max-w-3xl flex-col gap-6" aria-labelledby="apps-h">
      <div class="flex flex-col gap-1">
        <NuxtLink :to="{ query: adding ? { connect: '1' } : {} }" class="mb-3 inline-flex items-center gap-1 self-start font-ui text-sm text-muted no-underline hover:text-fg"><AppIcon name="back" :size="14" />{{ adding ? "API" : "Channels" }}</NuxtLink>
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 id="apps-h" class="m-0 text-h2 font-medium tracking-tight">{{ adding ? "New API key" : "API" }}</h1>
          <NuxtLink v-if="!adding && appsQ.data.value?.length" :to="{ query: { connect: 'new' } }" class="btn primary sm"><AppIcon name="plus" />New API key</NuxtLink>
        </div>
        <p class="m-0 font-ui text-sm text-muted">{{ adding ? "Your own code uses it to send what the customers of one app write." : "Your own code sends what customers write, with an API key." }}</p>
      </div>
      <HubRequestKeys v-if="adding" @changed="reload" />
      <HubConnectedApps v-else>
        <HubEmptyState icon="plug" title="No API keys yet" hint="With a key, your own app or website can send what its customers write. You answer in your Inbox.">
          <NuxtLink :to="{ query: { connect: 'new' } }" class="btn primary"><AppIcon name="plus" />New API key</NuxtLink>
        </HubEmptyState>
      </HubConnectedApps>
    </section>
    <section v-else class="flex min-w-0 flex-col gap-10" aria-labelledby="channels-h">
      <div class="flex flex-col gap-1">
        <h1 id="channels-h" class="m-0 max-md:hidden text-h2 font-medium tracking-tight">Channels</h1>
        <p class="m-0 font-ui text-sm text-muted max-md:hidden">The ways customers reach you. What they write arrives in your Inbox.</p>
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
            <h2 id="ch-apps" :class="heading">API</h2>
            <p class="m-0 font-ui text-sm text-muted">Your own app or website sends what customers write, with an API key.</p>
          </div>
          <NuxtLink :to="{ query: { connect: 'new' } }" class="btn sm">New API key</NuxtLink>
        </div>
        <HubConnectedApps />
      </section>
    </section>
  </HubShell>
</template>
