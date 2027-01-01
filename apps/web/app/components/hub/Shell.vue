<!--
  Everything the hub pages have in common: the credential, the load, the sign-in gate, the rail,
  the error line and the plan banners. It is a component rather than a Nuxt layout because the
  signed-out state is not a page — every /hub route collapses to the same sign-in card, and a layout
  would have to render a heading above it that describes a screen the visitor cannot see.

  The rail (HubSidebar) holds the places: Home, Needs you, the projects, Work, the box, and you.
  On a phone a page is a sheet out of a coral folder (PhoneTop), the places float along the bottom
  (HubDock), and the rest of the rail — Go to id, each project, Settings, you — is a drawer behind your
  initials. The hub's tokens
  (`.hub-app` in styles.css) go on <body>, so what a page teleports there draws the same way.
-->
<script setup lang="ts">
import { useMutation, useQuery } from "@tanstack/vue-query";
import { viewSuperadmin } from "#api/hosts";

withDefaults(
  defineProps<{
    /** The page's own title. The Work page draws its own, with the team picker in it. */
    heading?: string;
    /** On a phone, the one sentence at the top of the page, and the line under it (PhoneTop). */
    top?: string;
    line?: string;
  }>(),
  { heading: "", top: "", line: "" },
);

// Every form on these pages submits through JavaScript, and the CSP's `form-action 'none'` blocks
// the native fallback, so without script the hub cannot do anything. Say so, and say what still
// works.
//
// It goes in through `useHead` rather than sitting in the template because a browser with script
// *enabled* parses the contents of <noscript> as plain text, while Vue's server render emits it as
// markup — so hydration finds a text node where it expected a <p> and reports a mismatch.
useHead({
  noscript: [
    {
      tagPosition: "bodyOpen",
      innerHTML:
        "<p><b>Passalong</b> needs JavaScript to show your work. A share link still opens without it.</p>",
    },
  ],
});

const {
  data,
  signedIn,
  maybe,
  expired,
  error,
  loadError,
  meFailed,
  adoptToken,
  setToken,
  start,
  load,
  api,
  json,
  prefetch,
  notificationsQ,
  viewing,
} = useHub();
const superadmin = viewing ? viewSuperadmin(useRequestURL().href) : "";
const unread = computed(() => notificationsQ.data.value?.unread ?? 0);

/**
 * Whether this deployment takes money at all. The limit banners link to plans, and a link to a page
 * that says "Paid plans aren't available yet" is a dead end, so the link only appears when there is
 * something there to choose. Same query and key as the plan blocks on Settings.
 */
const { data: billing } = useQuery({
  queryKey: hubKeys.billing,
  queryFn: () => api<{ mode: string }>("/v1/billing"),
  enabled: signedIn,
  staleTime: Number.POSITIVE_INFINITY,
});
const plansOffered = computed(() => !!billing.value?.mode && billing.value.mode !== "unset");
const route = useRoute();

/** One width for every page, so the left edge never moves between them. The board takes all of it. */
const measure = computed(() => (route.path === "/hub/work" ? "max-w-none" : "max-w-[70rem]"));
/**
 * The board stops at the window's bottom edge from md up: the page is the window's height, its
 * columns scroll inside themselves, and By person's sideways scroller sits on that edge, always in
 * reach. It grew down the page instead, with the scroller at the foot of the longest column.
 */
const fill = computed(() => route.path === "/hub/work" && signedIn.value);

useHead({
  // No rubber-band past the page's edge: on a trackpad it pulled the light page out from under
  // the dark rail and the board (2026-12-08).
  htmlAttrs: { class: "overscroll-none" },
  bodyAttrs: { class: "hub-app" },
  // `viewport-fit=cover` is what makes `env(safe-area-inset-bottom)` real, so the dock clears a
  // phone's home indicator. Hub pages only: the landing and share pages keep the plain viewport.
  meta: [{ name: "viewport", content: "width=device-width,initial-scale=1,viewport-fit=cover" }],
});

/** The rail as a drawer on a phone: closed on every move, and by Escape. */
const drawer = ref(false);
/**
 * The rail folded to icons on a desktop (HubSidebar `small`), giving the page the room. Kept in a
 * cookie, not local storage, so the server draws the page folded too: no wide rail that snaps
 * narrow as the page wakes up. A year, and nothing in it but the one choice.
 */
const railSmall = useCookie<boolean>("rail-small", {
  default: () => false,
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
});
/** Focus goes into the drawer with it, so Escape and the keyboard reach what was opened. */
async function openDrawer() {
  drawer.value = true;
  await nextTick();
  document.querySelector<HTMLElement>("#hub-rail a")?.focus();
}
watch(
  () => route.fullPath,
  () => {
    drawer.value = false;
  },
);
/**
 * One standing notice: a row, not a card. Shared with HubClaim so the two read as one band.
 * `first:border-t-0` is why they are rows — stacked, the hairlines make a list rather than a pile.
 */
const notice =
  "m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line py-2.5 font-ui text-sm text-muted first:border-t-0";
/** The signal the fill used to carry, at the size a standing condition deserves. */
const dot = "mt-1.5 size-1.5 shrink-0 rounded-pill bg-warn";
/**
 * A notice's links. Beside the text on a wide screen; on a phone, a line of their own under it,
 * lined up with the text. Beside it there, they squeezed the sentence into a column a few words
 * wide (2026-11-06). The indent is the dot's width and the gap after it.
 */
const acts = "flex shrink-0 flex-wrap gap-x-3 max-sm:basis-full max-sm:pl-[1.125rem]";

/**
 * Email verification (migrations/0050). The link in the mail lands on `/hub?verified=1`, or
 * `?verified=expired` when it was used or ran out; the answer is read once, after mount so the
 * server render never redirects, and taken out of the address so a reload does not repeat it.
 */
const router = useRouter();
const verifiedFrom = ref("");
onMounted(() => {
  const v = route.query.verified;
  if (v !== "1" && v !== "expired") return;
  verifiedFrom.value = v;
  const { verified: _, ...rest } = route.query;
  router.replace({ query: rest });
});
const unverified = computed(() =>
  Boolean(
    data.value.me?.email && data.value.me.email_verified === false && verifiedFrom.value !== "1",
  ),
);
/**
 * Where it asks: on Needs you, which is where things to do are, and wherever an expired link
 * lands. It sat on top of every page until the address was confirmed, above the work each page is
 * for (2026-11-07).
 */
const askToVerify = computed(
  () => unverified.value && (route.path === "/hub" || verifiedFrom.value === "expired"),
);
const {
  mutate: resend,
  isPending: resending,
  isSuccess: resent,
  error: resendFailed,
} = useMutation({ mutationFn: () => api("/v1/auth/verify", json("POST", {})) });

/** The bar belongs to the signed-in shell, and to the moment before the server has said so. */
const framed = computed(() => signedIn.value || maybe.value || meFailed.value);

// Nothing is fetched during SSR: neither credential is visible from the server, so the first
// render is always the signed-out screen and the client decides from there.
// The hub, live: events from the server refresh what they touch and arrive as toasts.
const live = useLive();
onMounted(() => {
  live.start();
  adoptToken();
  // The worker is what puts Passalong in an installed phone app's Share menu; registering asks
  // nothing of the person (push permission is still asked only on its button in Settings).
  navigator.serviceWorker?.register("/sw.js").catch(() => {});
  navigator.serviceWorker?.addEventListener("message", onWorker);
  document.addEventListener("pointerover", onPoint, { passive: true });
  document.addEventListener("focusin", onPoint);
  document.addEventListener("click", rememberWorkList, true);
  // Moving between hub pages remounts this shell. That must not refetch: the queries are shared
  // and cached, and calling `load()` here invalidated all of them on every navigation, which
  // restarted every retry — so a server that was failing kept the page on its skeleton forever and
  // the error never got the chance to show. `start()` only begins loading the first time.
  start();
});

/**
 * A notification clicked while the hub is open (sw.js): go to its page in this window, as a link
 * in the hub would, rather than the worker reloading the window. Only a page on this site.
 */
function onWorker(e: MessageEvent) {
  if (e.data?.type !== "open" || typeof e.data.url !== "string") return;
  const to = new URL(e.data.url, location.origin);
  if (to.origin === location.origin) navigateTo(to.pathname + to.search + to.hash);
}
/**
 * A link to a piece of work or a project, pointed at or focused, starts reading that page, so it is
 * there by the click (useHub's prefetch). One listener for every list, the board's cards included.
 */
function onPoint(e: Event) {
  const link = (e.target as Element | null)?.closest?.("a[href^='/hub/']");
  if (link) prefetch(link.getAttribute("href") || "");
}
// The shell remounts on every hub page, so its listeners go with it.
onBeforeUnmount(() => navigator.serviceWorker?.removeEventListener("message", onWorker));
onBeforeUnmount(() => {
  document.removeEventListener("pointerover", onPoint);
  document.removeEventListener("focusin", onPoint);
  document.removeEventListener("click", rememberWorkList, true);
});

function onSignedIn() {
  // Signing in replaces any pasted token: the cookie is the credential now, and a stale bearer
  // header would keep authenticating as whoever that token belongs to.
  setToken(null);
  load({ dropToken: true });
}

/**
 * Plans that end within the week and won't renew: your own Solo, and teams you own. The mail said it
 * a week out; the hub says it every day of that week, so it is in front of whoever can renew it.
 */
const WEEK = 7 * 24 * 60 * 60 * 1000;
const endOf = (x: { plan_until?: string; plan_ends?: string }) =>
  [x.plan_until, x.plan_ends].filter(Boolean).sort()[0] || "";
const soon = (end: string) => {
  const left = Date.parse(end) - Date.now();
  return Boolean(end) && left > 0 && left <= WEEK;
};
const onDay = (end: string) =>
  new Date(end).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const ending = computed(() => {
  const me = data.value.me;
  if (!me) return [];
  const mine =
    me.plan === "solo" && soon(endOf(me))
      ? [
          {
            key: "solo",
            name: "Your Solo plan",
            end: endOf(me),
            given: endOf(me) === me.plan_until,
            invoiced: me.plan_invoiced,
            to: "/hub/settings/plan",
            after: "new work past the free limit waits",
          },
        ]
      : [];
  const teams = (me.teams ?? [])
    .filter((t) => t.role === "owner" && t.plan === "team" && soon(endOf(t)))
    .map((t) => ({
      key: t.slug,
      name: `${t.name}'s Premium plan`,
      end: endOf(t),
      given: endOf(t) === t.plan_until,
      invoiced: t.plan_invoiced,
      to: "/hub/settings/plan",
      after: `${t.name} can't take new work`,
    }));
  return [...mine, ...teams];
});

/** Teams whose plan lapsed, so the hub says it before a share is refused somewhere else. */
const lapsed = computed(() => (data.value.me?.teams ?? []).filter((t) => t.plan === "lapsed"));

/**
 * Warn before the limit bites, not after.
 *
 * Keyed on the plan name rather than on the number. A falsy `limit` used to mean "no ceiling", and
 * now an account with no plan also has no number — so truthiness alone would tell somebody who may
 * sync nothing that they may sync everything.
 */
const noPlan = computed(() => data.value.me?.sync === "none");
const full = computed(() => {
  const me = data.value.me;
  return Boolean(me && me.sync === "free" && me.work >= me.limit);
});
/** The limit is on your own work: what a paid team covers is said beside it (utils/covered.ts). */
const covered = computed(() => coveredLine(payingTeams(data.value.me)));
// On a paid team the hub is where the team's work happens; Settings → Plan still shows the count.
const nearLimit = computed(() => {
  const me = data.value.me;
  return Boolean(me && me.sync === "free" && !covered.value && me.work >= me.limit * 0.8);
});
</script>

<template>
  <div
    :class="
      framed
        ? [
            'md:grid md:min-h-dvh md:bg-rail md:transition-[grid-template-columns] md:duration-200 motion-reduce:transition-none',
            railSmall ? 'md:grid-cols-[3.75rem_minmax(0,1fr)]' : 'md:grid-cols-[15rem_minmax(0,1fr)]',
          ]
        : ''
    "
  >
    <!-- The rail. Sticky beside the page from md up; below that a drawer over it. -->
    <template v-if="framed">
      <!-- Always there, faded in and out with the drawer, so closing is the opening run backwards. -->
      <div
        class="fixed inset-0 z-40 bg-[oklch(0_0_0/0.4)] transition-opacity duration-200 ease-out motion-reduce:transition-none md:hidden"
        :class="drawer ? 'opacity-100' : 'pointer-events-none opacity-0'"
        aria-hidden="true"
        @click="drawer = false"
      />
      <aside
        id="hub-rail"
        class="z-50 w-60 transition-[translate,visibility] duration-200 ease-out motion-reduce:transition-none max-md:fixed max-md:inset-y-0 max-md:right-0 md:sticky md:top-0 md:h-dvh"
        :class="[drawer ? '' : 'max-md:invisible max-md:translate-x-full', railSmall ? 'md:w-[3.75rem]' : '']"
        @keydown.esc="drawer = false"
      >
        <HubSidebar :small="railSmall" @toggle="railSmall = !railSmall" />
      </aside>
    </template>

    <!-- The page: a panel raised off the rail, its corner and edge showing against the ink. -->
    <div class="min-w-0" :class="framed ? 'phone-page md:mt-2 md:rounded-tl-3 md:border-t md:border-l md:border-rail-line md:bg-bg' : ''">
      <!-- A phone's top. What happened is a tap away, with how much of it is new: in the drawer alone
           nobody saw it. Your initials open the rest of the rail. -->
      <PhoneTop v-if="framed" :title="top" :line="line">
        <template #bar>
          <NuxtLink to="/hub" aria-label="Passalong, home" class="grid"><img src="/mail-mark.png" alt="" width="32" height="32"></NuxtLink>
          <NuxtLink v-if="signedIn" to="/hub/notifications" class="phone-act ml-auto">
            <AppIcon name="bell" :size="22" />
            <span class="sr-only">Notifications</span>
            <span
              v-if="unread"
              class="absolute top-1 left-6 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--on-coral)] px-1 font-ui text-[0.625rem] leading-none font-semibold text-[#f9e3d9] tabular-nums"
            >{{ unread > 99 ? "99+" : unread }}<span class="sr-only"> unread</span></span>
          </NuxtLink>
          <button
            type="button"
            class="phone-act phone-you"
            :class="signedIn ? '' : 'ml-auto'"
            aria-controls="hub-rail"
            :aria-expanded="drawer"
            aria-label="You, and the menu"
            @click="openDrawer"
          >
            <template v-if="data.me">{{ initialsOf(meName(data.me) || "You") }}</template>
            <AppIcon v-else name="menu" :size="20" />
          </button>
        </template>
        <template v-if="$slots.tabs" #tabs><slot name="tabs" /></template>
      </PhoneTop>

  <div :class="framed ? 'phone-sheet' : ''">
  <HubViewing v-if="viewing" />
  <main
    class="max-md:pt-6 max-md:pb-[calc(var(--dock)+var(--s-7))] md:pt-10"
    :class="[measure, fill ? 'md:flex md:h-[calc(100dvh-0.5rem-1px)] md:flex-col md:pb-0' : '']"
  >
    <!-- `maybe` is the server saying a session cookie arrived with the request. Rendering the
         signed-out screen to someone who is signed in, and then replacing it, is a flash on every
         refresh. -->
    <!-- Not when `/v1/me` failed for a reason other than a 401. That is a server that did not
         answer, not a session that ended, and showing the sign-in card for it tells someone who is
         signed in that they are not. -->
    <section v-if="viewing && !signedIn && !maybe && !meFailed" class="auth">
      <AppBrand />
      <h1>This look is over</h1>
      <p class="lede">A look lasts 30 minutes. To look again, open it from their account in superadmin.</p>
      <a class="btn primary" :href="superadmin">Back to superadmin</a>
    </section>
    <HubSignIn
      v-else-if="!signedIn && !maybe && !meFailed"
      :error="error || loadError"
      :expired="expired"
      @signed-in="onSignedIn"
    />

    <section v-else class="hub" :class="fill ? 'md:flex md:min-h-0 md:flex-1 md:flex-col' : ''">
      <template v-if="heading">
        <h1 class="mt-0" :class="top ? 'max-md:hidden' : ''">{{ heading }}</h1>
        <p v-if="$slots.sub" class="-mt-2 mb-6 font-ui text-sm text-muted"><slot name="sub" /></p>
      </template>

      <!-- A failed call used to be one red sentence, with no way to tell whether the page you are
           looking at is stale and nothing to do about it but reload. The sentence itself comes
           from the server, which words it for a person. -->
      <div
        v-if="error || loadError"
        role="alert"
        class="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
      >
        <div class="min-w-0 grow basis-64">
          <p class="m-0 font-ui text-sm font-semibold text-danger">
            {{ error ? "That didn't work" : "Your work didn't load" }}
          </p>
          <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ error || loadError }}</p>
        </div>
        <!-- Reloads the page's data; it cannot repeat an action that was refused. -->
        <button v-if="loadError" class="btn outline danger sm" @click="load()">Try again</button>
        <button class="btn sm" @click="error = null">Dismiss</button>
      </div>

      <!-- Standing notices, as one band of quiet rows rather than a stack of filled cards.
           Each of these is true for weeks — a plan not chosen, a team lapsed, a browser with no
           password — and filled warning cards for a permanent condition take the top of the page,
           the loudest colour on it and the reader's first glance, every single visit, for something
           nobody is going to act on right now. A dot carries the signal, a hairline separates the
           rows, and the work starts higher up the page. -->
      <!-- Not a standing notice: an unproven address is something to do now, once, so it is a
           callout like the failed-load one above rather than a quiet row in the band below. -->
      <div
        v-if="verifiedFrom === '1'"
        role="status"
        class="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-ok bg-ok-soft px-4 py-3"
      >
        <p class="m-0 min-w-0 grow basis-64 font-ui text-sm font-semibold text-fg">
          Your email is confirmed.
        </p>
        <button class="btn sm" type="button" @click="verifiedFrom = ''">Dismiss</button>
      </div>
      <div
        v-else-if="askToVerify"
        role="status"
        class="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-warn bg-warn-soft px-4 py-3"
      >
        <div class="min-w-0 grow basis-64">
          <p class="m-0 font-ui text-sm font-semibold text-fg">
            {{ verifiedFrom === "expired" ? "That link has expired or was already used" : "Confirm your email" }}
          </p>
          <p class="mt-1 mb-0 font-ui text-sm text-muted">
            <template v-if="resent">A new link is on its way to {{ data.me?.email }}. Open it to confirm.</template>
            <template v-else-if="resendFailed">{{ resendFailed.message }}</template>
            <template v-else>Open the link we sent to {{ data.me?.email }}.</template>
          </p>
        </div>
        <button
          v-if="!resent"
          class="btn primary sm"
          type="button"
          :disabled="resending"
          @click="resend()"
        >
          {{ resending ? "Sending…" : "Send a new link" }}
        </button>
      </div>

      <div v-if="lapsed.length || noPlan || nearLimit || ending.length" class="mb-8 flex flex-col">
        <p v-for="e in ending" :key="`ending-${e.key}`" :class="notice">
          <span :class="dot" aria-hidden="true" />
          <span class="min-w-0 grow">
            <b class="text-fg">{{ e.name }} ends on {{ onDay(e.end) }}.</b>
            {{ e.given ? (e.invoiced ? "It's paid by invoice, so it won't renew by itself." : "It was given, so it won't renew.") : "It was cancelled, so it won't renew." }}
            After that, {{ e.after }}.
          </span>
          <span v-if="plansOffered" :class="acts">
            <NuxtLink class="font-medium" :to="e.to">{{ e.given ? "Choose a plan" : "Manage billing" }}</NuxtLink>
          </span>
        </p>
        <!-- Specific about which half stops: everything in the team can still be read and answered,
             and only new work is refused. -->
        <p v-for="t in lapsed" :key="t.slug" :class="notice">
          <span :class="dot" aria-hidden="true" />
          <span class="min-w-0 grow">
            <b class="text-fg">{{ t.name }} can't take new work right now.</b>
            Its plan has lapsed. Everything already in it can still be read and answered, and nobody
            new can join.
            {{ t.role === "owner" ? "Renew it in Settings." : "Ask the team owner to renew it." }}
          </span>
        </p>

        <p v-if="noPlan" :class="notice">
          <span :class="dot" aria-hidden="true" />
          <span class="min-w-0 grow">
            <b class="text-fg">Sending work needs a plan.</b>
            Work you already have stays where it is.
          </span>
          <span v-if="plansOffered" :class="acts">
            <NuxtLink class="font-medium" to="/hub/settings#plan">Choose a plan</NuxtLink>
          </span>
        </p>

        <p v-if="nearLimit" :class="notice">
          <span :class="dot" aria-hidden="true" />
          <span class="min-w-0 grow">
            <!-- The free plan is a try, counted as work made (2026-11-20): deleting gives nothing back. -->
            <template v-if="data.me?.starter">
              <b v-if="full" class="text-fg">Your team has made all {{ data.me?.limit }} pieces of Starter's work.</b>
              <b v-else class="text-fg">Your team has made {{ data.me?.work }} of Starter's {{ data.me?.limit }} pieces of work.</b>
              Premium has no work limit.
            </template>
            <template v-else>
              <b v-if="full" class="text-fg">You've reached the free plan limit.</b>
              <b v-else class="text-fg">You're using {{ data.me?.work }} of {{ data.me?.limit }} pieces of work on the free plan.</b>
              New work needs a plan.
            </template>
            <template v-if="covered"> {{ covered }}</template>
          </span>
          <span :class="acts">
            <NuxtLink v-if="plansOffered" class="font-medium" to="/hub/settings#plan">See plans</NuxtLink>
          </span>
        </p>
      </div>

      <!-- Between the guess and the answer there is no data, so the page's own empty states would
           read as facts — "nothing is waiting on you" is the wrong sentence to show someone whose
           list is about to appear. -->
      <!-- Once the session check has failed for good, the banner above is the whole message: a
           skeleton under it would promise a list that is not coming. -->
      <div v-if="!signedIn && !meFailed" class="flex flex-col gap-6">
        <span class="block h-6 w-48 rounded-pill bg-line-strong" aria-hidden="true" />
        <HubSkeleton :rows="4" label="Loading your work" />
      </div>
      <!-- Only for a known session. After a failed session check the banner is the page: the
           slot would render its empty states ("Nothing is waiting on you") as if they were facts. -->
      <slot v-else-if="signedIn" />
    </section>
  </main>
  </div>
    </div>
  </div>
  <HubDock v-if="signedIn" />
  <HubToasts v-if="framed" />
  <!-- The one conversation panel for every page of the hub. -->
  <HubThreadDrawer v-if="signedIn" />
</template>
