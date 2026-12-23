<!--
  The top of a public page: the mark, and the ways in.

  One component rather than the same <nav> in every public page, for the same reason AppFoot is:
  a link added to one copy is a link the others never hear about. Not used inside the hub.

  Someone with a session cookie is offered the hub rather than a sign-in they do not need. The page
  is rendered per request and varies on the cookie (nuxt.config.ts), so nobody is shown another
  visitor's version.

  A page's link appears only once that page is live (shared/pages.ts), so a draft is never linked.

  On a narrow screen the links move into a menu. It is a `popover`, because most of these pages run
  no script: the browser opens it, and closes it on Escape or a press outside.
-->
<script setup lang="ts">
import { APEX } from "#api/hosts";
import { isPublic } from "#shared/pages";
import { hasSession } from "~/utils/session";

const route = useRoute();
// json.passalong.dev serves its own page at "/", so the landing's sections need the full address there.
const home = route.name === "json" ? APEX : "";
const LINKS = [
  { href: `${home}/#how`, label: "How it works", live: true },
  {
    href: "/docs/integrations",
    label: "Integrations",
    live: isPublic("/docs/integrations"),
  },
  { href: `${home}/#pricing`, label: "Pricing", live: true },
  { href: "/docs", label: "Docs", live: isPublic("/docs") },
  { href: "/faq", label: "FAQ", live: isPublic("/faq") },
].filter((l) => l.live);
const here = (href: string) => (route.path === href ? "page" : undefined);

// A section of this same page does not load a new one, so the menu has to close itself.
const menu = ref<HTMLElement | null>(null);
// Read on the server and carried to the client by useState: these pages never hydrate, so the
// cookie header is the only place the answer can come from.
const signedIn = useState("masthead:signed-in", () =>
  import.meta.server ? hasSession(useRequestHeaders(["cookie"]).cookie) : false,
);
</script>

<template>
  <nav class="masthead" aria-label="Main">
    <AppBrand />
    <div class="doors">
      <p class="links">
        <a v-for="l in LINKS" :key="l.href" class="quiet" :href="l.href" :aria-current="here(l.href)">{{ l.label }}</a>
      </p>
      <AppThemeToggle />
      <!-- One sign-in, not two. The hub *is* the sign-in, so a masthead offering both was the same
           door twice. This is for the returning visitor; the page below is for everyone else. -->
      <a class="btn primary" href="/hub">{{ signedIn ? "Open hub" : "Sign in" }}</a>
      <button class="btn icon more" type="button" popovertarget="site-menu" aria-label="Menu">
        <AppIcon name="menu" />
      </button>
    </div>
    <div id="site-menu" ref="menu" popover class="site-menu" @click="menu?.hidePopover()">
      <a v-for="l in LINKS" :key="l.href" :href="l.href" :aria-current="here(l.href)">{{ l.label }}</a>
    </div>
  </nav>
</template>
