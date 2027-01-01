<!--
  A project: what to know about one product, the work on it, and what happened to it.

  Three tabs at their own addresses (`?tab=work|documents|history`). Work leads until there is a
  README. It is the project's register, rows shaped like Needs you's. Documents is what the project
  holds down the side — the README, its other pages, the projects inside it and its files — and one of
  them open beside that: the README unless a document (`?doc=`) or a file (`?file=`) is named, the
  shape the shared page (`/p/:id/:key`) has. History is one time-ordered list of work finished and
  document versions saved, by a person or an agent; it owns no table (apps/api/src/project.ts) and
  shows no counts.

  Ink means changed since you last looked, said as "Changed · <what>" on work and as a dot on a
  document in the side list. Work keeps it until opened (unread news on it); a document keeps it
  until you open that document (the server's `document_seen`, project.ts). Both are the server's
  answer; nothing is kept in the browser.
-->
<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import type {
  Project,
  ProjectDocument,
  ProjectFile,
  ProjectHistoryItem,
  ProjectPage,
  ProjectViewData,
  ProjectWork,
} from "~/types/project";
import { projectWorkAsk, readmeAsk } from "~/utils/asks";
import { age, byLine, TONES, toneOf } from "~/utils/projects";

usePage({
  title: "App · Passalong",
  description: "What to know about an app, the work on it, and what happened to it.",
  noindex: true,
});

const route = useRoute();
const { api, json, token, ready, reads, data, projectsQ, need } = useHub();
const queryClient = useQueryClient();
const id = computed(() => String(route.params.id || ""));
const TABS = [
  { key: "work", label: "Work" },
  { key: "documents", label: "Documents" },
  { key: "history", label: "History" },
] as const;
const tab = computed(() =>
  TABS.some((t) => t.key === route.query.tab)
    ? String(route.query.tab)
    : // A document or a file is drawn under Documents, so a link naming one opens there.
      route.query.doc || route.query.file
      ? "documents"
      : // What its agents know comes first once there is a README (2026-11-07); a project with
        // nothing written down yet opens on its work.
        hasReadme.value
        ? "documents"
        : "work",
);
const docId = computed(() => (typeof route.query.doc === "string" ? route.query.doc : ""));
/** Its repos, the main one first; an API from before 0081 sends only `repo`. */
const repoList = computed(() =>
  project.value?.repos?.length
    ? project.value.repos
    : project.value?.repo
      ? [project.value.repo]
      : [],
);
/** Links between the project's pages open them (utils/project-markdown.ts). */
const docRefs = computed(() => documents.value.map((d) => ({ id: d.id, name: d.name })));
const version = computed(() => Number(route.query.v) || undefined);
const now = ref(Date.now());

// ---- the project itself -------------------------------------------------------------------------
const project = ref<(Project & { share_url?: string }) | null>(null);
const documents = ref<ProjectDocument[]>([]);
/** Named README, as the agent's take reads it (apps/api project-tree.ts contextFor). */
const hasReadme = computed(() =>
  documents.value.some((d) => /^readme(\.md)?$/i.test(d.name.trim())),
);
const files = ref<ProjectFile[]>([]);
/** The README as the project's own answer carried it, so opening a project is one request. */
const readmeGiven = ref<ProjectDocument | null>(null);
const children = ref<Project[]>([]);
const breadcrumbs = ref<{ id: string; title: string; color: string }[]>([]);
const loading = ref(true);
const loadError = ref("");
const problem = ref("");
const notice = ref("");

/** Who sees it, in words: the team's name, or only you. */
const space = computed(() => {
  if (!project.value?.team_id) return "Only you";
  const t = data.value.me?.teams.find((x) => x.slug === project.value?.team_slug);
  return `Everyone in ${t?.name || project.value.team_slug || "the team"}`;
});
const parent = computed(() => breadcrumbs.value.at(-2) ?? null);
/** A project inside a project keeps the project's colour unless it has its own. */
const tone = computed(() => {
  const own = [...breadcrumbs.value].reverse().find((b) => b.color);
  return toneOf({ id: breadcrumbs.value[0]?.id || id.value, color: own?.color || "" });
});

function showProject(got: ProjectPage | null | undefined) {
  project.value = got?.project ?? null;
  documents.value = got?.documents ?? [];
  readmeGiven.value = got?.readme ?? null;
  files.value = got?.files ?? [];
  children.value = got?.children ?? [];
  breadcrumbs.value = got?.breadcrumbs ?? [];
}
/**
 * Read it from the server. `fresh` is how old an answer already held may be and still be used: 0
 * after a change here, longer when the page opens just after a hover read it (useHub's prefetch).
 */
async function load(fresh = 0) {
  if (!ready.value || !id.value) return;
  loadError.value = "";
  try {
    const got = await queryClient.fetchQuery({ ...reads.project(id.value), staleTime: fresh });
    showProject(got);
  } catch (err) {
    loadError.value = (err as Error).message;
  } finally {
    loading.value = false;
  }
}

// ---- work and history ---------------------------------------------------------------------------
const open = ref<ProjectWork[]>([]);
const done = ref<ProjectWork[]>([]);
const shipped = ref<NonNullable<ProjectViewData["shipped"]>>([]);
const showShipped = ref(false);
const history = ref<ProjectHistoryItem[]>([]);
const takeable = ref(0);
const viewLoading = ref(true);
const viewError = ref("");
function showView(got: ProjectViewData | null | undefined) {
  open.value = got?.open ?? [];
  done.value = got?.done ?? [];
  shipped.value = got?.shipped ?? [];
  history.value = got?.history ?? [];
  takeable.value = got?.takeable ?? 0;
}
async function loadView(fresh = 0) {
  if (!ready.value || !id.value) return;
  viewError.value = "";
  try {
    showView(await queryClient.fetchQuery({ ...reads.projectView(id.value), staleTime: fresh }));
  } catch (err) {
    viewError.value = (err as Error).message;
  } finally {
    viewLoading.value = false;
  }
}

const isReadme = (d: { name: string }) => /^readme(\.md)?$/i.test(d.name.trim());
const readmeRow = computed(() => documents.value.find(isReadme) ?? null);
const others = computed(() =>
  documents.value.filter((d) => !isReadme(d)).sort((a, b) => b.updated.localeCompare(a.updated)),
);
/** A file opened in the pane (`?file=`), else a document: the one named, else the README. */
const fileId = computed(() => (typeof route.query.file === "string" ? route.query.file : ""));
const openFile = computed(() => files.value.find((f) => f.id === fileId.value) ?? null);
const shownDoc = computed(() => docId.value || readmeRow.value?.id || "");
// Declared before the watch below, which resets them: on a move here inside the hub it runs at
// once, signed in, and reading them before their declaration threw and left the page loading.
const confirmingDelete = ref(false);
let shown = "";
watch(
  [ready, id],
  async ([on, now_id]) => {
    if (!on || !now_id) return;
    let fresh = 0;
    if (now_id !== shown) {
      shown = now_id;
      confirmingDelete.value = false;
      // What was read for it before (an earlier visit, or a hover just now) is drawn at once and
      // brought up to date behind it, rather than a skeleton every time.
      const had = queryClient.getQueryData<ProjectPage | null>(hubKeys.project(now_id));
      const view = queryClient.getQueryData<ProjectViewData | null>(hubKeys.projectView(now_id));
      showProject(had);
      showView(view);
      loading.value = !had;
      viewLoading.value = !view;
      fresh = 10_000;
    }
    await Promise.all([load(fresh), loadView(fresh)]);
  },
  { immediate: true },
);
/** Something here changed on the server (a save, a document opened): every view of it follows. */
async function changed() {
  await Promise.all([load(), loadView()]);
  projectsQ.refetch();
}
const refresh = () => Promise.all([load(), loadView()]);

// ---- documents ----------------------------------------------------------------------------------
const ask = computed(() =>
  project.value
    ? readmeAsk({ id: project.value.id, title: project.value.title, repo: project.value.repo })
    : "",
);
const addingDoc = ref(false);
const busy = ref(false);
async function createDocument(name: string, body = "") {
  busy.value = true;
  problem.value = "";
  try {
    const got = await api<{ document: ProjectDocument }>(
      `/v1/projects/${id.value}/documents`,
      json("POST", { name, body }),
    );
    addingDoc.value = false;
    await load();
    if (got?.document)
      await navigateTo({ query: { tab: "documents", doc: got.document.id, edit: "1" } });
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}
const writeReadme = () =>
  createDocument(
    "README",
    `# ${project.value?.title || ""}\n\nWhat it is, who uses it, the words we use and how it is built.\n`,
  );

async function onDocGone(message: string) {
  notice.value = message;
  await changed();
  await navigateTo({ query: { tab: "documents" } });
}

// ---- files --------------------------------------------------------------------------------------
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const authHeaders = (): Record<string, string> =>
  token.value ? { authorization: `Bearer ${token.value}` } : {};
async function upload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploading.value = true;
  problem.value = "";
  try {
    const res = await fetch(`/v1/projects/${id.value}/files`, {
      method: "POST",
      headers: {
        ...authHeaders(),
        "content-type": file.type || "application/octet-stream",
        "x-file-name": file.name,
      },
      body: file,
    });
    if (!res.ok) {
      const failed = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(failed.message || "That file couldn't be added.");
    }
    notice.value = `${file.name} is in the app.`;
    await load();
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    uploading.value = false;
    input.value = "";
  }
}
async function download(a: ProjectFile) {
  try {
    const res = await fetch(`/v1/projects/${id.value}/files/${a.id}`, { headers: authHeaders() });
    if (!res.ok) throw new Error("That file couldn't be downloaded.");
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = a.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    problem.value = (err as Error).message;
  }
}
/** The file whose Delete was pressed: its row asks before anything goes. */
const confirmingFile = ref("");
async function removeFile(a: ProjectFile) {
  try {
    await api(`/v1/projects/${id.value}/files/${a.id}`, { method: "DELETE" });
    confirmingFile.value = "";
    notice.value = `Deleted ${a.name}.`;
    await load();
    if (fileId.value === a.id) await navigateTo({ query: { tab: "documents" } });
  } catch (err) {
    problem.value = (err as Error).message;
  }
}
const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;

// ---- the header's actions -----------------------------------------------------------------------
const editing = ref(false);
async function saveProject(form: HTMLFormElement) {
  const title = field(form, "title").trim();
  if (!title) return;
  busy.value = true;
  problem.value = "";
  try {
    await api(
      `/v1/projects/${id.value}`,
      json("PATCH", {
        title,
        description: field(form, "description").trim(),
        // Several repos, the main one first (migration 0081): one product built from a web app,
        // its API and its mobile app is one project.
        repos: field(form, "repos")
          .split(/[\s,]+/)
          .filter(Boolean),
        color: field(form, "color"),
      }),
    );
    editing.value = false;
    await load();
    projectsQ.refetch();
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}
const sharing = ref(false);
/** The Shared menu: opened by Share once the link exists, so the link is in front of whoever asked. */
const shareOpen = ref(false);
async function share() {
  sharing.value = true;
  problem.value = "";
  try {
    const got = await api<{ url: string }>(`/v1/projects/${id.value}/share`, { method: "POST" });
    if (project.value && got?.url) project.value = { ...project.value, share_url: got.url };
    shareOpen.value = true;
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    sharing.value = false;
  }
}
/**
 * Archive puts a project away without deleting anything: it leaves the lists, the projects inside it
 * go with it, and it can be brought back from here or from the Projects page.
 */
const archiving = ref(false);
async function setArchived(on: boolean) {
  archiving.value = true;
  problem.value = "";
  confirmingDelete.value = false;
  try {
    const got = await api<{ project: Project }>(`/v1/projects/${id.value}/archive`, {
      method: on ? "POST" : "DELETE",
    });
    if (project.value) project.value = { ...project.value, archived: got?.project.archived ?? "" };
    await projectsQ.refetch();
    // Archived, the banner says so; brought back, nothing would.
    notice.value = on ? "" : "Back in the app lists.";
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    archiving.value = false;
  }
}
const archivedOn = computed(() =>
  project.value?.archived
    ? new Date(project.value.archived).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "",
);
/** Stop sharing asks in place, under the link, saying what it ends. */
const confirmingStop = ref(false);
async function stopSharing() {
  confirmingStop.value = false;
  shareOpen.value = false;
  sharing.value = true;
  try {
    await api(`/v1/projects/${id.value}/share`, { method: "DELETE" });
    if (project.value) project.value = { ...project.value, share_url: "" };
    notice.value = "This app is no longer shared. The old link stopped working.";
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    sharing.value = false;
  }
}
const deleting = ref(false);
/** Delete asks in place, beside the project's other actions, saying what goes and what stays. */
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const deleteWhat = computed(() => {
  const parts = [
    documents.value.length && plural(documents.value.length, "document", "documents"),
    files.value.length && plural(files.value.length, "file", "files"),
    children.value.length && plural(children.value.length, "app inside it", "apps inside it"),
  ].filter(Boolean) as string[];
  const what = parts.length ? ` and its ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}` : "";
  return `Delete ${project.value?.title}${what}? Work in it is kept. This cannot be undone.`;
});
async function remove() {
  const f = project.value;
  if (!f?.manage) return;
  deleting.value = true;
  try {
    await api(`/v1/projects/${id.value}`, { method: "DELETE" });
    await projectsQ.refetch();
    await navigateTo({
      path: parent.value ? `/hub/apps/${parent.value.id}` : "/hub/apps",
      query: parent.value ? {} : { deleted: f.title },
    });
  } catch (err) {
    problem.value = (err as Error).message;
  } finally {
    deleting.value = false;
  }
}

// ---- work ---------------------------------------------------------------------------------------
const nameOf = useColumnNames();
/** The row's state, only where its action does not already say it. */
function stateOf(w: ProjectWork): string {
  const named = (id: "draft" | "todo") => nameOf(project.value?.team_slug, id);
  if (w.stage === "draft") return named("draft");
  // With nobody, the With column already says it is nobody's.
  if (w.stage === "todo") return w.with ? named("todo") : "";
  return w.health === "quiet" ? "Went quiet" : w.health === "asking" ? "" : "Working";
}
const verbOf = (w: ProjectWork) => (w.health === "asking" ? "Answer" : "Open");
const plainWords = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function secondLine(w: ProjectWork) {
  const s = plainWords(w.summary);
  const t = plainWords(w.title);
  return !s || s.includes(t) || t.includes(s) ? "" : w.summary;
}

/** What to paste into an agent so it works through what is ready here. */
const workAsk = computed(() =>
  project.value ? projectWorkAsk({ id: project.value.id, title: project.value.title }) : "",
);

// Done recently is closed until asked for: what is open is what the tab is for.
const showDone = ref(false);
/** Done work by the day it finished, as a person counts days: Today, Yesterday, This week, Last week. */
const doneDays = computed(() => {
  const today = new Date(now.value).setHours(0, 0, 0, 0);
  const dayOf = (iso: string) => {
    const back = Math.round((today - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
    return back <= 0 ? "Today" : back === 1 ? "Yesterday" : back < 7 ? "This week" : "Last week";
  };
  const groups: { day: string; rows: ProjectWork[] }[] = [];
  for (const w of done.value) {
    const day = dayOf(w.since);
    if (groups.at(-1)?.day === day) groups.at(-1)!.rows.push(w);
    else groups.push({ day, rows: [w] });
  }
  return groups;
});

// Work written elsewhere, put into this project. Only work in the project's own space can be.
const linking = ref(false);
// Work to pick from is the hub's lists, read only once someone opens the picker.
watch(linking, (on) => {
  if (on) need("work", "tasks");
});
const linkId = ref("");
const linkable = computed(() => {
  const here = new Set([...open.value, ...done.value].map((w) => w.id));
  const seen = new Set<string>();
  return [...data.value.work, ...data.value.tasks]
    .filter((g) => {
      if (seen.has(g.id) || here.has(g.id)) return false;
      seen.add(g.id);
      return project.value?.team_id ? g.team === project.value.team_slug : !g.team && g.mine;
    })
    .map((g) => ({ value: g.id, label: g.title || g.id }))
    .sort((a, b) => a.label.localeCompare(b.label));
});
async function link() {
  if (!linkId.value) return;
  problem.value = "";
  try {
    await api(`/v1/projects/${id.value}/work`, json("POST", { work: linkId.value }));
    linkId.value = "";
    linking.value = false;
    await loadView();
  } catch (err) {
    problem.value = (err as Error).message;
  }
}

// ---- history ------------------------------------------------------------------------------------
/** The quiet line under a history row: what kind of thing happened, and what was shown. */
function historyLine(h: ProjectHistoryItem): string {
  if (h.kind === "document")
    return h.version === 1 ? "New document" : `Document · version ${h.version}`;
  const shown = [
    h.shots && plural(h.shots, "screenshot", "screenshots"),
    h.checks && plural(h.checks, "check", "checks"),
  ].filter(Boolean);
  return `Finished work${shown.length ? ` · shown with ${shown.join(" and ")}` : ""}`;
}
const historyHref = (h: ProjectHistoryItem) =>
  h.kind === "finished"
    ? `/hub/w/${h.id}`
    : { path: `/hub/apps/${h.project}`, query: { tab: "documents", doc: h.id, v: h.version } };

const label = "font-ui text-[0.6875rem] font-medium tracking-wider text-muted uppercase";
const cols = "@2xl:grid-cols-[minmax(0,1fr)_8rem_7rem_3.5rem_4.75rem]";
const hcols = "@2xl:grid-cols-[minmax(0,1fr)_12rem_3.5rem]";
</script>

<template>
  <HubShell>
    <HubSkeleton v-if="loading && !project" variant="lines" :rows="8" label="Loading the app" />

    <div v-else-if="!project" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
      <div class="min-w-0 grow basis-64">
        <p class="m-0 font-ui text-sm font-semibold text-danger">This app didn't load</p>
        <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ loadError }}</p>
      </div>
      <button class="btn outline danger sm" type="button" @click="refresh">Try again</button>
    </div>

    <div v-else class="flex min-w-0 flex-col gap-6">
      <!-- The project: its line, its name, what it is, and what may be done to it. -->
      <div class="flex flex-col gap-3">
        <NuxtLink v-if="parent" :to="`/hub/apps/${parent.id}`" class="self-start font-ui text-sm text-muted no-underline hover:text-fg">Inside {{ parent.title }}</NuxtLink>
        <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div class="min-w-0">
            <h1 class="m-0 flex items-center gap-3 text-h2 font-medium tracking-tight">
              <span class="project-mark h-3.5 w-[3px] shrink-0 rounded-[1px]" :data-tone="tone" aria-hidden="true" />
              <span class="min-w-0 break-words">{{ project.title }}</span>
            </h1>
            <p v-if="project.description" class="m-0 mt-1 max-w-[44rem] pl-[15px] font-ui text-sm text-muted">{{ project.description }}</p>
            <p class="m-0 mt-1 flex flex-wrap gap-x-2 pl-[15px] font-ui text-xs text-muted">
              <span>{{ space }}</span>
              <template v-if="repoList.length"><span aria-hidden="true">·</span><span>{{ repoList.length > 1 ? "Repos" : "Repo" }} <span class="font-code text-fg">{{ repoList.join(", ") }}</span></span></template>
            </p>
          </div>
          <!-- One row: who it is shared with, Edit, and the rest behind More. The share link used to
               sit open under the title on every visit, a full row above the tabs. -->
          <div v-if="!editing" class="flex flex-wrap items-center gap-2">
            <HubPopMenu v-if="project.share_url" v-model:open="shareOpen" label="Sharing" menu-class="w-80" @update:open="confirmingStop = false">
              <template #button>Shared<AppIcon name="reveal" /></template>
              <div class="flex flex-col gap-2 p-1">
                <label class="sr-only" for="share-url">Share link</label>
                <input id="share-url" class="min-w-0 font-code text-xs" :value="project.share_url" readonly @focus="($event.target as HTMLInputElement).select()" />
                <p class="m-0 font-ui text-xs text-muted">Anyone with this link can read this app's documents and download its files, without an account. Its work is not included.</p>
                <div v-if="confirmingStop" class="flex flex-col gap-2" role="alert">
                  <p class="m-0 font-ui text-sm">Everyone with the link loses access, and a new link will be different.</p>
                  <div class="flex gap-2">
                    <button class="btn sm outline danger" type="button" :disabled="sharing" @click="stopSharing">Stop sharing</button>
                    <button class="btn sm" type="button" @click="confirmingStop = false">Keep sharing</button>
                  </div>
                </div>
                <div v-else class="flex gap-2">
                  <button class="btn sm" type="button" @click="copy(project.share_url || '', $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy link</span></button>
                  <button class="btn sm outline danger" type="button" :disabled="sharing" @click="confirmingStop = true">Stop sharing…</button>
                </div>
              </div>
            </HubPopMenu>
            <button v-else class="btn sm" type="button" :disabled="sharing" @click="share">{{ sharing ? "Sharing…" : "Share" }}</button>
            <button class="btn sm" type="button" @click="editing = true; confirmingDelete = false">Edit</button>
            <HubPopMenu v-if="project.manage" v-slot="{ close }" label="More for this app" menu-class="w-56">
              <button v-if="!project.archived" class="menu-item" type="button" role="menuitem" :disabled="archiving" @click="close(); setArchived(true)"><AppIcon name="archive" />Archive</button>
              <button class="menu-item destructive" type="button" role="menuitem" @click="close(); confirmingDelete = true">Delete…</button>
            </HubPopMenu>
          </div>
        </div>

        <!-- Archived: said first, with the way back, so nobody takes it for a project in use. -->
        <div v-if="project.archived" class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2 border border-line bg-raised px-4 py-3">
          <p v-if="project.job" class="m-0 min-w-0 grow font-ui text-sm">
            This became a project, <NuxtLink :to="`/hub/projects/${project.job.id}`" class="font-medium">{{ project.job.title }}</NuxtLink>.
            <span class="text-muted">Its work is there. What was written here is kept.</span>
          </p>
          <p v-else class="m-0 min-w-0 grow font-ui text-sm">
            <b class="font-medium">Archived on {{ archivedOn }}.</b>
            <span class="text-muted"> It's out of the app lists, and everything in it is kept.</span>
          </p>
          <button v-if="project.manage" class="btn sm" type="button" :disabled="archiving" @click="setArchived(false)">{{ archiving ? "Unarchiving…" : "Unarchive" }}</button>
        </div>

        <!-- Delete asks in place, under the actions, saying what goes with it and what stays. It was
             only at the foot of Edit, where nobody looking to delete a project thought to look. -->
        <div v-if="confirmingDelete && project.manage && !editing" class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3" role="alert">
          <p class="m-0 min-w-0 grow font-ui text-sm">{{ deleteWhat }}</p>
          <button class="btn sm outline danger" type="button" :disabled="deleting" @click="remove">{{ deleting ? "Deleting…" : "Delete" }}</button>
          <button class="btn sm" type="button" @click="confirmingDelete = false">Keep it</button>
        </div>

        <form v-if="editing" class="flex flex-col gap-3 rounded-3 border border-line bg-raised px-4 py-4" @submit.prevent="saveProject($event.target as HTMLFormElement)" @keydown.esc="editing = false">
          <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <label class="flex flex-col gap-2 font-ui text-sm">
              <span class="text-muted">Name</span>
              <input name="title" placeholder="Billing app" maxlength="100" :value="project.title" required />
            </label>
            <label class="flex flex-col gap-2 font-ui text-sm">
              <span class="text-muted">What it is, in a line</span>
              <input name="description" placeholder="The app customers pay us through" maxlength="400" :value="project.description" />
            </label>
            <label class="flex flex-col gap-2 font-ui text-sm md:col-span-2">
              <span class="text-muted">Repos <span class="text-muted">· the main one first, separated by commas, if it has any</span></span>
              <input name="repos" maxlength="2100" class="code-field" spellcheck="false" :value="repoList.join(', ')" placeholder="github.com/acme/web, github.com/acme/api" />
            </label>
          </div>
          <fieldset class="m-0 flex flex-wrap items-center gap-2 border-0 p-0 font-ui text-sm">
            <legend class="mb-2 p-0 text-muted">Line colour</legend>
            <label class="chip-pick">
              <input type="radio" name="color" value="" :checked="!TONES.includes(project.color as never)" />
              <span>From its name</span>
            </label>
            <label v-for="t in TONES" :key="t" class="chip-pick">
              <input type="radio" name="color" :value="t" :checked="project.color === t" />
              <span class="project-mark h-3.5 w-[3px] rounded-[1px]" :data-tone="t" aria-hidden="true" />
              <span class="capitalize">{{ t }}</span>
            </label>
          </fieldset>
          <div class="flex gap-2">
            <button class="btn primary sm" type="submit" :disabled="busy">Save</button>
            <button class="btn sm" type="button" @click="editing = false; confirmingDelete = false">Cancel</button>
          </div>
        </form>
      </div>

      <p v-if="notice" role="status" class="m-0 font-ui text-sm">{{ notice }}</p>
      <p v-if="problem" role="alert" class="m-0 rounded-2 border border-danger bg-danger-soft px-4 py-3 font-ui text-sm text-danger">{{ problem }}</p>

      <nav class="flex gap-6 border-b border-line" aria-label="App">
        <NuxtLink
          v-for="t in TABS"
          :key="t.key"
          :to="{ query: { tab: t.key } }"
          class="tab -mb-px flex items-baseline gap-2 border-b-2 py-2 font-ui text-sm no-underline"
          :class="tab === t.key ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg'"
          :aria-current="tab === t.key ? 'page' : undefined"
        >
          {{ t.label }}
          <span v-if="t.key === 'work' && open.length" class="text-xs text-muted tabular-nums">{{ open.length }}</span>
        </NuxtLink>
      </nav>

      <!-- ============================== Documents ============================== -->
      <!-- What the project holds down the side, one thing open beside it: the README unless another
           document or a file is named. As the shared page is laid out, so a project reads the same
           to a teammate and to whoever holds its link. -->
      <div v-if="tab === 'documents'" class="@container">
        <div class="flex flex-col gap-6 @3xl:grid @3xl:grid-cols-[13rem_minmax(0,1fr)] @3xl:gap-8">
          <!-- On a phone it follows what is open, as an index, so a document is what the tab opens on. -->
          <nav class="order-last flex flex-col gap-4 border-t border-line pt-4 font-ui text-sm @3xl:sticky @3xl:top-6 @3xl:order-none @3xl:self-start @3xl:border-t-0 @3xl:pt-0" aria-label="In this app">
            <div class="flex flex-col gap-0.5">
              <p class="m-0 mb-1 px-2" :class="label">Documents</p>
              <NuxtLink
                v-for="d in readmeRow ? [readmeRow, ...others] : others"
                :key="d.id"
                :to="{ query: { tab: 'documents', doc: d.id } }"
                class="flex items-center gap-2 rounded-1 px-2 py-2 no-underline"
                :class="!fileId && shownDoc === d.id ? 'bg-surface font-medium text-fg' : 'text-muted hover:bg-surface hover:text-fg'"
                :aria-current="!fileId && shownDoc === d.id ? 'page' : undefined"
              >
                <span class="min-w-0 grow break-words">{{ d.name }}</span>
                <span v-if="d.shown" class="inline-flex shrink-0 text-muted" role="img" aria-label="Customers can read it" title="Customers can read it"><AppIcon name="chat" :size="14" /></span>
                <span v-if="d.changed" class="size-1.5 shrink-0 rounded-full bg-changed" role="img" :aria-label="`Changed · ${d.changed}`" />
              </NuxtLink>
              <form v-if="addingDoc" class="mt-1 flex flex-col gap-2 px-2" @submit.prevent="createDocument(field($event.target as HTMLFormElement, 'name').trim())" @keydown.esc="addingDoc = false">
                <label class="sr-only" for="new-doc">Document name</label>
                <input id="new-doc" name="name" class="min-w-0" maxlength="120" placeholder="Pricing, Setup, Log…" required />
                <div class="flex gap-2">
                  <button class="btn primary sm" type="submit" :disabled="busy">Add</button>
                  <button class="btn sm" type="button" @click="addingDoc = false">Cancel</button>
                </div>
              </form>
              <button v-else class="flex cursor-pointer items-center gap-2 rounded-1 border-0 bg-transparent px-2 py-2 text-left font-ui text-sm text-muted hover:bg-surface hover:text-fg" type="button" @click="addingDoc = true"><AppIcon name="plus" />New document</button>
            </div>

            <div v-if="children.length" class="flex flex-col gap-0.5">
              <p class="m-0 mb-1 px-2" :class="label">Inside it</p>
              <NuxtLink v-for="c in children" :key="c.id" :to="`/hub/apps/${c.id}`" class="flex items-baseline gap-2 rounded-1 px-2 py-2 text-muted no-underline hover:bg-surface hover:text-fg">
                <span class="min-w-0 grow break-words">{{ c.title }}</span>
                <span class="shrink-0 text-xs tabular-nums">{{ c.documents || 0 }}</span>
              </NuxtLink>
            </div>

            <div class="flex flex-col gap-0.5">
              <p class="m-0 mb-1 px-2" :class="label">Files</p>
              <NuxtLink
                v-for="f in files"
                :key="f.id"
                :to="{ query: { tab: 'documents', file: f.id } }"
                class="flex items-baseline gap-2 rounded-1 px-2 py-2 no-underline"
                :class="fileId === f.id ? 'bg-surface font-medium text-fg' : 'text-muted hover:bg-surface hover:text-fg'"
                :aria-current="fileId === f.id ? 'page' : undefined"
              >
                <span class="min-w-0 grow break-all">{{ f.name }}</span>
                <span class="shrink-0 text-xs font-normal text-muted tabular-nums">{{ size(f.bytes) }}</span>
              </NuxtLink>
              <button class="flex cursor-pointer items-center gap-2 rounded-1 border-0 bg-transparent px-2 py-2 text-left font-ui text-sm text-muted hover:bg-surface hover:text-fg" type="button" :disabled="uploading" @click="fileInput?.click()"><AppIcon name="attach" />{{ uploading ? "Adding…" : "Add a file" }}</button>
              <input ref="fileInput" class="sr-only" type="file" tabindex="-1" aria-hidden="true" accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.zip,.md,.txt,.csv,.json" @change="upload" />
            </div>
          </nav>

          <div class="min-w-0">
            <!-- A file: what it is, a look at it when it is a picture, and what can be done with it. -->
            <section v-if="openFile" class="flex flex-col gap-4" aria-labelledby="file-h">
              <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-line pb-3">
                <div class="min-w-0">
                  <h2 id="file-h" class="m-0 font-ui text-h3 font-medium tracking-tight break-all">{{ openFile.name }}</h2>
                  <p class="m-0 mt-1 font-ui text-xs text-muted tabular-nums">{{ size(openFile.bytes) }} · added {{ age(openFile.created, now) }} ago</p>
                </div>
                <div v-if="confirmingFile !== openFile.id" class="flex gap-2">
                  <button class="btn primary sm" type="button" @click="download(openFile)">Download</button>
                  <button class="btn sm outline danger" type="button" @click="confirmingFile = openFile.id">Delete…</button>
                </div>
              </div>
              <div v-if="confirmingFile === openFile.id" class="flex flex-wrap items-center gap-x-3 gap-y-2" role="alert">
                <p class="m-0 min-w-0 grow font-ui text-sm">Delete {{ openFile.name }} from this app? It cannot be brought back.</p>
                <button class="btn sm outline danger" type="button" @click="removeFile(openFile)">Delete</button>
                <button class="btn sm" type="button" @click="confirmingFile = ''">Keep it</button>
              </div>
              <HubProjectFilePreview :key="openFile.id" :project="id" :file="openFile.id" :type="openFile.type" :name="openFile.name" large />
            </section>
            <p v-else-if="fileId" class="m-0 font-ui text-sm text-muted">That file is no longer in this app.</p>

            <HubProjectDocument
              v-else-if="shownDoc"
              :key="shownDoc"
              :project="id"
              :project-title="project.title"
              :space="project.team_id"
              :doc="shownDoc"
              :row="documents.find((d) => d.id === shownDoc)"
              :given="readmeGiven?.id === shownDoc ? readmeGiven : undefined"
              :docs="docRefs"
              :version="version"
              :start-editing="route.query.edit === '1'"
              :can-show="Boolean(project.manage)"
              :start-showing="route.query.show === '1'"
              @changed="changed"
              @gone="onDocGone"
            />

            <!-- No README: the agent writes it, or you do. -->
            <section v-else class="flex flex-col gap-4 pt-2 pb-8" aria-labelledby="nodocs-h">
              <p id="nodocs-h" class="m-0 text-h3 font-medium">{{ documents.length ? "No README yet." : "Nothing written down yet." }}</p>
              <p class="m-0 max-w-[40rem] font-ui text-sm text-muted">
                Start with the README: what this app is, who uses it, the words the team uses and how
                it is built. Agents read it before they take work here and keep it up to date.
              </p>
              <div class="flex max-w-[44rem] flex-wrap items-center gap-3 rounded-2 border border-line bg-field px-4 py-3">
                <p class="m-0 min-w-0 flex-1 font-ui text-sm">“{{ ask }}”</p>
                <button class="btn sm" type="button" @click="copy(ask, $event.currentTarget)"><span data-label>Copy</span></button>
              </div>
              <button class="btn sm self-start" type="button" :disabled="busy" @click="writeReadme">Write it yourself</button>
            </section>
          </div>
        </div>
      </div>

      <!-- ================================ Work ================================= -->
      <section v-else-if="tab === 'work'" class="@container flex min-w-0 flex-col gap-8" aria-label="Work">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div v-if="takeable" class="flex flex-wrap items-center gap-3">
            <p class="m-0 font-ui text-sm tabular-nums">{{ plural(takeable, "piece", "pieces") }} ready for your agent to take</p>
            <button class="btn sm" type="button" @click="copy(workAsk, $event.currentTarget)"><AppIcon name="copy" /><span data-label>Copy for your agent</span></button>
          </div>
          <p v-else class="m-0 font-ui text-sm text-muted">{{ open.length || done.length ? "Say what needs doing and the agent files it here, for the right people." : "" }}</p>
          <div class="flex flex-wrap gap-2">
            <button class="btn sm" type="button" :aria-expanded="linking" @click="linking = !linking">Add existing work</button>
            <NuxtLink :to="{ path: '/hub/new', query: { app: id } }" class="btn primary sm">New work</NuxtLink>
          </div>
        </div>
        <form v-if="linking" class="-mt-4 flex flex-wrap gap-2" @submit.prevent="link">
          <AppSelect v-model="linkId" class="min-w-0 flex-1" label="Work to add" placeholder="Choose work" :options="linkable" :disabled="!linkable.length" :short-at="40" />
          <button class="btn" type="submit" :disabled="!linkId">Add</button>
        </form>

        <HubSkeleton v-if="viewLoading" :rows="4" label="Loading the work" />
        <div v-else-if="viewError" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
          <div class="min-w-0 grow basis-64">
            <p class="m-0 font-ui text-sm font-semibold text-danger">The work didn't load</p>
            <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ viewError }}</p>
          </div>
          <button class="btn outline danger sm" type="button" @click="loadView()">Try again</button>
        </div>
        <!-- Nothing in it at all: one statement, not an empty Open over an empty Done. -->
        <div v-else-if="!open.length && !done.length" class="flex flex-col gap-2 pt-2 pb-6">
          <p class="m-0 text-h3 font-medium">No work in this app yet.</p>
          <p class="m-0 max-w-[40rem] font-ui text-sm text-muted">New work made here is filed in this app, for the right people. You can also add work you already wrote somewhere else.</p>
        </div>
        <template v-else>
          <section v-for="group in [{ key: 'open', title: 'Open', rows: open }]" :key="group.key" :aria-labelledby="`${group.key}-h`" data-work-list>
            <!-- Open is what the tab already is, so its heading is for screen readers only. -->
            <h2 :id="`${group.key}-h`" class="sr-only">{{ group.title }}</h2>
            <template v-if="group.rows.length">
              <div aria-hidden="true" class="hidden gap-x-3 border-b border-line-strong pb-2 pl-4 @2xl:grid" :class="[cols, label]">
                <span>Work</span><span>With</span><span>State</span><span class="text-right">Age</span><span />
              </div>
              <ol class="m-0 list-none border-t border-line-strong p-0 @2xl:border-t-0">
                <li v-for="w in group.rows" :key="w.id" class="relative flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-3 pl-4 @2xl:grid @2xl:items-baseline" :class="cols">
                  <div class="min-w-0 grow basis-[calc(100%-6rem)] @2xl:basis-auto">
                    <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-sm">
                      <NuxtLink :to="`/hub/w/${w.id}`" class="font-medium text-fg no-underline hover:underline"><AppLinked :text="w.title || 'Untitled'" inert /></NuxtLink>
                      <span v-if="w.changed" class="changed text-xs font-medium text-changed">Changed · {{ w.changed }}</span>
                    </p>
                    <p v-if="secondLine(w)" class="m-0 mt-0.5 font-ui text-xs text-muted">{{ secondLine(w) }}</p>
                  </div>
                  <NuxtLink :to="`/hub/w/${w.id}`" class="btn sm order-1 shrink-0 @2xl:order-none @2xl:col-start-5 @2xl:row-start-1 @2xl:justify-self-end">{{ verbOf(w) }}</NuxtLink>
                  <span class="order-2 min-w-0 font-ui text-xs break-words text-muted @2xl:order-none @2xl:col-start-2 @2xl:row-start-1 @2xl:text-sm @2xl:text-fg">{{ w.with || "Nobody" }}</span>
                  <span class="order-2 font-ui text-xs @2xl:order-none @2xl:col-start-3 @2xl:row-start-1 @2xl:text-sm" :class="w.health === 'quiet' ? 'font-medium text-fg' : 'text-muted'">
                    <template v-if="stateOf(w)"><span class="@2xl:hidden" aria-hidden="true">· </span>{{ stateOf(w) }}</template>
                  </span>
                  <span class="order-2 font-ui text-xs text-muted tabular-nums @2xl:order-none @2xl:col-start-4 @2xl:row-start-1 @2xl:text-right @2xl:text-sm @2xl:text-fg">
                    <span class="@2xl:hidden" aria-hidden="true">· </span>{{ age(w.since, now) }}
                  </span>
                </li>
              </ol>
            </template>
            <div v-else class="flex flex-col gap-2 border-t border-line-strong py-6">
              <p class="m-0 text-h3 font-medium">No open work here.</p>
              <p class="m-0 max-w-[40rem] font-ui text-sm text-muted">New work made here is filed in this app. You can also add work you already wrote somewhere else.</p>
            </div>
          </section>

          <!-- Done recently: a log by day, closed until asked for. Each row says what was done and
               what proved it, in the hand-in's own words, rather than what was asked. -->
          <section aria-labelledby="done-h" data-work-list>
            <h2 id="done-h" class="m-0">
              <button type="button" class="flex w-full cursor-pointer items-baseline justify-between gap-3 border-0 border-b border-line bg-transparent px-0 pb-2 text-left font-ui text-sm font-semibold text-fg" :aria-expanded="showDone" aria-controls="done-list" :disabled="!done.length" @click="showDone = !showDone">
                <span class="flex items-center gap-2">
                  Done recently
                  <AppIcon v-if="done.length" name="reveal" class="shrink-0 text-muted transition-transform" :class="showDone ? 'rotate-180' : ''" />
                </span>
                <span class="font-normal text-muted tabular-nums">{{ done.length ? `${done.length} in the last two weeks` : "Nothing in the last two weeks" }}</span>
              </button>
            </h2>
            <div v-if="showDone && done.length" id="done-list">
              <template v-for="g in doneDays" :key="g.day">
                <p :class="label" class="m-0 pt-4 pb-1">{{ g.day }}</p>
                <ol class="m-0 list-none p-0">
                  <li v-for="w in g.rows" :key="w.id" class="flex items-start gap-3 border-b border-line py-3">
                    <AppIcon v-if="w.outcome !== 'archived'" name="check" class="mt-0.5 shrink-0 text-ok" />
                    <span v-else class="w-4 shrink-0" aria-hidden="true" />
                    <div class="min-w-0 grow">
                      <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-sm">
                        <NuxtLink :to="`/hub/w/${w.id}`" class="font-medium no-underline hover:underline" :class="w.outcome === 'archived' ? 'text-muted' : 'text-fg'"><AppLinked :text="w.title || 'Untitled'" inert /></NuxtLink>
                        <span v-if="w.changed" class="changed text-xs font-medium text-changed">Changed · {{ w.changed }}</span>
                      </p>
                      <p v-if="w.outcome === 'archived'" class="m-0 mt-0.5 font-ui text-sm text-muted">Closed without a hand-in.</p>
                      <p v-else-if="w.note" class="m-0 mt-0.5 font-ui text-sm">{{ w.note }}</p>
                      <p v-if="w.outcome !== 'archived'" class="m-0 mt-1 flex flex-wrap items-center gap-2 font-ui text-xs text-muted">
                        <span>{{ w.with || "Nobody" }}</span>
                        <span v-if="w.shots" class="rounded-1 bg-surface px-2 py-0.5 text-fg tabular-nums">{{ plural(w.shots, "screenshot", "screenshots") }}</span>
                        <span v-if="w.checks" class="rounded-1 bg-surface px-2 py-0.5 text-fg tabular-nums">{{ plural(w.checks, "check", "checks") }}</span>
                      </p>
                    </div>
                    <span class="shrink-0 font-ui text-sm text-muted tabular-nums">{{ age(w.since, now) }}</span>
                  </li>
                </ol>
              </template>
            </div>
          </section>

          <!-- Shipped: merged pull and merge requests that closed work here, newest first. -->
          <section v-if="shipped.length" aria-labelledby="shipped-h">
            <h2 id="shipped-h" class="m-0">
              <button type="button" class="flex w-full cursor-pointer items-baseline justify-between gap-3 border-0 border-b border-line bg-transparent px-0 pb-2 text-left font-ui text-sm font-semibold text-fg" :aria-expanded="showShipped" aria-controls="shipped-list" @click="showShipped = !showShipped">
                <span class="flex items-center gap-2">
                  Shipped
                  <AppIcon name="reveal" class="shrink-0 text-muted transition-transform" :class="showShipped ? 'rotate-180' : ''" />
                </span>
                <span class="font-normal text-muted tabular-nums">{{ plural(shipped.length, "change merged", "changes merged") }}</span>
              </button>
            </h2>
            <ol v-if="showShipped" id="shipped-list" class="m-0 list-none p-0">
              <li v-for="s in shipped" :key="`${s.url}|${s.work_id}`" class="flex items-start gap-3 border-b border-line py-3">
                <AppMark :name="s.provider === 'gitlab' ? 'gitlab' : 'github'" :size="16" class="mt-0.5 shrink-0" />
                <div class="min-w-0 grow">
                  <p class="m-0 font-ui text-sm"><HubUrlCard :href="s.url" class="font-medium text-fg no-underline hover:underline">{{ s.title || `#${s.number}` }}</HubUrlCard></p>
                  <p class="m-0 mt-1 font-ui text-xs text-muted">
                    {{ s.repo }}<template v-if="s.who"> · {{ s.who }}</template> · closed
                    <NuxtLink :to="`/hub/w/${s.work_id}`" class="text-muted"><AppLinked :text="s.work_title || 'Untitled'" inert /></NuxtLink>
                  </p>
                </div>
                <span class="shrink-0 font-ui text-sm text-muted tabular-nums">{{ age(s.at, now) }}</span>
              </li>
            </ol>
          </section>
        </template>
      </section>

      <!-- =============================== History =============================== -->
      <section v-else class="flex min-w-0 flex-col" aria-labelledby="history-h">
        <h2 id="history-h" class="sr-only">History</h2>
        <HubSkeleton v-if="viewLoading" variant="lines" :rows="6" label="Loading the history" />
        <div v-else-if="viewError" role="alert" class="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-2 border border-danger bg-danger-soft px-4 py-3">
          <div class="min-w-0 grow basis-64">
            <p class="m-0 font-ui text-sm font-semibold text-danger">The history didn't load</p>
            <p class="mt-1 mb-0 font-ui text-sm text-muted">{{ viewError }}</p>
          </div>
          <button class="btn outline danger sm" type="button" @click="loadView()">Try again</button>
        </div>
        <div v-else-if="!history.length" class="flex flex-col gap-2 pt-2 pb-6">
          <p class="m-0 text-h3 font-medium">Nothing has happened here yet.</p>
          <p class="m-0 max-w-[40rem] font-ui text-sm text-muted">Work finished in this app and every version of its documents land here, newest first, with who did it.</p>
        </div>
        <div v-else class="@container">
          <div aria-hidden="true" class="hidden gap-x-3 border-b border-line-strong pb-2 pl-4 @2xl:grid" :class="[hcols, label]">
            <span>What</span><span>By</span><span class="text-right">Age</span>
          </div>
          <ol class="m-0 list-none border-t border-line-strong p-0 @2xl:border-t-0">
            <li v-for="h in history" :key="`${h.kind}-${h.id}-${h.version}`" class="relative flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line py-3 pl-4 @2xl:grid" :class="hcols">
              <div class="min-w-0 grow basis-full @2xl:basis-auto">
                <p class="m-0 flex flex-wrap items-baseline gap-x-2 font-ui text-sm">
                  <NuxtLink :to="historyHref(h)" class="font-medium break-words text-fg no-underline hover:underline"><AppLinked :text="h.title || 'Untitled'" inert /></NuxtLink>
                  <span v-if="h.changed" class="changed text-xs font-medium text-changed">Changed · {{ h.changed }}</span>
                </p>
                <p class="m-0 mt-0.5 font-ui text-xs text-muted">{{ historyLine(h) }}</p>
                <p v-if="h.note" class="m-0 mt-0.5 font-ui text-xs text-muted">“{{ h.note }}”</p>
              </div>
              <span class="min-w-0 font-ui text-xs break-words text-muted @2xl:text-sm @2xl:text-fg">{{ byLine(h.by, h.via) }}<span class="tabular-nums @2xl:hidden"> · {{ age(h.at, now) }}</span></span>
              <span class="hidden font-ui text-sm text-fg tabular-nums @2xl:block @2xl:text-right">{{ age(h.at, now) }}</span>
            </li>
          </ol>
        </div>
      </section>
    </div>
  </HubShell>
</template>

