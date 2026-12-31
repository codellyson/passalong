/** What the hub calls a project (`/v1/jobs`, docs/APPS.md). `Project` in this code is an app. */
import type { Work } from "~/types/hub";

export interface Job {
  id: string;
  title: string;
  /** What done means, in the team's words. */
  done_means: string;
  /** Its team's slug and name, '' for one person's own. */
  team: string;
  team_name: string;
  /** When it was finished, '' while it is open. */
  finished: string;
  created: string;
  updated: string;
  /** Whoever made it, or an owner of its team: may delete it. */
  manage: boolean;
  /** Pieces of work in it, how many are done, and how many wait on a person. */
  work: number;
  done: number;
  waiting: number;
  /** Who is on its open work. */
  people: { id: string; name: string }[];
  /** The apps its work changes. */
  apps: { id: string; title: string; color: string }[];
  /** The archived app it was, while that has documents or files. Only on its own page. */
  kept?: { id: string; documents: number; files: number } | null;
}
export interface JobWhole {
  project: Job;
  cards: Work[];
}
