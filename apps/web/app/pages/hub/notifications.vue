<!--
  Notifications: everything that was said to you, newest first, kept after its toast has gone
  (`GET /v1/notifications`). Needs you is what waits on you; this is what happened. The sentence is
  the server's own, the one the toast and the push said, with the work's title set apart in it.
  Each row leads with who did it, or the news's own mark when nobody did; unread is an ink dot and
  ink words. Grouped by day. Opening the work, or the request, marks its news read.
-->
<script setup lang="ts">
import type { Notification } from "~/types/hub";
import { age, toneOf } from "~/utils/projects";

usePage({
  title: "Notifications · Passalong",
  description: "What happened on your work, newest first.",
  noindex: true,
});

const { notificationsQ, markRead } = useHub();
const list = computed(() => notificationsQ.data.value?.notifications ?? []);
const unread = computed(() => notificationsQ.data.value?.unread ?? 0);

/** Newest first, under the day each happened. */
const days = computed(() => {
  const out: { day: string; rows: Notification[] }[] = [];
  for (const n of list.value) {
    const day = dayName(n.at, now.value);
    if (out.at(-1)?.day !== day) out.push({ day, rows: [] });
    out.at(-1)?.rows.push(n);
  }
  return out;
});
/** Your own agent is sent with no actor: the sentence is what names it. */
const face = (n: Notification) =>
  n.actor_name || (n.said.startsWith("Your agent") ? "Your agent" : "");
/** Only the sentence: centred on its face. With more under it, both start at the same height. */
const plain = (n: Notification) => !n.project && !n.next && !newsParts(n).quote;

const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  tick = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => clearInterval(tick));
</script>

<template>
  <HubShell top="Notifications" :line="unread ? `${unread} unread` : 'Nothing new'">
    <section aria-labelledby="news-h" class="min-w-0" data-work-list>
      <div class="flex items-start justify-between gap-x-4 pb-4 md:items-end">
        <div class="min-w-0">
          <h1 id="news-h" class="m-0 max-md:hidden text-h2 font-medium tracking-tight">Notifications</h1>
          <p v-if="unread" class="m-0 mt-1 font-ui text-sm text-muted tabular-nums max-md:hidden">{{ unread }} unread</p>
        </div>
        <!-- On a phone, words and an icon without their keys: two keys outweighed the title. -->
        <div class="flex shrink-0 items-center gap-2 max-md:-mt-1 max-md:-mr-4 max-md:gap-0">
          <button v-if="unread" class="btn sm max-md:h-11 max-md:border-transparent max-md:bg-none max-md:bg-transparent max-md:px-2 max-md:shadow-none" type="button" @click="markRead()">Mark all read</button>
          <NuxtLink to="/hub/settings/notifications" class="btn icon max-md:size-11 max-md:border-transparent max-md:bg-none max-md:bg-transparent max-md:shadow-none" aria-label="Choose what reaches you" title="Choose what reaches you"><AppIcon name="gear" /></NuxtLink>
        </div>
      </div>

      <HubSkeleton v-if="notificationsQ.isPending.value" :rows="6" label="Loading your notifications" />

      <div
        v-else-if="notificationsQ.isError.value && !notificationsQ.data.value"
        role="alert"
        class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3"
      >
        <div class="min-w-0 grow basis-64">
          <p class="m-0 font-ui text-sm font-semibold text-danger">Your notifications didn't load</p>
          <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ notificationsQ.error.value?.message }}</p>
        </div>
        <button class="btn outline danger sm" type="button" @click="notificationsQ.refetch()">Try again</button>
      </div>

      <div v-else-if="!list.length" class="flex flex-col gap-2 rounded-2 p-5 shadow-[inset_0_0_0_1px_var(--line)]">
        <p class="m-0 font-ui text-base font-semibold">No notifications yet.</p>
        <p class="m-0 max-w-[36rem] font-ui text-sm text-muted">
          When someone sends you work, or takes, finishes or asks about yours, it shows here.
        </p>
      </div>

      <template v-else>
        <section v-for="(d, i) in days" :key="d.day" :aria-labelledby="`day-${i}`" :class="i ? 'mt-8' : 'mt-2'">
          <h2 :id="`day-${i}`" class="m-0 border-b border-line-strong pb-2 font-ui text-sm font-semibold tracking-normal max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-4 max-md:bg-bg max-md:px-4 max-md:pt-2">{{ d.day }}</h2>
          <TransitionGroup
            tag="ol"
            class="m-0 list-none p-0"
            enter-from-class="-translate-y-2 opacity-0"
            enter-active-class="transition-[opacity,translate] duration-[240ms] ease-out motion-reduce:transition-none"
          >
            <li
              v-for="n in d.rows"
              :key="n.id"
              class="group relative m-0 flex items-start gap-4 border-b border-line py-3 pr-3 pl-5 font-ui text-sm max-md:-mx-4 max-md:px-4 max-md:py-4"
              :class="[n.page ? 'hover:bg-surface active:bg-surface' : '', plain(n) ? 'md:items-center' : '']"
            >
              <span v-if="!n.read" class="absolute top-[1.5625rem] left-1.5 size-1.5 max-md:top-[1.8125rem] max-md:left-[0.3125rem] rounded-full bg-changed" :class="plain(n) ? 'md:top-1/2 md:-translate-y-1/2' : ''" role="img" aria-label="Unread" />
              <!-- Who did it, with what they did at its corner; nobody, the mark alone. -->
              <span class="relative grid size-8 shrink-0 place-items-center">
                <template v-if="face(n)">
                  <HubFace :name="face(n)" size="md" class="!size-8" />
                  <span v-if="markOf(n.kind).icon !== 'bell'" class="absolute -right-2 -bottom-1.5 grid size-[1.125rem] place-items-center rounded-full bg-raised shadow-edge" :class="markOf(n.kind).tone">
                    <AppIcon :name="markOf(n.kind).icon" :size="11" />
                  </span>
                </template>
                <span v-else class="grid size-8 place-items-center rounded-full bg-surface group-hover:bg-raised" :class="markOf(n.kind).tone">
                  <AppIcon :name="markOf(n.kind).icon" />
                </span>
              </span>
              <div class="flex min-w-0 grow flex-col gap-1" :class="n.read ? 'text-muted' : 'text-fg'">
                <p class="m-0 leading-5 text-pretty break-words">
                  <!-- Deleted work leaves the line and no page to open. The link covers the row. -->
                  <NuxtLink
                    v-if="n.page"
                    :to="n.page"
                    class="text-inherit no-underline outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus)] focus-visible:after:outline-solid"
                  >{{ newsParts(n).before }}<b class="font-semibold"><AppLinked :text="newsParts(n).title" inert /></b><AppLinked :text="newsParts(n).after" inert /></NuxtLink>
                  <AppLinked v-else :text="n.said" />
                </p>
                <p v-if="newsParts(n).quote" class="m-0 line-clamp-3 leading-5 md:line-clamp-2 break-words">“<AppLinked :text="newsParts(n).quote" inert />”</p>
                <p class="m-0 flex flex-wrap items-center gap-x-2 text-xs text-muted" :class="n.project || n.next ? '' : 'md:hidden'">
                  <!-- A phone says when here, so the sentence has the whole width. -->
                  <time :datetime="n.at" class="tabular-nums md:hidden">{{ age(n.at, now) }}</time>
                  <span v-if="n.project" class="md:hidden" aria-hidden="true">·</span>
                  <span v-if="n.project" class="inline-flex min-w-0 items-center gap-1.5">
                    <span class="project-mark h-3 w-[3px] shrink-0 rounded-[1px]" :data-tone="toneOf(n.project)" aria-hidden="true" />
                    <span class="min-w-0 truncate">{{ n.project.title }}</span>
                  </span>
                  <span v-if="n.project && n.next" class="max-md:hidden" aria-hidden="true">·</span>
                  <span v-if="n.next" class="max-md:w-full max-md:pt-1">{{ n.next }}</span>
                </p>
              </div>
              <!-- The age, and in its place on an unread row you point at, the tick that reads it. A
                   touch screen gets the tick only where there is no page to open. -->
              <div
                class="relative grid h-5 w-8 shrink-0 place-items-center justify-items-end max-md:-my-1.5 max-md:-mr-3 max-md:size-11"
                :class="n.read || n.page ? 'max-md:hidden' : ''"
              >
                <time
                  :datetime="n.at"
                  :title="new Date(n.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })"
                  class="text-xs text-muted tabular-nums max-md:hidden"
                  :class="n.read ? '' : ['group-focus-within:opacity-0 [@media(hover:hover)]:group-hover:opacity-0', n.page ? '' : '[@media(hover:none)]:opacity-0']"
                >{{ age(n.at, now) }}</time>
                <button
                  v-if="!n.read"
                  type="button"
                  class="absolute -inset-y-1.5 max-md:inset-y-0 right-0 z-10 grid w-8 max-md:w-11 cursor-pointer place-items-center rounded-1 border-0 bg-transparent p-0 text-muted opacity-0 group-focus-within:opacity-100 hover:bg-raised hover:text-fg focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
                  :class="n.page ? '[@media(hover:none)]:hidden' : '[@media(hover:none)]:opacity-100'"
                  aria-label="Mark read"
                  title="Mark read"
                  @click="markRead([n.id])"
                ><AppIcon name="check" /></button>
              </div>
            </li>
          </TransitionGroup>
        </section>
        <p v-if="list.length === NOTIFICATIONS_SHOWN" class="m-0 pt-3 font-ui text-xs text-muted">The latest {{ NOTIFICATIONS_SHOWN }}.</p>
      </template>
    </section>
  </HubShell>
</template>
