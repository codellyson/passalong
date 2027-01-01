<!--
  The hub's places, on a solid ink rail, top to bottom: Go to and the box; your own places (Home,
  what needs you, all the work); then three named groups that fold: customers to answer (Inbox), what
  they want built (Requests) and the ways they reach you (Channels), each project with its line colour, and each team's board; and
  what happened, Settings and you at the foot. Everything between the box and the foot scrolls as one.

  Every place has its name here (2026-12-23). The website chat and connected apps were two small
  buttons on Requests, a project's documents and history were tabs you met after opening it, and no
  team was named at all. Only the open project lists its pages, so ten projects are still ten rows.

  The light dot beside a project means something in it changed since you last looked. Where you are
  is a fill and cream text; coral is the box alone.

  On a desktop it folds to a strip of icons (`small`, kept by HubShell), giving the page the room:
  the places as their icons, each project as its line and first letter, the box as +, and every one
  says its name on hover. A phone's rail is a drawer and never folds, so everything folded is `md:`.
-->
<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { projectPlaces, projectsFrom, toneOf } from "~/utils/projects";

const props = defineProps<{ small?: boolean }>();
const emit = defineEmits<{ toggle: [] }>();

const { data, scope, needsQ, projectsQ, jobsQ, notificationsQ, signedIn, ready, reads } = useHub();
const route = useRoute();

const waiting = computed(() => needsQ.data.value?.rows.length ?? 0);
const unread = computed(() => notificationsQ.data.value?.unread ?? 0);
const inboxQ = useQuery({ ...reads.inbox(), enabled: ready });
const topicsQ = useQuery({ ...reads.topics("decide"), enabled: ready });
const replies = computed(() => inboxQ.data.value?.waiting ?? 0);
const asked = computed(() => topicsQ.data.value?.counts.decide ?? 0);
const teams = computed(() => data.value.me?.teams ?? []);
const projects = computed(() => projectsFrom(projectsQ.data.value?.projects ?? []));
/** Which team's projects the rail lists. A team since left lists them all. */
const places = computed(() => projectPlaces(projects.value, teams.value));
const chosenPlace = useCookie<string>("rail-projects-team", {
  default: () => "all",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
});
const place = computed({
  get: () => (places.value.some((x) => x.value === chosenPlace.value) ? chosenPlace.value : "all"),
  set: (to) => {
    chosenPlace.value = to;
  },
});
/** The open project stays listed whatever is picked, so the rail always shows where you are. */
const listed = computed(() =>
  projects.value.filter(
    (p) => place.value === "all" || (p.team || "mine") === place.value || isProject(p.id),
  ),
);

/** Open projects, by name: jobs with an end (types/job.ts). `projects` above are apps. */
const jobs = computed(() => (jobsQ.data.value?.projects ?? []).filter((j) => !j.finished));
const jobOpen = computed(() => route.path.match(/^\/hub\/projects\/([^/]+)/)?.[1] || "");

const openWork = computed(() => listed.value.reduce((n, p) => n + p.open, 0));

const item =
  "flex min-h-8 md:min-h-7 items-center gap-3 rounded-1 px-3 py-1 font-ui text-sm leading-5 no-underline transition-colors";
const tone = (on: boolean) =>
  on
    ? "bg-rail-current font-medium text-on-rail"
    : "text-on-rail/80 hover:bg-rail-hover hover:text-on-rail [&>svg]:text-on-rail-muted";

const only = useTopicOnly();
const kind = computed(() => (route.path === "/hub/requests" ? only.value.kind : undefined));
/** The channel whose settings are open, if one is. */
const channel = computed(() =>
  route.path !== "/hub/channels"
    ? ""
    : route.query.setup === "chat"
      ? "chat"
      : route.query.connect
        ? "apps"
        : "",
);

const at = {
  home: computed(() => route.path === "/hub"),
  needs: computed(() => route.path === "/hub/needs" || route.path === "/hub/next"),
  notifications: computed(() => route.path === "/hub/notifications"),
  work: computed(
    () => route.path.startsWith("/hub/w/") || (route.path === "/hub/work" && !boardOf.value),
  ),
  inbox: computed(() => route.path === "/hub/inbox"),
  requests: computed(() => route.path === "/hub/requests" && !only.value.kind),
  channels: computed(() => route.path === "/hub/channels"),
  chat: computed(() => channel.value === "chat"),
  apps: computed(() => channel.value === "apps"),
  projects: computed(() => route.path === "/hub/apps"),
  jobs: computed(() => route.path === "/hub/projects"),
  members: computed(() => route.path === "/hub/settings/teams"),
  settings: computed(
    () => route.path.startsWith("/hub/settings") && route.path !== "/hub/settings/teams",
  ),
};
/** The team whose board is open: the board follows `scope`, which its own picker also sets. */
const boardOf = computed(() =>
  route.path === "/hub/work" && teams.value.some((t) => t.slug === scope.value) ? scope.value : "",
);
/** The project on the rail that holds the page: a project inside another lights its top one. */
const currentProject = computed(() => {
  const open = route.path.match(/^\/hub\/apps\/([^/]+)/)?.[1] || "";
  const byId = new Map((projectsQ.data.value?.projects ?? []).map((f) => [f.id, f]));
  let f = byId.get(open);
  for (let hops = 0; f?.parent_id && byId.has(f.parent_id) && hops < 64; hops++)
    f = byId.get(f.parent_id);
  return f?.id || open;
});
/** The open project's pages, and which is showing. The page picks its own when the address names none. */
const PAGES = [
  { tab: "work", label: "Work" },
  { tab: "documents", label: "Documents" },
  { tab: "history", label: "History" },
];
const page = computed(
  () => route.query.tab ?? (route.query.doc || route.query.file ? "documents" : ""),
);
const isProject = (id: string) => currentProject.value === id;

/** What folding changes, desktop only. A label hidden this way is still read aloud. */
const hide = computed(() => (props.small ? "md:sr-only" : ""));
const fold = computed(() => (props.small ? "md:justify-center md:px-0" : ""));
/** A name said on hover when only an icon shows. */
const tip = (name: string) => (props.small ? name : undefined);

const { onScroll, onPress } = useRailPlace(useTemplateRef<HTMLElement>("places-box"));

/** Opened, with the cursor in Go to: from the search icon, or ⌘K while folded. */
async function openGoTo() {
  if (props.small) emit("toggle");
  await nextTick();
  document.querySelector<HTMLInputElement>("#hub-goto")?.focus();
}
function onKey(e: KeyboardEvent) {
  if (props.small && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") openGoTo();
}
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>

<template>
  <div
    class="rail flex h-full flex-col gap-4 bg-rail px-3 pt-4 pb-3 text-on-rail"
    :class="small ? 'md:px-2' : ''"
  >
    <div class="flex items-center gap-1" :class="small ? 'md:flex-col md:gap-3' : ''">
      <a
        class="flex min-w-0 grow items-center gap-2 px-3 py-1 font-ui text-sm font-semibold text-on-rail no-underline"
        :class="fold"
        href="/hub"
        :title="tip('Passalong')"
      >
        <img src="/favicon.svg" alt="" class="size-5" />
        <span :class="hide">Passalong</span>
      </a>
      <!-- Folding is a desktop thing: a phone's rail is a drawer, closed with the page. -->
      <button
        type="button"
        class="hidden size-8 cursor-pointer place-items-center rounded-1 border-0 bg-transparent p-0 text-on-rail-muted hover:bg-rail-hover hover:text-on-rail md:grid"
        :title="small ? 'Expand the sidebar' : 'Collapse the sidebar'"
        :aria-label="small ? 'Expand the sidebar' : 'Collapse the sidebar'"
        :aria-expanded="!small"
        aria-controls="hub-rail"
        @click="emit('toggle')"
      >
        <AppIcon name="rail" />
      </button>
    </div>
    <nav class="flex min-h-0 flex-1 flex-col gap-4" aria-label="Hub">
      <div class="flex items-center gap-2" :class="small ? 'md:flex-col' : ''">
        <HubGoTo v-if="signedIn" class="grow" :class="small ? 'md:hidden' : ''" />
        <button
          v-if="signedIn && small"
          type="button"
          class="hidden h-8 cursor-pointer w-full items-center justify-center rounded-1 border border-rail-line bg-rail-hover text-on-rail-muted hover:text-on-rail md:flex"
          title="Go to… (⌘K)"
          aria-label="Go to work by its id"
          @click="openGoTo"
        >
          <AppIcon name="search" />
        </button>
        <!-- The box: say it in your own words and the agent files it. -->
        <NuxtLink
          to="/hub/new"
          class="btn primary size-8 min-h-0 shrink-0 p-0"
          :class="small ? 'md:w-full' : ''"
          title="New work"
          :aria-current="route.path === '/hub/new' ? 'page' : undefined"
        >
          <AppIcon name="plus" /><span class="sr-only">New work</span>
        </NuxtLink>
      </div>

      <div ref="places-box" class="rail-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto" @scroll.passive="onScroll" @click.capture="onPress">
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
        <li class="m-0">
          <NuxtLink to="/hub" :class="[item, tone(at.home.value), fold]" :title="tip('Home')" :aria-current="at.home.value ? 'page' : undefined">
            <AppIcon name="home" />
            <span class="grow" :class="hide">Home</span>
          </NuxtLink>
        </li>
        <li class="m-0">
          <NuxtLink to="/hub/needs" :class="[item, tone(at.needs.value), fold, 'relative']" :title="tip('Needs you')" :aria-current="at.needs.value ? 'page' : undefined">
            <AppIcon name="inbox" />
            <span class="grow" :class="hide">Needs you</span>
            <!-- Folded, the count stays: a badge on the icon, since it is the reason to look. -->
            <span
              v-if="signedIn && waiting"
              class="text-xs font-normal text-on-rail-muted tabular-nums"
              :class="small ? 'md:absolute md:top-0 md:right-1 md:rounded-full md:bg-coral md:px-1 md:text-[10px] md:leading-4 md:text-accent-fg' : ''"
            >{{ waiting }}</span>
          </NuxtLink>
        </li>
        <li class="m-0">
          <NuxtLink :to="{ path: '/hub/work', query: { team: 'all' } }" :class="[item, tone(at.work.value), fold]" :title="tip('Work')" :aria-current="at.work.value ? 'page' : undefined">
            <AppIcon name="board" />
            <span class="grow" :class="hide">Work</span>
          </NuxtLink>
        </li>
      </ul>

      <HubRailSection id="rail-customers" label="Customers" :count="replies + asked" :small="small">
        <li class="m-0">
          <NuxtLink to="/hub/inbox" :class="[item, tone(at.inbox.value), fold, small ? 'relative' : '']" :title="tip('Inbox')" :aria-current="at.inbox.value ? 'page' : undefined">
            <AppIcon name="chat" />
            <span class="grow" :class="hide">Inbox</span>
            <span
              v-if="replies"
              class="text-xs font-normal text-on-rail-muted tabular-nums"
              :class="small ? 'md:absolute md:top-0 md:right-1 md:rounded-full md:bg-rail-current md:px-1 md:text-[10px] md:leading-4 md:text-on-rail' : ''"
            >{{ replies }}</span>
          </NuxtLink>
        </li>
        <HubRailRow
          id="rail-requests"
          label="Requests"
          icon="asking"
          to="/hub/requests"
          :count="asked"
          :current="at.requests.value"
          :within="at.requests.value || Boolean(kind)"
          :look="[item, tone(at.requests.value || (small && Boolean(kind))), fold]"
          :small="small"
        >
          <li v-for="k in TOPIC_KINDS" :key="k.id" class="m-0">
            <NuxtLink :to="{ path: '/hub/requests', query: { kind: k.id } }" :class="[item, tone(kind === k.id), 'ps-5']" :aria-current="kind === k.id ? 'page' : undefined">
              <span class="grow">{{ k.label }}</span>
              <span v-if="topicsQ.data.value?.kinds[k.id]" class="text-xs font-normal text-on-rail-muted tabular-nums">{{ topicsQ.data.value.kinds[k.id] }}</span>
            </NuxtLink>
          </li>
        </HubRailRow>
        <HubRailRow
          id="rail-channels"
          label="Channels"
          icon="plug"
          to="/hub/channels"
          :current="at.channels.value && !channel"
          :within="at.channels.value"
          :look="[item, tone(at.channels.value && (small || !channel)), fold]"
          :small="small"
        >
          <li class="m-0">
            <NuxtLink :to="{ path: '/hub/channels', query: { setup: 'chat' } }" :class="[item, tone(at.chat.value), 'ps-5']" :aria-current="at.chat.value ? 'page' : undefined">Website chat</NuxtLink>
          </li>
          <li class="m-0">
            <NuxtLink :to="{ path: '/hub/channels', query: { connect: '1' } }" :class="[item, tone(at.apps.value), 'ps-5']" :aria-current="at.apps.value ? 'page' : undefined">API</NuxtLink>
          </li>
        </HubRailRow>
      </HubRailSection>

      <HubRailSection id="rail-jobs" label="Projects" :count="jobs.length" :small="small">
        <li v-for="j in jobs" :key="j.id" class="m-0">
          <NuxtLink
            :to="`/hub/projects/${j.id}`"
            :class="[item, tone(jobOpen === j.id), fold]"
            :title="j.title"
            :aria-current="jobOpen === j.id ? 'page' : undefined"
          >
            <AppIcon name="flag" />
            <span class="min-w-0 grow truncate" :class="hide">{{ j.title }}</span>
            <span v-if="j.work" class="shrink-0 text-xs font-normal text-on-rail-muted tabular-nums" :class="small ? 'md:hidden' : ''">{{ j.done }}/{{ j.work }}<span class="sr-only"> done</span></span>
          </NuxtLink>
        </li>
        <li class="m-0">
          <NuxtLink to="/hub/projects" :class="[item, tone(at.jobs.value), fold]" :title="tip('All projects')" :aria-current="at.jobs.value ? 'page' : undefined">
            <AppIcon :name="jobs.length ? 'flag' : 'plus'" />
            <span class="grow" :class="hide">{{ jobsQ.isSuccess.value && !jobsQ.data.value?.projects.length ? "Start a project" : "All projects" }}</span>
          </NuxtLink>
        </li>
      </HubRailSection>

      <HubRailSection id="rail-projects" label="Apps" :count="openWork" :small="small">
        <template v-if="places.length" #aside>
          <AppSelect
            v-model="place"
            class="rail-pick min-w-0"
            label="Show apps from"
            :options="places"
            :short-at="16"
          />
        </template>
        <li v-for="p in listed" :key="p.id" class="m-0">
          <NuxtLink
            :to="`/hub/apps/${p.id}`"
            :class="[item, tone(isProject(p.id) && (small || !page)), small ? 'md:justify-center md:gap-1.5 md:px-0' : '']"
            :title="small ? p.title : undefined"
            :aria-current="isProject(p.id) && !page ? 'page' : undefined"
          >
            <span class="project-mark mx-[6.5px] h-3.5 w-[3px] shrink-0 rounded-[1px]" :class="small ? 'md:mx-0' : ''" :data-tone="p.tone" aria-hidden="true" />
            <!-- Folded: the project's first letter beside its line, its name on hover. -->
            <span v-if="small" class="hidden font-medium md:inline" aria-hidden="true">{{ p.title.trim().charAt(0).toUpperCase() }}</span>
            <!-- One line, as every rail row is: a long name ends in "…" and says itself in full on hover.
                 It used to wrap, so one long name took three rows and pushed the list down. -->
            <span class="min-w-0 grow truncate" :class="hide" :title="p.title">{{ p.title }}</span>
            <span v-if="p.changed" class="size-1.5 shrink-0 rounded-full bg-changed" :class="small ? 'md:hidden' : ''" role="img" aria-label="Changed since you last looked" />
            <span v-if="p.open" class="shrink-0 text-xs font-normal text-on-rail-muted tabular-nums" :class="small ? 'md:hidden' : ''">{{ p.open }}</span>
          </NuxtLink>
          <ul v-if="isProject(p.id)" class="my-0 me-0 ms-5 flex list-none flex-col gap-0.5 border-l border-rail-line p-0 pt-0.5 ps-2" :class="small ? 'md:hidden' : ''" :aria-label="p.title">
            <li v-for="x in PAGES" :key="x.tab" class="m-0">
              <NuxtLink
                :to="{ path: `/hub/apps/${p.id}`, query: { tab: x.tab } }"
                :class="[item, tone(page === x.tab && route.params.id === p.id), 'ps-5']"
                :aria-current="page === x.tab && route.params.id === p.id ? 'page' : undefined"
              >{{ x.label }}</NuxtLink>
            </li>
          </ul>
        </li>
        <li class="m-0">
          <NuxtLink to="/hub/apps" :class="[item, tone(at.projects.value), fold]" :title="tip('All apps')" :aria-current="at.projects.value ? 'page' : undefined">
            <AppIcon name="project" />
            <span class="grow" :class="hide">{{ projectsQ.isSuccess.value && !projects.length ? "Add an app" : "All apps" }}</span>
          </NuxtLink>
        </li>
      </HubRailSection>

      <HubRailSection id="rail-teams" label="Teams" :small="small">
        <li v-for="t in teams" :key="t.slug" class="m-0">
          <NuxtLink
            :to="{ path: '/hub/work', query: { team: t.slug } }"
            :class="[item, tone(boardOf === t.slug), fold]"
            :title="`${t.name || t.slug} board`"
            :aria-current="boardOf === t.slug ? 'page' : undefined"
          >
            <span class="grid size-4 shrink-0 place-items-center rounded-[4px] bg-rail-current text-[10px] leading-none font-semibold" aria-hidden="true">{{ (t.name || t.slug).trim().charAt(0).toUpperCase() }}</span>
            <span class="min-w-0 grow truncate" :class="hide">{{ t.name || t.slug }}</span>
          </NuxtLink>
        </li>
        <li class="m-0">
          <NuxtLink to="/hub/settings/teams" :class="[item, tone(at.members.value), fold]" :title="tip(data.me && !teams.length ? 'Start a team' : 'Members')" :aria-current="at.members.value ? 'page' : undefined">
            <AppIcon name="users" />
            <span class="grow" :class="hide">{{ data.me && !teams.length ? "Start a team" : "Members" }}</span>
          </NuxtLink>
        </li>
      </HubRailSection>
      </div>
    </nav>

    <div class="flex flex-col gap-0.5 border-t border-rail-line pt-3">
      <NuxtLink to="/hub/notifications" :class="[item, tone(at.notifications.value), fold, 'relative']" :title="tip('Notifications')" :aria-current="at.notifications.value ? 'page' : undefined">
        <AppIcon name="bell" />
        <span class="grow" :class="hide">Notifications</span>
        <span
          v-if="signedIn && unread"
          class="text-xs font-normal text-on-rail-muted tabular-nums"
          :class="small ? 'md:absolute md:top-0 md:right-1 md:rounded-full md:bg-rail-current md:px-1 md:text-[10px] md:leading-4 md:text-on-rail' : ''"
        >{{ unread > 99 ? "99+" : unread }}<span class="sr-only"> unread</span></span>
      </NuxtLink>
      <NuxtLink to="/hub/settings" :class="[item, tone(at.settings.value), fold]" :title="tip('Settings')" :aria-current="at.settings.value ? 'page' : undefined">
        <AppIcon name="gear" />
        <span class="grow" :class="hide">Settings</span>
      </NuxtLink>
      <HubAccountMenu v-if="signedIn" :small="small" />
    </div>
  </div>
</template>
