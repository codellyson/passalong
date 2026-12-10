<!--
  A link to somewhere else, with a card on hover or keyboard focus that says what is there: the
  page's own title, description and site, from its Open Graph tags (`GET /v1/unfurl`, fetched by
  the server and cached, so the reader's browser asks nobody but us). Read only when someone
  points at the link, once per link per hour. A page that says nothing gets no card — except a
  GitHub reference, which says what the URL itself says (`what`), since a private repo's page
  answers GitHub's sign-in and nothing else.

  A pull or merge request linked to work says what Passalong last heard of it instead, as GitHub's
  own hover does: title, repo and number, who opened it and when, its checks, its size, its state,
  and the work it closes other than the one being read (`GET /v1/code/change`, nothing asked of
  GitHub or GitLab on hover). One nobody linked falls back to the page's preview.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import type { CodeChangeCard } from "~/types/hub";

// The link is not the only root (the card is teleported), so class and aria pass to it by hand.
defineOptions({ inheritAttrs: false });
const props = defineProps<{
  href: string;
  /** For a GitHub reference: what it is, when its page says nothing. */
  what?: string;
}>();
const { reads } = useHub();
const queryClient = useQueryClient();

const anchor = ref<HTMLElement | null>(null);
// One card open at a time across the hub: opening one closes whichever was open.
const showing = useState<string>("hover-card", () => "");
const mine = ref(false);
const open = computed({
  get: () => mine.value && showing.value === cardId,
  set: (v: boolean) => {
    mine.value = v;
    if (v) showing.value = cardId;
  },
});
const preview = ref<{ title: string; description: string; site: string } | null>(null);
const change = ref<CodeChangeCard | null>(null);
const isChange = /\/pull\/\d+|\/merge_requests\/\d+/.test(props.href);
const route = useRoute();
const closes = computed(() =>
  (change.value?.work ?? []).filter((w) => w.closes && w.id !== route.params.id),
);
const STATE = {
  open: { label: "Open", tone: "bg-accent-soft text-fg" },
  draft: { label: "Draft", tone: "bg-surface text-muted" },
  merged: { label: "Merged", tone: "bg-ok-soft text-ok" },
  closed: { label: "Closed", tone: "bg-surface text-muted" },
} as const;
const CHECKS = {
  passing: { label: "checks pass", tone: "text-ok" },
  failing: { label: "checks fail", tone: "text-danger" },
  running: { label: "checks running", tone: "text-muted" },
} as const;
const pill = computed(() => {
  const k = change.value?.change;
  return k ? STATE[k.state === "open" && k.draft ? "draft" : k.state] : null;
});
const at = ref({ top: 0, left: 0, arrow: 14 });
const cardId = `url-card-${useId()}`;
let timer: ReturnType<typeof setTimeout> | undefined;
const CARD_W = 320;
const host = computed(() => {
  try {
    return new URL(props.href).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
});

/**
 * Opens at once with what the link itself says (its host and address, or a GitHub reference's
 * words), and fills in when the page's preview arrives. A first look at a page takes the server a
 * second or two; waiting for it before showing anything read as a card that never came.
 */
const loading = ref(false);
function show() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const box = anchor.value?.getBoundingClientRect();
    if (!box) return;
    const left = Math.min(Math.max(8, box.left), window.innerWidth - CARD_W - 8);
    // The arrow points at the middle of the link, wherever the card had to sit to stay on screen.
    const arrow = Math.min(
      Math.max(14, box.left + Math.min(box.width, 40) / 2 - left),
      CARD_W - 14,
    );
    at.value = { top: box.bottom + 8, left, arrow };
    open.value = true;
    if (preview.value || change.value) return;
    loading.value = true;
    const page = async () => {
      preview.value = await queryClient.fetchQuery({
        ...reads.unfurl(props.href),
        staleTime: 3_600_000,
      });
    };
    const linked = async () => {
      const k = await queryClient
        .fetchQuery({ ...reads.change(props.href), staleTime: 30_000 })
        .catch(() => null);
      if (k) change.value = k;
      else await page();
    };
    (isChange ? linked() : page())
      .catch(() => (preview.value = { title: "", description: "", site: "" }))
      .finally(() => (loading.value = false));
  }, 350);
}
function hide() {
  clearTimeout(timer);
  timer = setTimeout(() => (open.value = false), 150);
}
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <a
    ref="anchor"
    :href="href"
    target="_blank"
    rel="noopener nofollow"
    v-bind="$attrs"
    :aria-describedby="open ? cardId : undefined"
    @mouseenter="show"
    @mouseleave="hide"
    @focus="show"
    @blur="hide"
    @keydown.esc="open = false"
  ><slot /></a>
  <Teleport to="body">
    <div
      v-if="open"
      :id="cardId"
      role="tooltip"
      class="card-arrow fixed z-50 flex flex-col gap-1 rounded-3 bg-raised px-4 py-3 font-ui text-sm text-fg not-italic shadow-[0_0_0_1px_var(--edge-ring),var(--shadow-2)]"
      :style="{ top: `${at.top}px`, left: `${at.left}px`, width: `${CARD_W}px`, '--arrow': `${at.arrow}px` }"
      @mouseenter="show"
      @mouseleave="hide"
    >
      <template v-if="change">
        <p class="m-0 flex items-center gap-1.5 text-xs text-muted">
          <AppMark :name="change.change.provider" :size="12" />{{ change.change.repo }} {{ change.change.provider === "gitlab" ? "!" : "#" }}{{ change.change.number }}
        </p>
        <b class="font-medium leading-snug break-words">{{ change.change.title || what }}</b>
        <p class="m-0 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <span v-if="change.change.who">{{ change.change.who }} ·</span>
          <span>{{ rel(change.change.opened) }}</span>
          <template v-if="change.change.state === 'open' && change.change.checks">
            · <span class="font-medium" :class="CHECKS[change.change.checks].tone">{{ CHECKS[change.change.checks].label }}</span>
          </template>
          <template v-if="change.change.size">
            · <span class="whitespace-nowrap tabular-nums"><span class="font-medium text-ok">+{{ change.change.size.additions }}</span> <span class="font-medium text-danger">−{{ change.change.size.deletions }}</span> · {{ change.change.size.files }} {{ change.change.size.files === 1 ? "file" : "files" }}</span>
          </template>
        </p>
        <p v-for="w in closes" :key="w.id" class="m-0 text-xs text-muted">Closes <span class="text-fg">{{ w.title || "Untitled" }}</span></p>
        <span v-if="pill" class="mt-1 w-fit rounded-pill px-2 py-0.5 text-xs font-semibold" :class="pill.tone">{{ pill.label }}</span>
      </template>
      <template v-else>
      <p class="m-0 text-xs text-muted">{{ preview?.site || host }}</p>
      <b v-if="preview?.title || what" class="font-medium leading-snug break-words">{{ preview?.title || what }}</b>
      <p v-if="preview?.description" class="m-0 line-clamp-3 leading-snug text-muted">{{ preview.description }}</p>
      <p v-else-if="loading" class="m-0 text-xs text-muted" aria-live="polite">Reading the page…</p>
      <p v-else-if="!preview?.title" class="m-0 font-code text-xs break-all text-muted">{{ shorten(href, 80).text }}</p>
      </template>
    </div>
  </Teleport>
</template>
