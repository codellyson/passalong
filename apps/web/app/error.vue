<!--
  Nuxt's error page, for three different people.

  Someone whose link to some work broke — usually trimmed or retyped on the way — needs to ask for it
  again. Someone whose invite stopped working needs a fresh invite, and used to be shown this same
  page talking about share links and `passalong list`. Everyone else hit a real error, which is ours.
  None of them is helped by a bare status code or a URL format.
-->
<script setup lang="ts">
import type { NuxtError } from "#app";
import { themeOf } from "#shared/theme";

const props = defineProps<{ error: NuxtError }>();
const path = useRequestURL().pathname;
// This page renders in place of app.vue, so it stamps the theme itself.
const cookie = useCookie<string | undefined>("theme", { readonly: true });
const theme = useState("theme:choice", () => themeOf(cookie.value));
useHead({
  htmlAttrs: { "data-theme": computed(() => (theme.value === "system" ? undefined : theme.value)) },
});
const inApp = computed(
  () => path.startsWith("/hub") || path.startsWith("/join/") || path === "/reset",
);

const kind = computed(() => {
  if (props.error?.statusMessage === "invite" || path.startsWith("/join/")) return "invite";
  if (props.error?.statusCode !== 404) return "broken";
  if (path.startsWith("/w/")) return "work";
  return "missing";
});

const COPY = {
  invite: {
    title: "This invite doesn't work any more",
    body: "It may have been used already, or replaced with a new one. Ask the person who sent it for a fresh link.",
  },
  work: {
    title: "This link doesn't work",
    body: "Part of the link may have been cut off when it was copied, or the work was deleted. Ask whoever sent it for the link again.",
  },
  missing: {
    title: "There's nothing at this address",
    body: "Check the link, or go to your work.",
  },
  broken: {
    title: "Something went wrong on our side",
    body: "It isn't anything you did. Try again in a moment.",
  },
} as const;

const copyFor = computed(() => COPY[kind.value]);

usePage({
  title: `${copyFor.value.title} · Passalong`,
  description: "",
  noindex: true,
});
// Inside the app (an invite, a hub address) the page wears the hub's tokens; on the public site, the landing's.
useHead({ bodyAttrs: { class: kind.value === "invite" || inApp.value ? "hub-app" : "" } });
</script>

<template>
  <main>
    <header>
      <AppBrand />
      <h1>{{ copyFor.title }}</h1>
    </header>
    <article>
      <p>{{ copyFor.body }}</p>
      <p class="flex flex-wrap gap-3">
        <a v-if="kind === 'broken'" class="btn primary" :href="path">Try again</a>
        <a class="btn" :class="kind === 'broken' ? '' : 'primary'" href="/hub">Go to your work</a>
        <a class="btn" href="/">Passalong home</a>
      </p>
    </article>
  </main>
</template>
