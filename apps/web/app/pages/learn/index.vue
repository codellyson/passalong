<!--
  Every guide on one page, so a reader or a search engine can reach each of them from here.

  Titles and descriptions come from the guides themselves; shared/guides.ts holds the order. No
  script, under the strict policy, like the guides.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { GUIDE_GROUPS } from "#shared/guides";
import { publicPage } from "#shared/pages";

const url = `${APEX}${publicPage("/learn").path}`;
const { data } = await useFetch("/api/learn");
const groups = computed(() =>
  GUIDE_GROUPS.map((g) => ({
    title: g.title,
    guides: g.slugs.flatMap((slug) => data.value?.guides.find((x) => x.slug === slug) ?? []),
  })).filter((g) => g.guides.length),
);

usePage({
  title: "Guides: customer requests, bug reports and handing work to agents · Passalong",
  description:
    "Practical guides for small teams: tracking what customers ask for, writing bug reports an agent can fix from, the HANDOFF.md pattern, and setup for each tool.",
  url,
  image: `${APEX}/og.png`,
});

// For search engines only: no browser runs it, and no CSP governs it (see server/plugins/csp.ts).
useHead({
  script: [
    {
      type: "application/ld+json",
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Passalong", item: `${APEX}/` },
          { "@type": "ListItem", position: 2, name: "Guides", item: url },
        ],
      }),
    },
  ],
});
</script>

<template>
  <main class="wide landing">
    <AppMasthead />

    <header class="hero on-rust">
      <h1>Guides for small teams.</h1>
      <p>
        Keeping track of what customers ask for, writing work an agent can finish, and setting up
        the tools you already use.
      </p>
    </header>

    <section v-for="(g, i) in groups" :key="g.title" class="mt-12 w-full" :aria-labelledby="`guides-${i}`">
      <h2 :id="`guides-${i}`" class="mt-0 mb-4">{{ g.title }}</h2>
      <div class="grid gap-3 md:grid-cols-2">
        <a
          v-for="p in g.guides"
          :key="p.slug"
          :href="`/learn/${p.slug}`"
          class="flex flex-col gap-2 rounded-3 bg-raised px-6 py-5 text-fg no-underline transition-transform hover:-translate-y-0.5"
        >
          <span class="text-h3 leading-snug font-semibold">{{ p.title }}</span>
          <span class="font-ui text-sm text-muted">{{ p.description }}</span>
          <span class="mt-auto pt-1 font-ui text-xs text-muted">{{ p.minutes }} min read</span>
        </a>
      </div>
    </section>

    <AppFoot />
  </main>
</template>
