export interface Project {
  id: string;
  title: string;
  description: string;
  parent_id: string;
  color: string;
  /** The repo it is built from (migration 0067); '' for none. */
  repo?: string;
  /** Every repo it is built from, the main one first (migration 0081). */
  repos?: string[];
  team_id: string;
  team_slug?: string;
  team_name?: string;
  created_by: string;
  manage?: boolean | number;
  /** The project's share link, or empty when it is not shared. Only on a single project's read. */
  share_url?: string;
  /** When it was archived, '' while it is in use (migration 0070). */
  archived?: string;
  /** The project it became when its owner said it is one, not an app (jobs.ts); only while archived. */
  job?: { id: string; title: string } | null;
  created: string;
  updated: string;
  documents?: number;
  files?: number;
  work?: number;
  /** Only on a project's children, where a grouping project shows what each holds. */
  subprojects?: number;
}

export interface ProjectDocument {
  id: string;
  name: string;
  body: string;
  version: number;
  updated_by: string;
  /** Who last saved it, by name or @handle. Only on a project's read. */
  editor?: string;
  /** What saved it last: "hub" is a person, anything else an agent, "" from before it was kept. */
  client?: string;
  /** "version 3 by Brian" when someone else saved it since you last opened it; "" otherwise. */
  changed?: string;
  /** The version customers read in the project's chats, 0 for none, and its name there. Only on a project's read. */
  shown?: number;
  shown_as?: string;
  created: string;
  updated: string;
}

export interface ProjectFile {
  id: string;
  name: string;
  type: string;
  bytes: number;
  created: string;
}

/** Work linked into a project. */
export interface LinkedWork {
  id: string;
  title: string;
  summary: string;
  status: string;
  /** The label its agent gave it; the first is shown. */
  tags: string[];
}

/** A project's work as a register row (apps/api/src/project.ts). */
export interface ProjectWork {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  stage: "draft" | "todo" | "working" | "review" | "done";
  health: "" | "asking" | "quiet" | "working";
  with: string;
  since: string;
  outcome: string;
  /** What changed since you last looked, in words; "" when nothing. */
  changed: string;
  /** Done only: the hand-in's own words and what was shown. */
  note?: string;
  shots?: number;
  checks?: number;
}

/** One line of a project's history: work finished, or a document version saved. */
export interface ProjectHistoryItem {
  kind: "finished" | "document";
  at: string;
  by: string;
  via: "agent" | "person" | "";
  /** What changed since you last looked, in words; "" when nothing. */
  changed: string;
  id: string;
  title: string;
  project: string;
  version: number;
  note: string;
  shots: number;
  checks: number;
}

/** `GET /v1/projects/:id`: the project, its README with its body, and the names of the rest. */
export interface ProjectPage {
  project: Project;
  readme?: ProjectDocument | null;
  documents: ProjectDocument[];
  files: ProjectFile[];
  children: Project[];
  breadcrumbs: { id: string; title: string; color: string }[];
}

/** `GET /v1/projects/:id/project`: its work as register rows, and its history. */
export interface ProjectViewData {
  open: ProjectWork[];
  done: ProjectWork[];
  history: ProjectHistoryItem[];
  /** Ready work here that `take` with this project would hand the reader's agent. */
  takeable?: number;
  /** Merged changes linked to work here, newest first. */
  shipped?: {
    title: string;
    url: string;
    repo: string;
    number: number;
    provider: string;
    who: string;
    at: string;
    work_id: string;
    work_title: string;
  }[];
}
