<!--
  Superadmin's frame: the sign-in, the rail and a page's title. It has an address of its own
  (apps/api/src/hosts.ts), so it shares the hub's look and its sign-in code and none of its session.

  The same matte rail as the hub, with its own name on it, because a tab that can delete anybody's
  account should never be mistaken for the one that holds your work. First on it is finding an account,
  then the places in groups, each with the number or the state that says whether to look: how many
  accounts, how many are suspended, email paused. On a phone, finding and you are a bar at the top, and
  the places are a dock along the bottom, as in the hub, with the rest behind More.

  Between signing in and any of it is the code from an authenticator app (SuperadminSecond).
-->
<script setup lang="ts">
const props = defineProps<{ title: string; lede?: string }>();

usePage({
  title: `${props.title} · Passalong superadmin`,
  description: "Running Passalong.",
  noindex: true,
});
useHead({
  htmlAttrs: { class: "overscroll-none" },
  bodyAttrs: { class: "hub-app" },
  // Makes `env(safe-area-inset-bottom)` real, so the dock clears a phone's home indicator.
  meta: [{ name: "viewport", content: "width=device-width,initial-scale=1,viewport-fit=cover" }],
});

const { data, signedIn, maybe, expired, loading, loadError, start, load, signOut } = useHub();
const { isAdmin, second, ready, keeping, overview } = useSuperadmin();
onMounted(start);
const route = useRoute();

const o = overview.data;

type Place = {
  to: string;
  label: string;
  /** What the dock has room for. Without one, a phone reaches it another way. */
  short?: string;
  icon:
    | "home"
    | "users"
    | "teams"
    | "card"
    | "gift"
    | "key"
    | "mail"
    | "calendar"
    | "announce"
    | "clock"
    | "history";
  /** What its row says at the end, and whether it is something to act on. */
  note?: string | number;
  alarm?: boolean;
};
const groups = computed<{ label: string; places: Place[] }[]>(() => {
  const v = o.value;
  const stopped = v?.mail_stopped ?? 0;
  return [
    { label: "", places: [{ to: "/", label: "Overview", short: "Overview", icon: "home" }] },
    {
      label: "People",
      places: [
        { to: "/accounts", label: "Accounts", short: "Accounts", icon: "users", note: v?.accounts },
        { to: "/teams", label: "Teams", icon: "teams" },
        { to: "/admins", label: "Admins", icon: "key" },
      ],
    },
    {
      label: "Plans",
      places: [
        {
          to: "/subscriptions",
          label: "Subscriptions",
          short: "Plans",
          icon: "card",
          note: v?.paying || "",
        },
        { to: "/plans", label: "Plans given", icon: "gift", note: v?.given || "" },
      ],
    },
    {
      label: "Email",
      places: [
        {
          to: "/email",
          label: "Outgoing email",
          short: "Email",
          icon: "mail",
          note: v?.mail_paused ? "Paused" : stopped ? `${stopped} stopped` : "",
          alarm: Boolean(v?.mail_paused || stopped),
        },
        { to: "/weekly", label: "Monday email", icon: "calendar" },
        { to: "/news", label: "Product news", icon: "announce" },
      ],
    },
    {
      label: "Support",
      places: [{ to: "/times", label: "Support times", icon: "clock" }],
    },
    {
      label: "Record",
      places: [{ to: "/activity", label: "Activity", icon: "history" }],
    },
  ];
});
const dock = computed(() => groups.value.flatMap((g) => g.places).filter((p) => p.short));
/** The rest, behind the dock's last button. */
const more = computed(() => groups.value.flatMap((g) => g.places).filter((p) => !p.short));
const moreOpen = ref(false);
const moreRoot = ref<HTMLElement | null>(null);
function outside(e: PointerEvent) {
  if (!moreRoot.value?.contains(e.target as Node)) moreOpen.value = false;
}
onMounted(() => document.addEventListener("pointerdown", outside, true));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside, true));
const inMore = computed(() => more.value.some((p) => inDock(p.to)));
const suspendedHere = computed(
  () => route.path === "/accounts" && route.query.status === "suspended",
);
const here = (to: string) =>
  to === "/"
    ? route.path === "/"
    : (route.path === to || route.path.startsWith(`${to}/`)) &&
      !(to === "/accounts" && suspendedHere.value);

/** The dock has one Accounts, so a suspended list is in it too. */
const inDock = (to: string) => route.path === to || here(to);

const row = "flex min-h-8 items-center gap-2.5 rounded-1 px-3 font-ui text-sm no-underline";
const tone = (on: boolean) =>
  on
    ? "bg-rail-current font-medium text-on-rail"
    : "text-on-rail/80 hover:bg-rail-hover hover:text-on-rail [&>svg]:text-on-rail-muted";
</script>

<template>
  <div v-if="signedIn && ready" class="md:grid md:min-h-dvh md:grid-cols-[15rem_minmax(0,1fr)] md:bg-rail">
    <!-- A phone's top bar. -->
    <div class="rail sticky top-0 z-30 flex h-14 items-center gap-2 bg-rail px-3 text-on-rail md:hidden">
      <NuxtLink to="/" class="grid size-9 shrink-0 place-items-center" aria-label="Superadmin, overview">
        <img src="/favicon.svg" alt="" class="size-6" />
      </NuxtLink>
      <SuperadminFind class="grow" />
      <SuperadminYou bar />
    </div>

    <aside class="rail sticky top-0 z-20 flex h-dvh flex-col gap-4 bg-rail px-3 pt-4 pb-3 text-on-rail max-md:hidden">
      <NuxtLink to="/" class="flex items-center gap-2 px-3 py-1 font-ui text-sm font-semibold text-on-rail no-underline">
        <img src="/favicon.svg" alt="" class="size-5" />
        Superadmin
      </NuxtLink>
      <SuperadminFind />
      <nav aria-label="Superadmin" class="rail-scroll flex min-h-0 grow flex-col gap-5 overflow-y-auto">
        <section v-for="g in groups" :key="g.label" :aria-label="g.label || undefined">
          <h2 v-if="g.label" class="m-0 flex min-h-7 items-center px-3 font-ui text-[0.6875rem] font-medium tracking-wider text-on-rail-muted uppercase">{{ g.label }}</h2>
          <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
            <template v-for="p in g.places" :key="p.to">
              <li class="m-0">
                <NuxtLink :to="p.to" :class="[row, tone(here(p.to))]" :aria-current="here(p.to) ? 'page' : undefined">
                  <AppIcon :name="p.icon" />
                  <span class="grow">{{ p.label }}</span>
                  <span v-if="p.note" class="text-xs font-normal tabular-nums" :class="p.alarm ? 'text-coral' : 'text-on-rail-muted'">{{ p.note }}</span>
                </NuxtLink>
              </li>
              <!-- Only while somebody is: it is there to be dealt with, not a place of its own. -->
              <li v-if="p.to === '/accounts' && o?.suspended" class="m-0 ms-5 border-l border-rail-line ps-2">
                <NuxtLink :to="{ path: '/accounts', query: { status: 'suspended' } }" :class="[row, tone(suspendedHere)]" :aria-current="suspendedHere ? 'page' : undefined">
                  <span class="grow">Suspended</span>
                  <span class="text-xs font-normal text-on-rail-muted tabular-nums">{{ o.suspended }}</span>
                </NuxtLink>
              </li>
            </template>
          </ul>
        </section>
      </nav>
      <SuperadminYou />
    </aside>

    <!-- The page: a panel raised off the rail, as the hub's is. -->
    <div class="min-w-0 md:mt-2 md:rounded-tl-3 md:border-t md:border-l md:border-rail-line md:bg-bg">
    <main class="mx-auto flex w-full max-w-[64rem] flex-col gap-6 px-4 pt-6 pb-24 md:px-8 md:py-8">
      <div>
        <slot name="above" />
        <h1 class="m-0 text-h2 font-medium tracking-tight break-words">{{ title }}</h1>
        <p v-if="lede" class="mt-2 mb-0 max-w-[42rem] font-ui text-sm text-muted">{{ lede }}</p>
      </div>
      <slot />
    </main>
    </div>

    <nav aria-label="Places" data-dock class="fixed inset-x-0 bottom-0 z-30 border-t border-rail-line bg-rail pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul class="m-0 grid h-14 list-none grid-cols-5 p-0">
        <li v-for="p in dock" :key="p.to" class="m-0">
          <NuxtLink
            :to="p.to"
            class="relative flex h-full flex-col items-center justify-center gap-1 font-ui text-xs no-underline"
            :class="inDock(p.to) ? 'font-medium text-coral' : 'text-on-rail-muted'"
            :aria-current="inDock(p.to) ? 'page' : undefined"
          >
            <span v-if="inDock(p.to)" class="absolute inset-x-4 top-0 h-[2px] bg-coral" aria-hidden="true" />
            <AppIcon :name="p.icon" :size="20" />
            <span>{{ p.short }}</span>
            <span v-if="p.alarm" class="absolute top-2 left-[calc(50%+0.5rem)] size-2 rounded-full bg-coral"><span class="sr-only">{{ p.note }}</span></span>
          </NuxtLink>
        </li>
        <li ref="moreRoot" class="relative m-0" @keydown.esc="moreOpen = false">
          <button
            type="button"
            class="relative flex size-full cursor-pointer flex-col items-center justify-center gap-1 border-0 bg-transparent p-0 font-ui text-xs"
            :class="inMore ? 'font-medium text-coral' : 'text-on-rail-muted'"
            aria-haspopup="menu"
            :aria-expanded="moreOpen"
            @click="moreOpen = !moreOpen"
          >
            <span v-if="inMore" class="absolute inset-x-4 top-0 h-[2px] bg-coral" aria-hidden="true" />
            <AppIcon name="more" :size="20" />
            <span>More</span>
          </button>
          <div v-if="moreOpen" role="menu" class="menu top-auto right-2 bottom-full left-auto mb-2 w-52">
            <NuxtLink v-for="p in more" :key="p.to" class="menu-item" role="menuitem" :to="p.to" @click="moreOpen = false">
              <AppIcon :name="p.icon" class="text-muted" /> {{ p.label }}
            </NuxtLink>
          </div>
        </li>
      </ul>
    </nav>
  </div>

  <main v-else-if="signedIn && isAdmin" class="px-4">
    <SuperadminSecond v-if="second.data.value" :key="String(second.data.value.ready && !keeping)" :state="second.data.value" @passed="second.refetch()" />
    <section v-else-if="second.error.value" class="auth">
      <AppBrand />
      <h1>Superadmin didn't load</h1>
      <p class="lede">{{ second.error.value.message }}</p>
      <button class="btn primary" type="button" @click="second.refetch()">Try again</button>
    </section>
    <HubSkeleton v-else variant="lines" :rows="5" label="Loading superadmin" class="mx-auto max-w-[64rem] py-8" />
  </main>

  <main v-else-if="signedIn" class="auth">
    <AppBrand />
    <h1>This account doesn't run Passalong</h1>
    <p class="lede">It was an admin when it signed in here, and isn't any more.</p>
    <button class="btn" type="button" @click="signOut">Sign out</button>
  </main>

  <main v-else-if="loadError" class="auth">
    <AppBrand />
    <h1>Superadmin didn't load</h1>
    <p class="lede">{{ loadError }}</p>
    <button class="btn primary" type="button" @click="load()">Try again</button>
  </main>

  <main v-else-if="maybe && loading.me" class="mx-auto w-full max-w-[64rem] px-4 py-8">
    <HubSkeleton variant="lines" :rows="5" label="Loading superadmin" />
  </main>

  <main v-else class="px-4">
    <SuperadminSignIn :expired="expired" @signed-in="load({ dropToken: true })" />
  </main>
</template>
